# MonevDAK

Aplikasi monitoring & evaluasi DAK Fisik Bidang Jalan: pre/post test, konfirmasi data ruas, dan berita acara eMonitoring.

Situs statis (HTML + Tailwind CDN + JS) dengan Firebase Firestore. Setelah mengubah `firestore.rules`, tempel isinya di Firebase Console → Firestore → Rules → **Publish**.

## Triwulan IV

- Data ruas: `python -I scripts/build-data-tw4.py "<FisikJalan.xlsx>" "<tanggal tarikan eMon>" "<kertas kerja rakor.xlsx>"` menulis `assets/data-tw4.js`. Kertas kerja rakor memberi kolom Tematik, Harga Satuan, Keterangan, dan urutan baris unduhan.
- Soal pre/post test: `window.SOAL_TW4` di `assets/soal-tw4.js`, 20 soal dari "Pretest_Posttest_Rakor_TW_IV_2026_Panitia_dan_Kunci.docx".
- Kuesioner: isi `PERTANYAAN` di `assets/kuesioner.js`; menu dan tab admin muncul sendiri.
- Verifikator V1: admin menugaskan akun PFID per daerah di tab Konfirmasi Data. Jadwal desk rakor ada di `assets/jadwal-desk-tw4.js`; tombol "Terapkan jadwal desk" memberi tiap daerah V1 sesuai desknya.
- Berita acara: setelah semua ruas daerah terverifikasi, V1 menyusun dan menerbitkannya dari halaman tinjau daerah (`assets/berita-acara-tw4.js`, koleksi `beritaAcaraTw4`). Bila progres fisik dan keuangan akhir seluruh ruas 100%, dipakai `assets/ba-tw4-100.docx`; selain itu `assets/ba-tw4-masalah.docx`. Admin melihat semua daerah, V1 daerah tugasnya, pemda hanya daerahnya setelah terbit.
- Template berita acara: `python -I scripts/build-ba-tw4-template.py "<contoh 100%.docx>" "<contoh bermasalah.docx>"` bila contoh notulensi dari pusat berubah.
- Tarikan eMon baru tanpa kertas kerja: argumen ketiga boleh dilewati, kolom kertas kerja diambil dari `assets/data-tw4.js` yang ada.
- Notulis berita acara: notulis 1 adalah V1 daerah itu, notulis 2 Imam Syafiq. Tanda tangan di `assets/ttd/` (PNG transparan 600×300), dikenali dari nama notulis di `berita-acara-tw4.js`.
- Urutan misi pemda: pre test, konfirmasi data, survei kepuasan, post test. Survei kepuasan dan post test baru terbuka setelah V1 memverifikasi semua ruas daerahnya (`assets/tutor.js`, `alasanKunciPost` di `index.html`).
- Satu daerah satu akun pemda: pendaftaran ditolak bila daerahnya sudah punya akun. Panel admin punya tombol untuk menghapus seluruh akun berlebih.

## Fungsi server akun (`api/akun.mjs`)

Peramban tidak bisa mengganti kata sandi atau menghapus akun orang lain, jadi dua hal itu lewat Firebase Admin SDK di Vercel:

- Sandi sementara untuk petugas PFID (panel admin → Konfirmasi Data → Akun petugas PFID). Petugas yang masuk dengan sandi itu wajib membuat sandi baru.
- Hapus akun petugas PFID dari panel yang sama, misalnya akun iseng yang memakai nama "jalan". Penugasan V1-nya ikut dilepas.
- Menghapus akun masuk saat admin menghapus peserta.

Pemasangan sekali: Firebase Console → Project settings → Service accounts → **Generate new private key**. Isi berkas JSON-nya disimpan di Vercel (Settings → Environment Variables) sebagai `FIREBASE_SERVICE_ACCOUNT` untuk Production, lalu deploy ulang. Daftar admin sama dengan `adminEmail()` di `firestore.rules`; bila berubah, isi `ADMIN_EMAILS` (dipisah koma).

