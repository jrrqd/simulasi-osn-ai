# Tinjauan keamanan Simulasi OSN AI · 6 Desember 2026

Dasar pemeriksaan adalah main di 63d3a10 dan [rencana Piti di PR #6](https://github.com/jrrqd/simulasi-osn-ai/pull/6), khususnya bagian 8, 10, dan 17. Pemeriksaan mencakup kode, dependensi, tes lokal dengan PGlite, serta simulasi deploy tanpa koneksi ke server. Status mode uji di produksi mengacu pada catatan PR. Tidak ada transaksi, perubahan kredensial, atau uji serangan terhadap produksi.

## Perubahan dan bukti yang dapat diperiksa

| Area | Risiko sebelumnya | Kontrol dan cara memeriksa |
| --- | --- | --- |
| Akun | Saat startup, akun siswa lama dengan email bootstrap dapat naik menjadi admin | Hanya pembuatan akun baru yang dapat memberi role awal. Jalankan tes admin-bootstrap. Tinjau akun admin lama secara terpisah karena perbaikan ini tidak mencabut akses yang sudah ada. |
| Webhook | Payload tanpa tanda tangan sah dapat tersimpan dan memakai ID event asli | Gunakan ID acak internal dan simpan alasan kegagalan tanpa isi permintaan. Tes mengirim event tanpa tanda tangan lalu event sah dengan ID sama. |
| Akses pembayaran | Percobaan ulang dapat melewati pembatasan checkout | Periksa pemilik order, izin akun, persetujuan wali, mode, status, dan batas frekuensi. Akun admin tidak dapat membuat checkout. |
| Masa aktif VIP | Grant manual, webhook bersamaan, dan refund berulang dapat mengubah masa aktif lebih dari sekali | Kunci order dan pengguna, ubah masa aktif dan catatan grant dalam satu transaksi. Tes mencakup urutan terbalik, pengiriman bersamaan, dan webhook Trakteer lama. |
| Integritas transaksi | ID pembayaran bisa berasal dari order lain. Mode yang hilang diisi dari konfigurasi lokal | Cocokkan ID, order, nominal, mode dan status dengan catatan penyedia. Refund wajib dikonfirmasi ulang. Tes memakai respons penyedia tiruan. |
| Deploy | File sementara berisi konfigurasi produksi dapat terbaca proses lain. Komentar dapat meloloskan pengecekan include | Baca konfigurasi melalui shell tanpa file bersama. Uji bahwa komentar dan nama file serupa tidak menggantikan include aktif. |

## Verifikasi sebelum rilis

- Instal dari lockfile dengan npm ci, lalu jalankan npm audit, npm test, npx tsc --noEmit, npm run lint dan npm run build. Uji perubahan KaTeX dengan rumus dan pastikan pemuatan CSS berhasil.
- Jalankan bash scripts/verify-deploy-safety.sh dan npm run deploy:check. Verifikasi alias SSH operator sebelum memakai script dari mesin lain.
- Pada lingkungan uji terisolasi, cocokkan payload refund asli dengan kolom payment_id atau id. Periksa QRIS, VA, email dan refund di lingkungan penyedia sebelum mengaktifkan pembayaran nyata.
- Periksa akun admin, sesi, grant dan refund historis untuk mengenali efek lama. Jangan mengurangi atau menambah masa VIP otomatis dari temuan historis.
- Timer rekonsiliasi saat ini mencatat pembayaran lunas tanpa mengaktifkan VIP sendiri. Bila webhook hilang dan pengguna tidak membuka status lagi, gunakan rekonsiliasi admin. Perbaikan timer memerlukan uji integrasi tersendiri.
- PGlite menguji hasil transaksi lokal. Uji beban paralel PostgreSQL dan validasi infrastruktur produksi tetap diperlukan untuk menilai perilaku lintas proses.
