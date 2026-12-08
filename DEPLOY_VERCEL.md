# Deploy Abdiajar ke Vercel dengan MySQL

Frontend dan API berjalan pada Next.js/Node.js 24 di Vercel. Database produksi memakai **MySQL 8.0.19 atau lebih baru; 8.4 disarankan**. Localhost lama tetap dapat memakai Vinext/D1 dengan `npm run dev`.

## 1. Siapkan database

Buat database MySQL kosong di hosting database pilihan Anda. Server harus dapat diakses dari Vercel, menggunakan TLS, dan mendukung InnoDB, foreign key, CHECK, generated column, trigger, serta named lock (`GET_LOCK`). User database memerlukan hak SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES, dan TRIGGER pada database tersebut. Gunakan database terpisah untuk production dan preview.

Simpan URL koneksi dalam format berikut sebagai environment, jangan di source:

```text
MYSQL_URL=mysql://USER:PASSWORD_YANG_DI_URL_ENCODE@HOST:PORT/NAMA_DATABASE
```

Jika hosting menyediakan sertifikat CA sendiri, simpan isi PEM lengkapnya pada `MYSQL_SSL_CA`. Sertifikat tetap diverifikasi. `MYSQL_SSL_MODE=disabled` hanya tersedia untuk pengembangan loopback dan ditolak pada Vercel.

## 2. Import repo

Di Vercel, pilih **Add New → Project → Import Git Repository**, lalu pilih repo `djofan/abdiajar`. Root directory adalah root repo. Framework **Next.js**, Node.js **24.x**. `vercel.json` sudah menetapkan install `npm ci` dan build `npm run build:vercel`.

Tambahkan environment berikut melalui **Project → Settings → Environment Variables**:

| Nama | Isi |
| --- | --- |
| `MYSQL_URL` | URL koneksi MySQL dari hosting Anda |
| `MYSQL_SSL_CA` | Opsional, isi PEM CA dari hosting |
| `MYSQL_CONNECTION_LIMIT` | `3` sebagai nilai awal |
| `ADMIN_EMAIL` | Email kontak pemilik/admin awal |
| `AUTH_BOOTSTRAP_TOKEN_HASH` | Digest hasil langkah aktivasi di bawah |
| `AUTH_BOOTSTRAP_EXPIRES_AT` | Masa berlaku hasil langkah aktivasi |

Jangan aktifkan `AUTH_LOCAL_HTTP` di hosting. Pembayaran dicatat manual, sehingga key payment gateway tidak diperlukan.

Build production berhenti jika `MYSQL_URL` belum diisi. Setelah environment tersedia, build menerapkan migrasi `db/mysql/*.sql` secara berurutan. Migrasi mempunyai checksum dan catatan langkah agar dapat dilanjutkan bila build terputus. Migrasi yang sudah diterapkan tidak boleh diedit; buat file baru untuk perubahan berikutnya.

Migrasi hanya menyiapkan struktur dan enam katalog kursus. Akun demo, siswa percobaan, tagihan, kredensial, serta database localhost tidak disalin ke hosting.

## 3. Aktifkan admin pertama

Setelah mendapat alamat project yang sebenarnya, jalankan pada checkout lokal:

```powershell
node scripts/create-admin-activation.mjs https://ALAMAT_PROJECT_ANDA.vercel.app
```

Perintah menulis tautan pribadi pada `outputs/aktifkan-admin.html` dan menampilkan `tokenHash` serta `expiresAt`. Masukkan keduanya sebagai `AUTH_BOOTSTRAP_TOKEN_HASH` dan `AUTH_BOOTSTRAP_EXPIRES_AT` di Vercel, isi `ADMIN_EMAIL`, lalu **Redeploy**. File aktivasi tidak masuk Git.

Buka file aktivasi tersebut dan tentukan password melalui browser. Tautan berlaku sekali selama 48 jam. ID login ditampilkan saat aktivasi. Setelah masuk, admin membuat akun pengajar dan siswa melalui **Akun & Akses**.

## 4. Verifikasi setelah deploy

1. Buka URL HTTPS dari Vercel di komputer dan HP.
2. Aktifkan admin, keluar, lalu masuk kembali memakai ID/password.
3. Buat akun pengajar/siswa, tambah profil siswa, kursus/kelas, paket, dan pertemuan.
4. Uji absensi serta laporan memakai pengajar yang ditugaskan.
5. Catat pembayaran siswa, periksa absensi tutor, dan rekap fee melalui admin.
6. Uji tryout memakai akun siswa dan pastikan hasil hanya terlihat oleh akun yang berhak.
7. Gunakan **Pasang aplikasi** untuk memasang PWA pada perangkat.

## Pengembangan dan pemeriksaan

```powershell
npm ci
npm test
npm run check
npm run build:vercel
```

Build lokal tanpa `MYSQL_URL` hanya memverifikasi Next.js dan melewati migrasi remote. Untuk pengembangan Next.js, buat `.env.local` berdasarkan `.env.example`, lalu jalankan `npm run dev:vercel` (port 3001). Untuk menjalankan migrasi secara terpisah, gunakan `npm run db:migrate:vercel`.

Integrasi MySQL diuji pada MySQL 8.4 sungguhan menggunakan `MYSQL_TEST_URL` yang menunjuk instance loopback khusus pengujian. Pengujian membuat database sementara dengan nama acak dan menghapusnya setelah selesai; tidak menggunakan database bisnis localhost.
