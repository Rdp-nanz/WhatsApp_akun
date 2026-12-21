# WA Monitor Dashboard

Dashboard web untuk memantau beberapa akun WhatsApp sekaligus dari satu tempat, dengan menautkan setiap akun lewat fitur resmi **Perangkat Tertaut** di WhatsApp (sama seperti membuka WhatsApp Web, tapi semuanya diproses lewat server Anda sendiri).

Aplikasi ini **sepenuhnya fungsional**, bukan simulasi: ia memakai [`@whiskeysockets/baileys`](https://github.com/WhiskeySockets/Baileys), library open-source untuk protokol WhatsApp Web multi-device yang banyak dipakai komunitas developer.

## Yang bisa dilakukan

- Menautkan banyak akun WhatsApp sekaligus (tiap akun = satu sesi, satu QR sendiri)
- Menerima & menampilkan pesan masuk secara real-time
- Menyimpan riwayat pesan per akun ke disk (`data/`)
- Mengirim pesan dari akun yang dipilih
- Reconnect otomatis kalau koneksi terputus (tanpa perlu scan ulang, selama tidak logout manual)
- Jalan terus 24/7 jika dijalankan di server/VPS Anda sendiri

## Prasyarat

- **Node.js versi 18 ke atas** — cek dengan `node -v`. Unduh di https://nodejs.org jika belum ada.
- Koneksi internet stabil di komputer/server yang menjalankan aplikasi ini (ini yang akan selalu "online" membawa semua sesi WhatsApp Anda).
- Ponsel untuk tiap akun WhatsApp yang ingin ditautkan, dengan WhatsApp aktif dan terhubung internet (minimal sesekali, sesuai aturan WhatsApp untuk perangkat tertaut).

## Instalasi

1. Pindahkan folder `wa-monitor` ini ke komputer/server Anda.
2. Buka terminal di dalam folder tersebut, lalu jalankan:
   ```bash
   npm install
   ```
   Ini akan mengunduh semua library yang dibutuhkan (Express, Baileys, Socket.IO, dll).
3. Jalankan servernya:
   ```bash
   npm start
   ```
4. Buka browser ke:
   ```
   http://localhost:3000
   ```

## Cara menautkan perangkat (akun WhatsApp)

1. Di dashboard, klik **"+ Tautkan akun baru"** di panel kiri.
2. Beri nama/label untuk akun itu (misalnya "WA Toko A", "WA Pribadi", dll) — ini hanya label di dashboard, bukan nomor HP.
3. Sebuah jendela berisi **kode QR** akan muncul.
4. Di **ponsel pemilik akun WhatsApp** yang ingin dipantau:
   - Buka aplikasi **WhatsApp**
   - Masuk ke **Setelan** (ikon titik tiga / roda gigi) → **Perangkat tertaut**
   - Ketuk **Tautkan perangkat**
   - Arahkan kamera ke kode QR yang tampil di dashboard web Anda
5. Setelah berhasil dipindai, status akun di dashboard akan berubah jadi **"terhubung"**, dan pesan masuk/keluar akun tersebut mulai muncul secara real-time.
6. Ulangi langkah di atas untuk setiap akun WhatsApp lain yang ingin ditambahkan — setiap akun independen satu sama lain.

### Memutuskan tautan akun

Klik akun di panel kiri → klik **"Putuskan akun"**. Ini akan logout sesi tersebut dari WhatsApp (sama seperti menghapus perangkat tertaut dari ponsel), dan Anda perlu memindai QR baru jika ingin menautkannya lagi.

## Menjalankan terus-menerus (24/7)

Agar dashboard tetap aktif memantau meski terminal ditutup, jalankan dengan process manager seperti **PM2**:

```bash
npm install -g pm2
pm2 start server.js --name wa-monitor
pm2 save
```

Untuk diakses dari luar jaringan lokal (misalnya dari HP saat bepergian), deploy ke VPS (DigitalOcean, AWS, dll), lalu pasang reverse proxy (Nginx) + HTTPS, dan beri autentikasi login di depan aplikasi ini — di versi saat ini belum ada halaman login, jadi **jangan ekspos dashboard ini langsung ke internet publik tanpa proteksi tambahan**, karena siapa pun yang membuka URL-nya bisa melihat isi pesan dan mengirim pesan atas nama akun Anda.

## Struktur data

- `sessions/<id_akun>/` — kredensial autentikasi WhatsApp per akun (jangan dibagikan ke siapa pun, setara dengan akses penuh ke akun WhatsApp tersebut).
- `data/<id_akun>.json` — riwayat pesan per akun (maks. 3000 pesan terakhir disimpan).
- `data/accounts.json` — daftar akun yang sudah pernah ditautkan.

Folder `sessions/` dan `data/` sudah dimasukkan ke `.gitignore` agar tidak ikut ter-commit jika Anda menyimpan proyek ini di Git.

## Catatan penting

- **Hanya tautkan akun WhatsApp milik Anda sendiri**, atau akun yang pemiliknya memang menyetujui dipantau secara terbuka (misalnya nomor WhatsApp Business bersama di tim Anda). Menautkan akun orang lain tanpa izin mereka melanggar privasi dan berpotensi melanggar hukum.
- Baileys adalah library tidak resmi (unofficial). WhatsApp dapat membatasi atau memblokir akun yang dianggap melakukan otomatisasi/spam berlebihan. Gunakan secara wajar — pantau dan balas secukupnya, hindari mengirim pesan massal.
- Setiap akun tertaut tetap butuh ponselnya online secara berkala (mirip aturan WhatsApp Web); tidak terhubung dalam waktu sangat lama bisa membuat tautan kedaluwarsa dan perlu scan ulang.
