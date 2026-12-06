# Plan: pembayaran piti.id untuk "Simulasi OSN AI"

Disusun: Sabtu 5 Des 2026 (WIB). Diperbarui: Minggu 6 Des 2026 (WIB) — ditambah hasil implementasi Fase 1 dan handoff (§17). Bagian 0–16 adalah plan asli (saat ditulis: plan, belum kode). Fase 1 sudah di-merge dan di-deploy di produksi dalam **mode uji**. Dokumen ini sengaja cukup rinci supaya pekerjaan bisa dilanjutkan di Cursor. Jangan commit key, webhook secret, atau nilai env. Deploy, mode live, KYC, dan payout hanya atas persetujuan eksplisit Rizki.

Legenda: ✅ = diverifikasi dari repo/VPS/docs hari ini. ⚠️ = belum terverifikasi atau asumsi. 💡 = usulan (bukan fakta).

---

## 0. Ringkasan untuk Rizki (baca ini dulu)

1. **App ini sudah punya paywall.** Tier `free | vip | test`, VIP berjangka 30 hari seharga Rp50.000 lewat **Trakteer** (webhook `/api/payments/trakteer`). Jadi pekerjaannya bukan "menambah paywall", tapi **mengganti/melengkapi Trakteer dengan piti** dan memperbaiki titik lemahnya (lihat §2.4).
2. **Titik lemah Trakteer yang piti selesaikan.** Pembeli harus menempel email di kolom pesan Trakteer supaya VIP aktif. Kalau lupa atau salah ketik, uangnya masuk tapi VIP tidak aktif ("orphan payment"). Dengan piti, tiap pembayaran terikat ke **order id** kita lewat `reference`, jadi tidak perlu menempel email.
3. **Rekomendasi model (💡):** pertahankan satu produk inti **VIP** (sudah dikenal), tambahkan **Paket Musim 90 hari** di bawah Rp100.000 (QRIS gratis biaya sampai Rp100.000), lalu **tiket simulasi premium** dan **lisensi sekolah** di fase berikutnya. Jangan mencabut fitur gratis yang sekarang ada.
4. **Alur:** pilih paket → server membuat order + payment piti (`method: any`) → redirect ke halaman bayar piti (QRIS/VA) → webhook `payment.paid` → verifikasi tanda tangan + konfirmasi `GET /v1/payments/{id}` → entitlement (VIP) aktif. Orang tua bisa membayar dari HP sendiri lewat tautan `checkout_url` yang dibagikan.
5. **Kartu kredit dimatikan** (biaya 2,8% + Rp2.500, risiko chargeback). Hanya QRIS dan VA.
6. **Yang perlu keputusan Rizki** ada di §13. Tiga teratas: (a) ganti Trakteer sepenuhnya atau jalan paralel, (b) merek yang tampil di halaman bayar piti, (c) isi paket premium dan harganya.

---

## 1. Repo dan deploy (fakta)

| Item | Temuan |
|---|---|
| Repo | ✅ https://github.com/jrrqd/simulasi-osn-ai (branch `main`, push terakhir 18 Okt 2026 UTC). Akun GitHub yang terhubung punya hak admin/push. |
| Visibilitas | ✅ **Repo PUBLIK** di GitHub (`private: false`), walau `package.json` bertanda `"private": true`. Konsekuensi: jangan pernah commit key piti atau webhook secret; `AGENTS.md` yang publik juga memuat IP VPS. ⚠️ Rizki mungkin ingin repo dijadikan private (di luar scope plan ini). |
| Nama paket | ✅ `osn-ai-simulation` v0.1.0 |
| Stack | ✅ Next.js 16 (App Router, `output: "standalone"`), React 19, Tailwind 4, Drizzle ORM + PostgreSQL (PGlite untuk dev), Better Auth (email/password), Vercel AI SDK + MiniMax M3, Resend (email), Judge0 (grader kode), Pyodide, Recharts, zod, nanoid. Tes: `node --test` + tsx (`src/**/*.test.ts`). |
| Peringatan framework | ✅ `AGENTS.md`: "This is NOT the Next.js you know." Baca `node_modules/next/dist/docs/` sebelum menulis route handler baru. |
| Deploy | ✅ **Bukan Docker di produksi.** `scripts/deploy.sh`: rsync ke `/opt/osnai-build` → `npm ci && npm run build` (dengan `NEXT_PUBLIC_BASE_PATH=/simosnai`) → promote standalone ke `/var/www/osnai` → `systemctl restart osnai`. Env produksi di `/etc/osnai/env`. Dockerfile dan `docker-compose.yml` ada, tapi untuk opsi lain. |
| VPS | ✅ Host produksi yang merujuk di `AGENTS.md`, `scripts/deploy.sh`, dan unit systemd `osnai` (yang Rizki sebut "vpsradr"). Terpantau read-only 5 Des 2026: `osnai.service` **active** (Node `server.js` port 3000, user `osnai`, `MemoryMax=1100M`), `nginx` active, `postgresql` active (PG 16, lokal). Server juga menampung app lain, jadi hemat memori. Saat deploy, **jangan ganggu** ichireport, stetoradr, atau simosnai. |
| Domain / path | ✅ `https://radr.nxtdev.xyz/simosnai` (basePath `/simosnai`). Root domain = halaman statis. nginx: `deploy/nginx-osnai.conf`. |
| Webhook publik | ✅ Pola sudah ada: `https://radr.nxtdev.xyz/simosnai/api/payments/trakteer`. Untuk piti: `https://radr.nxtdev.xyz/simosnai/api/payments/piti` (https wajib untuk live). Location `/simosnai` di nginx sudah mem-proxy semua method; micro-cache dilewati untuk non-GET; `client_max_body_size 2m` cukup. Jangan beri `limit_req` pada path webhook. |
| CSP | ✅ Ada di **dua tempat** yang harus sinkron: `next.config.ts` dan `deploy/nginx-osnai.conf` (blok `server` dan blok `location /simosnai`). Saat ini hanya mengizinkan Trakteer. Redirect penuh ke `checkout_url` **tidak butuh perubahan CSP**; `embed.js` (popup) butuh `script-src` dan `frame-src` untuk `https://pay.piti.id` di ketiga tempat itu. |
| Migrasi DB | ⚠️ Folder `drizzle/` hanya berisi `0000`–`0009` (sampai `mock_integrity`), padahal `user.user_type`, `trakteer_payments`, `access_policies` ada di `schema.ts`. Kemungkinan produksi memakai `npm run db:push`, bukan file migrasi. **Cek dulu cara skema produksi diterapkan, dan backup DB sebelum perubahan skema.** `/var/lib/osnai/backups` ada di `ReadWritePaths`, isinya tidak diperiksa. |
| Aturan repo | ✅ Sebelum tiap deploy yang membawa kode baru, tambah entri di atas `src/lib/whats-new.ts` (WIB), kalau tidak `deploy.sh` memblokir. Verifikasi: `npx tsc --noEmit`, `npm run lint`, `npm test`. Deploy hanya bila diminta. Cloud agent bekerja di feature branch dari `main`, commit kecil. |

## 2. Model pengguna, sesi simulasi, dan paywall yang sudah ada

### 2.1 Auth dan pengguna ✅
- Better Auth, registrasi email/password. Tabel `user` (`src/db/schema.ts`) punya `role` (`student|admin`), `banned`, `birthDate`, `schoolName`, `grade`, `city`, `phase`, `userType` (`free|vip|test`), `vipExpiresAt`.
- Helper API: `requireApiUser(req)` dan `requireApiAdmin(req)` di `src/lib/api.ts`; `rateLimit(key, limit, windowMs)` **in-memory** (cukup untuk 1 proses Node).
- Pengguna adalah **siswa SMA/SMK**; pembayar realistisnya orang tua/wali (lihat §9).

### 2.2 Memulai simulasi ✅
- `POST /api/mocks` (`src/app/api/mocks/route.ts`): `requireApiUser` → rate limit 10/menit → `resolveMock(mockId)` → bila ada sesi `in_progress` untuk user+mock, dilanjutkan; kalau tidak, insert `mock_sessions` (`startedAt`, `endsAt = +durationMinutes`). `PATCH` = jawab per soal (Judge0 untuk kode), `PUT` = submit.
- **Di `POST` ini tidak ada pengecekan entitlement/tier** (hanya login + rate limit). Jadi simulasi kurasi saat ini gratis untuk semua akun. ⚠️ Mungkin ada gerbang di level halaman (`src/app/(app)/mock/...`); itu tidak dibaca.
- Fitur matriks akses `mock_curated` ada di `src/lib/access/catalog.ts`, tapi di route di atas tidak dipakai.

### 2.3 Paywall yang ada ✅
- `src/lib/access/catalog.ts` + `matrix.ts`: matriks tier × fitur, disimpan di tabel `access_policies`, bisa diedit admin (`/admin/access`). Default: **free** = belajar, latihan, simulasi kurasi, generate simulasi, asisten AI; **vip** = itu + `bypass_ai_assistant_quota` + `bypass_simulasi_quota`; **test** = vip + `bypass_rate_limits`; **admin** = semua.
- Kuota gratis: asisten AI 5 chat/hari, generate simulasi AI 1×/hari (reset 00:00 WIB). `src/lib/ai/simulasi-quota.ts`, `assistant-quota.ts`. Pengguna dengan BYOK (API key sendiri) lolos kuota.
- VIP: `src/lib/user/set-user-type.ts` → `grantVipMembership(userId, days=VIP_DURATION_DAYS(30))` (memperpanjang dari `vipExpiresAt` jika masih aktif) dan `expireVipIfNeeded`. Env: `VIP_PRICE_IDR=50000`, `VIP_DURATION_DAYS=30`.
- UI: `/settings/upgrade` → `src/app/(app)/settings/upgrade/page.tsx` + `src/components/settings-upgrade-client.tsx` (tombol bayar membuka `trakteer.id/suluhadi/tip` dan menyalin email). Status dari `GET /api/ai/assistant-quota`.

### 2.4 Alur Trakteer saat ini dan kelemahannya ✅
`src/app/api/payments/trakteer/route.ts`: rate limit per IP → cek header `x-webhook-token` (shared token, `timingSafeEqual`) → parse payload (`trakteer-webhook.ts`) → idempoten via tabel `trakteer_payments.order_id` (PK) → **cari user lewat email yang diambil dari teks pesan** → `grantVipMembership` → kirim email konfirmasi (Resend, `sendVipConfirmationEmail`).

Kelemahan: (1) pencocokan user lewat email di teks bebas; (2) pembayaran tanpa email/tanpa user tercatat sebagai orphan dan harus ditangani manual; (3) tidak ada tabel order sebelum bayar, jadi tidak ada rekonsiliasi; (4) otentikasi webhook hanya shared token, bukan HMAC; (5) tidak ada jejak refund; (6) teks UI dan email menyebut "Trakteer".

---

## 3. Fakta piti yang dipakai (docs dicek ulang 5 Des 2026)
Sumber: https://docs.piti.id/llms.txt dan halaman `/en/...md` terkait.

- ✅ REST `https://pay.piti.id/v1`, Bearer `lbp_test_…` / `lbp_live_…`. **Hanya server-side** (tanpa CORS). 120 req/menit per key.
- ✅ `POST /v1/payments`: wajib header `Idempotency-Key` (≤255 karakter). Body: `amount` (rupiah bulat, 1.000–100.000.000; QRIS 1.000–10.000.000; VA ≥10.000), `reference` (≤64, "order id kita"), `method` (`qris|va|card|any`), `expires_in` (60–86.400 s untuk qris/va, **sampai 2.592.000 s (30 hari) untuk `any`**), `description` (≤255), `customer{name,email,phone}`, `return_url` (https), `metadata` (≤20 key, 4 KB). Respons selalu memuat `checkout_url`.
- ✅ Halaman bayar hosted `pay.piti.id/pay/pay_…`. Bisa redirect, atau popup lewat `embed.js` (`LayerbeatPay.open(checkoutUrl)`; di popup, halaman **tidak** otomatis ke `return_url`). Halaman biasa tidak bisa di-iframe.
- ✅ Status: `pending | paid | expired | failed | refunded`. Payment `paid` tidak pernah dibatalkan. Payment `expired` masih bisa jadi `paid` dengan `paid_late: true`. Kembali ke `return_url` **bukan bukti bayar**.
- ✅ Webhook: satu URL per app per mode (test/live). Header `LayerbeatPay-Signature: t=<unix>,v1=<hex>`, HMAC-SHA256(secret `whsec_…`, `t + "." + raw body`), toleransi 5 menit, bandingkan constant-time, pakai **raw body**. Balas 2xx dalam **10 detik**. Retry: 1m, 5m, 15m, 1j, 3j, 6j, 12j, 24j (9 percobaan, lalu `failed`; bisa `POST /v1/events/{id}/redeliver`). Urutan event bisa tidak berurutan. Event: `payment.paid`, `payment.expired`, `refund.succeeded|failed`, `invoice.created`, `subscription.*`, `webhook.test` (balas 2xx, abaikan). Menyimpan URL baru **memutar secret**.
- ✅ Test mode: aktif sejak daftar (tanpa verifikasi bisnis), data terpisah. `POST /v1/payments/{id}/simulate` (atau tombol di halaman bayar) menandai lunas dan **mengirim webhook sungguhan**. Payment `expired` yang disimulasikan menjadi `paid` dengan `paid_late: true`. Tidak bisa disimulasikan: salah nominal, bayar dua kali (di live, ditahan tim piti dengan `review_reason`, tidak dibukukan). Ada checklist "Uji integrasi" di halaman Developer.
- ✅ Live: pemilik akun mengisi **Verifikasi bisnis** (data usaha, dokumen, rekening payout) → baru bisa membuat key live; sebelum itu key live mendapat `403 live_not_enabled`.
- ✅ Refund: `POST /v1/payments/{id}/refunds` (+ `Idempotency-Key`); diproses **manual oleh tim piti** (status `pending` sampai transfer selesai); webhook `refund.succeeded|failed`. Key harus dibuat owner/admin, bukan role developer.
- ✅ Tampilan (nama bisnis, logo, warna) diatur di dashboard **Tampilan** dan berlaku untuk **seluruh bisnis, semua app** (maks 60 karakter nama).
- ✅ Satu **app per integrasi**: key, webhook URL, dan return URL default terpisah per app. `GET /v1/finance/revenue` per app; saldo/payout per bisnis.
- ✅ Recurring: plan harian/mingguan/bulanan → invoice per periode, **dibayar manual** (tanpa auto-debit, tanpa kartu tersimpan); kita yang mengirim tautan invoice. Tidak ada metered billing.
- 💰 (dari riset sebelumnya, ⚠️ verifikasi lagi lewat `GET /v1/methods?amount=` sebelum harga final) QRIS gratis sampai Rp100.000 lalu 0,70%; VA Rp3.000 (Mandiri/BSI Rp4.000); kartu 2,8% + Rp2.500; payout Rp10.000 per pencairan.
- ⚠️ Belum dibaca: https://layerbeat.com/terms (daftar usaha terlarang; produk edukasi digital seharusnya aman tapi cek).

---

## 4. Model monetisasi yang direkomendasikan (💡 semua harga = usulan)

### 4.1 Prinsip
- Pembeli = **orang tua**, pengguna = siswa. Harga harus terasa kecil, bayar sekali tanpa langganan otomatis (piti tidak punya auto-debit; langganan berulang = bayar manual tiap periode, jadi kurang cocok).
- **Musiman.** Kompetisi punya siklus (pra-seleksi → semifinal → final; app punya countdown fase). Final EKKA OSN 2026 sudah lewat (14–20 Sep 2026, UMM), jadi permintaan kemungkinan naik lagi menjelang seleksi 2027 (⚠️ jadwal 2027 belum diverifikasi). Paket **berbasis musim** lebih jujur daripada "bulanan terus-menerus".
- Jangan mengambil apa yang sudah gratis (belajar, latihan, simulasi kurasi, kuota harian). Yang dijual = **kelonggaran** dan **konten premium**.
- QRIS ≤ Rp100.000 bebas biaya, jadi pertahankan semua harga paket individu **di bawah atau sama dengan Rp100.000**.

### 4.2 Katalog usulan

| Kode | Nama | Harga 💡 | Isi | Fase |
|---|---|---|---|---|
| `vip_30` | VIP 30 hari | Rp50.000 (sama dengan sekarang) | tier `vip` 30 hari (bypass kuota asisten AI dan generate simulasi) | 1 |
| `vip_season_90` | Paket Musim 90 hari | Rp99.000 (≈ Rp33.000/bulan, hemat ±34%) | tier `vip` 90 hari | 1 |
| `mock_pack_3` | Tiket Simulasi Premium ×3 | Rp25.000 | 3 kredit untuk simulasi premium (full-length + laporan skor mendalam) | 2 |
| `school_30` | Lisensi Sekolah (30 siswa × 90 hari) | Rp1.350.000 (≈ Rp45.000/siswa) | 30 seat, kode klaim, invoice via VA/dashboard piti | 3 |
| Gratis | tetap | Rp0 | seperti sekarang | – |

Catatan:
- Perpanjangan menambah durasi dari `vipExpiresAt` aktif (perilaku `grantVipMembership` yang sudah ada).
- Fase 2 butuh keputusan "simulasi mana yang premium" (§13) dan fitur baru `mock_premium` di matriks akses.
- Lisensi sekolah di atas Rp100.000: pakai **VA** (flat Rp3.000–4.000) lebih murah daripada 0,70% bila nilai > ±Rp430.000 ⚠️ (dengan asumsi 0,70% dari seluruh nilai). Untuk MVP sekolah cukup invoice manual dari dashboard piti ("Tagihan" → Sekali bayar) + admin memberi seat lewat panel, tanpa kode baru.
- Biaya AI (MiniMax) per siswa belum diketahui ⚠️. Hitung dulu sebelum harga dikunci: target biaya AI per VIP aktif per bulan jauh di bawah Rp50.000.
- Uji WTP murah sebelum membangun Fase 2: lihat jumlah dan pola pembayaran Trakteer yang sudah masuk (`trakteer_payments`; tidak diquery di sini) ⚠️.

---

## 5. Alur pengguna

```
/settings/upgrade (siswa login)
  └─ pilih paket (vip_30 / vip_season_90)  [centang: "orang tua/wali tahu & setuju"]
     └─ POST /api/payments/orders {productCode, payerEmail?}
          server: buat order (status created) → buat payment piti (method any, reference = orderId)
          → simpan checkout_url, status pending
     └─ UI menampilkan 2 tombol:
          [Bayar sekarang]  → redirect ke checkout_url (pay.piti.id)
          [Kirim ke orang tua] → salin tautan / buka WhatsApp dengan teks + checkout_url
  pay.piti.id: QRIS atau VA (kartu dimatikan di setting app)
  piti → webhook payment.paid → /api/payments/piti
     └─ verifikasi tanda tangan → catat event (dedupe) → GET /v1/payments/{id}
        → cocokkan reference, amount, mode → transaksi DB: order=paid, buat grant, grantVipMembership
        → email konfirmasi (siswa + email orang tua jika diisi)
  buyer kembali ke return_url (/settings/upgrade?order=<id>)
     └─ halaman polling GET /api/payments/orders/<id> tiap 3 dtk (maks ±60 dtk)
        status "paid" hanya dari DB (hasil webhook), bukan dari query string
```

Detail penting:
- `method: "any"` + `expires_in` ≈ 3 hari (💡 259.200 s): orang tua bisa membayar belakangan; QR diperbarui otomatis. Batas 30 hari untuk `any`.
- Order dibuat **sebelum** memanggil piti dan `Idempotency-Key` disimpan di DB (mis. `osn:{orderId}:{attempt}`), supaya retry setelah crash memakai key yang sama dan tidak membuat payment ganda.
- Bila user sudah punya order `pending` yang belum kedaluwarsa untuk produk yang sama, kembalikan order itu (jangan buat baru).
- Nominal **selalu dari katalog server**, tidak pernah dari klien.
- `return_url` hanya diisi di produksi (harus https). Di dev lokal, kosongkan.

---

## 6. Perubahan model data (Drizzle, `src/db/schema.ts`)

Tabel baru (💡 nama final bebas). Semua uang dalam `integer` rupiah seperti `trakteer_payments.amount_idr`.

**`orders`**
- `id` text PK (nanoid, ≤64 karakter karena dipakai sebagai `reference` piti)
- `user_id` → `user.id` (`onDelete: "restrict"`, jangan cascade: catatan keuangan harus tetap ada)
- `product_code`, `product_snapshot` jsonb (nama, harga, durasi/kredit saat dibeli)
- `amount_idr`, `status`: `created | pending | paid | expired | failed | refunded | needs_review | cancelled`
- `payer_name`, `payer_email`, `payer_phone` (opsional; data orang tua, minimal), `guardian_ack_at` (timestamp persetujuan)
- `project` text default `'osn-ai'` (penanda pendapatan terpisah)
- `paid_at`, `paid_late` bool, `fulfilled_at`, `created_at`, `updated_at`
- index `(user_id, created_at)`, `(status, created_at)`

**`piti_payments`** (1 order : N percobaan bayar)
- `id` text PK = id piti (`pay_…`), `order_id` → `orders.id`, `attempt` int, `idempotency_key` text UNIQUE
- `mode` (`test|live`), `method`, `status`, `amount`, `fee`, `net`, `checkout_url`, `expires_at`, `paid_at`, `paid_late`, `review_reason`, `raw` jsonb
- UNIQUE `(order_id, attempt)`

**`entitlement_grants`** (jurnal; sumber kebenaran, `user.userType/vipExpiresAt` hanya cache)
- `id`, `user_id`, `order_id` UNIQUE per jenis grant, `kind` (`vip_days | mock_credits | seat`), `amount` (hari atau kredit), `starts_at`, `ends_at`, `source` (`piti | trakteer | admin`), `reversed_at`, `reversal_reason`
- UNIQUE `(order_id, kind)` → **idempotensi fulfilment di level DB**

**`webhook_events`**
- `id` text PK = `evt_…` dari piti (dedupe), `type`, `mode`, `payment_id`, `signature_ok` bool, `received_at`, `processed_at`, `status` (`received|processed|ignored|error`), `error` text, `raw` jsonb

**`refunds`** (Fase 1b/2): `id` (piti), `order_id`, `amount`, `status`, `reason`, `requested_by`, timestamps.

Fase 2 saja: `mock_credit_ledger` (append-only: `user_id`, `delta`, `reason`, `ref`), atau pakai `entitlement_grants.kind='mock_credits'` + kolom konsumsi. Fase 3: `school_licenses`, `license_seats`.

Tabel `trakteer_payments` **tidak diubah**. Di masa transisi, pembayaran Trakteer boleh dicatat sebagai `entitlement_grants.source='trakteer'` hanya jika ingin satu laporan; tidak wajib.

Migrasi: lihat catatan di §1 ("Migrasi DB"). Gunakan `npm run db:generate`, tinjau SQL-nya, backup dulu.

---

## 7. Endpoint (path mengikuti pola `src/app/api/payments/trakteer/route.ts`)

| Method + path | Auth | Fungsi |
|---|---|---|
| `GET /api/payments/products` | login | Katalog aktif dan harga (dari `src/lib/payments/catalog.ts`). |
| `POST /api/payments/orders` | login, rate limit 5/menit/user | Validasi produk + persetujuan wali, buat order, buat payment piti, kembalikan `{orderId, checkoutUrl, expiresAt}`. Pakai ulang order pending bila ada. |
| `GET /api/payments/orders/[id]` | pemilik order | Status order. Bila `pending` dan sudah >30 detik, boleh `GET /v1/payments/{id}` ke piti sebagai rekonsiliasi on-demand. |
| `GET /api/payments/orders` | login | Riwayat order milik user (halaman "Riwayat pembayaran"). |
| `POST /api/payments/piti` | **tanda tangan HMAC** (bukan session) | Webhook. Lihat §8. |
| `GET /api/admin/payments` | `requireApiAdmin` | Daftar order + filter status/tanggal/email, ekspor CSV. |
| `POST /api/admin/payments/[orderId]/reconcile` | admin | Tarik status dari piti dan proses ulang. |
| `POST /api/admin/payments/[orderId]/grant` | admin | Grant manual dengan alasan wajib (tercatat `source='admin'`). |
| `POST /api/admin/payments/[orderId]/refund` | admin | Panggil refund piti (butuh key owner/admin), cabut grant saat `refund.succeeded`. |

Ubah juga: `GET /api/ai/assistant-quota` (saat ini mengembalikan `vip.trakteerUrl`) agar mengembalikan daftar produk piti; `src/app/api/account/route.ts` bila menampilkan info VIP.

Env baru (nama saja, **tidak ada nilai**; isi di `/etc/osnai/env`, placeholder kosong di `deploy/env.example`):
`PITI_ENABLED`, `PITI_MODE` (`test|live`), `PITI_API_KEY`, `PITI_WEBHOOK_SECRET`, `PITI_API_BASE` (default `https://pay.piti.id/v1`), `PITI_TEST_ALLOWED_EMAILS` (untuk uji di produksi). Pertahankan `VIP_PRICE_IDR`/`VIP_DURATION_DAYS` hanya sebagai fallback atau pindahkan ke katalog.

---

## 8. Keamanan webhook (urutan wajib)

1. `const raw = await req.text()` **sebelum** parse JSON (jangan `req.json()` lalu serialisasi ulang).
2. Baca `LayerbeatPay-Signature` → `t`, `v1`. Tolak `400` bila `|now − t| > 300 s`, field hilang, atau panjang tidak sama.
3. `HMAC-SHA256(PITI_WEBHOOK_SECRET, t + "." + raw)` hex → `crypto.timingSafeEqual`. Gagal → `400` dan log (tanpa body, tanpa secret). Catat `signature_ok=false` dengan rate limit agar tidak membanjiri DB.
4. Parse JSON. `INSERT INTO webhook_events … ON CONFLICT (id) DO NOTHING`. Jika baris sudah ada dan `status=processed` → balas `200` (dedupe).
5. Tolak/abaikan bila `event.mode !== PITI_MODE` (cegah event test mengaktifkan VIP di produksi). Secret test dan live berbeda sehingga seharusnya sudah gagal di langkah 3, ini lapisan kedua.
6. Hanya `payment.paid` (dan `refund.succeeded|failed`) yang bertindak. Tipe lain/baru: balas `200`, status `ignored`.
7. **Jangan percaya isi webhook.** Panggil `GET /v1/payments/{data.id}` dengan key kita; pastikan `status=paid`, `reference` = order id yang ada di DB, `amount` = `orders.amount_idr`, `mode` cocok, dan `id` ada di `piti_payments`. Gagal cocok → order `needs_review`, balas `200`, kirim alert ke admin.
8. Transaksi DB: `SELECT … FOR UPDATE` pada order → bila `fulfilled_at` sudah terisi → no-op → update order/payment → insert `entitlement_grants` (UNIQUE `(order_id, kind)`) → `grantVipMembership` → commit. Email dan efek samping lain **setelah** commit (fire-and-forget seperti kode Trakteer).
9. Balas `2xx` < 10 detik. Kegagalan sementara (DB down) → `500` supaya piti mencoba lagi; kegagalan permanen (order tidak dikenal) → `200` + `needs_review` agar tidak di-retry 9 kali.
10. Batasi rate limit longgar per IP (mis. 120/menit) **setelah** verifikasi tanda tangan, jangan sebelum (supaya retry sah tidak terblokir). `rateLimit` bawaan in-memory; cukup untuk satu proses.
11. Secret dan API key hanya di `/etc/osnai/env` (chmod 600). Jangan di repo (repo publik), jangan di chat, jangan di log. Rotasi: simpan URL webhook baru di dashboard memutar secret → ganti env → restart (jadwalkan saat sepi; event menunggu akan memakai secret baru).
12. Uji tanda tangan dengan fixture (§10) termasuk body yang disusun ulang (harus gagal).

---

## 9. Anak di bawah umur dan pembayar orang tua

- Pengguna adalah siswa SMA/SMK; `user.birthDate` ada tetapi opsional ⚠️. Jangan menarik data baru dari anak.
- **Pembayar = orang tua/wali.** Fitur "Kirim ke orang tua": tautan `checkout_url` (halaman hosted piti, tanpa login) disalin atau dibuka via `wa.me` dengan teks siap kirim. Orang tua membayar dari HP/e-wallet/mobile banking sendiri.
- Saat membuat order, **kotak persetujuan**: "Saya orang tua/wali, atau sudah mendapat izin orang tua/wali untuk pembayaran ini." Simpan `guardian_ack_at`.
- Kolom opsional "email orang tua/wali" → dikirim ke `customer.email` piti dan menerima struk. Jika kosong, pakai email akun siswa.
- **Minimalkan data ke piti:** hanya `reference`, `description` ("Simulasi OSN AI — VIP 30 hari"), `customer.name/email`, dan `metadata{project, order_id}`. Jangan kirim sekolah, kelas, kota, tanggal lahir.
- Halaman produk memuat syarat singkat: produk digital, tanpa refund kecuali gagal sistem/bayar ganda, masa berlaku, kontak bantuan.
- ⚠️ Kepatuhan pelindungan data anak (UU PDP) dan syarat layanan: **butuh pengecekan hukum singkat**, plan ini bukan nasihat hukum. Tambahkan halaman Syarat dan Privasi bila belum ada.

---

## 10. Rencana uji (mode test)

Prasyarat (dikerjakan Rizki/akun piti, bukan bagian plan ini): akun piti aktif dan email terkonfirmasi (test mode langsung bisa).

1. Dashboard piti → Developer → **buat app khusus "Simulasi OSN AI"** → key `lbp_test_…` (tampil sekali, simpan di env, bukan di chat) → URL webhook mode test → simpan secret `whsec_…`. Matikan metode **kartu** di pengaturan app. Isi **URL kembali** default.
2. **Unit test** (`node --test`, pola `src/lib/payments/trakteer-webhook.test.ts`): verifikasi tanda tangan (valid; t kedaluwarsa; v1 salah; body diubah; header kosong), parser event, pemetaan produk → durasi, perpanjangan VIP dari `vipExpiresAt` aktif.
3. **Integrasi di lokal** (PGlite): fungsi `fulfillOrder` idempoten (panggil 2× → 1 grant), order tidak dikenal → `needs_review`, nominal tidak cocok → `needs_review`.
4. **Uji di produksi dengan key test**, dibatasi: `PITI_MODE=test` dan produk hanya terlihat oleh akun `test`/admin atau email di `PITI_TEST_ALLOWED_EMAILS`. Skenario:

| Kasus | Cara | Hasil yang diharapkan |
|---|---|---|
| Bayar normal | buat order → `simulate` | `payment.paid` → VIP aktif, email terkirim |
| Webhook ganda | `redeliver` event yang sama | tetap 1 grant, balasan 200 |
| Kedaluwarsa | `expires_in=60`, tunggu | `payment.expired` → order `expired`, tombol "Buat tagihan baru" |
| Bayar terlambat | `simulate` pada payment `expired` | `paid_late=true` → **tetap diaktifkan** (uang sudah masuk), ditandai di admin |
| Tanda tangan salah | kirim POST palsu | 400, tidak ada perubahan DB |
| Event mode salah | event `mode=live` ke env test | diabaikan |
| Nominal tidak cocok | ubah nominal di DB uji | `needs_review`, VIP tidak aktif |
| Refund | refund payment test (QRIS) | `refund.succeeded` → grant dicabut, order `refunded` |
| Piti lambat/down | blok panggilan keluar sementara | order `created` tanpa payment → bisa dicoba ulang, tidak ada payment ganda |
| Reconcile | matikan webhook, bayar test | job rekonsiliasi menutup order dalam ≤15 menit |

5. Centang semua **"Uji integrasi"** di halaman Developer piti sebelum minta verifikasi bisnis.

---

## 11. Kasus gagal dan kebijakan

| Kasus | Penanganan |
|---|---|
| Payment kedaluwarsa | Order `expired`; user menekan "Buat tagihan baru" → `attempt+1`, `Idempotency-Key` baru. |
| Bayar setelah kedaluwarsa (`paid_late`) | Fulfil dan beri label; jangan tolak uang yang sudah masuk. |
| Dua payment untuk satu order (mis. tagihan lama dan baru sama-sama dibayar) | Grant hanya sekali (UNIQUE). Payment kedua → `needs_review` → refund manual. Di live piti sendiri menahan pembayaran ganda ke QR yang sama (`duplicate_payment`). |
| Nominal salah | Ditahan piti (`amount_mismatch`, tidak dibukukan). Kita tidak menerima webhook paid; admin melihatnya lewat reconcile. |
| Webhook hilang | Retry piti 9× (hingga ±24 jam) + job rekonsiliasi tiap 15 menit untuk order `pending` + endpoint order yang menarik status. |
| Webhook datang tidak berurutan | Selalu baca status akhir dari `GET /v1/payments/{id}`; jangan menurunkan status `paid` ke `expired`. |
| User tidak ditemukan/dihapus | Karena order dibuat dari sesi login, `user_id` selalu ada. FK `restrict` mencegah hilangnya catatan keuangan; kebijakan hapus akun harus menganonimkan, bukan menghapus order. |
| Refund | 💡 Kebijakan: **tidak ada refund** untuk produk digital yang sudah aktif, **kecuali** gagal sistem atau bayar ganda; keputusan admin dalam 7 hari. Refund piti diproses manual dan bisa butuh beberapa hari. Saat `refund.succeeded`: cabut grant (kurangi `vipExpiresAt` sebesar hari yang diberikan, minimal sekarang), tandai `reversed_at`. |
| Chargeback | Tidak relevan untuk QRIS/VA; satu alasan lagi kartu dimatikan. |
| Piti API error (`502 payment_unavailable`, `429`) | Tampilkan pesan ramah, order tetap `created`, coba lagi; hormati `Retry-After`. Jangan membuat order baru tiap klik. |
| Key piti bocor | Cabut di dashboard (berlaku seketika), buat key baru, ganti env, restart. |

---

## 12. Admin, rekonsiliasi, dan pencatatan pendapatan

- **Halaman admin baru** `src/app/(admin)/admin/payments/page.tsx` (menyusul pola `/admin/access` dan `admin-user-manager`): tabel order (status, produk, nominal, email, waktu, `paid_late`, `review_reason`), filter, ekspor CSV, tombol reconcile/grant/refund (dengan alasan wajib dan audit di `entitlement_grants`).
- **Rekonsiliasi harian** (`scripts/reconcile-piti.mjs` + `deploy/osnai-piti-reconcile.service/.timer`, mengikuti pola `osnai-news.*`): ambil `GET /v1/payments?paid_gte=…` per app, cocokkan dengan `orders`; laporkan selisih (payment paid tanpa order paid, order paid tanpa payment). Juga tiap 15 menit: tutup order `pending` yang statusnya sudah berubah di piti.
- **Laporan pendapatan terpisah:** (1) app piti khusus ⇒ `GET /v1/finance/revenue` per app; (2) kolom `orders.project='osn-ai'`; (3) ekspor bulanan CSV (nominal kotor, biaya piti dari `piti_payments.fee`, bersih, payout). Tujuan: dicatat terpisah dari proyek lain (Ichi Report) dan dari uang rumah tangga.
- **Penerima dana:** Rizki sebagai **perorangan** (a.n. Moh Rizki Suluh Adi pada verifikasi bisnis/rekening), **bukan Volantis** (jangan campur uang kantor dan pribadi). Nama legal hanya di bidang KYC/bank; tampilan memakai "Rizki Suluh Adi".
- Payout piti: Rp10.000 per pencairan ⇒ atur payout bulanan jika memungkinkan (jadwal H+1 default; opsi akhir bulan ada). Piti membukukan saldo per bisnis (semua app jadi satu payout), jadi pemisahan pendapatan harus dari laporan per-app/CSV kita, bukan dari rekening.
- Pajak: ⚠️ kemungkinan PPh final UMKM 0,5%; status 2026 belum diverifikasi, cek konsultan. Catat omzet OSN AI terpisah sejak awal.
- Alert admin (email Resend yang sudah ada): `needs_review`, signature gagal berulang, webhook error, rekonsiliasi selisih.

### 12.1 Merek: apakah OSN AI perlu merek/produk terpisah di piti?
- Akun piti sedang didaftarkan dengan merek **"Ichi Report"** (bisnis: Rizki Suluh Adi).
- ✅ Docs: nama bisnis, logo, dan warna di halaman bayar **berlaku untuk seluruh bisnis, semua app**. Jadi dalam satu akun, checkout OSN AI akan menampilkan "Ichi Report" juga.
- Yang **bisa** dipisah per app: API key, URL webhook, URL kembali default, dan laporan pendapatan per app.
- 💡 Rekomendasi: **satu akun/bisnis, dua app** ("Ichi Report" untuk MCP/Ichi, "Simulasi OSN AI" untuk app ini), nama produk jelas di `description` ("Simulasi OSN AI — VIP 30 hari"). Karena maskot app ini juga bernama **Ichi** (anjing), kemungkinan merek "Ichi" memang satu keluarga ⚠️ (konfirmasi). Jika Rizki mau nama checkout netral untuk siswa/orang tua (mis. "Simulasi OSN AI"), pilihan: ubah nama tampilan bisnis menjadi netral ("Rizki Suluh Adi") atau buka bisnis piti kedua (butuh email lain dan KYC lagi, jadi lebih berat; hanya jika benar-benar perlu).

---

## 13. Pertanyaan terbuka untuk Rizki

**Top 3**
1. **Trakteer: diganti penuh atau paralel?** Rekomendasi: paralel 30 hari (webhook Trakteer tetap hidup untuk pembayaran yang sedang berjalan, tombol utama pindah ke piti), lalu hapus tombol Trakteer. Berapa VIP aktif dan berapa orphan Trakteer sekarang? (Bantu menentukan urgensi.)
2. **Merek di halaman bayar piti:** "Ichi Report" (satu merek) atau nama netral/OSN AI? (§12.1)
3. **Isi dan harga paket:** setujui `vip_30` Rp50.000 + `vip_season_90` Rp99.000 untuk Fase 1? Untuk Fase 2: simulasi mana yang jadi "premium" (full-length? set baru? laporan mendalam?) dan apakah ada fitur gratis yang boleh dikunci?

**Lainnya**
4. Repo publik: dibiarkan publik atau dijadikan private sebelum ada kode pembayaran?
5. Cara skema produksi diterapkan (db:push atau SQL manual)? Backup DB otomatis ada atau belum?
6. Batas jadwal musim: kapan seleksi 2027 dimulai, supaya masa berlaku Paket Musim ("sampai ... 2027") bisa disesuaikan?
7. Apakah lisensi sekolah relevan (ada calon sekolah/guru pembina)? Jika tidak, tunda Fase 3.
8. Kebijakan refund 💡 §11 disetujui? Siapa yang menangani WA/email dukungan?
9. Syarat layanan + privasi (anak di bawah umur): sudah ada, atau perlu dibuat? Perlu cek hukum singkat?
10. Verifikasi bisnis piti (perorangan, rekening a.n. Moh Rizki Suluh Adi): dikerjakan Rizki sendiri; tidak ada submit KYC/bank tanpa persetujuannya.
11. Biaya AI per siswa (MiniMax) ⚠️ perlu diukur dulu untuk memastikan margin.

---

## 14. Fase rilis

| Fase | Isi | Gerbang keluar |
|---|---|---|
| **0 Prasyarat** | Akun piti aktif + email terkonfirmasi; keputusan top-3 di §13; baca `layerbeat.com/terms`; cek cara migrasi DB + backup. | Keputusan tertulis. |
| **1a Backend + test** | Tabel, katalog, klien piti, route order, webhook, `fulfillOrder`, unit test; uji di produksi dengan key test, produk hanya tampak untuk akun `test`/admin. | Semua skenario §10 lolos; checklist "Uji integrasi" piti hijau. |
| **1b UI + admin** | Ubah `/settings/upgrade` (paket, "Kirim ke orang tua", polling status, riwayat), halaman admin, email konfirmasi netral-provider, job rekonsiliasi. | Rizki mencoba alur lengkap sebagai siswa dan sebagai orang tua. |
| **1c Go-live** | Rizki mengirim verifikasi bisnis; setelah disetujui, buat key live; `PITI_MODE=live`; smoke test **1 pembayaran QRIS nyata terkecil** (produk tersembunyi Rp1.000, min QRIS) lalu refund/biarkan; tombol Trakteer disembunyikan setelah 30 hari paralel. | 3 pembayaran nyata berhasil tanpa campur tangan manual; tidak ada orphan. |
| **2 Tiket simulasi** | Fitur `mock_premium`, kredit simulasi, gerbang di `POST /api/mocks` (hanya saat membuat sesi baru, bukan resume). | Konversi/penggunaan terukur. |
| **3 Sekolah** | Invoice VA dari dashboard piti + seat di panel admin. | Ada minimal 1 sekolah yang mau. |

Deploy tiap fase hanya atas permintaan Rizki, setelah `tsc`, `lint`, `test`, dan entri `whats-new.ts`.

---

## 15. Brief siap tempel untuk Cursor

> Salin blok di bawah ke Cursor (agent) di repo `jrrqd/simulasi-osn-ai`. Kerjakan di branch `feat/piti-payments` dari `main`. **Jangan deploy, jangan menyentuh `/etc/osnai/env`, jangan commit secret apa pun (repo publik).**

```text
Tujuan
Tambahkan pembayaran piti.id (https://docs.piti.id/llms.txt) untuk paket VIP di Simulasi OSN AI,
menggantikan alur Trakteer secara bertahap. Hanya QRIS dan VA (kartu dimatikan di dashboard piti).

Baca dulu
- AGENTS.md (peringatan: Next.js 16 berbeda; baca node_modules/next/dist/docs/ sebelum menulis route handler).
- src/db/schema.ts (tabel user, trakteer_payments, access_policies).
- src/app/api/payments/trakteer/route.ts dan src/lib/payments/trakteer-webhook.ts (pola webhook + tes).
- src/lib/user/set-user-type.ts (grantVipMembership, expireVipIfNeeded).
- src/lib/access/catalog.ts dan matrix.ts, src/lib/api.ts (requireApiUser, requireApiAdmin, rateLimit).
- src/components/settings-upgrade-client.tsx, src/app/(app)/settings/upgrade/page.tsx,
  src/app/api/ai/assistant-quota/route.ts, src/lib/email/send.ts, deploy/env.example, deploy/nginx-osnai.conf.

Aturan produk (usulan; ikuti, jangan ubah harga tanpa tanya)
- Katalog di kode (src/lib/payments/catalog.ts): vip_30 = Rp50.000/30 hari; vip_season_90 = Rp99.000/90 hari.
- Nominal selalu dari katalog server, tidak dari klien.
- Perpanjangan memakai grantVipMembership(userId, days) (menambah dari vipExpiresAt aktif).

Skema (src/db/schema.ts; buat migrasi dengan drizzle-kit generate, tinjau SQL, jangan db:push ke produksi)
- orders(id nanoid PK <=64, user_id FK restrict, product_code, product_snapshot jsonb, amount_idr,
  status created|pending|paid|expired|failed|refunded|needs_review|cancelled, payer_name/email/phone,
  guardian_ack_at, project default 'osn-ai', paid_at, paid_late, fulfilled_at, created_at, updated_at)
- piti_payments(id = pay_xxx PK, order_id FK, attempt, idempotency_key UNIQUE, mode, method, status,
  amount, fee, net, checkout_url, expires_at, paid_at, paid_late, review_reason, raw jsonb; UNIQUE(order_id, attempt))
- entitlement_grants(id, user_id, order_id, kind vip_days|mock_credits|seat, amount, starts_at, ends_at,
  source piti|trakteer|admin, reversed_at, reversal_reason; UNIQUE(order_id, kind))
- webhook_events(id = evt_xxx PK, type, mode, payment_id, signature_ok, received_at, processed_at, status, error, raw jsonb)

File baru
- src/lib/payments/catalog.ts
- src/lib/payments/piti/client.ts      (fetch ke PITI_API_BASE, Bearer PITI_API_KEY, Idempotency-Key, timeout 8 dtk,
                                        createPayment, getPayment, createRefund; server-only; jangan log key/secret)
- src/lib/payments/piti/signature.ts   (+ signature.test.ts)  verify(header, rawBody, secret, now): t+"."+raw, HMAC-SHA256 hex,
                                        toleransi 300 dtk, timingSafeEqual
- src/lib/payments/piti/fulfill.ts     (+ fulfill.test.ts)  fulfillPaidPayment(pitiPayment): transaksi, SELECT FOR UPDATE order,
                                        cek reference/amount/mode, insert grant (idempoten), grantVipMembership; mismatch -> needs_review
- src/lib/payments/orders.ts           createOrder (reuse order pending yang belum kedaluwarsa), markExpired, listForUser
- src/app/api/payments/products/route.ts           GET
- src/app/api/payments/orders/route.ts             GET (riwayat), POST (buat order + payment piti, method "any",
                                                    expires_in 259200, reference = orderId, description "Simulasi OSN AI — <produk>",
                                                    customer {name,email}, metadata {project, order_id},
                                                    return_url = NEXT_PUBLIC_APP_URL + /settings/upgrade?order=<id> hanya di produksi)
- src/app/api/payments/orders/[id]/route.ts        GET status (pemilik saja; jika pending >30 dtk, rekonsiliasi on-demand)
- src/app/api/payments/piti/route.ts               POST webhook (runtime nodejs; req.text() dulu; urutan verifikasi di bawah)
- src/app/api/admin/payments/route.ts + [orderId]/{reconcile,grant,refund}/route.ts   (requireApiAdmin)
- src/app/(admin)/admin/payments/page.tsx          tabel order + filter + ekspor CSV
- scripts/reconcile-piti.mjs + deploy/osnai-piti-reconcile.service + .timer  (tiap 15 menit; pola osnai-news.*)

Urutan webhook (src/app/api/payments/piti/route.ts)
1) raw = await req.text()  2) verifikasi LayerbeatPay-Signature (400 jika gagal)  3) insert webhook_events ON CONFLICT DO NOTHING,
dedupe  4) tolak jika event.mode != PITI_MODE  5) hanya payment.paid / refund.succeeded|failed bertindak; tipe lain 200 "ignored"
6) GET /v1/payments/{id} dan cocokkan status=paid, reference, amount, mode  7) fulfill dalam satu transaksi  8) balas 2xx < 10 dtk
(500 untuk error sementara, 200 + needs_review untuk error permanen). Jangan pernah mengaktifkan VIP dari return_url.

File yang diubah
- src/components/settings-upgrade-client.tsx: tampilkan paket dari /api/payments/products; tombol "Bayar sekarang" (redirect ke
  checkout_url); tombol "Kirim ke orang tua" (salin tautan + wa.me dengan teks siap kirim); kotak persetujuan wali;
  bila ?order=<id> ada: polling GET /api/payments/orders/<id> tiap 3 dtk maks 60 dtk lalu pesan "pembayaran sedang diproses";
  riwayat pembayaran; hapus teks "Trakteer" setelah masa paralel (sementara sembunyikan lewat flag PITI_ENABLED).
- src/app/(app)/settings/upgrade/page.tsx: teks deskripsi netral-provider.
- src/app/api/ai/assistant-quota/route.ts: ganti/lengkapi vip.trakteerUrl dengan info produk.
- src/lib/email/send.ts: generalisasi sendVipConfirmationEmail (hilangkan kata "Trakteer"), tambah struk (produk, nominal, masa berlaku).
- src/lib/user/set-user-type.ts: tambah revokeVipDays(userId, days) untuk refund.
- deploy/env.example: tambah PITI_ENABLED, PITI_MODE, PITI_API_KEY, PITI_WEBHOOK_SECRET, PITI_API_BASE, PITI_TEST_ALLOWED_EMAILS (nilai kosong).
- scripts/deploy.sh: pasang timer reconcile (mirip blok osnai-news).
- src/lib/whats-new.ts: entri baru di paling atas (WIB) sebelum deploy.
- AGENTS.md: catat modul pembayaran dan aturan "jangan commit secret".
- (Hanya jika memakai embed.js) tambah https://pay.piti.id ke script-src dan frame-src di next.config.ts DAN 2 blok CSP di
  deploy/nginx-osnai.conf. Rekomendasi MVP: redirect penuh, tanpa perubahan CSP.

Keamanan
- Tidak ada secret di repo (publik) dan tidak ada nilai env di log.
- Semua panggilan piti dari server saja.
- Webhook tanpa session; endpoint admin dengan requireApiAdmin; order hanya terbaca oleh pemiliknya.
- Kirim ke piti hanya: reference, description, customer name/email, metadata{project, order_id}. Tanpa data sekolah/kelas/kota/tanggal lahir.

Tes (node --test)
- signature: valid, t kedaluwarsa, v1 salah, body diubah, header hilang.
- fulfill: dipanggil 2x = 1 grant; order tidak dikenal; nominal tidak cocok -> needs_review; paid_late tetap diaktifkan;
  perpanjangan dari vipExpiresAt aktif.
- parser event: tipe tak dikenal diabaikan.
Verifikasi sebelum selesai: npx tsc --noEmit && npm run lint && npm test

Di luar scope sekarang
- tiket simulasi premium (fitur mock_premium), lisensi sekolah, langganan berulang piti, kartu kredit.
```

---

## 16. Yang belum diverifikasi (ringkas)
- Pemetaan nama "vpsradr" ke host yang dipakai `AGENTS.md` / `deploy.sh` / unit `osnai` sudah dipakai saat deploy; konfirmasi alias SSH di mesin operator (jangan hardcode alamat di dokumen atau chat).
- Apakah ada gerbang akses simulasi di level halaman `(app)/mock/...` (route `POST /api/mocks` tidak punya).
- Cara skema produksi diterapkan (migrasi vs `db:push`), keberadaan backup DB.
- Kebijakan QRIS 0,70% di atas Rp100.000 (apakah atas seluruh nominal atau selisih), tarif VA dan payout: cek ulang lewat `GET /v1/methods?amount=` dan halaman tarif sebelum harga final.
- Isi `https://layerbeat.com/terms`.
- Jadwal seleksi OSN/EKKA 2027.
- Jumlah VIP/pembayaran Trakteer yang ada; biaya AI per siswa.
- Kode UI/komponen lain yang menyebut Trakteer di luar yang tercantum (pencarian kode GitHub tidak bisa dipakai; daftar diambil dari pencarian `grep` read-only di `/opt/osnai-build` pada VPS): `feature-gate.tsx`, `assistant-quota-ui.tsx`, `settings-account-summary.tsx`, `admin-user-manager.tsx`, `admin-access-editor.tsx`, `api/account/route.ts`, `api/admin/users/route.ts`, `lib/admin/page-context.ts`. Cek semuanya saat refactor "Trakteer" → provider-neutral.

---

## 17. Hasil implementasi dan handoff (6 Des 2026)

Bagian ini merangkum apa yang sudah dibangun, cara uji, cara deploy, dan item yang masih menunggu keputusan Rizki — cukup rinci untuk dilanjutkan di Cursor.

### Hasil uji (ringkas)

- **PR #4** (`dd89a15`) menggabungkan integrasi piti Fase 1, termasuk perbaikan zona waktu `12e43bd`. **PR #5** (`63d3a10`) menggabungkan `scripts/deploy.sh` yang aman (default hanya osnai; nginx opt-in).
- **E2E lokal (mode test, 5 Des 2026 ~11:47–11:55 WIB):** tiga order (`vip_30`, `vip_season_90`, `vip_30` lagi). Pembuatan order, `simulate`, webhook bertanda tangan, idempotensi replay, dan penolakan body palsu semuanya lolos. Bug pembacaan timestamptz ditemukan lalu diperbaiki sebelum merge.
- **Deploy + uji produksi (mode test, 5 Des 2026 ~14:29 WIB):** satu order `vip_30` lunas; webhook sampai **langsung** ke `https://radr.nxtdev.xyz/simosnai/api/payments/piti` (bukan replay); VIP tepat 30 hari, tanpa geseran zona waktu; `/simosnai` 200; webhook piti tanpa tanda tangan → 400; webhook Trakteer tanpa token tetap 401. `PITI_MODE` tetap `test`. Tidak ada key live, KYC, atau payout.
- Backup pre-deploy dan skrip rollback ada di VPS (nginx tidak ikut diubah). Entri "Yang baru" untuk checkout piti ikut PR ini.

### 17.1 Status fase

| Fase | Isi (dari §14) | Status 6 Des 2026 |
|---|---|---|
| **0 Prasyarat** | Akun piti, keputusan awal, backup | ✅ Cukup untuk mode uji. Beberapa pertanyaan §13 masih terbuka dan tidak menahan mode uji. |
| **1a Backend + test** | Tabel, katalog, klien, order, webhook, fulfil, unit test; uji produksi key test | ✅ Di `main` lewat PR #4 (`dd89a15`; perbaikan zona waktu `12e43bd`). |
| **1b UI + admin** | Upgrade, "Kirim ke orang tua", polling, riwayat, admin, email, rekonsiliasi | ✅ Bersama PR #4: halaman upgrade, tautan/WhatsApp, polling, riwayat, `/admin/payments` (daftar, reconcile, grant, refund), timer 15 menit. Email konfirmasi memakai Resend (belum diuji e2e di lokal). |
| **1c Go-live** | Verifikasi bisnis, key live, `PITI_MODE=live`, 1 QRIS nyata, masa paralel Trakteer | ❌ Belum. Produksi tetap mode uji. Live / KYC / payout **hanya setelah yes eksplisit Rizki.** |
| **2 Tiket simulasi** | `mock_premium`, kredit, gerbang `POST /api/mocks` | ❌ Belum. Butuh keputusan §13 no. 3. |
| **3 Sekolah** | Invoice VA + seat admin | ❌ Belum. Tunda sampai ada calon sekolah (§13 no. 7). |

Entri "Yang baru" (`src/lib/whats-new.ts`, id `2026-12-05-piti-vip-checkout`) sudah ter-deploy 5 Des dan disertakan dalam PR ini; sebelumnya hanya ada di pohon lokal.

### 17.2 Arsitektur yang sudah jalan

```
/settings/upgrade (siswa login; mode test: akun test atau email allowlist)
  → centang persetujuan wali
  → POST /api/payments/orders { productCode, guardianAcknowledged, payerEmail? }
      nominal dari katalog server; buat orders; POST /v1/payments
      (method any, reference = order id, expires_in 259200)
      admin tidak boleh membuat order (403) — uji pakai akun siswa
  → [Bayar sekarang] → checkout_url di pay.piti.id
    [Kirim ke orang tua] → salin tautan / wa.me
  → webhook payment.paid → POST /simosnai/api/payments/piti
  → kembali ke /settings/upgrade?order=<id>
      polling GET /api/payments/orders/<id> (status "paid" hanya dari DB)
```

**Webhook** — `src/app/api/payments/piti/route.ts` (HMAC, bukan session):

1. `req.text()` dulu. Tanpa `PITI_WEBHOOK_SECRET` → 503.
2. `src/lib/payments/piti/signature.ts`: header `LayerbeatPay-Signature`, HMAC-SHA256(`t` + raw), toleransi 300 dtk, `timingSafeEqual`. Gagal → 400 `Invalid signature`.
3. Dedupe `webhook_events` (PK = id event). Sudah `processed` → 200.
4. Abaikan jika `event.mode !== PITI_MODE`. Hanya `payment.paid` dan `refund.succeeded|failed` yang bertindak; tipe lain 200 `ignored`.
5. Jangan percaya isi webhook: `GET /v1/payments/{id}` lewat `src/lib/payments/piti/client.ts`, cocokkan status, reference, nominal, mode.
6. `src/lib/payments/piti/fulfill.ts`: transaksi, `SELECT … FOR UPDATE`, insert `entitlement_grants` (UNIQUE `(order_id, kind)`), `grantVipMembership` **di dalam transaksi**. Replay → 200 duplicate, grant tetap satu.

Klien piti hanya di server (`Bearer PITI_API_KEY`, `Idempotency-Key`, timeout 8 dtk). Jangan log key atau secret.

**Rekonsiliasi** — `scripts/reconcile-piti.mjs` + `deploy/osnai-piti-reconcile.service` / `.timer` (`OnUnitActiveSec=15min`). Menutup order `pending` yang sudah berubah di piti. Admin: `POST /api/admin/payments/[orderId]/reconcile`. Polling di sisi user **tidak** mengaktifkan VIP; grant hanya dari webhook atau reconcile/grant admin.

**Migrasi** — `drizzle/0010_piti_payments.sql`: `orders`, `piti_payments`, `entitlement_grants`, `webhook_events`, `refunds`. `trakteer_payments` tidak diubah. Di produksi tabel baru juga dibuat idempoten pada request pertama (folder `drizzle/` sebelumnya tertinggal dari `schema.ts`). Backup DB sebelum perubahan skema berikutnya.

**Masa berlaku VIP** — `src/db/schema.ts` memakai `timestamp(name, { withTimezone: true })` (`12e43bd`). Tanpa ini, sesi Postgres non-UTC menggeser `vipExpiresAt` dan perpanjangan menumpuk offset. `grantVipMembership(userId, days)` di `src/lib/user/set-user-type.ts` menambah dari expiry aktif; `revokeVipDays` untuk refund. Koneksi app memakai UTC. Uji produksi 5 Des: `paid_at` dan `vip_expires_at` pas 30 hari, tanpa geseran +7j/+8j.

**Trakteer** — tombol beli di `/settings/upgrade` sudah dilepas; salinan halaman menyebut piti (QRIS/VA). `POST /api/payments/trakteer` **tetap hidup** (401 tanpa token) agar grant lama tidak putus. VIP Trakteer yang masih aktif berlaku sampai kedaluwarsa. Satu VIP historis (sumber Trakteer, sudah kedaluwarsa) dicek read-only: tepat +30 hari, tanpa geseran zona waktu.

File penting: `src/lib/payments/catalog.ts` (`vip_30` Rp50.000/30 hari, `vip_season_90` Rp99.000/90 hari); `orders.ts`; `piti/{client,config,signature,fulfill,events}.ts`; `src/app/api/payments/{products,orders,orders/[id],piti}/route.ts`; `src/app/api/admin/payments/...`; `src/app/(admin)/admin/payments/page.tsx`; `src/components/settings-upgrade-client.tsx`; tes `catalog.test.ts`, `piti/signature.test.ts`, `piti/fulfill.test.ts`, `piti/events.test.ts`.

### 17.3 Variabel lingkungan (nama saja, tanpa nilai)

Isi di env produksi (bukan di repo) dan untuk dev di `.env.local` (gitignored, mode 600). Placeholder kosong: `deploy/env.example`. **Jangan commit nilai, jangan tempel key di chat atau PR.**

| Nama | Fungsi |
|---|---|
| `PITI_ENABLED` | `"true"` untuk menyalakan checkout. |
| `PITI_MODE` | `test` (sekarang) atau `live`. Event mode yang tidak cocok diabaikan. |
| `PITI_API_KEY` | Key server (`lbp_test_…` / `lbp_live_…`). Kosong = belum dikonfigurasi. |
| `PITI_WEBHOOK_SECRET` | Secret HMAC (`whsec_…`). Kosong = webhook 503. |
| `PITI_API_BASE` | Default `https://pay.piti.id/v1`. |
| `PITI_TEST_ALLOWED_EMAILS` | Email (koma) yang boleh checkout saat mode test, selain `userType=test`. Admin melihat produk tetapi tidak boleh `POST` order (403). |
| `VIP_PRICE_IDR` / `VIP_DURATION_DAYS` | Fallback lama (50.000 / 30); harga yang dipakai dari katalog piti. |
| `TRAKTEER_WEBHOOK_TOKEN` | Webhook warisan; tetap ada. |
| `NEXT_PUBLIC_APP_URL` | `return_url` hanya diisi jika produksi dan URL-nya `https`. |

Rotasi: URL webhook baru di dashboard piti **memutar secret** → ganti env → restart app.

### 17.4 Tes dan e2e lokal (mode test piti)

```
npm test
npx tsc --noEmit
npm run lint
```

`npm test` = `src/**/*.test.ts` (`node --test` + tsx): tanda tangan, fulfil (idempoten, nominal tidak cocok → `needs_review`, `paid_late` tetap diaktifkan, perpanjangan VIP), parser event.

E2E lokal, **hanya mode test** (tanpa key live):

1. App test di dashboard piti: simpan key dan webhook secret **hanya** ke `.env.local`. Set `PITI_ENABLED=true`, `PITI_MODE=test`, `PITI_API_BASE=https://pay.piti.id/v1`, dan email siswa uji di `PITI_TEST_ALLOWED_EMAILS` (atau akun `userType=test`). Jangan `POST` order sebagai admin.
2. Dev memakai PGlite (lihat `.env.example` / `USE_PGLITE`). Jangan `db:push` ke produksi.
3. `npm run dev`, atau `npm run build` lalu `npx next start` (lokal biasanya tanpa `NEXT_PUBLIC_BASE_PATH`; produksi memakai `/simosnai`).
4. Login siswa uji → `POST /api/payments/orders` (`productCode` `vip_30` atau `vip_season_90`, `guardianAcknowledged: true`) → `checkoutUrl`.
5. Lunasi dengan `POST /v1/payments/{id}/simulate` (atau tombol di halaman piti) — itu mengirim webhook sungguhan.
6. Cek: order `paid`, `userType=vip`, expiry tepat +30/+90 hari (menumpuk jika sudah VIP), replay tidak menambah hari, body diubah → 400.
7. Jika tidak ada URL publik untuk webhook: uji tanda tangan secara lokal, lalu setelah `simulate` panggil `POST /api/admin/payments/<orderId>/reconcile` sebagai admin. Itu membuktikan fulfil, **bukan** pengiriman piti → app. Pengiriman sungguhan sudah lolos di produksi (lihat Hasil uji).

Belum diuji e2e: `paid_late`, event `mode=live` ke env test, nominal tidak cocok, refund, email konfirmasi, dan halaman QRIS/VA secara manual.

### 17.5 Deploy (`scripts/deploy.sh`) — jangan ganggu situs lain

Setelah PR #5 (`63d3a10`) default-nya **hanya osnai**:

1. Cek entri baru di `src/lib/whats-new.ts` (`scripts/check-whats-new.sh`; darurat: `SKIP_WHATS_NEW_CHECK=1`).
2. rsync ke pohon build VPS, `npm ci` + `NEXT_PUBLIC_BASE_PATH=/simosnai npm run build` (env dari file produksi, **nilai tidak dicetak**).
3. Promote standalone ke pohon app osnai (`figures` tidak dihapus).
4. Pasang unit berita + `osnai-piti-reconcile.timer`, restart `osnai.service`.
5. Health check HTTP 2xx/3xx ke `/simosnai`, `/ichireport`, dan `/stetoradr`.

**Default tidak menyentuh nginx** dan tidak menimpa halaman root domain. File nginx di VPS memuat include situs tetangga yang tidak ada di salinan repo; menimpanya akan mematikan ichireport, stetoradr, dan situs lain. Syarat Rizki: **ichireport, stetoradr, dan simosnai tidak boleh terganggu** saat deploy.

Opt-in, hanya jika diminta:

- `DEPLOY_NGINX=1` atau `--nginx`: backup nginx yang hidup, `scripts/deploy-nginx-include-guard.sh`, `nginx -t`, reload (bukan restart). Jika `nginx -t` gagal, file lama dikembalikan.
- `DEPLOY_ROOT_PAGE=1` atau `--root-page`.
- `DRY_RUN=1`: cetak langkah tanpa SSH/rsync.
- `REMOTE=…` — set alias/host SSH secara eksplisit. Default di skrip di-hardcode dan bisa gagal jika alias operator berbeda (perbaikan opsional, §17.7).

Deploy hanya atas permintaan Rizki, setelah `tsc` / `lint` / `test` dan entri "Yang baru".

### 17.6 Rollback (umum)

Sebelum deploy piti 5 Des diambil backup: dump basis data, pohon app, file env, dan unit systemd. Skrip rollback di VPS mengembalikan env, pohon app, dan database, mematikan timer rekonsiliasi piti, lalu merestart `osnai`. **Nginx tidak diubah** (deploy piti juga tidak menimpa nginx). Setelah PR #5 ada jalur rollback serupa untuk perubahan skrip deploy.

Jangan rollback kecuali diminta Rizki, di jendela yang disetujui, dengan konfirmasi yang disyaratkan skrip. Path internal backup tidak dicantumkan di repo publik; ada di catatan operator VPS.

### 17.7 Item terbuka / langkah berikutnya

Perlu **yes eksplisit Rizki** (bukan bagian PR dokumen ini):

- `PITI_MODE=live`, key live, verifikasi bisnis (KYC), dan payout.
- Smoke test 1 pembayaran QRIS nyata (mis. produk tersembunyi nominal minimum) lalu refund/biarkan (§14 fase 1c).
- Push/tag `deploy/production` agar tag GitHub = yang di-deploy, jika belum.
- Deploy kode baru ke VPS.

Boleh dikerjakan nanti lewat PR terpisah, tetap tanpa deploy sebelum diminta:

- Perbaiki default `REMOTE` di `scripts/deploy.sh` agar sesuai alias SSH operator (jangan menaruh alamat mentah di dokumen).
- Saat keluar dari mode uji: tinjau `PITI_TEST_ALLOWED_EMAILS` dan akun VIP uji.
- Lengkapi celah uji di §17.4.
- Fase 2–3 setelah keputusan §13.
- Pertanyaan terbuka §13 (merek checkout, repo publik vs private, syarat/privasi, refund, sekolah, biaya AI per siswa).

Repo ini **publik**. Tidak pernah commit secret atau `.env`.

### 17.8 Brief Cursor — lanjutan (siap tempel)

Salin blok di bawah ke Cursor di repo `jrrqd/simulasi-osn-ai`. Kerjakan di feature branch dari `main`. **Jangan merge, jangan deploy, jangan ganti `PITI_MODE` ke `live`, jangan menyentuh key live / KYC / payout, jangan commit secret, jangan menimpa nginx** kecuali Rizki meminta secara eksplisit. ichireport, stetoradr, dan simosnai tidak boleh terganggu.

```text
Konteks
Baca docs/piti-plan.md (khususnya §17) dan AGENTS.md. Fase 1 pembayaran piti sudah di main
(PR #4, merge dd89a15; perbaikan timestamptz 12e43bd) dan sudah di-deploy ke produksi dalam
PITI_MODE=test. Deploy aman (nginx tidak disentuh secara default, health check /simosnai
/ichireport /stetoradr) sudah di main lewat PR #5 (63d3a10). Checkout VIP 30 hari (Rp50.000)
dan Paket Musim 90 hari (Rp99.000) memakai hosted checkout piti (QRIS/VA). Webhook HMAC ada
di src/app/api/payments/piti/route.ts. Rekonsiliasi: scripts/reconcile-piti.mjs + timer 15 menit.
Migrasi: drizzle/0010_piti_payments.sql. Route Trakteer tetap hidup untuk grant warisan;
tombol beli Trakteer sudah dilepas. VIP Trakteer yang masih aktif berlaku sampai kedaluwarsa.

Aturan
- Repo publik: jangan commit PITI_API_KEY, PITI_WEBHOOK_SECRET, atau file .env.
- Jangan deploy, restart produksi, ubah env produksi, atau pasang key live tanpa permintaan
  tertulis dari pemilik repo.
- Jangan jalankan scripts/deploy.sh dengan DEPLOY_NGINX=1 / --nginx kecuali diminta; default
  sudah osnai-only dan harus tetap seperti itu.
- Jangan merusak ichireport, stetoradr, atau simosnai.
- Nominal selalu dari src/lib/payments/catalog.ts, tidak dari klien.
- Admin tidak boleh membuat order checkout (403); uji order memakai akun siswa test/allowlist.

Kalau diminta kode lanjutan, pecah jadi PR kecil dari main, plus tes, tsc, lint, dan entri
baru di puncak src/lib/whats-new.ts sebelum deploy. Jangan mengerjakan fase 1c (live / KYC /
payout) atau fase 2–3 kecuali brief itu yang diminta.
```
