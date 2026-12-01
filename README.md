# MonevDAK

Aplikasi monitoring & evaluasi DAK Fisik Bidang Jalan: pre/post test, konfirmasi data ruas, dan berita acara eMonitoring.

Situs statis (HTML + Tailwind CDN + JS) dengan Firebase Firestore. Setelah mengubah `firestore.rules`, tempel isinya di Firebase Console → Firestore → Rules → **Publish**.

## Triwulan IV

- Data ruas: `python -I scripts/build-data-tw4.py "<FisikJalan.xlsx>" "<tanggal tarikan eMon>" "<kertas kerja rakor.xlsx>"` menulis `assets/data-tw4.js`. Kertas kerja rakor memberi kolom Tematik, Harga Satuan, Keterangan, dan urutan baris unduhan.
- Soal pre/post test: `window.SOAL_TW4` di `assets/soal-tw4.js`, 20 soal dari "Pretest_Posttest_Rakor_TW_IV_2026_Panitia_dan_Kunci.docx".
- Kuesioner: `PERTANYAAN` di `assets/kuesioner.js`, disalin dari survei kepuasan TW III; dikosongkan = menu dan tab admin hilang.
- Verifikator V1: admin menugaskan akun PFID per daerah di tab Konfirmasi Data.

