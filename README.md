# RizzDev Portfolio

Situs portofolio statis Rizki Afandi, dengan halaman CV dan dashboard admin.
Halaman publik menggunakan HTML, CSS, dan JavaScript ES modules. Tidak ada
bundler, package manager, atau server aplikasi.

## Jalankan lokal

Dari root repository, jalankan server HTTP:

```sh
python3 -m http.server 8000
```

Buka `http://localhost:8000/`, `/cv/cv.html`, atau `/admin/`. Modul ES tidak
dapat diandalkan jika halaman dibuka langsung melalui `file://`.

## Periksa perubahan

Dengan Node.js 22 atau lebih baru, jalankan tes bawaan Node tanpa dependency
tambahan:

```sh
node --experimental-default-type=module --test tests/*.test.mjs
```

Periksa sintaks dan whitespace diff:

```sh
find . -type f -name '*.js' -not -path './.git/*' -print0 |
  xargs -0 -n1 node --check
git diff --check
```

## Struktur

- `index.html`, `scripts/`, dan CSS root: portofolio publik.
- `cv/`: CV siap layar dan cetak.
- `admin/`: dashboard, modul autentikasi, pengelolaan proyek, dan pengaturan
  media.
- `media/`: foto fallback, gambar berbagi, favicon, dan ilustrasi fallback
  proyek.
- `docs/`: arsitektur, pengembangan, struktur, strategi SEO, dan
  [laporan QA](./docs/QA-REPORT.md).
- `tests/`: pemeriksaan helper, validasi upload, batas Storage, dan referensi
  lokal.

## Supabase

Konfigurasi browser berada di `portfolio-config.js`. Anon key ditujukan untuk
browser; akses tetap harus dibatasi dengan RLS dan policy Storage. Jangan
menaruh service-role key atau password di frontend. Lihat
[`admin/README.md`](./admin/README.md) untuk penyiapan tabel dan policy.
