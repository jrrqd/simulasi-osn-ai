export type WhatsNewItem = {
  id: string;
  /** ISO 8601 — displayed in WIB on the landing page. */
  at: string;
  title: string;
  story: string;
  tag?: string;
  href?: string;
};

/**
 * Curated release notes for the landing page — newest first.
 *
 * **Required on every deploy** that ships other code changes.
 * `scripts/deploy.sh` runs `scripts/check-whats-new.sh` and blocks if this
 * file was not updated since the last `deploy/production` tag.
 *
 * Add a new object at the top with today's WIB timestamp before deploying.
 */
export const WHATS_NEW: WhatsNewItem[] = [
  {
    id: "2026-12-05-piti-vip-checkout",
    at: "2026-12-05T14:00:00+07:00",
    tag: "VIP",
    title: "Upgrade VIP lewat piti (QRIS & VA)",
    story:
      "Paket VIP 30 hari (Rp50.000) dan Paket Musim 90 hari (Rp99.000) sekarang dibayar di checkout piti dengan QRIS atau virtual account. Tombol beli via Trakteer di halaman upgrade sudah dilepas; keanggotaan VIP Trakteer yang masih aktif tetap berlaku sampai masa berlakunya habis.",
    href: "/settings/upgrade",
  },
  {
    id: "2026-10-18-platform-perf-ux-security",
    at: "2026-10-18T17:20:00+07:00",
    tag: "Platform",
    title: "Performa, UX belajar, keamanan & berita",
    story:
      "Bank soal punya cari + filter status; simulasi menambah flag ragu-ragu, status tersimpan, dan shortcut Alt←/→; Belajar punya Lanjut Belajar serta navigasi modul. Backend lebih cepat (cache sesi, batch soal, indeks DB), Performa SSR tanpa waterfall, skeleton navigasi, kunci jawaban & SVG dikunci lebih ketat, plus berita TOKI lebih relevan, kartu aktivitas admin, dan perbaikan indeksasi Google (canonical/sitemap/robots).",
    href: "/practice",
  },
  {
    id: "berita-ekka-relevance-filter",
    at: "2026-09-27T20:50:00+07:00",
    tag: "Berita",
    title: "Berita EKKA lebih relevan",
    story:
      "Cuplikan berita yang kebawa keyword “ekka” tapi tidak terkait Eksebisi Kompetisi Kecerdasan Artifisial (misalnya berita daerah/film) disaring dan dihapus dari hub /berita.",
    href: "/berita",
  },
  {
    id: "teach-me-study-page",
    at: "2026-09-27T20:35:00+07:00",
    tag: "Belajar",
    title: "Teach me di menu Belajar",
    story:
      "Halaman Teach me baru: pilih track/topik, isi misi belajar, lalu sesi mengajar privat (satu unit per giliran + cek pemahaman) dengan memori belajar lintas sesi — skill /teach yang sama dipakai asisten FAB.",
    href: "/study/teach",
  },
  {
    id: "teach-hybrid-fab-assistants",
    at: "2026-09-27T20:25:00+07:00",
    tag: "Belajar",
    title: "Asisten Belajar & Latihan lebih pedagogis",
    story:
      "Floating asisten di Belajar dan Latihan memakai pola mengajar ZPD (langkah singkat, cek pemahaman, sitasi modul) dan menyimpan catatan belajar ringan supaya percakapan berikutnya melanjutkan dari yang sudah paham.",
    href: "/study",
  },
  {
    id: "trakteer-webhook-auto-vip-harden",
    at: "2026-09-26T13:55:00+07:00",
    tag: "Akun",
    title: "VIP Trakteer otomatis lebih andal",
    story:
      "Webhook Trakteer sekarang mengenali format tip resmi (transaction_id, type tip, harga Rp …) dan mengaktifkan VIP 30 hari otomatis bila nominal ≥ Rp 50.000 serta email akun ada di pesan dukungan.",
    href: "/settings/upgrade",
  },
  {
    id: "settings-account-upgrade-ui",
    at: "2026-09-26T13:40:00+07:00",
    tag: "Akun",
    title: "Jenis akun di Pengaturan + Upgrade VIP",
    story:
      "Pengaturan menampilkan jenis akun dan akses fasilitas. Halaman Upgrade diselaraskan dengan desain app — bayar Rp 50.000 untuk VIP 30 hari via Trakteer. Juga ekspor/hapus data akun, dan penguncian kunci jawaban soal yang masih dipakai simulasi aktif.",
    href: "/settings",
  },
  {
    id: "vip-trakteer-assistant-quota",
    at: "2026-09-26T12:10:00+07:00",
    tag: "Akun",
    title: "Kuota asisten AI + VIP Trakteer",
    story:
      "Akun gratis mendapat 5 chat asisten AI per hari (reset 00:00 WIB). Upgrade VIP Rp 50.000 / 30 hari via Trakteer di Pengaturan → Upgrade — pembayaran otomatis aktifkan VIP. Juga ada lupa/reset password lewat email.",
    href: "/settings/upgrade",
  },
  {
    id: "final-ekka-2026-day-presets",
    at: "2026-08-30T18:20:00+07:00",
    tag: "Simulasi",
    title: "Final EKKA: Hari 1 & Hari 2",
    story:
      "Generate simulasi sekarang punya preset Final EKKA 2026 — Hari 1 Problem Solving AI dan Hari 2 Programming (coding + notebook), masing-masing 5 jam. Komposisi sementara menunggu juknis technical meeting.",
    href: "/mock/generate",
  },
  {
    id: "ui-performa-pengaturan-subpages",
    at: "2026-08-19T12:15:00+07:00",
    tag: "Navigasi",
    title: "Tab Riwayat, Pet, dan BYOK",
    story:
      "Performa punya tab Ringkasan dan Riwayat. Pengaturan dipecah jadi Umum, Pet, dan BYOK supaya masing-masing punya halaman sendiri.",
    href: "/settings",
  },
  {
    id: "ui-section-bar-performa-pengaturan",
    at: "2026-08-19T12:00:00+07:00",
    tag: "Navigasi",
    title: "Bar hijau di Performa & Pengaturan",
    story:
      "Bar bagian hijau sekarang juga muncul di Performa dan Pengaturan, dengan bayangan di bawahnya — sama seperti Belajar, Latihan, dan Simulasi.",
    href: "/performance",
  },
  {
    id: "security-hardening-audit-p0",
    at: "2026-08-19T11:25:00+07:00",
    tag: "Keamanan",
    title: "Hardening keamanan menyeluruh",
    story:
      "Perbaikan hasil audit keamanan: provisioning admin kini hanya lewat bootstrap/promosi admin, URL provider AI dibatasi allowlist domain terpercaya, cookie sesi Secure di HTTPS, bootstrap database production diperbaiki, dan upgrade Next.js 16.3.1.",
  },
  {
    id: "study-knowledge-hub-tab",
    at: "2026-08-19T11:20:00+07:00",
    tag: "Belajar",
    title: "Knowledge Hub di menu Belajar",
    story:
      "Tab baru Knowledge Hub di bagian Belajar berisi kumpulan sumber belajar IOAI/OSN AI, di samping Tutorial.",
    href: "/study/resources",
  },
  {
    id: "ui-bank-soal-label-generate-order",
    at: "2026-08-17T17:43:00+07:00",
    tag: "Navigasi",
    title: "Bank Soal di Simulasi, Generate di kanan",
    story:
      "Tab Simulasi sekarang berjudul Bank Soal. Di Latihan, Generate pindah ke kanan Arsip IOAI.",
    href: "/mock",
  },
  {
    id: "ui-latihan-ioai-panel-hydration",
    at: "2026-08-17T13:37:00+07:00",
    tag: "Latihan",
    title: "Panel latihan IOAI & perbaikan hydration nav",
    story:
      "Halaman detail latihan Kaggle-style IOAI kini dibungkus panel seperti Simulasi. Perbaikan hydration pada menu atas dan tab Latihan/Simulasi.",
    href: "/practice/ioai",
  },
  {
    id: "ui-section-subnav-outline",
    at: "2026-08-17T13:02:00+07:00",
    tag: "Navigasi",
    title: "Tab aktif Latihan/Simulasi pakai outline",
    story:
      "Tab aktif di bar Latihan/Simulasi sekarang hanya ditandai outline putih — tidak lagi menukar teks ke gelap. Lebih konsisten dengan bar Admin.",
    href: "/practice",
  },
  {
    id: "ui-consistency-nav-headers",
    at: "2026-08-17T12:49:00+07:00",
    tag: "Navigasi",
    title: "Navigasi & halaman lebih selaras",
    story:
      "Tab Latihan/Simulasi kini setara dengan bar Admin (full-width di bawah header). Menu atas, tab sekunder, dan chip filter menandai halaman aktif. Judul halaman seragam; Generate Simulasi memisahkan susun curated vs generate AI.",
    href: "/practice",
  },
  {
    id: "section-subnav-fullwidth",
    at: "2026-08-17T12:35:00+07:00",
    tag: "Navigasi",
    title: "Tab Latihan & Simulasi full-width",
    story:
      "Bar tab sekunder Latihan/Simulasi sekarang selebar layar, lebih ringkas, dan tab aktif terbaca jelas (teks gelap di pill putih).",
    href: "/practice",
  },
  {
    id: "latihan-simulasi-subnav-ioai-arsip",
    at: "2026-08-17T12:15:00+07:00",
    tag: "Navigasi",
    title: "Latihan & Simulasi lebih rapi + arsip IOAI",
    story:
      "Latihan dan Simulasi punya tab sekunder: Bank terpisah dari Generate. Di Latihan ada Arsip IOAI — kerjakan analog Kaggle-style paper resmi di platform (Notebook + Submit CSV + pembahasan). Generate Final IOAI bisa mengikuti year pack 2024–2026.",
    href: "/practice/ioai",
  },
  {
    id: "final-ioai-difficulty",
    at: "2026-08-13T14:05:00+07:00",
    tag: "Simulasi",
    title: "Kesulitan Final (IOAI) & marathon 5 jam",
    story:
      "Generate simulasi AI punya mode Final (IOAI) mengikuti silabus IOAI 2025 (Python, ML, CV, NLP, etika). Pilihan Kaggle tetap 3 kompetisi · 150 menit, plus opsi baru Final IOAI · 5 kompetisi · 5 jam — satu kompetisi per pilar silabus.",
    href: "/mock/generate",
  },
  {
    id: "kaggle-inplatform-notebook",
    at: "2026-08-10T14:10:00+07:00",
    tag: "Simulasi",
    title: "Notebook Kaggle langsung di platform",
    story:
      "Simulasi Kaggle/IOAI kini bisa dikerjakan tanpa keluar ke VS Code atau Colab: tab Notebook menjalankan Python + pandas di browser (Pyodide), memuat CSV otomatis, lalu menghasilkan submission.csv untuk dinilai. Unduh .ipynb tetap tersedia sebagai opsi.",
    href: "/mock",
  },
  {
    id: "kaggle-notebook-competitions",
    at: "2026-08-10T13:00:00+07:00",
    tag: "Simulasi",
    title: "Mode Kaggle clone + referensi IOAI di semua fase",
    story:
      "Generate simulasi Kaggle kini 3 kompetisi / 150 menit: unduh starter .ipynb dan CSV, kerjakan lokal, lalu Submit untuk skor proporsional (accuracy, F1, RMSE). Referensi IOAI sekarang tampil di Belajar/Latihan untuk pre-seleksi, semifinal, dan final. Fase semifinal/final tidak lagi memaksa layar penuh browser.",
    href: "/mock/generate",
  },
  {
    id: "fix-study-practice-pages",
    at: "2026-08-10T11:30:00+07:00",
    tag: "Belajar",
    title: "Perbaikan halaman Belajar & Latihan",
    story:
      "Halaman Belajar dan Latihan kembali normal — perbaikan bundle client yang sempat memuat modul database. Migrasi Postgres untuk kolom user_type juga ditambahkan agar tier akun (gratis/VIP) stabil di produksi.",
    href: "/study",
  },
  {
    id: "ioai-resources-kb",
    at: "2026-08-10T10:10:00+07:00",
    tag: "Belajar",
    title: "Referensi IOAI & knowledge base admin",
    story:
      "Siswa fase semifinal/final melihat tautan Education Hub di Belajar dan Latihan; generate soal AI memakai inspirasi gaya kompetisi internasional. Admin bisa kelola katalog live di Referensi IOAI tanpa redeploy.",
    href: "/study",
  },
  {
    id: "coding-judge0-fullscreen",
    at: "2026-08-10T08:00:00+07:00",
    tag: "Simulasi",
    title: "Penilaian coding lebih adil",
    story:
      "Test case soal coding tidak lagi terlihat saat ujian — jawaban dinilai server-side dengan Judge0. Submit di mode layar penuh juga sudah diperbaiki.",
    href: "/mock",
  },
  {
    id: "kaggle-style-mocks",
    at: "2026-08-09T18:00:00+07:00",
    tag: "Simulasi",
    title: "Mode Kaggle style & semifinal",
    story:
      "Pilih simulasi 150 atau 300 menit dengan tiga soal coding panjang ala kompetisi. Ada juga tingkat semifinal dan label bank soal yang lebih jelas.",
    href: "/mock",
  },
  {
    id: "ai-figures-json",
    at: "2026-08-09T12:00:00+07:00",
    tag: "AI",
    title: "Generate simulasi AI lebih stabil",
    story:
      "Figur geometri bisa digambar otomatis lewat MiniMax image-01. Pipeline JSON untuk generate soal diperkuat supaya hasilnya lebih konsisten.",
    href: "/mock/generate",
  },
  {
    id: "semifinal-syllabus",
    at: "2026-08-06T10:00:00+07:00",
    tag: "Kurikulum",
    title: "Silabus semifinal 2026",
    story:
      "Simulasi mengikuti fase seleksi OSN AI 2026 — materi semifinal disesuaikan dengan tahap yang sedang berjalan.",
    href: "/study",
  },
  {
    id: "python-runner-integrity",
    at: "2026-07-28T14:00:00+07:00",
    tag: "Simulasi",
    title: "Python runner & aturan ujian",
    story:
      "Kerjakan kode langsung di simulasi berwaktu. Integritas ujian difokuskan ke tab yang tersembunyi, dan penalti jawaban salah diturunkan menjadi +1 menit.",
    href: "/mock",
  },
  {
    id: "performance-assistants",
    at: "2026-07-26T11:00:00+07:00",
    tag: "Asisten",
    title: "Pelacak performa & pet asisten",
    story:
      "Dashboard performa dengan tren sesi, plus asisten mengambang Jacky atau Ichi di halaman belajar dan performa untuk bimbingan kontekstual.",
    href: "/performance",
  },
  {
    id: "onboarding-profile",
    at: "2026-07-24T09:00:00+07:00",
    tag: "Akun",
    title: "Onboarding & profil siswa",
    story:
      "Pengguna baru diarahkan mengisi profil sekolah dan tujuan belajar supaya rekomendasi latihan lebih relevan.",
    href: "/register",
  },
];
