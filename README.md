# MonevDAK

Aplikasi monitoring & evaluasi DAK Fisik Bidang Jalan: pre/post test, konfirmasi data ruas, dan berita acara eMonitoring.

Situs statis (HTML + Tailwind CDN + JS) dengan Firebase Firestore. Setelah mengubah `firestore.rules`, tempel isinya di Firebase Console → Firestore → Rules → **Publish**.

## Triwulan IV

- Data ruas: `python -I scripts/build-data-tw4.py "<FisikJalan.xlsx>" "<tanggal tarikan eMon>" "<kertas kerja rakor.xlsx>"` menulis `assets/data-tw4.js`. Kertas kerja rakor memberi kolom Tematik, Harga Satuan, Keterangan, dan urutan baris unduhan.
- Soal pre/post test: isi `window.SOAL_TW4` di `assets/soal-tw4.js` (20 soal). Selama kosong, kartu tes menampilkan "Soal sedang disiapkan".
- Kuesioner: isi `PERTANYAAN` di `assets/kuesioner.js`; menu dan tab admin muncul sendiri.
- Verifikator V1: admin menugaskan akun PFID per daerah di tab Konfirmasi Data.

