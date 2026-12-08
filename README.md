# Abdiajar — administrasi les privat dan grup

**Deploy ke Vercel + MySQL:** baca [DEPLOY_VERCEL.md](DEPLOY_VERCEL.md). Repo memuat konfigurasi Next.js, koneksi MySQL dengan TLS, migrasi database, dan alur aktivasi admin. Database serta kredensial lokal tidak disertakan.

Aplikasi lokal dengan akun **admin, pengajar, dan siswa**, menggunakan ID login dan password. Orang tua memantau melalui akun anak; peran orang tua terpisah tetap dihapus.

## Alur utama

Seluruh pengelolaan tersedia setelah masuk satu kali sebagai admin. **Dashboard Admin** menyediakan pintasan **Kursus & Kelas**, **Monitoring Absensi**, **Tutor & Fee**, dan **Pembayaran Siswa**. Monitoring absensi menampilkan jumlah kehadiran dan laporan per pertemuan kelas; rincian setiap siswa dibuka dari pertemuan tersebut. Ini satu panel untuk seluruh tugas admin. Jumlah akun admin aktif tidak diubah oleh pembaruan panel ini.

1. Admin membuat **kursus**, kemudian **kelas privat atau grup** di menu **Kursus & Kelas**. Pilih pengajar, kapasitas, dan fee tutor per pertemuan kelas.
2. Admin menambahkan siswa ke kelas beserta paketnya. Jumlah sesi dapat berbeda untuk setiap siswa, misalnya 4, 8, atau 12. Tarif siswa terpisah dari fee tutor.
3. Pengajar/admin menambahkan jadwal melalui kelas. Satu pertemuan grup mempunyai satu jadwal dan daftar peserta sendiri. Siswa baru ikut pertemuan mendatang sebatas slot paket yang tersedia.
4. Setelah belajar, tutor membuka **Pertemuan Kelas**, mengisi kehadiran setiap siswa, lalu menerbitkan laporan siswa hadir/terlambat. Laporan mencakup materi, perkembangan, nilai evaluasi opsional 0–100, latihan, dan rencana berikutnya.
5. Tutor menekan **Absen mengajar** setelah waktunya berakhir. Pengajuan memerlukan absensi seluruh peserta dan laporan siswa yang hadir. Satu pertemuan grup menghasilkan satu fee, bukan fee dikali jumlah siswa. Pengajuan menunggu pemeriksaan admin.
6. Admin membuka **Fee Tutor**, menyetujui atau mengembalikan absensi, lalu membuat rekap berdasarkan rentang tanggal pertemuan serta rencana tanggal pembayaran. Setelah membayar tutor di luar aplikasi, admin mencatat metode, tanggal, dan referensinya. Aplikasi tidak mentransfer uang.
7. Admin membuat tagihan dari paket, lalu mencatat pembayaran siswa yang telah diterima. Siswa melihat status, riwayat, invoice, dan kuitansinya sendiri.

Admin dapat mengganti pengajar **khusus satu pertemuan** melalui **Monitoring Absensi → Buka absensi & laporan → Atur pengajar / backup**. Pilih pengajar aktif, fee untuk pertemuan tersebut, serta alasan penggantian. Pengajar utama kelas, paket siswa, dan pertemuan lain tetap. Jadwal pengganti diperiksa agar tidak bentrok. Pengaturan juga berlaku pada pertemuan privat lama.

Pengajar pengganti melihat pertemuan dan siswa yang ditugaskan, mengisi absensi/laporan, lalu mengajukan absensi mengajarnya sendiri. Fee pertemuan masuk ke pengganti, satu kali untuk kelas grup, setelah disetujui admin. Pengajar utama dapat memantau kelasnya, tetapi tidak mengisi atau mengklaim pertemuan yang ditugaskan kepada pengganti. Pengganti tidak mendapat data tagihan, paket, atau riwayat pertemuan lain hanya karena bertugas sekali. Penugasan pengajar dan fee terkunci sejak absensi mengajar diajukan. Pembayaran tetap dicatat manual melalui **Tutor & Fee**.

## Paket, absensi, dan laporan

- Sesi terpakai dihitung dari kehadiran hadir/terlambat yang sudah selesai dan mempunyai laporan. Pembaruan laporan atau pengajuan absensi tutor tidak memotong sesi lagi.
- Izin, sakit, dan tanpa keterangan tercatat dalam riwayat tanpa memotong sesi. Saat pertemuan ditutup, slot ketidakhadiran dilepas.
- Penambahan pertemuan menolak bentrok pengajar maupun siswa, kelebihan kapasitas kelas, serta kelebihan slot paket.
- Admin dapat mengubah jumlah dan tarif paket. Jumlah tidak boleh kurang dari sesi yang dipakai, dijadwalkan, atau sudah ditagihkan. Nominal invoice lama tetap.
- **Edit kursus → Pilihan paket pertemuan** mengatur pilihan 4, 8, dan 12 pertemuan, serta pilihan tambahan seperti 6 atau 10. Kelas mengikuti pilihan kursus secara bawaan. **Buka kelas → Edit kelas / fee → Pengaturan paket kelas** dapat memilih **Atur paket khusus kelas ini** untuk pilihan berbeda. Mengembalikan ke **Ikuti paket kursus** membuat kelas mengikuti pembaruan kursus berikutnya.
- Saat **Tambah paket siswa** atau **Perpanjang paket**, admin memilih jumlah dari dropdown. **Custom** menyediakan jumlah lain antara 1–200 pertemuan. Tarif tetap diisi per sesi; tagihan dihitung dari jumlah sesi dan tarif. Pengaturan pilihan paket tidak mengubah jumlah, laporan, maupun tagihan siswa yang sudah berjalan. Jumlah paket juga tidak otomatis membuat seluruh jadwal pertemuan.
- Setelah paket habis, **Perpanjang paket** membuat siklus baru. Data pertemuan, laporan, tagihan, dan pembayaran siklus lama tetap tersimpan.
- Pengingat muncul saat paket tersisa dua sesi atau kurang, paket selesai, ada tagihan belum lunas, atau absensi tutor perlu diperiksa.
- Menu **Laporan Harian → Rekap perkembangan per periode** menyediakan daftar pertemuan, materi, perkembangan, nilai evaluasi, dan unduhan CSV. Admin juga dapat membuka rekap semua siswa dari ringkasan lembaga. Rekap memakai tanggal pertemuan.
- Kursus dapat diarsipkan setelah kelasnya dijeda. Penggantian pengajar atau jeda kelas memerlukan penyelesaian/pembatalan jadwal aktif. Jeda kelas juga menjeda paket terbuka di kelas tersebut.

## Pembayaran manual dan fee tutor

Pembayaran siswa serta fee tutor dilakukan di luar aplikasi. Hanya admin yang dapat mencatat penerimaan pembayaran siswa atau pembayaran fee. Gateway checkout dan webhook lama dinonaktifkan, termasuk ketika key gateway masih ada. Tidak ada key environment baru untuk alur manual.

Tagihan dihitung di server dari jumlah sesi dan tarif paket. Status lunas hanya tercatat melalui admin; siswa tidak bisa mengonfirmasi lunas sendiri. Untuk penagihan bertahap, admin dapat membuat tagihan sejumlah sesi dari paket yang belum ditagihkan. Pembayaran nominal sebagian dalam satu invoice belum disediakan.

Tarif fee dibekukan ketika tutor mengajukan absensi mengajar. Perubahan tarif kelas tidak mengubah pengajuan lama. Hanya absensi disetujui yang belum masuk rekap lain dapat direkap. Satu absensi hanya masuk satu rekap aktif. Draf dapat dibatalkan dengan alasan tanpa menghapus riwayat; fee kembali tersedia untuk rekap baru. Rekap yang sudah dibayar dikunci.

Pengajar hanya melihat kelas, pertemuan, dan fee yang berhak diakses. Siswa tidak memperoleh daftar peserta grup lain maupun data fee tutor. Akun siswa terhubung ke satu profil aktif, tanpa dropdown murid. Password, sesi login, serta tautan aktivasi/reset dikelola di server.

## Menjalankan di Windows

Dari folder `C:\Users\a\abdiajar\abdiajar-app`:

```powershell
npm run dev
```

Buka **http://localhost:3000**. Launcher `C:\Users\a\abdiajar\jalankan-abdiajar.cmd` juga dapat digunakan. Server lokal menggunakan database persisten `.wrangler/state`; build tidak menghapus datanya.

| Akun demo | ID login | Password |
| --- | --- | --- |
| Admin | admin | DemoAdmin2026!! |
| Pengajar | pengajar | DemoPengajar2026! |
| Siswa Raka | siswa | DemoSiswa2026!! |

Akun demo dipakai untuk localhost. `npm run demo:local` menyiapkan data demo dan mereset password/sesi ketiga akun demo. Jangan menjalankannya untuk sekadar membuka aplikasi yang sudah berisi akun demo.

`npm run auth:local` menyiapkan aktivasi admin lokal. Admin membuat akun lain melalui **Akun & Akses**, menentukan ID login unik, dan membagikan tautan aktivasi pribadi. Pengguna memilih password sendiri. Reset memerlukan verifikasi password admin; tautan berlaku sekali pakai selama 24 jam. Simpan konfigurasi pribadi di `.dev.vars`, jangan dimasukkan ke Git. HTTP untuk login hanya diizinkan pada loopback lokal ketika `AUTH_LOCAL_HTTP=true`; hosting menggunakan HTTPS.

## Migrasi dan riwayat lama

Database baru memerlukan seluruh migrasi `drizzle/0000_*.sql` sampai `0010_meeting_backup_teachers.sql`, berurutan, satu kali. Untuk database yang sudah sampai 0006, terapkan 0007–0010 setelah membuat cadangan. Contoh perintah lokal setelah build:

```powershell
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0007_school_operations.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0008_correct_legacy_payment_dates.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0009_course_package_choices.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0010_meeting_backup_teachers.sql
```

Migrasi 0007 dan 0008 telah diterapkan pada localhost workspace ini. Migrasi mempertahankan ID siswa, paket, jadwal, laporan, tagihan, pembayaran, dan akun lama. Paket lama dipetakan menjadi kelas privat tersendiri; sistem tidak menebak bahwa jadwal lama adalah grup. Fee kelas lama mulai dari nol dan harus diisi admin sesuai kesepakatan. Tidak ada fee lama yang dibuat atau dibayar otomatis.

Migrasi 0009 juga telah diterapkan dan dicadangkan di localhost ini. Kursus lama mendapat pilihan awal 4/8/12 pertemuan + Custom, dan kelas lama mengikuti kursus. Jumlah sesi paket siswa lama tetap sama.

Migrasi 0010 sudah diterapkan dan dicadangkan di localhost. Pengajar awal diisi dari pengajar setiap pertemuan lama. Fee dan penerima fee lama tetap; tidak ada penggantian tutor otomatis.

Migrasi 0006 menonaktifkan akun orang tua dan menghapus kredensialnya, sambil mempertahankan ID internal untuk referensi audit/riwayat. Jangan mengubah migrasi yang telah dijalankan. Pembaruan schema selanjutnya menggunakan migrasi baru.

## PWA dan mobile

Tombol **Pasang aplikasi** tersedia pada login dan menu samping. Chrome/Edge memakai pemasangan browser bila tersedia. Di iPhone/iPad, buka Safari lalu **Bagikan → Tambah ke Layar Utama**. Pemasangan memerlukan HTTPS; localhost di komputer tetap dapat dipakai untuk pengembangan. Localhost pada ponsel merujuk ke ponsel, bukan ke komputer. Perubahan workspace ini belum dipublikasikan dan tidak membuka akses LAN.

Navigasi bawah mengikuti peran akun; tabel menjadi kartu pada ponsel. Formulir memakai teks 16 px, tombol sentuh minimal 44 px, dan safe area. Service worker hanya menyimpan aset publik serta halaman offline. API, HTML aplikasi, akun, pembayaran, laporan, dan jawaban ujian tidak disimpan dalam cache worker atau diputar ulang. Internet diperlukan untuk konfirmasi penyimpanan data. Pembaruan PWA menunggu tindakan pengguna dan tidak memuat ulang tryout aktif.

## Pengujian dan build

- `npm test`: validasi backend, hak akses, kelompok/paket, absensi, laporan/nilai, pembayaran manual, payroll, PWA, dan antarmuka.
- `npm run check`: pemeriksaan sintaks.
- `node node_modules/typescript/bin/tsc --noEmit`: pemeriksaan tipe.
- `npm run test:local`: regresi tiga akun demo menggunakan data QA terpisah.
- `npm run test:school:local`: pengujian kursus/grup, paket 4 dan 8 sesi, laporan, fee satu pertemuan, serta pembayaran manual. Data QA diarsipkan setelah pengujian. Pengujian ini hanya mendukung localhost:3000.

Build memakai helper Sites yang disediakan lingkungan. Aplikasi menggunakan Vinext/React, Cloudflare Worker, dan D1. Folder `outputs/` menyimpan bukti QA/cadangan lokal dan tidak masuk Git. Jangan memublikasikan atau menyalin database lokal ke hosting tanpa tujuan yang jelas dan otorisasi pemilik.
