/* ══════════════════════════════════════════════════════════════════
   BANK SOAL — TRIWULAN IV
   Sumber : belum ada. Isi daftar di bawah dengan format yang sama seperti
            soal-tw3.js: { id:"tw4-01", q:"...", o:[4 opsi], a:indeks benar,
            ref:"dasar hukum" }.
   Selama jumlah soal kurang dari ATURAN.jumlahSoal, kartu pre/post test
   di dashboard menampilkan "Soal sedang disiapkan" dan tidak bisa dibuka,
   dan misi pemda yang lain (konfirmasi data, survei) tidak menunggu pre
   test. Begitu soalnya lengkap, urutan misi berlaku seperti TW III.

   Setelah soal diisi, periksa juga aturan `hasil` di firestore.rules:
   total, nilai per soal, dan durasi di sana harus sama dengan ATURAN.
   ══════════════════════════════════════════════════════════════════ */
window.SOAL_TW4 = [
];

/* Aturan penilaian — berlaku untuk triwulan yang sedang dibuka. */
window.ATURAN = {
  twAktif: 4,          // Triwulan IV
  twTutup: [2, 3],     // triwulan yang nilainya masih tampil tetapi tidak bisa diisi lagi
  jumlahSoal: 20,      // seluruh bank dikerjakan, urutannya diacak
  nilaiPerSoal: 5,     // 20 x 5 = nilai maksimal 100
  durasiMenit: 20      // batas waktu; sesi dikirim otomatis saat habis
};
