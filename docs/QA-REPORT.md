# Laporan Refaktor dan QA

Tanggal pemeriksaan: 7 Desember 2026.

## 1. Ringkasan eksekutif

**Keputusan: APPROVED WITH LIMITATIONS.** Struktur dan validasi lokal sudah
diperbaiki, referensi lokal lulus pemeriksaan, dan enam tes otomatis lulus.
Pemeriksaan browser mencakup tampilan utama di 320, 390, dan 1440 px serta CV
dan layar login admin di 390 dan 1440 px. Integrasi Supabase, ukuran layar 768
dan 900 px, alur cetak/PDF, pengujian assistive technology, dan pengukuran
performa belum dapat disahkan di lingkungan ini.

Tidak ada perubahan database, policy, kredensial, atau deploy.

## 2. Arsitektur sebelum dan sesudah

Sebelumnya, `admin/admin.js` menangani bootstrap, autentikasi, site settings,
upload, dan koordinasi proyek. Sekarang autentikasi dan pengaturan aset berada
di modul fitur tersendiri; validasi file berada di service tersendiri; query
database dan operasi Storage tetap dipusatkan di repository admin. Entry point
masih mengoordinasikan alur proyek.

Homepage tetap memakai modul fitur browser, repository baca-saja, dan konten
statis sebagai fallback. Media latar video hanya digunakan bila URL MP4 HTTPS
tersedia. Baca [arsitektur](./ARCHITECTURE.md) dan [struktur proyek](./PROJECT-STRUCTURE.md)
untuk peta modul.

## 3. Struktur folder final

- `scripts/`: fitur publik, komponen kartu, helper, dan repository baca-saja.
- `admin/scripts/features/`: autentikasi, pengaturan aset, dan daftar proyek.
- `admin/scripts/services/`: repository, validasi file, serta pemrosesan gambar.
- `cv/`: halaman dan gaya CV.
- `media/`: favicon, fallback halaman, Open Graph, dan ilustrasi proyek.
- `docs/`: arsitektur, pengembangan, struktur, strategi SEO, dan laporan ini.
- `tests/`: tes kualitas lokal tanpa dependency tambahan.

## 4. Modul yang direfaktor

- Autentikasi login, sesi, logout, reset, dan perubahan password dipindahkan ke
  `admin/scripts/features/authentication.js`.
- Preview, upload, penyimpanan site settings, serta pembersihan aset baru/lama
  dipindahkan ke `admin/scripts/features/site-settings.js`.
- Pemeriksaan MIME, ekstensi, ukuran, dan signature MP4 dipisahkan ke
  `admin/scripts/services/file-validation.js`.
- `admin.js` sekarang mengatur form proyek dan bootstrap.
- Repository memvalidasi URL aset terkelola dan mempertahankan file jika masih
  direferensikan atau pemeriksaan referensi gagal.

## 5. Bug dan akar masalah yang ditemukan

- `media/me.jpg` dan tiga ilustrasi fallback proyek yang dirujuk halaman tidak
  tersedia, sehingga konten gambar dapat rusak.
- Ada referensi ke file video lokal yang tidak ada.
- Penyimpanan site settings dapat meninggalkan file upload baru bila update
  database gagal. URL aset lama juga perlu dilacak terpisah dari nilai form
  yang sedang diedit.
- Daftar proyek mengasumsikan data teknologi selalu berbentuk array dan tidak
  menangani kegagalan jaringan pada beberapa aksi.
- Penghapusan Storage perlu dibatasi agar URL di luar bucket/path milik aplikasi
  atau aset yang masih dipakai tidak ikut terhapus.

## 6. Bug yang diperbaiki

- Memulihkan gambar profil lokal yang dirujuk dan menambahkan ilustrasi fallback
  untuk tiga kartu proyek; menghapus sumber video lokal yang hilang.
- Pengaturan gambar/video menerima URL HTTPS yang tervalidasi; video lokal
  tidak lagi ditawarkan sebagai sumber bawaan.
- File baru dibersihkan bila penyimpanan pengaturan gagal. Aset lama hanya
  dicoba hapus setelah update berhasil, dan repository memeriksa semua kolom
  referensi sebelum penghapusan.
- Validasi upload gambar/video, kegagalan decode, malformed `tech_stack`, dan
  error jaringan diberi penanganan yang lebih jelas.
- Teks remote pada kartu publik tetap di-escape; tautan dibatasi ke HTTP(S)
  tanpa kredensial.

## 7. File yang dihapus dan alasan

- `media/favicon.jpg`: tidak direferensikan oleh HTML, CSS, JavaScript,
  konfigurasi, sitemap, atau dokumentasi proyek. Favicon aktif adalah
  `media/favicon.svg`.
- Tidak ada file Supabase, migrasi, atau data produksi yang dihapus.

## 8. File yang dibuat

- `README.md`: cara menjalankan proyek dan tes.
- `docs/QA-REPORT.md`: laporan pemeriksaan dan batas verifikasi.
- `admin/scripts/features/authentication.js` dan
  `admin/scripts/features/site-settings.js`: modul fitur admin.
- `admin/scripts/services/file-validation.js`: validasi metadata file.
- `media/me.jpg` dan `media/project-previews/*.svg`: gambar profil dan fallback
  kartu yang sebelumnya direferensikan tetapi hilang.
- `tests/quality.test.mjs`: tes Node bawaan.

## 9. File yang dimodifikasi

`admin/admin.js`, `admin/index.html`, `admin/README.md`,
`admin/scripts/features/project-list.js`,
`admin/scripts/services/admin-repository.js`,
`admin/scripts/services/image-processing.js`, `cv/cv.html`,
`index.html`, `scripts/core/helpers.js`,
`scripts/features/background.js`, `scripts/features/site-settings.js`,
`docs/ARCHITECTURE.md`, `docs/DEVELOPMENT.md`, dan
`docs/PROJECT-STRUCTURE.md`. Catatan lokal `.ai-context/` juga diselaraskan;
folder itu memang diabaikan Git sesuai instruksi proyek.

## 10. Pembersihan dependency

**NOT APPLICABLE.** Tidak ada `package.json`, lockfile, atau dependency build
lokal. Tes memakai `node:test` dan tidak menambahkan paket.

## 11. Audit keamanan

- **PASS (statis):** escaping kartu proyek, protokol URL, penolakan kredensial
  tertanam pada URL, batas format path Storage, dan cleanup yang mempertahankan
  aset ketika query referensi gagal.
- **PASS (pemeriksaan repositori):** tidak ditemukan service-role key atau
  password admin di file proyek. Anon key Supabase memang konfigurasi browser
  publik; RLS tetap harus menjadi batas otorisasi.
- **BLOCKED:** RLS dan policy bucket aktif tidak diuji terhadap Supabase.
  Frontend tidak dianggap sebagai batas keamanan file atau akses data.

## 12. Audit performa

- **PASS (statis):** tidak ada bundler/dependency baru; gambar kartu memakai
  lazy loading; ukuran intrinsik foto profil ditetapkan; tidak ada video lokal
  yang diunduh tanpa konfigurasi.
- **BLOCKED:** tidak ada pengukuran LCP, INP, CLS, atau audit jaringan dengan
  CDN dan backend aktif.

## 13. Audit aksesibilitas

- **PASS (pemeriksaan sumber):** markup gambar memiliki teks alternatif atau
  `alt` kosong untuk dekorasi; formulir memakai label/nama aksesibel; status
  admin memakai live region; ditemukan skip link, indikator fokus, dan aturan
  reduced motion.
- **BLOCKED:** belum dilakukan audit WCAG otomatis, pembaca layar, atau
  penelusuran keyboard menyeluruh.

## 14. Pengujian responsif

- **PASS (tinjauan visual):** homepage 320, 390, dan 1440 px; CV 390 dan 1440
  px; tampilan login admin 390 dan 1440 px. Tidak tampak overflow horizontal
  pada screenshot yang diperiksa.
- **BLOCKED:** viewport 768 dan 900 px belum ditinjau. Koneksi eksternal
  diblokir saat tangkapan layar, sehingga font dan ikon CDN tidak terverifikasi.

## 15. Pengujian fungsional

- **PASS:** enam tes otomatis mencakup helper URL/escaping, filter proyek,
  validasi gambar dan video, batas penghapusan Storage, serta resolusi import,
  aset, ID HTML, dan JSON-LD.
- **PASS:** sintaks seluruh file JavaScript lolos `node --check`; pemeriksaan
  whitespace `git diff --check` bersih; sitemap XML lolos parsing.
- **BLOCKED:** login/logout, reset password, CRUD, upload, optimasi WebP di
  browser, video remote, dan penyimpanan Supabase tidak dijalankan karena
  SDK/backend eksternal tidak tersedia di sesi browser terisolasi.
- **BLOCKED:** print stylesheet dan ekspor PDF CV belum diperiksa.

## 16. Pengujian regresi

- **PASS (cakupan lokal):** tes referensi memastikan jalur lokal HTML, CSS,
  import modul, dan path media yang diperiksa tersedia; tes juga memastikan ID
  HTML unik dan JSON-LD valid.
- **PASS (tampilan terbatas):** halaman publik, CV, dan layar login admin
  dirender pada viewport yang tercatat di atas.
- **BLOCKED:** integrasi Supabase dan seluruh fitur interaktif yang memerlukan
  akun/backend uji belum menjalani regression end-to-end.

## 17. Masalah tersisa

- Jalankan pemeriksaan 768 dan 900 px serta uji CV print/PDF.
- Uji autentikasi, CRUD, upload, replace, dan penghapusan aset dengan proyek
  Supabase staging atau akun uji; verifikasi policy RLS/Storage secara terpisah.
- Jalankan audit performa dan aksesibilitas browser dengan koneksi/CDN aktif.
- Pemeriksaan lokal membuktikan resolusi referensi, bukan bahwa semua deklarasi
  CSS atau fungsi JavaScript secara dinamis digunakan. Penghapusan dead code
  JS/CSS secara menyeluruh belum dapat disahkan; kandidat yang belum terbukti
  tetap dipertahankan.

## 18. Keputusan QA akhir

**APPROVED WITH LIMITATIONS.** Perubahan lokal yang diuji lulus, tanpa temuan
P0/P1 yang diketahui. Persetujuan ini terbatas pada cakupan lokal dan visual
yang disebut di atas; fitur backend, print, viewport yang belum dicakup, dan
pengukuran performa masih memerlukan QA lanjutan.
