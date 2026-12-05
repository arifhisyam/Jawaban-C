import express from 'express'
import { createServer } from 'node:http'
import { rm } from 'node:fs/promises'
import { Server } from 'socket.io'
import QRCode from 'qrcode'
import pino from 'pino'
import makeWASocket, { useMultiFileAuthState, DisconnectReason, Browsers } from 'baileys'

const PORT = process.env.PORT || 3000
const PASSWORD = process.env.ADMIN_PASSWORD || ''
// Tanpa password, server hanya bisa dibuka dari komputer sendiri
const HOST = PASSWORD ? '0.0.0.0' : '127.0.0.1'

const app = express()
app.use(express.static('public'))
const server = createServer(app)
const io = new Server(server, {
  // Tolak koneksi dari website lain
  allowRequest: (req, done) => {
    const { origin, host } = req.headers
    done(null, !origin || new URL(origin).host === host)
  }
})

io.use((socket, next) => {
  if (!PASSWORD || socket.handshake.auth.password === PASSWORD) return next()
  next(new Error('Password salah'))
})

let sock
let state = { status: 'menghubungkan', qr: null, nomor: null }

function update(data) {
  state = { ...state, ...data }
  io.emit('state', state)
}

async function startWhatsApp() {
  const { state: auth, saveCreds } = await useMultiFileAuthState('auth')

  sock = makeWASocket({
    auth,
    logger: pino({ level: 'silent' }),
    browser: Browsers.windows('Chrome')
  })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      update({ status: 'scan', qr: await QRCode.toDataURL(qr, { width: 280 }), nomor: null })
    }
    if (connection === 'open') {
      update({ status: 'terhubung', qr: null, nomor: sock.user.id.split(':')[0] })
      console.log('WhatsApp terhubung')
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode
      console.log('Koneksi terputus, kode:', code)
      update({ status: 'menghubungkan', qr: null, nomor: null })
      // Jika logout, hapus sesi lama supaya muncul QR baru
      if (code === DisconnectReason.loggedOut) {
        await rm('auth', { recursive: true, force: true })
      }
      setTimeout(startWhatsApp, 3000)
    }
  })
}

io.on('connection', (socket) => {
  socket.emit('state', state)

  socket.on('kirim', async ({ nomor, pesan }, balas) => {
    try {
      if (state.status !== 'terhubung') throw new Error('WhatsApp belum terhubung')
      const angka = String(nomor).replace(/\D/g, '').replace(/^0/, '62')
      if (!angka || !String(pesan).trim()) throw new Error('Nomor dan pesan wajib diisi')
      const [hasil] = await sock.onWhatsApp(angka)
      if (!hasil?.exists) throw new Error('Nomor tidak terdaftar di WhatsApp')
      await sock.sendMessage(hasil.jid, { text: String(pesan) })
      balas({ ok: true, info: 'Pesan terkirim' })
    } catch (err) {
      balas({ ok: false, info: err.message })
    }
  })

  socket.on('logout', async () => {
    if (state.status === 'terhubung') await sock.logout()
  })
})

server.listen(PORT, HOST, () => console.log(`Buka http://localhost:${PORT}`))
startWhatsApp()