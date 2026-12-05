const $ = (id) => document.getElementById(id)
const socket = io({ auth: { password: '' } })

const label = {
  menghubungkan: 'Menghubungkan...',
  scan: 'Silakan scan QR',
  terhubung: 'Terhubung'
}

socket.on('state', ({ status, qr, nomor }) => {
  $('formPassword').hidden = true
  $('status').textContent = label[status]
  $('status').classList.toggle('ok', status === 'terhubung')
  $('login').hidden = status !== 'scan'
  $('dashboard').hidden = status !== 'terhubung'
  if (qr) $('qr').src = qr
  $('nomor').textContent = nomor ?? ''
})

socket.on('connect_error', (err) => {
  $('status').textContent = err.message
  $('formPassword').hidden = false
})

socket.on('disconnect', () => {
  $('status').textContent = 'Server terputus'
  $('login').hidden = true
  $('dashboard').hidden = true
})

$('formPassword').addEventListener('submit', (e) => {
  e.preventDefault()
  socket.auth.password = $('password').value
  socket.connect()
})

$('formKirim').addEventListener('submit', (e) => {
  e.preventDefault()
  $('hasil').textContent = 'Mengirim...'
  const data = { nomor: $('tujuan').value, pesan: $('pesan').value }
  socket.emit('kirim', data, ({ info }) => {
    $('hasil').textContent = info
  })
})

$('logout').addEventListener('click', () => {
  if (confirm('Yakin ingin logout?')) socket.emit('logout')
})