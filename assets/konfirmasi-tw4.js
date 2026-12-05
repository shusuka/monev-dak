/* ═══════════════════════════════════════════════════════════════════════
   KONFIRMASI DATA RUAS — TRIWULAN IV

   Alurnya sama dengan TW III (assets/konfirmasi.js, kini arsip):
     1. Pemda memeriksa angka eMon tiap ruas (assets/data-tw4.js), menandai
        foto kegiatan 0%, 50%, dan 100% yang sudah diunggah, menulis
        kendalanya, lalu mengirim.
     2. Verifikator V1 meninjau kiriman daerah yang ditugaskan kepadanya,
        mencocokkan foto, mengisi kesesuaian item, dan mencatat pejabat
        balai yang memverifikasi (nama, gelar, NIP); boleh dikosongkan.

   Penugasan V1 diatur admin di panel: verifikator/{email} = { nama, daerah }.
   Petugas PFID tanpa penugasan tidak melihat daerah mana pun; admin melihat
   semuanya.

   Koleksi:
     konfirmasiTw4/{kunciDaerah}  ditulis pemda   { ruas: { [id]: jawaban } }
     verifikasiTw4/{kunciDaerah}  ditulis V1      { ruas: { [id]: putusan }, balai }
     verifikasiTw3/{kunciDaerah}  dibaca saja     kesesuaian item TW III sebagai isian awal
   Tanpa Firebase (mode lokal) semuanya tersimpan di localStorage.
   ═══════════════════════════════════════════════════════════════════════ */
(() => {
'use strict';

const el  = s => document.querySelector(s);
const els = s => Array.from(document.querySelectorAll(s));
const aman = s => String(s == null ? '' : s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugK = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().replace(/\s+/g, '-');

const DATA = window.DATA_TW4 || {};
const LS = 'monevdak_konfirmasi_tw4';
const LS_CADANGAN = 'monevdak_konfirmasi_tw4_cadangan';   // isian yang gagal tersimpan ke server
const LS_TUGAS = 'monevdak_verifikator';                   // penugasan V1, mode lokal
const LS_BALAI = 'monevdak_balai_terakhir';                // identitas pejabat terakhir di perangkat ini
const COL_PEMDA = 'konfirmasiTw4';
const COL_PUSAT = 'verifikasiTw4';
const COL_SEBELUM = 'verifikasiTw3';
const COL_TUGAS = 'verifikator';
const CDN_PIZZIP = 'https://unpkg.com/pizzip@3.2.0/dist/pizzip.min.js';
const TGL_EMON = window.TGL_EMON_TW4 || '';

/* Angka yang diperiksa pemda. PHO berbeda: yang ditanyakan bukan "sesuai
   atau tidak", melainkan sudah atau belum, dan tanggalnya bila sudah. */
const KOLOM = [
  { k: 'fisik',   label: 'Progres fisik',       tipe: 'persen' },
  { k: 'keu',     label: 'Progres keuangan',    tipe: 'persen', ket: 'terhadap pagu RK' },
  { k: 'kontrak', label: 'Nilai kontrak',       tipe: 'rp' },
  { k: 'real',    label: 'Realisasi keuangan',  tipe: 'rp' },
  { k: 'pho',     label: 'Serah terima (PHO)',  tipe: 'tgl' }
];
/* Kelengkapan eMon, urutan kolom P..V kertas kerja rakor. Catatan awalnya
   dari data-tw4.js (nanti dari API eMon); pemda menandai ulang bila beda. */
const LK  = ['Data kontrak', 'DED/RAB RK', 'DED/RAB kontrak', 'As build drawing', 'Dokumen PHO', 'Justifikasi teknis', 'Tenaga kerja'];
/* Foto kegiatan di eMon per tahap. Pemda menjawab ada/belum untuk tiap
   tahap; V1 mencocokkannya dengan eMon. */
const FOTO = [
  { label: 'Foto 0%',   ket: 'sebelum pekerjaan dimulai' },
  { label: 'Foto 50%',  ket: 'pertengahan pekerjaan' },
  { label: 'Foto 100%', ket: 'pekerjaan selesai' }
];
const KES = ['Ruas dalam RK', 'DED', 'Jenis penanganan', 'Target penanganan', 'Bahu', 'Marka'];
/* Penyebab kendala yang dipilih pemda, paling banyak dua. */
const PENYEBAB = [
  'Keterlambatan proses lelang', 'Keterlambatan penetapan anggaran', 'Keterlambatan material',
  'Keterlambatan mobilisasi alat berat', 'Kekurangan tenaga kerja', 'Perubahan desain',
  'Gangguan utilitas', 'Keadaan darurat bencana alam', 'Keadaan darurat konflik masyarakat'
];
/* Kelengkapan eMon yang tidak dihitung pada progres verifikasi. */
const LK_TANPA_POIN = ['Justifikasi teknis'];

const STATUS = {
  belum:   { label: 'Belum diperiksa',          rgb: '148 163 184' },
  draf:    { label: 'Draf tersimpan',           rgb: '251 191 36'  },
  dikirim: { label: 'Menunggu verifikasi',      rgb: '56 189 248'  },
  kembali: { label: 'Dikembalikan verifikator', rgb: '251 113 133' },
  verif:   { label: 'Terverifikasi',            rgb: '52 211 153'  }
};
/* Daerah dengan beberapa ruas: tiap kartu diberi warna sendiri supaya
   ruas yang sedang diisi mudah dibedakan dari tetangganya. */
const AKSEN = ['45 212 191', '167 139 250', '251 191 36', '56 189 248', '251 113 133', '163 230 53', '251 146 60', '232 121 249'];
const URUT_STATUS = ['verif', 'dikirim', 'kembali', 'draf', 'belum'];   // urutan segmen bilah
const URUT_PUSAT  = ['dikirim', 'kembali', 'draf', 'verif', 'belum'];   // urutan daftar daerah

let KONF = {};          // kunci → dokumen pemda
let VERIF = {};         // kunci → dokumen verifikator
let SEBELUM = {};       // kunci → dokumen verifikasi TW III
let DIMUAT = {};        // kunci → true, atau '*' untuk seluruh koleksi
let BUKA = new Set();   // id ruas yang kartunya terbuka
let EDIT = {};          // salinan kerja jawaban pemda per ruas, belum disimpan
let V1_PILIH = '';      // admin: email V1 yang dipilih di saringan, '' = semua
let PUTUS = {};         // salinan kerja putusan verifikator per ruas
let BALAI = {};         // kunci → salinan kerja identitas pejabat balai
let PILIH = null;       // kunci daerah yang sedang ditinjau
let SARING = { prov: '', status: '', cari: '' };
let PROV_BUKA = new Set();   // provinsi yang kartunya sedang terbuka di daftar pusat
let WADAH = null;       // elemen tempat menggambar
let MODE_ADMIN = false; // dipanggil dari panel admin, bukan dari menu aplikasi
let SIBUK = '';
let TUGAS = undefined;  // penugasan akun ini: undefined = belum dibaca, null = tidak ada
let SEMUA_TUGAS = null; // admin: seluruh dokumen penugasan
let DENGAR = null;      // penghenti pendengar dokumen verifikasi daerah yang dibuka
const SESI = Math.random().toString(36).slice(2, 10);  // penanda tab ini pada draf bersama
const TUNDA = {};       // id ruas → pewaktu kirim draf
const KOTOR = {};       // id ruas → field draf yang belum terkirim
const DRAF_FIELD = ['kes', 'foto', 'tl', 'catatan'];

/* ME dideklarasikan `let` di index.html, jadi tidak tergantung di window. */
const akunSaya = () => (typeof ME !== 'undefined' && ME) ? ME : null;
const akunPetugas = () => !!(akunSaya() && window.BA && window.BA.akunPfid(akunSaya()));
const iniPusat = () => MODE_ADMIN || akunPetugas();
const kunciSaya = () => { const m = akunSaya(); return m ? (m.kunciKab || slugK(m.kab)) : ''; };
const emailKunci = e => String(e || '').trim().toLowerCase();
/* Daerah yang boleh ditinjau: admin semuanya, V1 sesuai penugasannya. */
const daerahTugas = () => MODE_ADMIN ? Object.keys(DATA)
  : ((TUGAS && TUGAS.daerah) || []).filter(k => DATA[k]);
const pakaiFirebase = () => store.mode === 'firebase' && store.db;


/* ═══════════════════════════════════════════════════════════════
   1. FORMAT ANGKA
   ═══════════════════════════════════════════════════════════════ */
const fmtRp = n => (n == null || n === '' || isNaN(n)) ? '—' : 'Rp' + Math.round(Number(n)).toLocaleString('id-ID');
const fmtPersen = n => (n == null || n === '' || isNaN(n)) ? '—'
  : Number(n).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + '%';
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const fmtTgl = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? (+m[3]) + ' ' + BULAN[+m[2] - 1] + ' ' + m[1] : '—';
};
const fmtNilai = (tipe, v) => tipe === 'rp' ? fmtRp(v) : tipe === 'persen' ? fmtPersen(v) : fmtTgl(v);

/** Ketikan pemda menjadi angka. Rupiah cukup diambil digitnya — titik ribuan
    dan "Rp" tidak penting. Persen boleh memakai koma maupun titik desimal. */
function bacaAngka(tipe, s) {
  s = String(s == null ? '' : s).trim();
  if (!s) return null;
  if (tipe === 'rp') {
    const d = s.replace(/[^\d]/g, '');
    return d ? Number(d) : null;
  }
  const n = parseFloat(s.replace(/\s/g, '').replace(',', '.'));
  return isFinite(n) ? n : null;
}

/** Angka tersimpan ditampilkan kembali di kotak isian dengan format ketikan:
    rupiah bertitik ribuan tanpa "Rp" (awalan sudah ada di kotaknya), persen
    dengan koma desimal. */
function teksIsian(tipe, v) {
  if (v == null || v === '') return '';
  if (tipe === 'rp') return Math.round(Number(v)).toLocaleString('id-ID');
  if (tipe === 'persen') return String(v).replace('.', ',');
  return String(v);
}

/** Kotak isian hanya menerima angka. Rupiah diberi titik ribuan sambil
    diketik; persen boleh satu koma dengan dua angka di belakangnya. Posisi
    kursor dijaga supaya tidak meloncat ke ujung saat titik bertambah. */
function rapikanKetikan(tipe, inp) {
  const lama = inp.value, pos = inp.selectionStart == null ? lama.length : inp.selectionStart;
  let baru;
  if (tipe === 'rp') {
    const dig = lama.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 15);
    baru = dig ? Number(dig).toLocaleString('id-ID') : '';
  } else {
    const t = lama.replace(/\./g, ',').replace(/[^\d,]/g, '');
    const [bulat, ...sisa] = t.split(',');
    baru = bulat.replace(/^0+(?=\d)/, '').slice(0, 3) + (sisa.length ? ',' + sisa.join('').slice(0, 2) : '');
  }
  if (baru === lama) return;
  const pentingSebelum = lama.slice(0, pos).replace(tipe === 'rp' ? /\D/g : /[^\d,.]/g, '').length;
  inp.value = baru;
  let i = 0, n = 0;
  while (i < baru.length && n < pentingSebelum) { if (tipe === 'rp' ? /\d/.test(baru[i]) : /[\d,]/.test(baru[i])) n++; i++; }
  try { inp.setSelectionRange(i, i); } catch (e) {}
}

function salahNilai(tipe, v) {
  if (tipe === 'tgl') return /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? '' : 'Pilih tanggal PHO.';
  if (v == null) return 'Isi angka terbarunya.';
  if (tipe === 'persen' && (v < 0 || v > 100)) return 'Persen harus di antara 0 dan 100.';
  if (tipe === 'rp' && v < 0) return 'Nilai tidak boleh negatif.';
  return '';
}


/* ═══════════════════════════════════════════════════════════════
   2. PENYIMPANAN
   ═══════════════════════════════════════════════════════════════ */
function lokal() {
  try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; }
}
function simpanLokal(d) { try { localStorage.setItem(LS, JSON.stringify(d)); } catch (e) {} }

async function muatDaerah(kunci, paksa) {
  if (!kunci || (DIMUAT[kunci] && !paksa)) return;
  if (pakaiFirebase()) {
    const { doc, getDoc, getDocFromServer } = store.fs;
    const baca = async col => {
      const ref = doc(store.db, col, kunci);
      let d;
      try { d = await (getDocFromServer ? getDocFromServer(ref) : getDoc(ref)); }
      catch (e) { d = await getDoc(ref); }
      return d.exists() ? d.data() : null;
    };
    /* Verifikasi TW III hanya pengisi awal kesesuaian item; bila tak
       terbaca, kesesuaian diambil dari data statis. */
    const [a, b, c] = await Promise.all([baca(COL_PEMDA), baca(COL_PUSAT),
      iniPusat() ? baca(COL_SEBELUM).catch(() => null) : Promise.resolve(null)]);
    if (a) KONF[kunci] = a; else delete KONF[kunci];
    if (b) VERIF[kunci] = b; else delete VERIF[kunci];
    if (c) SEBELUM[kunci] = c;
  } else {
    const L = lokal();
    KONF[kunci] = (L[COL_PEMDA] || {})[kunci];
    VERIF[kunci] = (L[COL_PUSAT] || {})[kunci];
  }
  DIMUAT[kunci] = true;
}

async function muatSemua(paksa) {
  if (DIMUAT['*'] && !paksa) return;
  /* V1 hanya boleh membaca dokumen daerahnya; pembacaan seluruh koleksi
     akan ditolak firestore.rules, jadi dibaca satu per satu. */
  if (!MODE_ADMIN) {
    if (paksa) DIMUAT = {};
    await Promise.all(daerahTugas().map(k => muatDaerah(k, paksa)));
    DIMUAT['*'] = true;
    return;
  }
  if (pakaiFirebase()) {
    const { collection, getDocs } = store.fs;
    const [a, b] = await Promise.all([
      getDocs(collection(store.db, COL_PEMDA)),
      getDocs(collection(store.db, COL_PUSAT))
    ]);
    KONF = {}; VERIF = {};
    a.docs.forEach(d => { KONF[d.id] = d.data(); });
    b.docs.forEach(d => { VERIF[d.id] = d.data(); });
    try {
      const c = await getDocs(collection(store.db, COL_SEBELUM));
      SEBELUM = {};
      c.docs.forEach(d => { SEBELUM[d.id] = d.data(); });
    } catch (e) { console.warn('[MonevDAK] verifikasi TW III tak terbaca:', e); }
  } else {
    const L = lokal();
    KONF = { ...(L[COL_PEMDA] || {}) };
    VERIF = { ...(L[COL_PUSAT] || {}) };
  }
  DIMUAT = { '*': true };
  Object.keys(DATA).forEach(k => { DIMUAT[k] = true; });
}

/** Tulis satu ruas tanpa menyentuh ruas lain di dokumen yang sama. */
async function tulisRuas(col, kunci, id, isi) {
  const d = DATA[kunci] || {};
  const oleh = (typeof ME !== 'undefined' && ME)
    ? { uid: ME.uid || '', nama: ME.nama || '' }
    : { uid: store.uid || '', nama: 'Admin' };
  const isiPenuh = { ...isi, oleh };
  if (pakaiFirebase()) {
    const { doc, setDoc, serverTimestamp } = store.fs;
    await setDoc(doc(store.db, col, kunci), {
      kunci, kab: d.kab || '', prov: d.prov || '',
      ruas: { [id]: isiPenuh },
      diperbaruiAt: serverTimestamp()
    }, { merge: true });
  } else {
    const L = lokal();
    L[col] = L[col] || {};
    const dok = L[col][kunci] || { kunci, kab: d.kab || '', prov: d.prov || '', ruas: {} };
    dok.ruas[id] = isiPenuh;
    dok.diperbaruiAt = Date.now();
    L[col][kunci] = dok;
    simpanLokal(L);
  }
  const tujuan = col === COL_PEMDA ? KONF : VERIF;
  tujuan[kunci] = tujuan[kunci] || { kunci, kab: d.kab, prov: d.prov, ruas: {} };
  tujuan[kunci].ruas = { ...(tujuan[kunci].ruas || {}), [id]: isiPenuh };
}

/* ── Draf bersama verifikator ───────────────────────────────────
   Isian putusan yang belum disimpan (kesesuaian item, foto, tindak lanjut,
   catatan) dikirim per field ke `draf.<id ruas>` di dokumen verifikasi
   daerahnya. Dokumen itu didengarkan selama daerahnya dibuka, jadi admin
   lain yang membuka daerah yang sama melihat isian itu saat diketik, dan
   melihat hasil putusan begitu tombol Verifikasi ditekan. */
const drafRuas = (kunci, id) => (((VERIF[kunci] || {}).draf) || {})[id] || null;
const namaSaya = () => (store.user && store.user.email) || (akunSaya() && akunSaya().nama) || 'Admin';

function tandaiDraf(id, k) {
  if (!pakaiFirebase() || !PILIH || !PUTUS[id]) return;
  const kunci = PILIH;
  (KOTOR[id] = KOTOR[id] || new Set()).add(k);
  clearTimeout(TUNDA[id]);
  TUNDA[id] = setTimeout(async () => {
    delete TUNDA[id];
    const w = PUTUS[id], kotor = KOTOR[id];
    delete KOTOR[id];
    if (!w || !kotor || PILIH !== kunci) return;
    const isi = {};
    kotor.forEach(f => {
      const v = Array.isArray(w[f]) ? w[f].slice() : w[f];
      isi[f] = { v, sesi: SESI, oleh: namaSaya(), at: Date.now() };
    });
    try {
      const { doc, setDoc } = store.fs;
      await setDoc(doc(store.db, COL_PUSAT, kunci), { draf: { [id]: isi } }, { merge: true });
    } catch (e) { console.warn('[MonevDAK] draf verifikasi gagal dikirim:', e); }
  }, 350);
}

function batalDraf(id) { clearTimeout(TUNDA[id]); delete TUNDA[id]; delete KOTOR[id]; }

async function hapusDraf(kunci, id) {
  batalDraf(id);
  const v = VERIF[kunci];
  if (v && v.draf) delete v.draf[id];
  if (!pakaiFirebase()) return;
  try {
    const { doc, updateDoc, deleteField, FieldPath } = store.fs;
    await updateDoc(doc(store.db, COL_PUSAT, kunci), new FieldPath('draf', id), deleteField());
  } catch (e) { console.warn('[MonevDAK] draf verifikasi gagal dihapus:', e); }
}

function berhentiDengar() { if (DENGAR) { DENGAR(); DENGAR = null; } }

function dengarDaerah(kunci) {
  berhentiDengar();
  if (!pakaiFirebase() || !store.fs.onSnapshot) return;
  const { doc, onSnapshot } = store.fs;
  DENGAR = onSnapshot(doc(store.db, COL_PUSAT, kunci), snap => {
    if (snap.metadata.hasPendingWrites || PILIH !== kunci) return;
    terimaPerubahan(kunci, snap.exists() ? snap.data() : null);
  }, e => console.warn('[MonevDAK] sinkron verifikasi terputus:', e));
}

/** Gambar ulang kartu tanpa memindahkan kursor orang yang sedang mengetik. */
function gambarUlangTetapFokus(id) {
  const a = document.activeElement;
  const fid = a && a.id && a.closest('#konf-' + CSS.escape(id)) ? a.id : null;
  const pilihan = fid && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null;
  gambarUlangKartu(id);
  if (!fid) return;
  const b = document.getElementById(fid);
  if (!b) return;
  b.focus({ preventScroll: true });
  if (pilihan) try { b.setSelectionRange(pilihan[0], pilihan[1]); } catch (e) {}
}

function terimaPerubahan(kunci, data) {
  const d = DATA[kunci];
  if (!d) return;
  const lama = VERIF[kunci] || {};
  if (data) VERIF[kunci] = data; else delete VERIF[kunci];
  if (!el('#konfHitung')) return;   // halaman detail daerah tidak sedang tampil
  let putusanBerubah = false;
  d.ruas.forEach(r => {
    const id = r.id;
    if (SIBUK === id) return;
    const pL = (lama.ruas || {})[id], pB = ((data || {}).ruas || {})[id];
    if ((pL && pL.at) !== (pB && pB.at)) {
      /* Ruas ini baru diverifikasi atau dikembalikan dari perangkat lain. */
      putusanBerubah = true;
      batalDraf(id);
      delete PUTUS[id];
      if (BUKA.has(id)) gambarUlangTetapFokus(id); else gambarUlangKartu(id);
      return;
    }
    const w = PUTUS[id], dr = drafRuas(kunci, id);
    if (!w || !dr) return;
    const fokus = document.activeElement;
    let ubah = false;
    DRAF_FIELD.forEach(f => {
      const x = dr[f];
      if (!x || x.sesi === SESI || (x.at || 0) <= (w.terima[f] || 0)) return;
      w.terima[f] = x.at;
      if (KOTOR[id] && KOTOR[id].has(f)) return;              // perubahan sendiri belum terkirim
      const ta = f === 'tl' || f === 'catatan' ? el(`#konf-${f === 'tl' ? 'tl' : 'cat'}-${CSS.escape(id)}`) : null;
      if (ta && ta === fokus) return;                         // jangan timpa yang sedang diketik
      w[f] = Array.isArray(x.v) ? x.v.slice() : (x.v || '');
      w.dari = x.oleh || 'admin lain';
      ubah = true;
    });
    if (ubah && BUKA.has(id)) gambarUlangTetapFokus(id);
  });
  if (putusanBerubah) {
    const h = el('#konfHitung');
    if (h) h.textContent = teksHitung(hitungDaerah(kunci));
  }
}

/** Hapus jawaban beberapa ruas dari satu koleksi. Bila tidak ada ruas yang
    tersisa, dokumennya ikut dihapus. */
async function hapusRuas(col, kunci, ids) {
  const sumber = col === COL_PEMDA ? KONF : VERIF;
  const dok = sumber[kunci];
  if (!dok || !ids.length) return;
  const sisa = Object.keys(dok.ruas || {}).filter(x => !ids.includes(x));
  if (pakaiFirebase()) {
    const { doc, deleteDoc, updateDoc, deleteField, FieldPath, serverTimestamp } = store.fs;
    const ref = doc(store.db, col, kunci);
    if (!sisa.length) await deleteDoc(ref);
    else {
      const arg = [];
      ids.forEach(id => arg.push(new FieldPath('ruas', id), deleteField()));
      await updateDoc(ref, ...arg, 'diperbaruiAt', serverTimestamp());
    }
  } else {
    const L = lokal();
    const d = (L[col] || {})[kunci];
    if (d) {
      ids.forEach(id => { delete d.ruas[id]; });
      if (!sisa.length) delete L[col][kunci];
      simpanLokal(L);
    }
  }
  if (!sisa.length) delete sumber[kunci];
  else ids.forEach(id => { delete dok.ruas[id]; });
}

/** Pusat mengosongkan seluruh data satu daerah — jawaban pemda sekaligus
    putusan pusat — supaya pemda mengisi ulang dari awal. */
async function hapusDaerah(kunci) {
  if (pakaiFirebase()) {
    const { doc, deleteDoc } = store.fs;
    await Promise.all([deleteDoc(doc(store.db, COL_PEMDA, kunci)), deleteDoc(doc(store.db, COL_PUSAT, kunci))]);
  } else {
    const L = lokal();
    [COL_PEMDA, COL_PUSAT].forEach(c => { if (L[c]) delete L[c][kunci]; });
    simpanLokal(L);
  }
  delete KONF[kunci]; delete VERIF[kunci];
}

/* ── Penugasan verifikator V1 ─────────────────────────────────── */
function tugasLokal() { try { return JSON.parse(localStorage.getItem(LS_TUGAS)) || {}; } catch (e) { return {}; } }

/** Penugasan akun yang sedang masuk. Dibaca sekali per sesi. */
async function muatTugas(paksa) {
  if (TUGAS !== undefined && !paksa) return TUGAS;
  const email = emailKunci(akunSaya() && akunSaya().email);
  if (!email) { TUGAS = null; return TUGAS; }
  if (pakaiFirebase()) {
    const { doc, getDoc } = store.fs;
    const d = await getDoc(doc(store.db, COL_TUGAS, email));
    TUGAS = d.exists() ? d.data() : null;
  } else TUGAS = tugasLokal()[email] || null;
  return TUGAS;
}

/** Admin: seluruh penugasan, urut nama. */
async function semuaTugas(paksa) {
  if (SEMUA_TUGAS && !paksa) return SEMUA_TUGAS;
  let daftar;
  if (pakaiFirebase()) {
    const { collection, getDocs } = store.fs;
    const snap = await getDocs(collection(store.db, COL_TUGAS));
    daftar = snap.docs.map(d => ({ email: d.id, ...d.data() }));
  } else daftar = Object.entries(tugasLokal()).map(([email, x]) => ({ email, ...x }));
  SEMUA_TUGAS = daftar.sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));
  return SEMUA_TUGAS;
}

async function tulisTugas(email, isi) {
  email = emailKunci(email);
  if (pakaiFirebase()) {
    const { doc, setDoc, deleteDoc, serverTimestamp } = store.fs;
    if (isi) await setDoc(doc(store.db, COL_TUGAS, email), { ...isi, email, diperbaruiAt: serverTimestamp() });
    else await deleteDoc(doc(store.db, COL_TUGAS, email));
  } else {
    const L = tugasLokal();
    if (isi) L[email] = { ...isi, email }; else delete L[email];
    try { localStorage.setItem(LS_TUGAS, JSON.stringify(L)); } catch (e) {}
  }
  SEMUA_TUGAS = null;
  if (emailKunci(akunSaya() && akunSaya().email) === email) TUGAS = isi || null;
}

/** Identitas pejabat balai yang memverifikasi satu daerah. */
async function tulisBalai(kunci, balai) {
  const d = DATA[kunci] || {};
  const isi = { ...balai, at: Date.now(), oleh: { uid: (akunSaya() && akunSaya().uid) || store.uid || '', nama: (akunSaya() && akunSaya().nama) || 'Admin' } };
  if (pakaiFirebase()) {
    const { doc, setDoc, serverTimestamp } = store.fs;
    await setDoc(doc(store.db, COL_PUSAT, kunci), { kunci, kab: d.kab || '', prov: d.prov || '', balai: isi, diperbaruiAt: serverTimestamp() }, { merge: true });
  } else {
    const L = lokal();
    L[COL_PUSAT] = L[COL_PUSAT] || {};
    const dok = L[COL_PUSAT][kunci] || { kunci, kab: d.kab || '', prov: d.prov || '', ruas: {} };
    dok.balai = isi;
    L[COL_PUSAT][kunci] = dok;
    simpanLokal(L);
  }
  VERIF[kunci] = { ...(VERIF[kunci] || { kunci, kab: d.kab, prov: d.prov, ruas: {} }), balai: isi };
  try { localStorage.setItem(LS_BALAI, JSON.stringify(balai)); } catch (e) {}
}

/* Cadangan di perangkat: bila server menolak, isian pemda tidak hilang
   saat halaman dimuat ulang. Dihapus begitu penyimpanan berhasil. */
function cadangan() { try { return JSON.parse(localStorage.getItem(LS_CADANGAN)) || {}; } catch (e) { return {}; } }
function tulisCadangan(kunci, id, isi) {
  const c = cadangan();
  c[kunci] = c[kunci] || {};
  if (isi) c[kunci][id] = isi; else delete c[kunci][id];
  try { localStorage.setItem(LS_CADANGAN, JSON.stringify(c)); } catch (e) {}
}


/* ═══════════════════════════════════════════════════════════════
   3. STATUS
   ═══════════════════════════════════════════════════════════════ */
const jawabanPemda = (kunci, id) => ((KONF[kunci] || {}).ruas || {})[id] || null;
const putusanPusat = (kunci, id) => ((VERIF[kunci] || {}).ruas || {})[id] || null;

function statusRuas(kunci, id) {
  const j = jawabanPemda(kunci, id), p = putusanPusat(kunci, id);
  if (p && p.status === 'terverifikasi') return 'verif';
  /* Kiriman yang lebih baru dari pengembalian berarti pemda sudah memperbaiki. */
  if (p && p.status === 'dikembalikan' && !(j && j.status === 'dikirim' && (j.dikirimAt || 0) > (p.at || 0))) return 'kembali';
  if (j && j.status === 'dikirim') return 'dikirim';
  if (j) return 'draf';
  return 'belum';
}

function hitungDaerah(kunci) {
  const n = { total: 0, belum: 0, draf: 0, dikirim: 0, kembali: 0, verif: 0 };
  ((DATA[kunci] || {}).ruas || []).forEach(r => { n.total++; n[statusRuas(kunci, r.id)]++; });
  return n;
}

/** Status ringkas satu daerah untuk penyaring pusat. */
function statusDaerah(n) {
  if (!n.total) return 'belum';
  if (n.verif === n.total) return 'verif';
  if (n.kembali) return 'kembali';
  if (n.dikirim) return 'dikirim';
  if (n.draf || n.verif) return 'draf';
  return 'belum';
}

const chip = (st, kecil) => {
  const m = STATUS[st];
  return `<span class="konf-chip ${kecil ? 'konf-chip--kecil' : ''}" style="--st:${m.rgb}">
    <span class="konf-chip__titik ${st === 'dikirim' ? 'konf-denyut' : ''}"></span>${m.label}</span>`;
};


/* ═══════════════════════════════════════════════════════════════
   4. PEMDA — memeriksa dan mengirim
   ═══════════════════════════════════════════════════════════════ */
function salinanKerja(kunci, r) {
  if (EDIT[r.id]) return EDIT[r.id];
  const server = jawabanPemda(kunci, r.id);
  /* Cadangan yang lebih baru dari salinan server berarti penyimpanan
     terakhir gagal; isian itulah yang dilanjutkan. */
  const cad = (cadangan()[kunci] || {})[r.id];
  const pakaiCad = cad && (!server || (cad.diubahAt || 0) > (server.diubahAt || 0));
  const j = pakaiCad ? cad : server;
  const f = {};
  KOLOM.forEach(c => {
    const a = j && j.f && j.f[c.k];
    const v = a && a.v != null ? a.v : null;
    f[c.k] = a
      /* `ok`: angka perbaikan sudah di-submit. Jawaban lama tanpa tanda ini
         dianggap sudah, asalkan angkanya ada. */
      ? { s: a.s, v, teks: c.tipe === 'tgl' ? (v || '') : teksIsian(c.tipe, v), ok: a.ok != null ? !!a.ok : v != null }
      : { s: '', v: null, teks: '', ok: false };
  });
  const lk = (j && Array.isArray(j.lk) && j.lk.length === LK.length ? j.lk : r.lk).map(x => x ? 1 : 0);
  /* Foto sengaja tanpa isian awal: pemda harus memilih ada/belum sendiri. */
  const foto = j && Array.isArray(j.foto) && j.foto.length === FOTO.length ? j.foto.slice() : FOTO.map(() => null);
  EDIT[r.id] = { f, lk, foto, kendala: (j && j.kendala) || '', penyebab: penyebabPemda(j), galat: {}, dariCadangan: !!pakaiCad };
  return EDIT[r.id];
}

/** Warna kartu ke-i, hanya bila daerahnya punya lebih dari satu ruas. */
const aksenKartu = (kunci, i) => ((DATA[kunci] || {}).ruas || []).length > 1 ? AKSEN[i % AKSEN.length] : '';

function ringkasanRing(n) {
  const R = 46, C = 2 * Math.PI * R;
  const selesai = n.dikirim + n.verif;
  const p = n.total ? selesai / n.total : 0;
  return `<svg viewBox="0 0 120 120" class="h-[120px] w-[120px] -rotate-90" aria-hidden="true">
      <circle cx="60" cy="60" r="${R}" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="10"/>
      <circle cx="60" cy="60" r="${R}" fill="none" stroke="rgb(45 212 191)" stroke-width="10" stroke-linecap="round"
        stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - p)).toFixed(1)}"
        class="ring-anim" style="--dash:${C.toFixed(1)}"/>
    </svg>
    <div class="absolute inset-0 flex flex-col items-center justify-center">
      <span class="text-[26px] font-semibold tabular-nums leading-none">${selesai}<span class="text-[15px] text-white/45">/${n.total}</span></span>
      <span class="mt-1 text-[10px] uppercase tracking-[0.16em] text-white/50">terkirim</span>
    </div>`;
}

function renderPemda() {
  const kunci = kunciSaya();
  const d = DATA[kunci];
  if (!d) {
    WADAH.innerHTML = `<div class="glass konf-muncul rounded-3xl p-8 text-center">
      <h1 class="text-[22px] font-semibold">Belum ada data ruas untuk ${aman(ME.kab)}</h1>
      <p class="mx-auto mt-3 max-w-[460px] text-[14px] leading-[1.7] text-white/60">Daerah Anda tidak tercantum pada data eMonitoring Triwulan IV. Bila ini keliru, hubungi petugas PFID di desk Anda.</p>
    </div>`;
    return;
  }
  const n = hitungDaerah(kunci);
  const pertama = d.ruas.find(r => ['belum', 'draf', 'kembali'].includes(statusRuas(kunci, r.id)));
  if (!BUKA.size && pertama) BUKA.add(pertama.id);

  WADAH.innerHTML = `
    <p class="konf-muncul text-[12px] font-semibold uppercase tracking-[0.2em] text-teal-300/80">Konfirmasi data · Triwulan IV</p>
    <h1 class="konf-muncul mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] md:text-[40px]" style="animation-delay:.05s">Data ruas ${aman(d.kab)}</h1>
    <p class="konf-muncul mt-3 max-w-[680px] text-[15px] leading-[1.7] text-white/65" style="animation-delay:.1s">
      Angka di bawah diambil dari eMonitoring per ${TGL_EMON}. Periksa tiap ruas: tandai <strong class="font-semibold text-white">Sesuai</strong>
      bila angkanya benar, atau ketik angka terakhir bila sudah berubah. Tandai juga foto kegiatan 0%, 50%, dan 100% yang sudah diunggah.
      Setelah dikirim, verifikator V1 daerah Anda akan memeriksanya.
    </p>
    ${window.BA4 ? `<div class="mt-7">${window.BA4.panelPemda(kunci)}</div>` : ''}

    <div class="konf-muncul mt-9 grid gap-4 md:grid-cols-[auto,1fr]" style="animation-delay:.15s">
      <div class="glass flex items-center gap-6 rounded-3xl p-6">
        <div class="relative h-[120px] w-[120px] shrink-0">${ringkasanRing(n)}</div>
        <div>
          <p class="text-[13px] text-white/55">${n.total} ruas · ${aman(d.prov)}</p>
          <p class="mt-1 text-[17px] font-semibold leading-snug">${n.verif === n.total ? 'Semua ruas sudah terverifikasi'
            : n.dikirim + n.verif === n.total ? 'Semua ruas sudah dikirim' : (n.total - n.dikirim - n.verif) + ' ruas menunggu pemeriksaan Anda'}</p>
        </div>
      </div>
      <div class="glass grid grid-cols-2 gap-3 rounded-3xl p-5 sm:grid-cols-4">
        ${['kembali', 'dikirim', 'verif', 'belum'].map(st => `
          <div class="rounded-2xl px-4 py-3" style="background:rgb(${STATUS[st].rgb} / .09);border:1px solid rgb(${STATUS[st].rgb} / .25)">
            <p class="text-[24px] font-semibold tabular-nums" style="color:rgb(${STATUS[st].rgb})">${st === 'belum' ? n.belum + n.draf : n[st]}</p>
            <p class="mt-0.5 text-[11.5px] leading-snug text-white/60">${st === 'belum' ? 'Belum dikirim' : STATUS[st].label}</p>
          </div>`).join('')}
      </div>
    </div>

    <div class="konf-muncul mt-9 flex flex-wrap items-center justify-between gap-3" style="animation-delay:.18s">
      <p class="text-[13px] text-white/55">${d.ruas.length} ruas${d.ruas.length > 1 ? ' — tiap kartu diberi warna berbeda' : ''}</p>
      <button type="button" onclick="KONF.ulangSemua()" ${SIBUK ? 'disabled' : ''}
        class="inline-flex items-center gap-2 rounded-full border border-rose-400/40 px-4 py-2 text-[12.5px] font-semibold text-rose-200 transition hover:bg-rose-500/10 disabled:opacity-40">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="h-3.5 w-3.5"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
        Hapus isian &amp; ulang input</button>
    </div>
    <div id="konfDaftar" class="mt-4 space-y-4">
      ${d.ruas.map((r, i) => kartuPemda(kunci, r, i)).join('')}
    </div>`;
}

function barMini(label, nilai, warna) {
  const p = Math.max(0, Math.min(100, Number(nilai) || 0));
  return `<div class="min-w-[110px] flex-1">
    <div class="flex items-baseline justify-between text-[11px] text-white/50"><span>${label}</span><span class="tabular-nums text-white/80">${fmtPersen(nilai)}</span></div>
    <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div class="bar-anim h-full rounded-full" style="width:${p}%;background:${warna}"></div></div>
  </div>`;
}

function kepalaKartu(kunci, r, st, buka, fungsi, i, skor) {
  const j = jawabanPemda(kunci, r.id);
  const fisik = j && j.f && j.f.fisik && j.f.fisik.s === 'ubah' && j.f.fisik.v != null && j.f.fisik.ok !== false ? j.f.fisik.v : r.e.fisik;
  const keu = j && j.f && j.f.keu && j.f.keu.s === 'ubah' && j.f.keu.v != null && j.f.keu.ok !== false ? j.f.keu.v : r.e.keu;
  const aksen = aksenKartu(kunci, i);
  return `<button type="button" onclick="${fungsi}" aria-expanded="${buka}"
      class="flex w-full flex-wrap items-center gap-x-5 gap-y-3 px-5 py-5 text-left md:px-6">
    <div class="min-w-[220px] flex-[2]">
      <p class="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">${aksen
        ? `<span class="konf-nomor">Ruas ${i + 1}</span>` : ''}<span>${aman(r.rin)} · No. ${aman(r.kode)}</span></p>
      <h3 class="mt-1 text-[17px] font-semibold leading-snug">${aman(r.nama)}</h3>
      <p class="mt-1 text-[12.5px] text-white/50">${r.vol != null ? aman(String(r.vol).replace('.', ',')) + ' ' + aman(r.sat || '') + ' · ' : ''}Pagu ${fmtRp(r.pagu)}</p>
    </div>
    <div class="flex ${skor ? 'min-w-[340px] flex-[2]' : 'min-w-[240px] flex-[1.4]'} flex-wrap gap-4">
      ${barMini('Fisik', fisik, 'rgb(45 212 191)')}
      ${barMini('Keuangan', keu, 'rgb(129 140 248)')}
      ${skor ? barMini('Progres verifikasi', skor.persen, 'rgb(251 191 36)') : ''}
    </div>
    <div class="flex items-center gap-3">
      ${chip(st)}
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
        class="konf-panah h-5 w-5 shrink-0 text-white/50 ${buka ? 'rotate-180' : ''}"><path d="M6 9l6 6 6-6"/></svg>
    </div>
  </button>`;
}

function kartuPemda(kunci, r, i) {
  const st = statusRuas(kunci, r.id);
  const buka = BUKA.has(r.id);
  return `<article id="konf-${aman(r.id)}" ${atributKartu(kunci, st, i, 0.2)}>
    ${kepalaKartu(kunci, r, st, buka, `KONF.buka('${aman(r.id)}')`, i)}
    ${buka ? `<div class="konf-isi border-t border-white/10 px-5 pb-6 pt-5 md:px-6">${st === 'verif' ? isiTerkunci(kunci, r) : isiPemda(kunci, r, st)}</div>` : ''}
  </article>`;
}

function atributKartu(kunci, st, i, jeda) {
  const aksen = aksenKartu(kunci, i);
  return `class="glass konf-kartu konf-muncul overflow-hidden rounded-3xl${aksen ? ' konf-kartu--aksen' : ''}"
    style="--st:${STATUS[st].rgb};${aksen ? `--aksen:${aksen};` : ''}animation-delay:${(jeda + i * 0.05).toFixed(2)}s"`;
}

function catatanPusat(kunci, r) {
  const p = putusanPusat(kunci, r.id);
  if (!p) return '';
  const kembali = p.status === 'dikembalikan';
  const warna = kembali ? '251 113 133' : '52 211 153';
  return `<div class="mb-5 rounded-2xl px-4 py-3.5" style="background:rgb(${warna} / .1);border:1px solid rgb(${warna} / .35)">
    <p class="text-[12px] font-semibold" style="color:rgb(${warna})">${kembali ? 'Catatan verifikator: mohon diperbaiki' : 'Hasil verifikasi'}${p.oleh && p.oleh.nama ? ' · ' + aman(p.oleh.nama) : ''}</p>
    ${!kembali && p.balai && p.balai.nama ? `<p class="mt-1 text-[12.5px] text-white/70">Diverifikasi oleh ${aman(namaBalai(p.balai))}${p.balai.nip ? ' · NIP ' + aman(p.balai.nip) : ''}</p>` : ''}
    ${p.catatan ? `<p class="mt-1.5 text-[13.5px] leading-[1.65] text-white/85">${aman(p.catatan)}</p>` : ''}
    ${p.tl ? `<p class="mt-1.5 text-[13px] leading-[1.65] text-white/70"><span class="text-white/45">Tindak lanjut:</span> ${aman(p.tl)}</p>` : ''}
  </div>`;
}

/** Keterangan foto menurut ekspor eMon, bila datanya ada. */
const fotoEmon = (r, i) => !Array.isArray(r.foto) || r.foto[i] == null ? ''
  : ` · eMon: <span class="${r.foto[i] ? 'text-emerald-300/90' : 'text-rose-300/90'}">${r.foto[i] ? 'ada' : 'belum upload'}</span>`;

/** "Nama, Gelar" seperti ditulis pada berita acara. */
const namaBalai = b => [b.nama, b.gelar].map(x => String(x || '').trim()).filter(Boolean).join(', ');

const IKON_CENTANG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" class="h-3 w-3"><path d="M20 6 9 17l-5-5"/></svg>';
const IKON_SERU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" class="h-3 w-3"><path d="M12 7v6M12 17h.01"/></svg>';

/** Isian angka perbaikan satu baris: kotak isian + tombol Submit selama
    belum dikonfirmasi; setelah di-submit berganti ringkasan rapi. */
function panelPerbaikan(r, c, a, id) {
  if (a.ok && a.v != null) {
    return `<div class="konf-perbaikan konf-perbaikan--ok">
      <span class="konf-perbaikan__ikon">${IKON_CENTANG}</span>
      <div class="min-w-0 flex-1">
        <p class="text-[11.5px] font-medium text-emerald-200/85">${c.tipe === 'tgl' ? 'Tanggal PHO tercatat' : 'Angka perbaikan tercatat'}</p>
        <p class="mt-0.5 text-[16px] font-semibold tabular-nums text-white">${fmtNilai(c.tipe, a.v)}</p>
      </div>
      <button type="button" onclick="KONF.ubahLagi('${id}','${c.k}')" class="rounded-full border border-white/20 px-3.5 py-1.5 text-[12px] font-medium text-white/80 transition hover:bg-white/10">Ubah</button>
    </div>`;
  }
  const enter = `onkeydown="if(event.key==='Enter'){event.preventDefault();KONF.terapkan('${id}','${c.k}')}"`;
  const kotak = c.tipe === 'tgl'
    ? `<input type="date" value="${aman(a.teks)}" oninput="KONF.isi('${id}','${c.k}',this.value)" ${enter}
         aria-label="Tanggal PHO ${aman(r.nama)}" class="konf-angka__isian" />`
    : `${c.tipe === 'rp' ? '<span class="konf-angka__imbuh">Rp</span>' : ''}
       <input type="text" inputmode="${c.tipe === 'rp' ? 'numeric' : 'decimal'}" autocomplete="off" value="${aman(a.teks)}"
         placeholder="${c.tipe === 'rp' ? '0' : '0,00'}" oninput="KONF.ketik(this,'${id}','${c.k}')" ${enter}
         aria-label="${c.label} terbaru ${aman(r.nama)}" class="konf-angka__isian tabular-nums" />
       ${c.tipe === 'persen' ? '<span class="konf-angka__imbuh">%</span>' : ''}`;
  return `<div class="konf-perbaikan">
    <p class="text-[11.5px] font-medium text-white/55">${c.tipe === 'tgl' ? 'Tanggal PHO' : c.tipe === 'rp' ? 'Nilai terbaru (angka saja)' : 'Persen terbaru (angka saja)'}</p>
    <div class="mt-1.5 flex flex-wrap items-stretch gap-2">
      <div class="konf-angka ${a.galat ? 'konf-angka--galat' : ''}">${kotak}</div>
      <button type="button" onclick="KONF.terapkan('${id}','${c.k}')" ${SIBUK ? 'disabled' : ''} class="konf-submit">Submit</button>
    </div>
  </div>`;
}

function isiPemda(kunci, r, st) {
  const w = salinanKerja(kunci, r);
  const id = aman(r.id);
  const baris = KOLOM.map(c => {
    const a = w.f[c.k];
    const emon = c.tipe === 'tgl'
      ? (r.e.pho ? aman(r.e.pho) : 'Belum ada BA PHO')
      : fmtNilai(c.tipe, r.e[c.k]);
    const opsi = c.tipe === 'tgl'
      ? [['belum', 'Belum PHO'], ['sudah', 'Sudah PHO']]
      : [['ok', 'Sesuai'], ['ubah', 'Perbarui']];
    const perbaikan = c.tipe === 'tgl' ? a.s === 'sudah' : a.s === 'ubah';
    const tercatat = perbaikan && a.ok && a.v != null;
    const galat = w.galat[c.k];
    return `<div class="konf-baris py-4">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <div class="min-w-0">
          <p class="text-[13.5px] font-medium">${c.label}${c.ket ? ` <span class="text-[11.5px] font-normal text-white/40">${c.ket}</span>` : ''}</p>
          <p class="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-white/45">eMon:
            <span class="tabular-nums ${tercatat && c.tipe !== 'tgl' ? 'text-white/40 line-through decoration-white/30' : 'text-white/75'}">${emon}</span>
            ${tercatat ? `<span class="text-amber-300/80">→</span><span class="font-semibold tabular-nums text-amber-200">${fmtNilai(c.tipe, a.v)}</span>` : ''}
            ${c.k === 'fisik' && r.e3 ? `<span class="text-white/35">(TW III: ${fmtPersen(r.e3.fisik)})</span>` : ''}
          </p>
        </div>
        <div class="konf-segmen" role="radiogroup" aria-label="${c.label}">
          ${opsi.map(([s, t]) => `<button type="button" role="radio" aria-checked="${a.s === s}" onclick="KONF.pilih('${id}','${c.k}','${s}')"
              class="konf-segmen__opsi ${a.s === s ? 'on' : ''} ${s === 'ok' || s === 'belum' ? 'konf-segmen__opsi--ok' : ''}">${t}</button>`).join('')}
        </div>
      </div>
      <div class="konf-input-wadah ${perbaikan ? 'buka' : ''}">
        <div>${perbaikan ? panelPerbaikan(r, c, { ...a, galat }, id) : ''}</div>
      </div>
      ${galat ? `<p class="mt-2 text-[12px] font-medium text-rose-300">${aman(galat)}</p>` : ''}
    </div>`;
  }).join('');

  const lk = LK.map((t, i) => {
    const on = !!w.lk[i];
    return `<button type="button" role="switch" aria-checked="${on}" onclick="KONF.lk('${id}',${i})"
        title="Klik untuk menandai ${on ? 'belum lengkap (merah)' : 'lengkap (hijau)'}"
        class="konf-lk ${on ? 'konf-lk--ok' : 'konf-lk--kurang'}">
      <span class="konf-lk__ikon">${on ? IKON_CENTANG : IKON_SERU}</span>${t}
      <span class="konf-lk__ket">${on ? 'Lengkap' : 'Belum'}</span></button>`;
  }).join('');
  const lkBeda = w.lk.some((x, i) => !!x !== !!r.lk[i]);
  const adaJawaban = !!jawabanPemda(kunci, r.id);

  return `${catatanPusat(kunci, r)}
    ${w.dariCadangan ? `<div class="mb-4 rounded-2xl border border-amber-300/35 bg-amber-400/10 px-4 py-3 text-[12.5px] leading-[1.6] text-amber-100">
      Isian ini dipulihkan dari perangkat Anda karena penyimpanan terakhir ke server gagal. Klik <strong>Simpan draf</strong> atau <strong>Kirim</strong> untuk mencoba lagi.</div>` : ''}
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="max-w-[560px] text-[13px] leading-[1.6] text-white/60">Periksa lima isian berikut. Bila angka berubah, pilih <strong class="font-semibold text-white/85">Perbarui</strong>, ketik angkanya, lalu klik <strong class="font-semibold text-white/85">Submit</strong>.</p>
      <button type="button" onclick="KONF.semuaSesuai('${id}')" class="rounded-full border border-teal-300/40 px-4 py-2 text-[12.5px] font-semibold text-teal-200 transition hover:bg-teal-400/10">Tandai semua sesuai eMon</button>
    </div>
    <div class="mt-1 divide-y divide-white/[.07]">${baris}</div>

    <div class="mt-5">
      <p id="konf-sebab-judul-${id}" class="text-[13.5px] font-medium">Kendala atau permasalahan <span class="font-normal text-white/40">(bila ada)</span></p>
      <p class="mt-0.5 text-[12px] leading-[1.6] text-white/50">Pilih semua penyebab yang terjadi; boleh lebih dari satu. ${w.penyebab.length
        ? `<span class="text-white/70">${w.penyebab.length} dipilih.</span>` : ''}</p>
      <div class="mt-2.5 flex flex-wrap gap-2" role="group" aria-labelledby="konf-sebab-judul-${id}">${PENYEBAB.map((p, i) => {
        const on = w.penyebab.includes(p);
        return `<button type="button" aria-pressed="${on}" onclick="KONF.penyebab('${id}',${i})"
          class="konf-sebab ${on ? 'konf-sebab--on' : ''}">${on ? IKON_CENTANG : ''}${aman(p)}</button>`;
      }).join('')}</div>
      <label for="konf-kendala-${id}" class="mt-3 block text-[12.5px] text-white/60">Uraian kendala</label>
      <textarea id="konf-kendala-${id}" rows="3" oninput="KONF.kendala('${id}',this.value)" placeholder="Mis. aspal terlambat datang tiga minggu karena stok di pemasok habis"
        class="konf-input mt-1.5 w-full resize-y leading-[1.6]">${aman(w.kendala)}</textarea>
    </div>

    <div class="mt-5">
      <p class="text-[13.5px] font-medium">Kelengkapan di aplikasi eMonitoring</p>
      <p class="mt-0.5 text-[12px] leading-[1.6] text-white/50">Klik tiap item untuk memverifikasi: <span class="text-emerald-300">hijau</span> = sudah lengkap di eMon, <span class="text-rose-300">merah</span> = belum lengkap.${lkBeda ? ' <span class="text-amber-200/90">Berbeda dari catatan eMon.</span>' : ''}</p>
      <div class="mt-2.5 flex flex-wrap gap-2">${lk}</div>
    </div>

    <div class="mt-5">
      <p class="text-[13.5px] font-medium">Foto kegiatan di eMonitoring</p>
      <p class="mt-0.5 text-[12px] leading-[1.6] text-white/50">Untuk tiap tahap, pilih <strong class="font-semibold text-white/80">Ada</strong> bila fotonya sudah diunggah ke eMon. Verifikator akan mencocokkannya.</p>
      <div class="mt-2.5 grid gap-2 sm:grid-cols-3">${FOTO.map((f, i) => {
        const v = w.foto[i];
        const galat = w.galat['foto' + i];
        return `<div class="rounded-2xl px-3.5 py-3 ${galat ? 'bg-rose-500/10 ring-1 ring-rose-400/50' : 'bg-white/[.035]'}">
          <p class="text-[13px] font-medium">${f.label}</p>
          <p class="text-[11.5px] text-white/45">${f.ket}${fotoEmon(r, i)}</p>
          <div class="konf-segmen konf-segmen--kecil mt-2.5" role="radiogroup" aria-label="${f.label}">
            <button type="button" role="radio" aria-checked="${v === 1}" onclick="KONF.foto('${id}',${i},1)" class="konf-segmen__opsi konf-segmen__opsi--ok ${v === 1 ? 'on' : ''}">Ada</button>
            <button type="button" role="radio" aria-checked="${v === 0}" onclick="KONF.foto('${id}',${i},0)" class="konf-segmen__opsi ${v === 0 ? 'on' : ''}">Belum</button>
          </div>
        </div>`;
      }).join('')}</div>
      ${FOTO.some((_, i) => w.galat['foto' + i]) ? '<p class="mt-2 text-[12px] font-medium text-rose-300">Pilih Ada atau Belum untuk tiap foto.</p>' : ''}
    </div>

    <div id="konf-galat-${id}" class="mt-4 hidden rounded-2xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-[13px] leading-[1.6] text-rose-200"></div>

    <div class="mt-6 flex flex-wrap items-center justify-end gap-3">
      ${adaJawaban ? `<button type="button" onclick="KONF.ulangRuas('${id}')" ${SIBUK ? 'disabled' : ''}
        class="mr-auto rounded-full px-3 py-2.5 text-[12.5px] font-medium text-rose-200/80 transition hover:bg-rose-500/10 hover:text-rose-200 disabled:opacity-40">Kosongkan ruas ini</button>` : ''}
      ${st === 'dikirim' ? `<p class="${adaJawaban ? '' : 'mr-auto'} text-[12.5px] text-sky-200/80">Sudah terkirim. Perubahan akan dikirim ulang.</p>` : ''}
      <button type="button" onclick="KONF.simpan('${id}',false)" ${SIBUK ? 'disabled' : ''}
        class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10 disabled:opacity-40">Simpan draf</button>
      <button type="button" onclick="KONF.simpan('${id}',true)" ${SIBUK ? 'disabled' : ''}
        class="cta-glow inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-[13px] font-semibold text-black disabled:opacity-40">
        ${SIBUK === r.id ? '<span class="konf-putar"></span>Menyimpan…' : st === 'kembali' ? 'Kirim perbaikan' : 'Kirim ke verifikator'}
      </button>
    </div>`;
}

/** Ringkasan baca-saja: dipakai pemda setelah ruasnya terverifikasi. */
function isiTerkunci(kunci, r) {
  const j = jawabanPemda(kunci, r.id);
  const p = putusanPusat(kunci, r.id);
  const nilai = c => {
    const a = j && j.f && j.f[c.k];
    if (c.tipe === 'tgl') return a && a.s === 'sudah' ? fmtTgl(a.v) : (r.e.pho || 'Belum PHO');
    return a && a.s === 'ubah' ? fmtNilai(c.tipe, a.v) : fmtNilai(c.tipe, r.e[c.k]);
  };
  const kes = (p && p.kes) || kesAwal(kunci, r);
  const lk = lkAkhir(j, r);
  const foto = (j && j.foto) || [];
  const cek = (p && p.foto) || [];
  return `${catatanPusat(kunci, r)}
    <dl class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      ${KOLOM.map(c => `<div class="rounded-2xl bg-white/[.04] px-4 py-3"><dt class="text-[11.5px] text-white/50">${c.label}</dt>
        <dd class="mt-1 text-[15px] font-semibold tabular-nums">${nilai(c)}</dd></div>`).join('')}
    </dl>
    <p class="mt-5 text-[12px] text-white/50">Kesesuaian item menurut verifikator</p>
    <div class="mt-2 flex flex-wrap gap-2">${KES.map((t, i) => `<span class="rounded-full px-3 py-1 text-[11.5px] font-medium ${kes[i] === 'S'
        ? 'bg-emerald-400/10 text-emerald-200 ring-1 ring-emerald-400/30' : kes[i] === 'T'
        ? 'bg-rose-400/10 text-rose-200 ring-1 ring-rose-400/30' : 'bg-white/5 text-white/50 ring-1 ring-white/15'}">${t}</span>`).join('')}</div>
    <p class="mt-4 text-[12px] text-white/50">Kelengkapan eMonitoring menurut pemda</p>
    <div class="mt-2 flex flex-wrap gap-2">${LK.map((t, i) => `<span class="konf-lk konf-lk--diam ${lk[i] ? 'konf-lk--ok' : 'konf-lk--kurang'}">
        <span class="konf-lk__ikon">${lk[i] ? IKON_CENTANG : IKON_SERU}</span>${t}</span>`).join('')}</div>
    <p class="mt-4 text-[12px] text-white/50">Foto kegiatan</p>
    <div class="mt-2 flex flex-wrap gap-2">${FOTO.map((f, i) => {
      const ok = foto[i] === 1 && cek[i] !== 'T';
      return `<span class="konf-lk konf-lk--diam ${ok ? 'konf-lk--ok' : 'konf-lk--kurang'}">
        <span class="konf-lk__ikon">${ok ? IKON_CENTANG : IKON_SERU}</span>${f.label}
        <span class="konf-lk__ket">${foto[i] === 1 ? (cek[i] === 'T' ? 'Tidak sesuai' : 'Ada') : 'Belum'}</span></span>`;
    }).join('')}</div>`;
}

/** Kelengkapan eMon versi pemda bila sudah diverifikasinya, selain itu catatan eMon. */
const lkAkhir = (j, r) => (j && Array.isArray(j.lk) && j.lk.length === LK.length ? j.lk : r.lk).map(x => x ? 1 : 0);

/** Penyebab yang dipilih pemda, sudah disaring dari daftar baku. */
const penyebabPemda = j => (j && Array.isArray(j.penyebab) ? j.penyebab : []).filter(p => PENYEBAB.includes(p));

/** Kendala pemda dalam satu kalimat: penyebab terpilih, lalu uraiannya. */
function teksKendala(j) {
  const sebab = penyebabPemda(j).join('; ');
  const urai = String((j && j.kendala) || '').trim();
  return sebab && urai ? sebab + '. ' + urai : (sebab || urai);
}

/* ── progres verifikasi V1 per ruas ─────────────────────────────────
   Satu poin untuk tiap isian yang sudah memenuhi:
     angka   fisik 100%, keuangan 100%, sudah PHO                 (3)
     foto    tiap tahap yang dicocokkan V1 "Sesuai"              (3)
     eMon    tiap kelengkapan yang lengkap, kecuali justifikasi  (6)
     item    tiap kesesuaian item "Sesuai"                       (6)
   Isian V1 yang belum disimpan ikut dihitung supaya bar bergerak saat diklik. */
const nilaiPemda = (j, r, k) => {
  const a = j && j.f && j.f[k];
  return a && a.s === 'ubah' && a.v != null && a.ok !== false ? Number(a.v) : Number(r.e[k]);
};
function skorRuas(kunci, r) {
  const j = jawabanPemda(kunci, r.id);
  const p = PUTUS[r.id] || putusanPusat(kunci, r.id);
  const kes = (p && Array.isArray(p.kes) ? p.kes : kesAwal(kunci, r));
  const foto = (p && Array.isArray(p.foto)) ? p.foto : [];
  const pho = j && j.f && j.f.pho && j.f.pho.s ? j.f.pho.s === 'sudah' : !!r.e.pho;
  const lk = lkAkhir(j, r);
  const kelompok = [
    { label: 'Angka', isi: [nilaiPemda(j, r, 'fisik') >= 100, nilaiPemda(j, r, 'keu') >= 100, pho] },
    { label: 'Foto', isi: FOTO.map((_, i) => foto[i] === 'S') },
    { label: 'Kelengkapan', isi: LK.map((t, i) => LK_TANPA_POIN.includes(t) ? null : !!lk[i]).filter(x => x !== null) },
    { label: 'Item', isi: KES.map((_, i) => kes[i] === 'S') }
  ].map(g => ({ label: g.label, dapat: g.isi.filter(Boolean).length, dari: g.isi.length }));
  const dapat = kelompok.reduce((s, g) => s + g.dapat, 0);
  const dari = kelompok.reduce((s, g) => s + g.dari, 0);
  return { dapat, dari, persen: dari ? Math.round(dapat / dari * 100) : 0, kelompok };
}

/** Kesesuaian item awal: hasil verifikasi TW III ruas yang sama, bila ada. */
function kesAwal(kunci, r) {
  const lama = ((SEBELUM[kunci] || {}).ruas || {})[r.id];
  return (lama && Array.isArray(lama.kes) && lama.kes.length === KES.length ? lama.kes : r.kes || KES.map(() => '')).slice();
}

/** Gambar ulang satu kartu. Kartu yang sekadar berubah isinya digambar
    `diam` — animasi masuk hanya untuk kartu yang baru dibuka, supaya klik
    Sesuai/Perbarui tidak membuat seluruh kartu berkedip. */
function gambarUlangKartu(id, animasi) {
  const kunci = PILIH || kunciSaya();
  const d = DATA[kunci];
  const r = d && d.ruas.find(x => x.id === id);
  const lama = el('#konf-' + CSS.escape(id));
  if (!r || !lama) return;
  const i = d.ruas.indexOf(r);
  const tmp = document.createElement('div');
  tmp.innerHTML = PILIH && iniPusat() ? kartuPusat(kunci, r, i) : kartuPemda(kunci, r, i);
  const baru = tmp.firstElementChild;
  baru.classList.remove('konf-muncul');
  if (!animasi) baru.classList.add('konf-diam');
  lama.replaceWith(baru);
  return baru;
}

function pilih(id, k, s) {
  const kunci = kunciSaya(), r = DATA[kunci].ruas.find(x => x.id === id);
  const w = salinanKerja(kunci, r);
  w.f[k].s = s;
  delete w.galat[k];
  const sebelumnya = el(`#konf-${CSS.escape(id)}`);
  const bukaLama = sebelumnya ? els(`#konf-${CSS.escape(id)} .konf-input-wadah`).map(x => x.classList.contains('buka')) : [];
  if (s === 'ok' || s === 'belum') { w.f[k].v = null; w.f[k].teks = ''; w.f[k].ok = false; }
  const kartu = gambarUlangKartu(id);
  if (!kartu) return;
  /* Kotak isian yang baru dibuka digambar tertutup dulu, lalu dibuka pada
     bingkai berikutnya, supaya peralihannya terlihat — begitu pula yang ditutup. */
  const idx = KOLOM.findIndex(c => c.k === k);
  const wadah = kartu.querySelectorAll('.konf-input-wadah')[idx];
  if (wadah && bukaLama[idx] !== undefined && bukaLama[idx] !== wadah.classList.contains('buka')) {
    const akhir = wadah.classList.contains('buka');
    wadah.classList.toggle('buka', !akhir);
    void wadah.offsetHeight;
    requestAnimationFrame(() => wadah.classList.toggle('buka', akhir));
  }
  if (s === 'ubah' || s === 'sudah') fokusIsian(kartu, k);
}

function fokusIsian(kartu, k) {
  const idx = KOLOM.findIndex(c => c.k === k);
  const wadah = kartu && kartu.querySelectorAll('.konf-input-wadah')[idx];
  const masuk = wadah && wadah.querySelector('input');
  if (masuk) {
    masuk.focus({ preventScroll: true });
    try { masuk.setSelectionRange(masuk.value.length, masuk.value.length); } catch (e) {}
  }
}

/** Tanggal PHO (kotak tanggal bawaan peramban). */
function isi(id, k, nilai) {
  const kunci = kunciSaya(), r = DATA[kunci].ruas.find(x => x.id === id);
  const w = salinanKerja(kunci, r);
  w.f[k].teks = nilai;
  w.f[k].v = nilai || null;
  w.f[k].ok = false;
}

/** Angka rupiah/persen: ketikan dirapikan, lalu dibaca menjadi angka. */
function ketik(inp, id, k) {
  const kunci = kunciSaya(), r = DATA[kunci].ruas.find(x => x.id === id);
  const w = salinanKerja(kunci, r);
  const c = KOLOM.find(x => x.k === k);
  rapikanKetikan(c.tipe, inp);
  w.f[k].teks = inp.value;
  w.f[k].v = bacaAngka(c.tipe, inp.value);
  w.f[k].ok = false;
  const kotak = inp.closest('.konf-angka');
  if (kotak && w.galat[k]) { delete w.galat[k]; kotak.classList.remove('konf-angka--galat'); }
}

/** Tombol Submit pada satu angka perbaikan: diperiksa, dicatat, lalu
    langsung disimpan sebagai draf supaya tidak hilang. */
function terapkan(id, k) {
  const kunci = kunciSaya(), r = DATA[kunci].ruas.find(x => x.id === id);
  const w = salinanKerja(kunci, r);
  const c = KOLOM.find(x => x.k === k);
  const g = salahNilai(c.tipe, w.f[k].v);
  if (g) {
    w.galat[k] = g;
    fokusIsian(gambarUlangKartu(id), k);
    return;
  }
  delete w.galat[k];
  w.f[k].ok = true;
  gambarUlangKartu(id);
  simpan(id, false, true);
}

function ubahLagi(id, k) {
  const kunci = kunciSaya(), r = DATA[kunci].ruas.find(x => x.id === id);
  salinanKerja(kunci, r).f[k].ok = false;
  fokusIsian(gambarUlangKartu(id), k);
}

/** Kelengkapan eMon: pemda menandai sendiri hijau (lengkap) atau merah. */
function lk(id, i) {
  const kunci = kunciSaya(), r = DATA[kunci].ruas.find(x => x.id === id);
  const w = salinanKerja(kunci, r);
  w.lk[i] = w.lk[i] ? 0 : 1;
  gambarUlangKartu(id);
}

/** Foto kegiatan per tahap: 1 = ada di eMon, 0 = belum. */
function foto(id, i, v) {
  const kunci = kunciSaya(), r = DATA[kunci].ruas.find(x => x.id === id);
  const w = salinanKerja(kunci, r);
  w.foto[i] = v;
  delete w.galat['foto' + i];
  gambarUlangKartu(id);
}

function kendala(id, nilai) {
  const kunci = kunciSaya(), r = DATA[kunci].ruas.find(x => x.id === id);
  salinanKerja(kunci, r).kendala = nilai;
}

/** Pilih atau lepas satu penyebab kendala. */
function penyebab(id, i) {
  const kunci = kunciSaya(), r = DATA[kunci].ruas.find(x => x.id === id);
  const w = salinanKerja(kunci, r);
  const p = PENYEBAB[i];
  if (!p) return;
  if (w.penyebab.includes(p)) w.penyebab = w.penyebab.filter(x => x !== p);
  else w.penyebab = [...w.penyebab, p];
  const kartu = gambarUlangKartu(id);
  const tombol = kartu && kartu.querySelectorAll('.konf-sebab')[i];
  if (tombol) tombol.focus();
}

function semuaSesuai(id) {
  const kunci = kunciSaya(), r = DATA[kunci].ruas.find(x => x.id === id);
  const w = salinanKerja(kunci, r);
  KOLOM.forEach(c => {
    if (c.tipe === 'tgl') { if (!w.f.pho.s) w.f.pho = { s: r.e.pho ? 'sudah' : 'belum', v: null, teks: '', ok: false }; }
    else w.f[c.k] = { s: 'ok', v: null, teks: '', ok: false };
  });
  /* BA PHO yang sudah terunggah tetap butuh tanggalnya; selain itu cukup "Belum". */
  if (w.f.pho.s === 'sudah' && !(w.f.pho.ok && w.f.pho.v)) w.galat = { pho: 'eMon mencatat BA PHO sudah terunggah. Isi tanggal PHO-nya, lalu Submit.' };
  else w.galat = {};
  gambarUlangKartu(id);
}

function tampilGalat(id, pesan) {
  const kotak = el('#konf-galat-' + CSS.escape(id));
  if (!kotak) { toast(pesan); return; }
  kotak.innerHTML = pesan;
  kotak.classList.remove('hidden');
  kotak.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/** Pesan galat penyimpanan yang bisa ditindaklanjuti pengguna. */
function pesanGagal(e) {
  if (e && e.code === 'permission-denied') {
    return '<strong>Gagal menyimpan: server menolak (izin ditolak).</strong> Aturan Firestore terbaru untuk menu Konfirmasi Data belum '
      + 'di-<em>Publish</em> di Firebase Console, atau sesi masuk Anda sudah kedaluwarsa. Isian Anda sudah disimpan sementara di perangkat ini — '
      + 'coba keluar lalu masuk lagi; bila masih gagal, hubungi admin PFID.';
  }
  if (e && (e.code === 'unavailable' || e.code === 'deadline-exceeded')) {
    return '<strong>Gagal menyimpan: koneksi ke server terputus.</strong> Isian Anda disimpan sementara di perangkat ini. Periksa internet lalu coba lagi.';
  }
  return '<strong>Gagal menyimpan.</strong> ' + aman((e && (e.message || e.code)) || 'Periksa koneksi internet.') + ' Isian Anda disimpan sementara di perangkat ini.';
}

async function simpan(id, kirim, senyap) {
  if (SIBUK) return;
  const kunci = kunciSaya(), d = DATA[kunci], r = d.ruas.find(x => x.id === id);
  const w = salinanKerja(kunci, r);
  if (kirim) {
    w.galat = {};
    KOLOM.forEach(c => {
      const a = w.f[c.k];
      if (!a.s) { w.galat[c.k] = c.tipe === 'tgl' ? 'Pilih sudah atau belum PHO.' : 'Pilih Sesuai atau Perbarui.'; return; }
      if (a.s === 'ubah' || a.s === 'sudah') {
        const g = salahNilai(c.tipe, a.v);
        if (g) w.galat[c.k] = g;
        else if (!a.ok) w.galat[c.k] = 'Klik Submit untuk mengonfirmasi angka perbaikan ini.';
      }
    });
    w.foto.forEach((v, i) => { if (v !== 0 && v !== 1) w.galat['foto' + i] = 'Pilih Ada atau Belum.'; });
    if (Object.keys(w.galat).length) {
      gambarUlangKartu(id);
      tampilGalat(id, Object.keys(w.galat).length + ' isian belum lengkap. Periksa tanda merah di atas.');
      return;
    }
  }
  const f = {};
  KOLOM.forEach(c => {
    const a = w.f[c.k];
    if (!a.s) return;
    const pakaiNilai = a.s === 'ubah' || a.s === 'sudah';
    f[c.k] = { s: a.s, v: pakaiNilai ? (a.v == null ? null : a.v) : null, ok: pakaiNilai ? !!a.ok : true };
  });
  const lama = jawabanPemda(kunci, id);
  const isiBaru = {
    f, lk: w.lk.slice(), foto: w.foto.slice(), kendala: w.kendala.trim(), penyebab: w.penyebab.slice(),
    status: kirim ? 'dikirim' : (lama && lama.status === 'dikirim' ? 'dikirim' : 'draf'),
    dikirimAt: kirim ? Date.now() : ((lama && lama.dikirimAt) || null),
    diubahAt: Date.now()
  };
  SIBUK = id;
  gambarUlangKartu(id);
  try {
    await tulisRuas(COL_PEMDA, kunci, id, isiBaru);
    SIBUK = '';
    delete EDIT[id];
    tulisCadangan(kunci, id, null);
    if (kirim) {
      BUKA.delete(id);
      const berikut = d.ruas.find(x => x.id !== id && ['belum', 'draf', 'kembali'].includes(statusRuas(kunci, x.id)));
      if (berikut) BUKA.add(berikut.id);
      toast(berikut ? 'Terkirim ke verifikator. Lanjut ke ruas berikutnya.' : 'Terkirim. Semua ruas sudah Anda periksa.');
      if (!berikut && window.TUTOR) window.TUTOR.setelahKonfirmasi(hitungDaerah(kunci));
      renderPemda();
      if (berikut) setTimeout(() => {
        const k = el('#konf-' + CSS.escape(berikut.id));
        if (k) k.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }, 120);
    } else {
      toast(senyap ? 'Perbaikan tersimpan.' : 'Draf tersimpan.');
      gambarUlangKartu(id);
    }
    tandaiNav();
  } catch (e) {
    console.error('[MonevDAK] konfirmasi gagal disimpan:', e);
    SIBUK = '';
    tulisCadangan(kunci, id, isiBaru);
    gambarUlangKartu(id);
    tampilGalat(id, pesanGagal(e));
  }
}

/* ── Hapus isian (ulang input) ───────────────────────────────── */

/** Dialog konfirmasi sederhana. Mengembalikan Promise<boolean>. */
function tanya(judul, isi, tombol) {
  return new Promise(selesai => {
    const lapis = document.createElement('div');
    lapis.className = 'konf-dialog';
    lapis.innerHTML = `<div class="konf-dialog__kotak" role="alertdialog" aria-modal="true" aria-labelledby="konfDialogJudul">
        <h2 id="konfDialogJudul" class="text-[18px] font-semibold">${judul}</h2>
        <p class="mt-2 text-[13.5px] leading-[1.7] text-white/65">${isi}</p>
        <div class="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" data-jawab="0" class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10">Batal</button>
          <button type="button" data-jawab="1" class="rounded-full bg-rose-500 px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-rose-400">${tombol}</button>
        </div>
      </div>`;
    const tutup = v => { document.removeEventListener('keydown', esc); lapis.remove(); selesai(v); };
    const esc = e => { if (e.key === 'Escape') tutup(false); };
    lapis.addEventListener('click', e => {
      if (e.target === lapis) return tutup(false);
      const b = e.target.closest('[data-jawab]');
      if (b) tutup(b.dataset.jawab === '1');
    });
    document.addEventListener('keydown', esc);
    document.body.appendChild(lapis);
    lapis.querySelector('[data-jawab="0"]').focus();
  });
}

/** Pemda mengosongkan isian ruas (yang belum terverifikasi) untuk diisi ulang. */
async function kosongkan(ids, pesanSukses) {
  const kunci = kunciSaya();
  SIBUK = '*';
  try {
    await hapusRuas(COL_PEMDA, kunci, ids.filter(id => jawabanPemda(kunci, id)));
    ids.forEach(id => { delete EDIT[id]; tulisCadangan(kunci, id, null); });
    SIBUK = '';
    toast(pesanSukses);
    renderPemda();
    tandaiNav();
  } catch (e) {
    console.error('[MonevDAK] isian gagal dihapus:', e);
    SIBUK = '';
    renderPemda();
    toast(e && e.code === 'permission-denied'
      ? 'Gagal menghapus: server menolak. Aturan Firestore terbaru belum di-Publish.'
      : 'Gagal menghapus: ' + ((e && (e.message || e.code)) || 'periksa koneksi.'));
  }
}

async function ulangRuas(id) {
  if (SIBUK) return;
  const kunci = kunciSaya(), r = DATA[kunci].ruas.find(x => x.id === id);
  const ok = await tanya('Kosongkan isian ruas ini?',
    `Semua isian untuk <strong class="text-white">${aman(r.nama)}</strong> (angka perbaikan, kelengkapan, foto, dan kendala) dihapus, dan statusnya kembali “Belum diperiksa”. Ruas lain tidak tersentuh.`,
    'Kosongkan');
  if (!ok) return;
  BUKA = new Set([id]);
  kosongkan([id], 'Isian ruas dikosongkan. Silakan isi ulang.');
}

async function ulangSemua() {
  if (SIBUK) return;
  const kunci = kunciSaya(), d = DATA[kunci];
  const bisa = d.ruas.filter(r => statusRuas(kunci, r.id) !== 'verif').map(r => r.id);
  const terisi = bisa.filter(id => jawabanPemda(kunci, id) || EDIT[id]);
  if (!terisi.length) { toast('Belum ada isian yang perlu dihapus.'); return; }
  const verif = d.ruas.length - bisa.length;
  const ok = await tanya('Hapus semua isian dan ulang input?',
    `Isian ${terisi.length} ruas di <strong class="text-white">${aman(d.kab)}</strong> akan dihapus, termasuk yang sudah dikirim ke verifikator, dan Anda mengisi ulang dari awal.`
    + (verif ? ` ${verif} ruas yang sudah terverifikasi tidak ikut dihapus.` : '') + ' Tindakan ini tidak bisa dibatalkan.',
    'Hapus & ulang');
  if (!ok) return;
  BUKA = new Set();
  kosongkan(terisi, 'Isian dihapus. Silakan mulai input ulang.');
}

/** Pusat: kosongkan seluruh data satu daerah (jawaban pemda + verifikasi). */
async function hapusDataDaerah() {
  if (SIBUK || !PILIH) return;
  const kunci = PILIH, d = DATA[kunci];
  const ok = await tanya('Hapus data konfirmasi daerah ini?',
    `Seluruh jawaban pemda <strong class="text-white">${aman(d.kab)}</strong> dan hasil verifikasi pusat untuk ${d.ruas.length} ruas akan dihapus, sehingga pemda mengisi ulang dari awal. Tindakan ini tidak bisa dibatalkan.`,
    'Hapus data');
  if (!ok) return;
  SIBUK = '*';
  try {
    await hapusDaerah(kunci);
    SIBUK = '';
    BUKA = new Set(); PUTUS = {};
    toast('Data ' + d.kab + ' dihapus. Pemda dapat mengisi ulang.');
    renderDetailPusat();
  } catch (e) {
    console.error('[MonevDAK] data daerah gagal dihapus:', e);
    SIBUK = '';
    toast(e && e.code === 'permission-denied'
      ? 'Gagal menghapus: server menolak. Publish ulang firestore.rules di Firebase Console.'
      : 'Gagal menghapus: ' + ((e && (e.message || e.code)) || 'periksa koneksi.'));
  }
}


/* ═══════════════════════════════════════════════════════════════
   5. PUSAT — meninjau dan memverifikasi
   ═══════════════════════════════════════════════════════════════ */
/** Penugasan V1 yang dipilih admin pada saringan verifikator, atau null. */
const tugasTerpilih = () => (MODE_ADMIN && V1_PILIH && (SEMUA_TUGAS || []).find(t => t.email === V1_PILIH)) || null;

function daftarDaerah() {
  const t = tugasTerpilih();
  const daftar = t ? daerahTugas().filter(k => (t.daerah || []).includes(k)) : daerahTugas();
  return daftar.map(kunci => [kunci, DATA[kunci]]).map(([kunci, d]) => {
    const n = hitungDaerah(kunci);
    return { kunci, prov: d.prov, kab: d.kab, n, st: statusDaerah(n) };
  });
}

function renderPusat() {
  if (PILIH && DATA[PILIH]) return renderDetailPusat();
  const semua = daftarDaerah();
  const tot = semua.reduce((a, x) => {
    ['total', 'dikirim', 'verif', 'kembali'].forEach(k => { a[k] += x.n[k]; });
    if (x.n.dikirim + x.n.verif + x.n.kembali > 0) a.daerah++;
    return a;
  }, { total: 0, dikirim: 0, verif: 0, kembali: 0, daerah: 0 });

  const prov = [...new Set(semua.map(x => x.prov))].sort((a, b) => a.localeCompare(b, 'id'));
  const q = SARING.cari.trim().toLowerCase();
  const ba = k => (window.BA4 ? window.BA4.statusBa(k) : '');
  const cocokStatus = x => !SARING.status
    || (SARING.status.startsWith('ba-') ? ba(x.kunci) === SARING.status.slice(3) : x.st === SARING.status);
  const tampil = semua
    .filter(x => (!SARING.prov || x.prov === SARING.prov) && cocokStatus(x)
              && (!q || (x.kab + ' ' + x.prov).toLowerCase().includes(q)))
    /* Yang menunggu tindakan pusat di atas, baru sisanya urut nama. */
    .sort((a, b) => URUT_PUSAT.indexOf(a.st) - URUT_PUSAT.indexOf(b.st) || a.kab.localeCompare(b.kab, 'id'));

  /* Satu kartu per provinsi. Kartunya tertutup supaya daftar 164 daerah
     tidak memanjang; begitu ada saringan atau pencarian, atau provinsinya
     hanya satu, semuanya dibuka karena yang dicari orang adalah barisnya. */
  const grup = prov.map(p => ({ prov: p, daftar: tampil.filter(x => x.prov === p) })).filter(g => g.daftar.length);
  const paksaBuka = !!(q || SARING.prov || SARING.status) || grup.length === 1;
  const terbuka = g => paksaBuka || PROV_BUKA.has(g.prov);
  const adaTertutup = grup.some(g => !terbuka(g));
  const jumlahN = daftar => daftar.reduce((a, x) => {
    Object.keys(a).forEach(k => { a[k] += x.n[k] || 0; });
    return a;
  }, { total: 0, belum: 0, draf: 0, dikirim: 0, kembali: 0, verif: 0 });

  const kartuAngka = (angka, label, rgb, i) => `<div class="glass konf-muncul rounded-3xl p-5" style="animation-delay:${(0.05 * i).toFixed(2)}s">
      <p class="text-[30px] font-semibold tabular-nums leading-none" style="color:rgb(${rgb})">${angka}</p>
      <p class="mt-2 text-[12.5px] text-white/55">${label}</p></div>`;

  const segmen = n => n.total ? URUT_STATUS.map(st => n[st]
      ? `<span class="konf-segbar" style="flex:${n[st]};background:rgb(${STATUS[st].rgb} / ${st === 'belum' ? '.25' : '.85'})" title="${STATUS[st].label}: ${n[st]}"></span>` : '').join('') : '';

  WADAH.innerHTML = `
    ${MODE_ADMIN ? panelKolam() : `<p class="konf-muncul text-[12px] font-semibold uppercase tracking-[0.2em] text-teal-300/80">Verifikator V1 · Triwulan IV</p>
    <h1 class="konf-muncul mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] md:text-[40px]" style="animation-delay:.05s">Daerah yang Anda verifikasi</h1>`}
    <p class="konf-muncul mt-3 text-justify text-[14.5px] leading-[1.7] text-white/60 [hyphens:auto]" lang="id" style="animation-delay:.08s">
      Pemda memeriksa angka eMonitoring per ${TGL_EMON} untuk tiap ruasnya. Tinjau kirimannya, cocokkan foto 0%, 50%, dan 100% dengan eMon,
      isi kesesuaian item dan identitas pejabat balai, lalu verifikasi atau kembalikan dengan catatan.
      Setelah semua ruas sebuah daerah terverifikasi, buka daerahnya untuk menyusun dan menerbitkan berita acara.${!MODE_ADMIN && TUGAS
        ? ` <span class="text-white/45">Penugasan dari admin: ${semua.length} daerah.</span>` : ''}</p>

    <div class="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      ${kartuAngka(tot.daerah + '<span class="text-[16px] text-white/40">/' + semua.length + '</span>', 'Daerah sudah mengirim', '45 212 191', 1)}
      ${kartuAngka(tot.dikirim, 'Ruas menunggu verifikasi', STATUS.dikirim.rgb, 2)}
      ${kartuAngka(tot.verif + '<span class="text-[16px] text-white/40">/' + tot.total + '</span>', 'Ruas terverifikasi', STATUS.verif.rgb, 3)}
      ${kartuAngka(tot.kembali, 'Ruas dikembalikan', STATUS.kembali.rgb, 4)}
    </div>

    <div class="mt-8 flex flex-wrap items-center gap-3">
      ${MODE_ADMIN && (SEMUA_TUGAS || []).length ? `<select onchange="KONF.pilihV1(this.value)" aria-label="Saring verifikator V1" class="glass rounded-full px-5 py-2.5 text-[13px] font-medium text-white outline-none [&>option]:bg-ink">
        <option value="">Semua verifikator V1</option>${(SEMUA_TUGAS || []).map(t => `<option value="${aman(t.email)}" ${V1_PILIH === t.email ? 'selected' : ''}>${aman(t.nama || t.email)}</option>`).join('')}
      </select>` : ''}
      <select onchange="KONF.saring('prov',this.value)" aria-label="Saring provinsi" class="glass rounded-full px-5 py-2.5 text-[13px] font-medium text-white outline-none [&>option]:bg-ink">
        <option value="">Semua provinsi</option>${prov.map(p => `<option ${SARING.prov === p ? 'selected' : ''}>${aman(p)}</option>`).join('')}
      </select>
      <select onchange="KONF.saring('status',this.value)" aria-label="Saring status" class="glass rounded-full px-5 py-2.5 text-[13px] font-medium text-white outline-none [&>option]:bg-ink">
        <option value="">Semua status</option>
        ${['dikirim', 'kembali', 'draf', 'verif', 'belum'].map(st => `<option value="${st}" ${SARING.status === st ? 'selected' : ''}>${st === 'draf' ? 'Sebagian / draf' : STATUS[st].label}</option>`).join('')}
        ${window.BA4 ? `<optgroup label="Berita acara">${[['ba-siap', 'BA siap disusun'], ['ba-draf', 'BA draf'], ['ba-terbit', 'BA terbit']]
          .map(([v, t]) => `<option value="${v}" ${SARING.status === v ? 'selected' : ''}>${t}</option>`).join('')}</optgroup>` : ''}
      </select>
      <div class="glass flex items-center gap-2 rounded-full px-5 py-2.5">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" class="h-4 w-4 text-white/50"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="konfCari" value="${aman(SARING.cari)}" oninput="KONF.saring('cari',this.value)" placeholder="Cari daerah" aria-label="Cari daerah"
          class="w-40 bg-transparent text-[13px] outline-none placeholder:text-white/40" />
      </div>
      <div class="ml-auto flex flex-wrap gap-2">
        ${grup.length > 1 && !paksaBuka ? `<button type="button" onclick="KONF.bukaSemuaProv(${adaTertutup})" class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10">${adaTertutup ? 'Buka semua provinsi' : 'Tutup semua provinsi'}</button>` : ''}
        <button type="button" onclick="KONF.muatUlang()" class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10">Muat ulang</button>
        <button type="button" onclick="KONF.unduh()" class="cta-glow rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-black">Unduh kertas kerja (.xlsx)</button>
      </div>
    </div>

    <div class="mt-6 space-y-3">
      ${grup.length ? grup.map((g, gi) => {
        const n = jumlahN(g.daftar);
        const buka = terbuka(g);
        const idIsi = 'konfProv-' + gi;
        const terbit = g.daftar.filter(x => ba(x.kunci) === 'terbit').length;
        const siap = g.daftar.filter(x => ba(x.kunci) === 'siap').length;
        return `<section class="glass konf-muncul overflow-hidden rounded-3xl" style="animation-delay:${Math.min(0.2 + gi * 0.03, 0.6).toFixed(2)}s">
          <button type="button" onclick="KONF.bukaProv(${aman(JSON.stringify(g.prov))})" aria-expanded="${buka}" aria-controls="${idIsi}"
            class="flex min-h-[44px] w-full flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4 text-left transition hover:bg-white/[.03] md:px-6">
            <div class="min-w-[200px] flex-[1.3]">
              <p class="text-[16px] font-semibold">${aman(g.prov)}</p>
              <p class="text-[12px] text-white/55">${g.daftar.length} daerah · ${n.verif}/${n.total} ruas terverifikasi${n.dikirim ? ' · <span class="text-sky-300">' + n.dikirim + ' menunggu</span>' : ''}</p>
            </div>
            <div class="min-w-[160px] flex-1">
              <div class="flex h-2 gap-[2px] overflow-hidden rounded-full bg-white/[.06]">${segmen(n)}</div>
              ${window.BA4 ? `<p class="mt-1.5 text-[11.5px] tabular-nums text-white/55">Berita acara: ${terbit}/${g.daftar.length} terbit${siap ? ' · <span class="text-amber-200">' + siap + ' siap disusun</span>' : ''}</p>` : ''}
            </div>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
              class="h-4 w-4 shrink-0 text-white/50 transition-transform ${buka ? 'rotate-180' : ''}"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div id="${idIsi}" ${buka ? '' : 'hidden'} class="border-t border-white/[.07]">
            ${g.daftar.map(x => `
            <button type="button" onclick="KONF.periksa('${x.kunci}')"
              class="konf-daerah flex w-full flex-wrap items-center gap-x-5 gap-y-2 border-b border-white/[.07] px-5 py-3.5 text-left last:border-0 md:px-6">
              <div class="min-w-[180px] flex-[1.3]">
                <p class="text-[15px] font-semibold">${aman(x.kab)}</p>
              </div>
              <div class="min-w-[180px] flex-1">
                <div class="flex h-2 gap-[2px] overflow-hidden rounded-full bg-white/[.06]">${segmen(x.n)}</div>
                <p class="mt-1.5 text-[11.5px] tabular-nums text-white/55">${x.n.verif}/${x.n.total} terverifikasi${x.n.dikirim ? ' · ' + x.n.dikirim + ' menunggu' : ''}${x.n.kembali ? ' · ' + x.n.kembali + ' dikembalikan' : ''}</p>
              </div>
              <div class="flex flex-wrap items-center gap-2 sm:w-[300px] sm:justify-end">${window.BA4 ? window.BA4.chip(x.kunci) : ''}${chip(x.st, true)}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="konf-maju h-4 w-4 text-white/40"><path d="M9 6l6 6-6 6"/></svg>
              </div>
            </button>`).join('')}
          </div>
        </section>`;
      }).join('')
      : '<p class="glass rounded-3xl px-6 py-10 text-center text-[14px] text-white/55">Tidak ada daerah yang cocok dengan saringan.</p>'}
    </div>`;
  if (MODE_ADMIN) requestAnimationFrame(() => els('.kolam-perenang').forEach(x => { x.style.left = x.dataset.ke; }));
}

const teksHitung = n => `${n.total} ruas · ${n.verif} terverifikasi · ${n.dikirim} menunggu · ${n.kembali} dikembalikan · ${n.belum + n.draf} belum dikirim pemda`;

function renderDetailPusat() {
  const kunci = PILIH, d = DATA[kunci], n = hitungDaerah(kunci);
  if (!BUKA.size) {
    const pertama = d.ruas.find(r => statusRuas(kunci, r.id) === 'dikirim') || d.ruas[0];
    if (pertama) BUKA.add(pertama.id);
  }
  WADAH.innerHTML = `
    <button type="button" onclick="KONF.kembaliDaftar()" class="konf-muncul mb-6 flex items-center gap-2 text-[13px] font-medium text-white/60 transition hover:text-white">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="h-4 w-4"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>Semua daerah
    </button>
    <p class="konf-muncul text-[12px] font-semibold uppercase tracking-[0.2em] text-teal-300/80">${aman(d.prov)}</p>
    <h1 class="konf-muncul mt-2 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] md:text-[36px]" style="animation-delay:.05s">${aman(d.kab)}</h1>
    <div class="konf-muncul mt-2 flex flex-wrap items-center justify-between gap-3" style="animation-delay:.08s">
      <p id="konfHitung" class="text-[14px] text-white/60">${teksHitung(n)}</p>
      ${KONF[kunci] || VERIF[kunci] ? `<button type="button" onclick="KONF.hapusDataDaerah()" ${SIBUK ? 'disabled' : ''}
        class="rounded-full border border-rose-400/40 px-4 py-2 text-[12.5px] font-semibold text-rose-200 transition hover:bg-rose-500/10 disabled:opacity-40">Hapus data &amp; minta pemda input ulang</button>` : ''}
    </div>
    ${window.BA4 ? `<div class="mt-7">${window.BA4.panelPusat(kunci)}</div>` : ''}
    <div id="konfBalai" class="mt-5">${panelBalai(kunci)}</div>
    <div class="mt-5 space-y-4">${d.ruas.map((r, i) => kartuPusat(kunci, r, i)).join('')}</div>`;
}

/* ── Pejabat balai yang memverifikasi ──────────────────────────── */
const NIP_POLA = /^\d{18}$/;
const nipBersih = s => String(s || '').replace(/\D/g, '');

function salinanBalai(kunci) {
  if (BALAI[kunci]) return BALAI[kunci];
  const tersimpan = (VERIF[kunci] || {}).balai;
  let terakhir = null;
  try { terakhir = JSON.parse(localStorage.getItem(LS_BALAI)); } catch (e) {}
  const asal = tersimpan || terakhir || {};
  BALAI[kunci] = { nama: asal.nama || '', gelar: asal.gelar || '', nip: asal.nip || '',
                   tersimpan: !!tersimpan, galat: {} };
  return BALAI[kunci];
}

/** Sudah ada nama pejabat yang tersimpan untuk daerah ini. */
function balaiSiap(kunci) {
  const b = (VERIF[kunci] || {}).balai;
  return !!(b && b.nama);
}

function panelBalai(kunci) {
  const b = salinanBalai(kunci);
  const siap = balaiSiap(kunci);
  const isian = (k, label, ph, attr) => `<label class="block min-w-0">
      <span class="text-[12px] font-medium text-white/70">${label}</span>
      <input id="konf-balai-${k}" value="${aman(b[k])}" oninput="KONF.ketikBalai('${k}',this.value)" placeholder="${ph}" ${attr || ''}
        class="konf-input mt-1.5 w-full ${b.galat[k] ? 'ring-1 ring-rose-400/70' : ''}" />
      ${b.galat[k] ? `<span class="mt-1 block text-[11.5px] text-rose-300">${b.galat[k]}</span>` : ''}
    </label>`;
  return `<section class="glass konf-muncul rounded-3xl p-5 md:p-6" aria-labelledby="konfBalaiJudul">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-[220px] flex-1">
        <h2 id="konfBalaiJudul" class="text-[15px] font-semibold">Pejabat balai yang memverifikasi</h2>
        <p class="mt-1 text-[12.5px] leading-[1.6] text-white/55">Tidak wajib. Bila diisi, tercatat pada tiap ruas yang Anda verifikasi, kertas kerja unduhan, dan baris "Dihadiri balai" di berita acara.</p>
      </div>
      ${siap && b.tersimpan ? `<span class="rounded-full bg-emerald-400/10 px-3 py-1 text-[11.5px] font-medium text-emerald-200 ring-1 ring-emerald-400/30">Tersimpan</span>`
        /* Isian bisa terisi dari daerah lain yang terakhir dibuka di perangkat
           ini; tanpa ditekan Simpan, daerah ini belum punya data balai. */
        : `<span class="rounded-full bg-white/[.06] px-3 py-1 text-[11.5px] font-medium text-white/60 ring-1 ring-white/15">Opsional · belum disimpan</span>`}
    </div>
    <div class="mt-4 grid gap-3 md:grid-cols-[1.4fr,1fr,1fr]">
      ${isian('nama', 'Nama pejabat', 'Nama tanpa gelar', 'autocomplete="name"')}
      ${isian('gelar', 'Gelar', 'Mis. S.T., M.T.')}
      ${isian('nip', 'NIP', '18 digit', 'inputmode="numeric" maxlength="21"')}
    </div>
    <div class="mt-4 flex justify-end">
      <button type="button" onclick="KONF.simpanBalai()" ${SIBUK ? 'disabled' : ''}
        class="rounded-full border border-white/25 px-5 py-2.5 text-[13px] font-medium text-white/90 transition hover:bg-white/10 disabled:opacity-40">${SIBUK === 'balai' ? 'Menyimpan…' : 'Simpan identitas'}</button>
    </div>
  </section>`;
}

function periksaBalai(b) {
  b.galat = {};
  /* Semua kolom boleh kosong; yang diisi tetap diperiksa bentuknya. */
  const ada = b.nama.trim() || b.gelar.trim() || nipBersih(b.nip);
  if (ada && b.nama.trim().length < 3) b.galat.nama = 'Tulis nama pejabat, atau kosongkan semua kolom.';
  if (nipBersih(b.nip) && !NIP_POLA.test(nipBersih(b.nip))) b.galat.nip = 'NIP terdiri dari 18 digit angka.';
  return !Object.keys(b.galat).length;
}

async function simpanBalai() {
  if (SIBUK || !PILIH) return;
  const kunci = PILIH, b = salinanBalai(kunci);
  if (!periksaBalai(b)) { el('#konfBalai').innerHTML = panelBalai(kunci); return; }
  SIBUK = 'balai';
  el('#konfBalai').innerHTML = panelBalai(kunci);
  try {
    await tulisBalai(kunci, { nama: b.nama.trim(), gelar: b.gelar.trim(), nip: nipBersih(b.nip) });
    SIBUK = '';
    delete BALAI[kunci];
    toast(b.nama.trim() ? 'Identitas pejabat balai tersimpan.' : 'Identitas pejabat balai dikosongkan.');
  } catch (e) {
    console.error('[MonevDAK] identitas balai gagal disimpan:', e);
    SIBUK = '';
    b.galat = { nama: 'Gagal menyimpan: ' + (e.code === 'permission-denied' ? 'server menolak. Pastikan Anda verifikator daerah ini.' : (e.message || e.code)) };
  }
  el('#konfBalai').innerHTML = panelBalai(kunci);
}

function kartuPusat(kunci, r, i) {
  const st = statusRuas(kunci, r.id);
  const buka = BUKA.has(r.id);
  return `<article id="konf-${aman(r.id)}" ${atributKartu(kunci, st, i, 0.1)}>
    ${kepalaKartu(kunci, r, st, buka, `KONF.buka('${aman(r.id)}')`, i, skorRuas(kunci, r))}
    ${buka ? `<div class="konf-isi border-t border-white/10 px-5 pb-6 pt-5 md:px-6">${isiPusat(kunci, r, st)}</div>` : ''}
  </article>`;
}

function salinanPutusan(kunci, r) {
  if (PUTUS[r.id]) return PUTUS[r.id];
  const p = putusanPusat(kunci, r.id);
  /* Catatan pengembalian sudah dibaca pemda; putusan berikutnya mulai dari
     kosong, dan catatan lamanya cukup ditampilkan sebagai riwayat. */
  const kembali = p && p.status === 'dikembalikan';
  PUTUS[r.id] = {
    kes: (p && p.kes ? p.kes : kesAwal(kunci, r)).slice(),
    foto: (p && Array.isArray(p.foto) ? p.foto : FOTO.map(() => '')).slice(),
    tl: (p && p.tl) || '',
    catatan: kembali ? '' : ((p && p.catatan) || ''),
    catatanLama: kembali ? (p.catatan || '') : '',
    galat: '',
    terima: {},
    dari: ''
  };
  /* Isian yang masih draf (dari perangkat mana pun) menimpa putusan
     tersimpan bila lebih baru. */
  const w = PUTUS[r.id], dr = drafRuas(kunci, r.id);
  if (dr) DRAF_FIELD.forEach(f => {
    const x = dr[f];
    if (!x || (x.at || 0) <= ((p && p.at) || 0)) return;
    w[f] = Array.isArray(x.v) ? x.v.slice() : (x.v || '');
    w.terima[f] = x.at;
    if (x.sesi !== SESI) w.dari = x.oleh || 'admin lain';
  });
  return w;
}

function isiPusat(kunci, r, st) {
  const j = jawabanPemda(kunci, r.id);
  const w = salinanPutusan(kunci, r);
  const id = aman(r.id);
  const baris = KOLOM.map(c => {
    const a = j && j.f && j.f[c.k];
    const emon = c.tipe === 'tgl' ? (r.e.pho || 'Belum ada BA PHO') : fmtNilai(c.tipe, r.e[c.k]);
    let pemda = '<span class="text-white/35">belum diisi</span>', beda = false;
    if (a && (a.s === 'ok')) pemda = '<span class="text-emerald-300">Sesuai eMon</span>';
    if (a && a.s === 'belum') pemda = '<span class="text-white/70">Belum PHO</span>';
    if (a && (a.s === 'ubah' || a.s === 'sudah')) {
      beda = true;
      pemda = `<span class="font-semibold tabular-nums text-amber-200">${fmtNilai(c.tipe, a.v)}</span>`;
    }
    return `<tr class="${beda ? 'konf-beda' : ''}">
      <td class="py-2.5 pr-4 text-[13px] text-white/70">${c.label}</td>
      <td class="py-2.5 pr-4 text-[13px] tabular-nums text-white/60">${aman(emon)}</td>
      <td class="py-2.5 text-[13px]">${beda ? '<span class="mr-1.5 text-amber-300/80">→</span>' : ''}${pemda}</td>
    </tr>`;
  }).join('');

  const terkunciMode = st === 'verif';
  const kes = KES.map((t, i) => `<div class="flex items-center justify-between gap-3 rounded-2xl bg-white/[.035] px-3.5 py-2.5">
      <span class="text-[13px]">${t}</span>
      <div class="konf-segmen konf-segmen--kecil" role="radiogroup" aria-label="${t}">
        <button type="button" role="radio" aria-checked="${w.kes[i] === 'S'}" onclick="KONF.kes('${id}',${i},'S')" class="konf-segmen__opsi konf-segmen__opsi--ok ${w.kes[i] === 'S' ? 'on' : ''}">Sesuai</button>
        <button type="button" role="radio" aria-checked="${w.kes[i] === 'T'}" onclick="KONF.kes('${id}',${i},'T')" class="konf-segmen__opsi ${w.kes[i] === 'T' ? 'on' : ''}">Tidak</button>
      </div>
    </div>`).join('');

  const sk = skorRuas(kunci, r);
  return `
    <div class="mb-5 rounded-2xl bg-amber-400/[.06] px-4 py-3 ring-1 ring-amber-300/20">
      <p class="text-[13px] text-white/80"><span class="font-semibold tabular-nums text-amber-200">${sk.persen}%</span>
        progres verifikasi · ${sk.dapat} dari ${sk.dari} poin</p>
      <p class="mt-1 text-[12px] leading-[1.6] text-white/50">${sk.kelompok.map(g => `${g.label} ${g.dapat}/${g.dari}`).join(' · ')}.
        Poin dihitung dari fisik dan keuangan 100%, sudah PHO, foto dan item yang Sesuai, serta kelengkapan eMon yang lengkap (justifikasi teknis tidak dihitung).</p>
    </div>
    <div class="grid gap-6 lg:grid-cols-[1.15fr,1fr]">
      <div>
        <p class="text-[12px] font-semibold uppercase tracking-[0.14em] text-white/45">Jawaban pemda${j && j.oleh && j.oleh.nama ? ' · ' + aman(j.oleh.nama) : ''}</p>
        <table class="mt-2 w-full">
          <thead><tr class="text-left text-[11px] uppercase tracking-[0.12em] text-white/40">
            <th class="pb-1 font-medium">Isian</th><th class="pb-1 font-medium">eMon</th><th class="pb-1 font-medium">Pemda</th></tr></thead>
          <tbody class="divide-y divide-white/[.06]">${baris}</tbody>
        </table>
        <div class="mt-4 rounded-2xl bg-white/[.035] px-4 py-3">
          <p class="text-[11.5px] text-white/45">Kendala dari pemda</p>
          ${penyebabPemda(j).length ? `<div class="mt-1.5 flex flex-wrap gap-1.5">${penyebabPemda(j).map(p =>
            `<span class="rounded-full bg-amber-400/10 px-2.5 py-0.5 text-[11.5px] text-amber-100 ring-1 ring-amber-300/30">${aman(p)}</span>`).join('')}</div>` : ''}
          <p class="mt-1 text-[13.5px] leading-[1.6] ${teksKendala(j) ? 'text-white/85' : 'text-white/35'}">${j && j.kendala ? aman(j.kendala) : penyebabPemda(j).length ? '<span class="text-white/40">Tanpa uraian</span>' : 'Tidak ada'}</p>
        </div>
        <p class="mt-4 text-[11.5px] text-white/45">Foto kegiatan: cocokkan jawaban pemda dengan eMon</p>
        <div class="mt-1.5 grid gap-2">${FOTO.map((f, i) => {
          const jw = j && Array.isArray(j.foto) ? j.foto[i] : null;
          return `<div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/[.035] px-3.5 py-2.5 ${w.galat && w.galatFoto && !w.foto[i] ? 'ring-1 ring-rose-400/60' : ''}">
            <span class="text-[13px]">${f.label} <span class="text-[12px] ${jw === 1 ? 'text-emerald-300' : jw === 0 ? 'text-rose-300' : 'text-white/35'}">· pemda: ${jw === 1 ? 'ada' : jw === 0 ? 'belum' : 'belum diisi'}</span><span class="block text-[11.5px] text-white/45">${fotoEmon(r, i).replace(/^ · /, '')}</span></span>
            <div class="konf-segmen konf-segmen--kecil" role="radiogroup" aria-label="Cek ${f.label}">
              <button type="button" role="radio" aria-checked="${w.foto[i] === 'S'}" onclick="KONF.cekFoto('${id}',${i},'S')" class="konf-segmen__opsi konf-segmen__opsi--ok ${w.foto[i] === 'S' ? 'on' : ''}">Sesuai</button>
              <button type="button" role="radio" aria-checked="${w.foto[i] === 'T'}" onclick="KONF.cekFoto('${id}',${i},'T')" class="konf-segmen__opsi ${w.foto[i] === 'T' ? 'on' : ''}">Tidak</button>
            </div>
          </div>`;
        }).join('')}</div>
        <p class="mt-4 text-[11.5px] text-white/45">Kelengkapan eMon ${j && Array.isArray(j.lk) ? 'menurut verifikasi pemda' : '(catatan eMon, belum diverifikasi pemda)'}</p>
        <div class="mt-1.5 flex flex-wrap gap-1.5">${lkAkhir(j, r).map((x, i) => {
          const beda = !!x !== !!r.lk[i];
          return `<span class="rounded-full px-2.5 py-0.5 text-[11px] ${x ? 'bg-emerald-400/10 text-emerald-200' : 'bg-rose-400/10 text-rose-200'} ${beda ? 'ring-1 ring-amber-300/50' : ''}"
            title="${beda ? 'Berbeda dari catatan eMon (' + (r.lk[i] ? 'lengkap' : 'tidak lengkap') + ')' : ''}">${LK[i]}: ${x ? 'lengkap' : 'tidak lengkap'}${beda ? ' *' : ''}${r.stl && r.stl[i] ? ' · eMon ' + aman(r.stl[i].toLowerCase()) : ''}</span>`;
        }).join('')}</div>
      </div>
      <div>
        <p class="text-[12px] font-semibold uppercase tracking-[0.14em] text-white/45">Kesesuaian item <span class="normal-case tracking-normal text-white/35">(terisi dari verifikasi TW III)</span></p>
        <div class="mt-2 grid gap-2">${kes}</div>
        <label for="konf-tl-${id}" class="mt-4 block text-[13px] font-medium">Tindak lanjut</label>
        <textarea id="konf-tl-${id}" rows="2" oninput="KONF.teksPusat('${id}','tl',this.value)" class="konf-input mt-1.5 w-full resize-y">${aman(w.tl)}</textarea>
        <label for="konf-cat-${id}" class="mt-3 block text-[13px] font-medium">Catatan untuk pemda <span class="font-normal text-white/40">(wajib bila dikembalikan)</span></label>
        <textarea id="konf-cat-${id}" rows="2" oninput="KONF.teksPusat('${id}','catatan',this.value)" class="konf-input mt-1.5 w-full resize-y">${aman(w.catatan)}</textarea>
        ${w.catatanLama ? `<p class="mt-1.5 text-[12px] leading-[1.55] text-white/45">Catatan pengembalian sebelumnya: ${aman(w.catatanLama)}</p>` : ''}
        ${w.dari ? `<p class="mt-2 flex items-center gap-1.5 text-[11.5px] text-teal-200/75"><span class="inline-block h-1.5 w-1.5 rounded-full bg-teal-300"></span>Isian tersinkron dengan ${aman(w.dari)} di perangkat lain</p>` : ''}
      </div>
    </div>
    ${w.galat ? `<p class="mt-4 rounded-2xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-200">${aman(w.galat)}</p>` : ''}
    <div class="mt-6 flex flex-wrap items-center justify-end gap-3">
      ${!j || j.status !== 'dikirim' ? `<p class="mr-auto text-[12.5px] text-amber-200/80">${j ? 'Pemda baru menyimpan draf, belum mengirim.' : 'Pemda belum memeriksa ruas ini.'}</p>` : ''}
      ${terkunciMode ? '<p class="mr-auto text-[12.5px] text-emerald-200/80">Sudah terverifikasi. Menyimpan lagi akan memperbarui hasil verifikasi.</p>' : ''}
      <button type="button" onclick="KONF.putuskan('${id}','dikembalikan')" ${SIBUK ? 'disabled' : ''}
        class="rounded-full border border-rose-400/50 bg-rose-500/10 px-5 py-2.5 text-[13px] font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-40">Kembalikan ke pemda</button>
      <button type="button" onclick="KONF.putuskan('${id}','terverifikasi')" ${SIBUK ? 'disabled' : ''}
        class="cta-glow inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-[13px] font-semibold text-black disabled:opacity-40">
        ${SIBUK === r.id ? '<span class="konf-putar"></span>Menyimpan…' : 'Verifikasi'}</button>
    </div>`;
}

async function putuskan(id, status) {
  if (SIBUK) return;
  const kunci = PILIH, r = DATA[kunci].ruas.find(x => x.id === id);
  const w = salinanPutusan(kunci, r);
  w.galat = '';
  w.galatFoto = false;
  if (status === 'dikembalikan' && !w.catatan.trim()) {
    w.galat = 'Tulis catatan supaya pemda tahu apa yang perlu diperbaiki.';
    gambarUlangKartu(id);
    return;
  }
  if (status === 'terverifikasi') {
    if (w.foto.some(x => x !== 'S' && x !== 'T')) {
      w.galat = 'Cocokkan ketiga foto kegiatan (Sesuai atau Tidak) sebelum memverifikasi.';
      w.galatFoto = true;
      gambarUlangKartu(id);
      return;
    }
  }
  const b = (VERIF[kunci] || {}).balai;
  SIBUK = id;
  batalDraf(id);
  gambarUlangKartu(id);
  try {
    await tulisRuas(COL_PUSAT, kunci, id, {
      status, kes: w.kes, foto: w.foto, tl: w.tl.trim(), catatan: w.catatan.trim(), at: Date.now(),
      balai: status === 'terverifikasi' && b && b.nama ? { nama: b.nama, gelar: b.gelar, nip: b.nip } : null
    });
    SIBUK = '';
    hapusDraf(kunci, id);
    delete PUTUS[id];
    BUKA.delete(id);
    const d = DATA[kunci];
    const berikut = d.ruas.find(x => x.id !== id && statusRuas(kunci, x.id) === 'dikirim');
    if (berikut) BUKA.add(berikut.id);
    toast(status === 'terverifikasi' ? 'Ruas terverifikasi.' : 'Dikembalikan ke pemda dengan catatan.');
    renderDetailPusat();
  } catch (e) {
    console.error('[MonevDAK] verifikasi gagal disimpan:', e);
    SIBUK = '';
    w.galat = 'Gagal menyimpan: ' + (e.code === 'permission-denied'
      ? 'basis data menolak. Tempel ulang firestore.rules di Firebase Console.' : (e.message || e.code));
    gambarUlangKartu(id);
  }
}


/* ═══════════════════════════════════════════════════════════════
   5b. PENUGASAN VERIFIKATOR V1 (panel admin)
   ═══════════════════════════════════════════════════════════════ */
const ringkasProvinsi = daerah => {
  const per = {};
  daerah.filter(k => DATA[k]).forEach(k => { const p = DATA[k].prov; per[p] = (per[p] || 0) + 1; });
  return Object.entries(per).sort((a, b) => a[0].localeCompare(b[0], 'id'))
    .map(([p, n]) => {
      const total = Object.values(DATA).filter(d => d.prov === p).length;
      return n === total ? p : `${p} (${n}/${total})`;
    }).join(', ');
};

/* ── Admin: progres verifikasi tiap V1 ─────────────────────────────
   Satu daerah dianggap selesai bila berita acara TW IV-nya sudah terbit.
   Tiap V1 digambar sebagai lintasan kolam renang; perenangnya maju sejauh
   persentase daerah yang beritanya sudah terbit. */
function progresV1(daerah) {
  const ba = k => (window.BA4 ? window.BA4.statusBa(k) : '');
  const daftar = (daerah || []).filter(k => DATA[k]);
  const ruas = daftar.reduce((a, k) => { const n = hitungDaerah(k); a.total += n.total; a.verif += n.verif; return a; }, { total: 0, verif: 0 });
  const terbit = daftar.filter(k => ba(k) === 'terbit').length;
  return { daerah: daftar.length, terbit, ruas, persen: daftar.length ? Math.round(terbit / daftar.length * 100) : 0 };
}

const PERENANG = `<svg viewBox="0 0 64 28" aria-hidden="true" class="kolam-badan">
  <ellipse cx="30" cy="16" rx="17" ry="4.2" fill="currentColor" opacity=".9"/>
  <path class="kolam-kaki" d="M13 16 L3 13 M13 16 L4 20" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
  <path class="kolam-lengan" d="M40 14 q8 -12 17 -3" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round"/>
  <circle cx="51" cy="14" r="5.2" fill="#fde68a"/>
  <path d="M46.5 11.5 a5.2 5.2 0 0 1 9.4 -1" fill="none" stroke="#f43f5e" stroke-width="3" stroke-linecap="round"/>
</svg>`;

function lintasan(label, sub, p, aktif, email, i) {
  const warna = AKSEN[i % AKSEN.length];
  return `<button type="button" ${email != null ? `onclick="KONF.pilihV1('${aman(email)}')"` : 'disabled'} aria-pressed="${aktif}"
      class="kolam-lintas group grid w-full grid-cols-1 items-center gap-x-4 gap-y-1.5 px-4 py-2.5 text-left sm:grid-cols-[180px,minmax(0,1fr),88px] ${aktif ? 'bg-white/[.07]' : 'hover:bg-white/[.04]'}">
    <span class="min-w-0">
      <span class="block truncate text-[13.5px] font-semibold">${aman(label)}</span>
      <span class="block text-[11.5px] text-white/50">${sub}</span>
    </span>
    <span class="kolam-air relative h-12 overflow-hidden rounded-xl">
      <span class="kolam-ombak"></span>
      <span class="kolam-finis" aria-hidden="true"></span>
      <span class="kolam-perenang" data-ke="calc((100% - 78px) * ${p.persen / 100})" style="--warna:${warna};animation-delay:-${(i * 0.37).toFixed(2)}s">${PERENANG}</span>
    </span>
    <span class="text-right text-[18px] font-semibold tabular-nums" style="color:rgb(${warna})">${p.persen}%</span>
  </button>`;
}

function panelKolam() {
  const tugas = SEMUA_TUGAS || [];
  const semua = progresV1(Object.keys(DATA));
  const sub = p => `${p.terbit}/${p.daerah} daerah BA terbit · ${p.ruas.verif}/${p.ruas.total} ruas`;
  return `<section class="glass konf-muncul overflow-hidden rounded-3xl" aria-labelledby="kolamJudul">
    <div class="flex flex-wrap items-end justify-between gap-3 px-5 pt-5 md:px-6">
      <div class="min-w-[240px] flex-1">
        <h2 id="kolamJudul" class="text-[16px] font-semibold">Progres verifikasi V1 · TW IV</h2>
        <p class="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-white/55">Daerah dihitung selesai bila berita acaranya sudah terbit. Klik satu lintasan untuk menyaring daftar daerah ke verifikator itu.</p>
      </div>
      <div class="text-right">
        <p class="text-[30px] font-semibold leading-none tabular-nums text-emerald-300">${semua.persen}%</p>
        <p class="mt-1 text-[12px] text-white/55">${semua.terbit}/${semua.daerah} daerah, seluruh V1</p>
      </div>
    </div>
    <div class="mt-4 divide-y divide-white/[.06] border-t border-white/[.07]">
      ${lintasan('Seluruh V1', sub(semua), semua, !V1_PILIH, tugas.length ? '' : null, 0)}
      ${tugas.map((t, i) => lintasan(t.nama || t.email, sub(progresV1(t.daerah)), progresV1(t.daerah), V1_PILIH === t.email, t.email, i + 1)).join('')}
    </div>
    ${!tugas.length ? '<p class="px-5 py-4 text-[13px] text-white/55 md:px-6">Belum ada verifikator. Atur penugasannya di tab Admin Setting.</p>' : ''}
  </section>`;
}

/* ── Admin Setting: penugasan V1, akun PFID, reset berita acara ──── */
function gambarSetting() {
  const w = el('#adSetting');
  if (!w || !MODE_ADMIN) return;
  w.innerHTML = panelTugasAdmin()
    + '<div id="akunPfidPanel" class="mt-4"></div>'
    + (window.BA4 ? '<div id="ba4ResetPanel" class="mt-4"></div>' : '');
  if (window.AKUN) window.AKUN.isiPanel(el('#akunPfidPanel'), SEMUA_TUGAS || []);
  if (window.BA4) window.BA4.isiPanelReset(el('#ba4ResetPanel'),
    Object.keys(DATA).map(k => ({ kunci: k, kab: DATA[k].kab, prov: DATA[k].prov })), gambarUlangAdmin);
}

/** Setelah penugasan atau berita acara berubah: tab setting dan daftar daerah. */
function gambarUlangAdmin() {
  gambarSetting();
  if (WADAH) renderPusat();
}

function panelTugasAdmin() {
  const daftar = SEMUA_TUGAS || [];
  const tertugas = new Set(daftar.flatMap(t => t.daerah || []));
  const tanpa = Object.keys(DATA).filter(k => !tertugas.has(k));
  return `<section class="glass konf-muncul rounded-3xl p-5 md:p-6" aria-labelledby="konfTugasJudul">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-[240px] flex-1">
        <h2 id="konfTugasJudul" class="text-[16px] font-semibold">Verifikator V1 per daerah</h2>
        <p class="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-white/55">Petugas PFID hanya melihat dan memverifikasi daerah yang ditugaskan di sini. Admin tetap melihat semua daerah.</p>
      </div>
      <div class="flex flex-wrap gap-2">
        ${window.JADWAL_DESK_TW4 ? `<button type="button" onclick="KONF.terapkanJadwal()" class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10">Terapkan jadwal desk</button>` : ''}
        <button type="button" onclick="KONF.ubahTugas('')" class="rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-black">Tambah verifikator</button>
      </div>
    </div>
    ${daftar.length ? `<ul class="mt-4 divide-y divide-white/[.07]">${daftar.map(t => `
      <li class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
        <div class="min-w-[200px] flex-1">
          <p class="text-[14px] font-semibold">${aman(t.nama || t.email)}</p>
          <p class="text-[12px] text-white/45">${aman(t.email)} · ${(t.daerah || []).length} daerah</p>
          <p class="mt-1 text-[12px] leading-[1.55] text-white/60">${aman(ringkasProvinsi(t.daerah || [])) || 'Belum ada daerah'}</p>
        </div>
        <div class="flex gap-2">
          <button type="button" onclick="KONF.ubahTugas('${aman(t.email)}')" class="rounded-full border border-white/20 px-4 py-2 text-[12.5px] font-medium text-white/85 transition hover:bg-white/10">Ubah</button>
          <button type="button" onclick="KONF.hapusTugas('${aman(t.email)}')" class="rounded-full px-3 py-2 text-[12.5px] font-medium text-rose-200/80 transition hover:bg-rose-500/10">Hapus</button>
        </div>
      </li>`).join('')}</ul>`
      : '<p class="mt-4 rounded-2xl bg-white/[.04] px-4 py-3 text-[13px] text-white/60">Belum ada verifikator. Selama kosong, hanya admin yang dapat memverifikasi.</p>'}
    ${tanpa.length && daftar.length ? `<details class="mt-3 rounded-2xl bg-amber-400/[.07] px-4 py-3 ring-1 ring-amber-300/25">
      <summary class="cursor-pointer text-[12.5px] font-medium text-amber-100">${tanpa.length} daerah belum punya verifikator</summary>
      <p class="mt-2 text-[12px] leading-[1.7] text-amber-50/75">${tanpa.map(k => aman(DATA[k].kab)).join(', ')}</p>
    </details>` : ''}
  </section>`;
}

/* Nama desk di jadwal → pola nama/email akun petugasnya (sama dengan tabel
   tanda tangan di berita-acara-tw4.js). */
const POLA_DESK = {
  akram: /akram/, yusuf: /amiruddin|yusuf/, yolanda: /yolanda|brigitta/, robby: /rob+y|hidayat/,
  frandi: /frandi/, dyah: /dyah|nurnaningtyas/, sinta: /sinta/, yusrel: /yusrel|wibawa/
};

/** Terapkan window.JADWAL_DESK_TW4: setiap daerah di jadwal mendapat V1
    sesuai desknya, dan dilepas dari V1 lain. Daerah di luar jadwal tidak
    disentuh. Admin memilih akun tiap desk bila ada lebih dari satu. */
async function terapkanJadwal() {
  const jadwal = (window.JADWAL_DESK_TW4 || []).map(d => ({
    ...d, daerah: [...new Set(Object.values(d.hari).flat())].filter(k => DATA[k])
  }));
  let petugas = [];
  try {
    petugas = (await store.semuaPeserta()).filter(p => p.email && window.BA && window.BA.akunPfid(p))
      .sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));
  } catch (e) { toast('Daftar akun petugas tak terbaca: ' + (e.code || e.message)); return; }
  const tugasLama = SEMUA_TUGAS || [];
  const punyaTugas = new Set(tugasLama.map(t => emailKunci(t.email)));
  const cocok = d => {
    const pola = POLA_DESK[d.nama.toLowerCase()];
    return pola ? petugas.filter(p => pola.test((String(p.nama) + ' ' + p.email).toLowerCase().replace(/jalan/g, ' '))) : [];
  };
  const bawaan = d => {
    const c = cocok(d);
    return emailKunci((c.find(p => punyaTugas.has(emailKunci(p.email))) || c[0] || {}).email || '');
  };
  const pilihan = (d, dipilih) => {
    const c = new Set(cocok(d).map(p => p.email));
    const urut = [...petugas].sort((a, b) => (c.has(b.email) - c.has(a.email)));
    return `<option value="">Lewati desk ini</option>` + urut.map(p => `<option value="${aman(emailKunci(p.email))}" ${emailKunci(p.email) === dipilih ? 'selected' : ''}>${aman(p.nama)} · ${aman(p.email.split('@')[0])}${c.has(p.email) ? '' : ' (nama lain)'}</option>`).join('');
  };

  const lapis = document.createElement('div');
  lapis.className = 'konf-dialog';
  lapis.innerHTML = `<div class="konf-dialog__kotak konf-dialog__kotak--lebar" role="dialog" aria-modal="true" aria-labelledby="jadwalJudul">
    <h2 id="jadwalJudul" class="text-[18px] font-semibold">Terapkan jadwal desk</h2>
    <p class="mt-2 text-[13px] leading-[1.6] text-white/65">Setiap daerah di jadwal 7 sampai 10 Desember mendapat V1 sesuai desknya dan dilepas dari V1 lain.
      Periksa akun tiap desk; bila petugas punya lebih dari satu akun, pilih akun yang ia pakai masuk.</p>
    <ul data-daftar class="konf-dialog__gulir mt-4 space-y-2">${jadwal.map((d, i) => {
      const c = cocok(d);
      return `<li class="rounded-2xl bg-white/[.035] px-3.5 py-3">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p class="min-w-[150px] flex-1 text-[13.5px] font-semibold">Desk ${d.desk} · ${aman(d.nama)}
            <span class="block text-[12px] font-normal text-white/50">${d.daerah.length} daerah · ${Object.entries(d.hari).map(([h, ks]) => aman(h.split(',')[0]) + ' ' + ks.length).join(', ')}</span></p>
          <select data-desk="${i}" aria-label="Akun untuk desk ${d.desk} ${aman(d.nama)}" class="konf-input w-full sm:w-[300px] [&>option]:bg-ink">${pilihan(d, bawaan(d))}</select>
        </div>
        ${c.length === 0 ? `<p class="mt-1.5 text-[12px] text-rose-200">Tidak ada akun bernama ${aman(d.nama)}. Pilih akunnya, atau lewati desk ini.</p>`
          : c.length > 1 ? `<p class="mt-1.5 text-[12px] text-amber-200">${c.length} akun cocok dengan nama ${aman(d.nama)}. Pastikan yang dipilih akun yang ia pakai masuk.</p>` : ''}
      </li>`;
    }).join('')}</ul>
    <p data-ringkas class="mt-3 text-[12.5px] leading-[1.6] text-white/60"></p>
    <p data-galat class="mt-2 hidden text-[12.5px] font-medium text-rose-300" role="alert"></p>
    <div class="mt-5 flex flex-wrap justify-end gap-3">
      <button type="button" data-aksi="batal" class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10">Batal</button>
      <button type="button" data-aksi="simpan" class="rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-black disabled:opacity-50">Terapkan</button>
    </div>
  </div>`;

  const galat = lapis.querySelector('[data-galat]');
  const tombol = lapis.querySelector('[data-aksi="simpan"]');
  /** Penugasan baru: { email: { nama, daerah:Set } } untuk semua akun yang berubah. */
  const rencana = () => {
    const pilih = jadwal.map((d, i) => ({ d, email: lapis.querySelector(`[data-desk="${i}"]`).value }));
    const ganda = pilih.filter(x => x.email).map(x => x.email).filter((e, i, a) => a.indexOf(e) !== i);
    const terjadwal = new Set(pilih.filter(x => x.email).flatMap(x => x.d.daerah));
    const baru = {};
    tugasLama.forEach(t => { baru[emailKunci(t.email)] = { nama: t.nama, daerah: new Set((t.daerah || []).filter(k => !terjadwal.has(k))) }; });
    pilih.filter(x => x.email).forEach(({ d, email }) => {
      const akun = petugas.find(p => emailKunci(p.email) === email);
      const w = baru[email] || (baru[email] = { nama: '', daerah: new Set() });
      w.nama = (akun && akun.nama) || w.nama || d.nama;
      d.daerah.forEach(k => w.daerah.add(k));
    });
    const lepas = tugasLama.reduce((n, t) => n + (t.daerah || []).filter(k => terjadwal.has(k) && !baru[emailKunci(t.email)].daerah.has(k)).length, 0);
    return { baru, ganda, terjadwal, lepas, dilewati: pilih.filter(x => !x.email).map(x => x.d.nama) };
  };
  const segarkan = () => {
    const r = rencana();
    lapis.querySelector('[data-ringkas]').textContent = `${r.terjadwal.size} daerah akan diatur.`
      + (r.lepas ? ` ${r.lepas} penugasan lama dilepas dari akun lain.` : '')
      + (r.dilewati.length ? ` Dilewati: ${r.dilewati.join(', ')}.` : '');
    galat.classList.toggle('hidden', !r.ganda.length);
    galat.textContent = r.ganda.length ? 'Satu akun dipilih untuk lebih dari satu desk. Pilih akun yang berbeda.' : '';
    tombol.disabled = !!r.ganda.length || !r.terjadwal.size;
  };
  const tutup = () => { document.removeEventListener('keydown', esc); lapis.remove(); };
  const esc = e => { if (e.key === 'Escape' && tombol.textContent === 'Terapkan') tutup(); };

  lapis.addEventListener('change', segarkan);
  lapis.addEventListener('click', async e => {
    if (e.target === lapis) return tutup();
    const aksi = e.target.closest('[data-aksi]');
    if (!aksi) return;
    if (aksi.dataset.aksi === 'batal') return tutup();
    const r = rencana();
    if (r.ganda.length) return;
    tombol.disabled = true; tombol.textContent = 'Menyimpan…';
    try {
      const lamaPer = new Map(tugasLama.map(t => [emailKunci(t.email), t]));
      for (const [email, w] of Object.entries(r.baru)) {
        const daerah = [...w.daerah].sort();
        const lama = lamaPer.get(email);
        if (lama && lama.nama === w.nama && JSON.stringify([...(lama.daerah || [])].sort()) === JSON.stringify(daerah)) continue;
        await tulisTugas(email, daerah.length ? { nama: w.nama, daerah } : null);
      }
      await semuaTugas(true);
      tutup();
      toast(`Jadwal desk diterapkan: ${r.terjadwal.size} daerah.`);
      gambarUlangAdmin();
    } catch (ex) {
      tombol.disabled = false; tombol.textContent = 'Terapkan';
      galat.textContent = 'Gagal menyimpan: ' + (ex.code || ex.message) + '. Sebagian penugasan mungkin sudah tersimpan; coba terapkan lagi.';
      galat.classList.remove('hidden');
    }
  });
  document.addEventListener('keydown', esc);
  document.body.appendChild(lapis);
  segarkan();
  lapis.querySelector('select').focus();
}

/** Dialog tambah/ubah penugasan. Email kosong berarti verifikator baru. */
async function ubahTugas(email) {
  const lama = (SEMUA_TUGAS || []).find(t => t.email === email) || null;
  let petugas = [];
  try {
    petugas = (await store.semuaPeserta()).filter(p => p.email && window.BA && window.BA.akunPfid(p))
      .sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));
  } catch (e) { console.warn('[MonevDAK] daftar petugas tak terbaca:', e); }
  const pilih = new Set(lama ? lama.daerah || [] : []);
  const milikLain = {};
  (SEMUA_TUGAS || []).filter(t => t.email !== email).forEach(t => (t.daerah || []).forEach(k => {
    (milikLain[k] = milikLain[k] || []).push(t.nama || t.email);
  }));
  const perProv = {};
  Object.entries(DATA).forEach(([k, d]) => { (perProv[d.prov] = perProv[d.prov] || []).push(k); });
  const prov = Object.keys(perProv).sort((a, b) => a.localeCompare(b, 'id'));
  prov.forEach(p => perProv[p].sort((a, b) => DATA[a].kab.localeCompare(DATA[b].kab, 'id')));

  const lapis = document.createElement('div');
  lapis.className = 'konf-dialog';
  lapis.innerHTML = `<div class="konf-dialog__kotak konf-dialog__kotak--lebar" role="dialog" aria-modal="true" aria-labelledby="tugasJudul">
    <h2 id="tugasJudul" class="text-[18px] font-semibold">${lama ? 'Ubah penugasan' : 'Tambah verifikator V1'}</h2>
    <div class="mt-4 grid gap-3 sm:grid-cols-2">
      <label class="block">
        <span class="text-[12px] font-medium text-white/70">Akun petugas PFID</span>
        ${lama ? `<input value="${aman(lama.email)}" disabled class="konf-input mt-1.5 w-full opacity-70" />`
          : petugas.length ? `<select data-isi="email" class="konf-input mt-1.5 w-full [&>option]:bg-ink">
              <option value="">Pilih akun</option>${petugas.map(p => `<option value="${aman(emailKunci(p.email))}" data-nama="${aman(p.nama)}">${aman(p.nama)} · ${aman(p.email)}</option>`).join('')}
            </select>`
          : `<input data-isi="email" type="email" placeholder="email akun petugas" class="konf-input mt-1.5 w-full" />`}
      </label>
      <label class="block">
        <span class="text-[12px] font-medium text-white/70">Nama tampilan</span>
        <input data-isi="nama" value="${aman(lama ? lama.nama : '')}" placeholder="Mis. Sinta" class="konf-input mt-1.5 w-full" />
      </label>
    </div>
    <div class="mt-4 flex flex-wrap items-center justify-between gap-2">
      <p class="text-[12.5px] text-white/60"><span data-jumlah>${pilih.size}</span> daerah dipilih</p>
      <input data-cari type="search" placeholder="Cari provinsi atau daerah" aria-label="Cari daerah" class="konf-input w-full sm:w-56" />
    </div>
    <div data-daftar class="konf-dialog__gulir mt-3 space-y-2">${prov.map(p => `
      <details data-prov="${aman(p)}" class="rounded-2xl bg-white/[.035] px-3.5 py-2.5">
        <summary class="flex cursor-pointer items-center gap-3 text-[13px] font-medium">
          <input type="checkbox" data-semua="${aman(p)}" aria-label="Pilih semua daerah ${aman(p)}" class="h-4 w-4 accent-teal-300" />
          <span class="flex-1">${aman(p)}</span><span data-hitung="${aman(p)}" class="text-[11.5px] text-white/45"></span>
        </summary>
        <div class="mt-2 grid gap-1 pl-7 sm:grid-cols-2">${perProv[p].map(k => `
          <label data-kab="${aman((DATA[k].kab + ' ' + p).toLowerCase())}" class="flex items-start gap-2 rounded-lg px-1.5 py-1 text-[12.5px] hover:bg-white/5">
            <input type="checkbox" value="${k}" ${pilih.has(k) ? 'checked' : ''} class="mt-0.5 h-4 w-4 accent-teal-300" />
            <span>${aman(DATA[k].kab)}${milikLain[k] ? ` <span class="text-white/40">· ${aman(milikLain[k].join(', '))}</span>` : ''}</span>
          </label>`).join('')}</div>
      </details>`).join('')}</div>
    <p data-galat class="mt-3 hidden text-[12.5px] font-medium text-rose-300"></p>
    <div class="mt-5 flex flex-wrap justify-end gap-3">
      <button type="button" data-aksi="batal" class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10">Batal</button>
      <button type="button" data-aksi="simpan" class="rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-black disabled:opacity-50">Simpan penugasan</button>
    </div>
  </div>`;

  const kotak = lapis.querySelector('[role="dialog"]');
  const segarkan = () => {
    prov.forEach(p => {
      const n = perProv[p].filter(k => pilih.has(k)).length;
      const cb = lapis.querySelector(`[data-semua="${CSS.escape(p)}"]`);
      cb.checked = n === perProv[p].length;
      cb.indeterminate = n > 0 && n < perProv[p].length;
      lapis.querySelector(`[data-hitung="${CSS.escape(p)}"]`).textContent = n ? `${n}/${perProv[p].length}` : `${perProv[p].length} daerah`;
    });
    lapis.querySelector('[data-jumlah]').textContent = pilih.size;
  };
  const tutup = () => { document.removeEventListener('keydown', tombolEsc); lapis.remove(); };
  const tombolEsc = e => { if (e.key === 'Escape') tutup(); };

  lapis.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.semua) {
      perProv[t.dataset.semua].forEach(k => { if (t.checked) pilih.add(k); else pilih.delete(k); });
      lapis.querySelectorAll(`[data-prov="${CSS.escape(t.dataset.semua)}"] input[value]`).forEach(c => { c.checked = t.checked; });
    } else if (t.value && DATA[t.value]) {
      if (t.checked) pilih.add(t.value); else pilih.delete(t.value);
    } else if (t.dataset.isi === 'email' && t.tagName === 'SELECT') {
      const nama = lapis.querySelector('[data-isi="nama"]');
      const opsi = t.selectedOptions[0];
      if (opsi && !nama.value) nama.value = opsi.dataset.nama || '';
    }
    segarkan();
  });
  /* Kotak centang di dalam <summary> tidak boleh ikut membuka-tutup grupnya. */
  lapis.addEventListener('click', e => {
    if (e.target === lapis) return tutup();
    if (e.target.dataset && e.target.dataset.semua) e.stopPropagation();
    const aksi = e.target.closest('[data-aksi]');
    if (aksi && aksi.dataset.aksi === 'batal') tutup();
    if (aksi && aksi.dataset.aksi === 'simpan') simpan();
  });
  lapis.querySelector('[data-cari]').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase();
    lapis.querySelectorAll('[data-prov]').forEach(g => {
      let ada = 0;
      g.querySelectorAll('[data-kab]').forEach(l => { const cocok = !q || l.dataset.kab.includes(q); l.classList.toggle('hidden', !cocok); ada += cocok; });
      g.classList.toggle('hidden', !ada);
      if (q) g.open = true;
    });
  });

  async function simpan() {
    const galat = lapis.querySelector('[data-galat]');
    const tulis = m => { galat.textContent = m; galat.classList.remove('hidden'); };
    const em = lama ? lama.email : emailKunci((lapis.querySelector('[data-isi="email"]') || {}).value);
    const nama = lapis.querySelector('[data-isi="nama"]').value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return tulis('Pilih atau tulis email akun petugas.');
    if (!lama && (SEMUA_TUGAS || []).some(t => t.email === em)) return tulis('Akun ini sudah punya penugasan. Gunakan tombol Ubah.');
    if (!nama) return tulis('Tulis nama tampilan verifikator.');
    if (!pilih.size) return tulis('Pilih paling sedikit satu daerah.');
    const tombol = lapis.querySelector('[data-aksi="simpan"]');
    tombol.disabled = true; tombol.textContent = 'Menyimpan…';
    try {
      await tulisTugas(em, { nama, daerah: [...pilih].sort() });
      await semuaTugas(true);
      tutup();
      toast('Penugasan ' + nama + ' tersimpan.');
      gambarUlangAdmin();
    } catch (e) {
      console.error('[MonevDAK] penugasan gagal disimpan:', e);
      tombol.disabled = false; tombol.textContent = 'Simpan penugasan';
      tulis('Gagal menyimpan: ' + (e.code === 'permission-denied' ? 'server menolak. Publish ulang firestore.rules.' : (e.message || e.code)));
    }
  }

  document.addEventListener('keydown', tombolEsc);
  document.body.appendChild(lapis);
  segarkan();
  (kotak.querySelector('select, input:not([disabled])') || kotak).focus();
}

async function hapusTugas(email) {
  const t = (SEMUA_TUGAS || []).find(x => x.email === email);
  if (!t) return;
  const ok = await tanya('Hapus penugasan verifikator?',
    `<strong class="text-white">${aman(t.nama || t.email)}</strong> tidak lagi melihat ${(t.daerah || []).length} daerahnya. Hasil verifikasi yang sudah ia simpan tetap ada.`,
    'Hapus penugasan');
  if (!ok) return;
  try {
    await tulisTugas(email, null);
    await semuaTugas(true);
    toast('Penugasan dihapus.');
    gambarUlangAdmin();
  } catch (e) {
    toast('Gagal menghapus: ' + (e.code || e.message));
  }
}


/* ═══════════════════════════════════════════════════════════════
   6. UNDUH KERTAS KERJA
   Kolomnya mengikuti kertas kerja rakor, dengan angka akhir: angka
   pemda bila diperbarui, selain itu angka eMon.
   ═══════════════════════════════════════════════════════════════ */
let pizzipDimuat = null;
function muatPizzip() {
  if (window.PizZip) return Promise.resolve();
  if (pizzipDimuat) return pizzipDimuat;
  pizzipDimuat = new Promise((ok, gagal) => {
    const s = document.createElement('script');
    s.src = CDN_PIZZIP;
    s.onload = ok;
    s.onerror = () => { pizzipDimuat = null; gagal(new Error('PizZip tidak termuat')); };
    document.head.appendChild(s);
  });
  return pizzipDimuat;
}

const xmlAman = s => String(s == null ? '' : s)
  .replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
function hurufKolom(i) {
  let s = '', n = i + 1;
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; }
  return s;
}

/* Kertas kerja mengikuti format rakor (Book1.xlsx, 33 kolom A..AG):
   baris 1 judul, baris 3-4 kelompok, baris 5 nama kolom, data mulai baris 6.
   Angka akhir: angka pemda bila diperbarui, selain itu angka eMon.
   Status verifikasi dan pejabat balai tidak punya kolom di format itu, jadi
   ditaruh di lembar kedua. */
const KK_LEBAR = [18.3, 18.7, 14, 24, 40.1, 10.4, 7.7, 13.7, 14.3, 30, 11, 11, 15, 15, 13.9,
                  9.9, 9.9, 9.9, 12.6, 9.9, 11.9, 13.1, 9.1, 9.1, 9.1, 8.6, 8.6, 11.1, 11, 8.6, 8.6, 24, 24];
const KK_KEPALA = ['Provinsi', 'Daerah', 'Tematik', 'Rincian', 'Detail Rincian', 'Volume', 'Satuan', 'Harga Satuan',
  'Nilai Usulan', 'Keterangan', 'Progres Fisik \n(%)', 'Progres Keuangan \n(%)', 'Nilai Kontrak \n(Rp)',
  'Realisasi Kontrak \n(Rp)', 'Tanggal PHO *Jika sudah', 'Data Kontrak ', 'DED/RAB RK', 'DED/RAB Kontrak',
  'Dokument As Build Drawing', 'Dokumen PHO *Jika sudah', 'Dokument Justifikasi Teknis', 'Data Tenaga Kerja',
  0, 0.5, 1, 'Ruas dalam RK', 'DED', 'Jenis Penanganan', 'Target Penanganan', 'Bahu ', 'Marka',
  'Kendala/ Permasalahan', 'Tindak Lanjut'];
/* [teks, kolom awal, kolom akhir, baris awal, baris akhir, gaya] */
const KK_GRUP = [
  ['Data Umum Kegiatan', 0, 9, 3, 4, 2],
  ['Progres Kegiatan', 10, 14, 3, 4, 3],
  ['Kelengkapan dalam Aplikasi eMonitoring DAK *(Lengkap/Tidak Lengkap)', 15, 24, 3, 3, 3],
  ['Data Kontrak ', 15, 20, 4, 4, 3],
  ['Data Tenaga Kerja', 21, 21, 4, 4, 3],
  ['Foto Kegiatan', 22, 24, 4, 4, 3],
  ['Kesesuaian Item *(Sesuai/Tidak Sesuai)', 25, 30, 3, 4, 3],
  ['Hasil Evaluasi *(Di isi jika ada)', 31, 32, 3, 4, 3]
];
const KK_GAYA = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="_-* #,##0_-;\\-* #,##0_-;_-* &quot;-&quot;_-;_-@_-"/><numFmt numFmtId="165" formatCode="0.00"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Arial Narrow"/></font><font><b/><sz val="11"/><name val="Arial Narrow"/></font>
<font><b/><sz val="20"/><name val="Arial Narrow"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial Narrow"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFD966"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF203864"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border/><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="9" fontId="1" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Satu sel. `gaya` mengikuti urutan cellXfs di KK_GAYA. */
function kkSel(ref, v, gaya) {
  const s = gaya ? ` s="${gaya}"` : '';
  if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
  if (v === '' || v == null) return `<c r="${ref}"${s}/>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlAman(v)}</t></is></c>`;
}

function kkLembar({ lebar, baris, gabung, beku, tinggi, filter }) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0">${beku ? `<pane ySplit="${beku - 1}" topLeftCell="A${beku}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews>
<cols>${lebar.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${baris.map(b => `<row r="${b.r}"${tinggi[b.r] || tinggi['*'] ? ` ht="${tinggi[b.r] || tinggi['*']}" customHeight="1"` : ''}>${b.sel.join('')}</row>`).join('')}</sheetData>
${filter ? `<autoFilter ref="${filter}"/>` : ''}
${gabung.length ? `<mergeCells count="${gabung.length}">${gabung.map(g => `<mergeCell ref="${g}"/>`).join('')}</mergeCells>` : ''}
</worksheet>`;
}

async function unduh() {
  try { await muatSemua(true); await muatPizzip(); }
  catch (e) { toast('Gagal menyiapkan unduhan: ' + (e.code || e.message)); return; }

  const H = hurufKolom;
  const lengkap = x => x === 1 ? 'Lengkap' : x === 0 ? 'Tidak Lengkap' : '';
  const urutan = daerahTugas()
    .flatMap(kunci => DATA[kunci].ruas.map(r => ({ kunci, d: DATA[kunci], r })))
    .sort((a, b) => ((a.r.kk || {}).urut ?? 9999) - ((b.r.kk || {}).urut ?? 9999)
      || a.d.prov.localeCompare(b.d.prov, 'id') || a.d.kab.localeCompare(b.d.kab, 'id'));

  /* ── Lembar 1: kertas kerja ── */
  const baris = [{ r: 1, sel: [kkSel('A1', 'Kertas Kerja Kegiatan Rapat Koordinasi Pemantauan dan Evaluasi DAKF Sub Bidang Jalan TA 2026', 1)] }];
  const kepala = { 3: {}, 4: {}, 5: {} };
  const gabung = [`A1:${H(KK_KEPALA.length - 1)}1`];
  KK_GRUP.forEach(([t, a, b, r1, r2, g]) => {
    for (let r = r1; r <= r2; r++) for (let c = a; c <= b; c++) kepala[r][c] = kkSel(H(c) + r, r === r1 && c === a ? t : '', g);
    if (a !== b || r1 !== r2) gabung.push(`${H(a)}${r1}:${H(b)}${r2}`);
  });
  KK_KEPALA.forEach((t, c) => { kepala[5][c] = kkSel(H(c) + 5, t, c < 10 ? 2 : c >= 22 && c <= 24 ? 4 : 3); });
  [3, 4, 5].forEach(r => baris.push({ r, sel: Object.keys(kepala[r]).map(Number).sort((a, b) => a - b).map(c => kepala[r][c]) }));

  const status = [];
  urutan.forEach(({ kunci, d, r }, i) => {
    const j = jawabanPemda(kunci, r.id) || {};
    const p = putusanPusat(kunci, r.id) || {};
    const f = j.f || {};
    const kk = r.kk || {};
    const akhir = k => (f[k] && f[k].s === 'ubah' && f[k].v != null && f[k].ok !== false) ? f[k].v : r.e[k];
    const sudahPho = f.pho ? f.pho.s === 'sudah' : !!r.e.pho;
    const pho = f.pho && f.pho.s === 'sudah' ? fmtTgl(f.pho.v) : '';
    /* Kelengkapan: jawaban pemda bila ada, selain itu catatan eMon (null = belum diketahui). */
    const lk = LK.map((_, x) => Array.isArray(j.lk) && j.lk.length === LK.length ? (j.lk[x] ? 1 : 0) : (r.lk[x] == null ? null : (r.lk[x] ? 1 : 0)));
    if (!sudahPho) lk[4] = null;
    /* Foto: jawaban pemda, dibalik bila verifikator menyatakan tidak sesuai. */
    const foto = FOTO.map((_, x) => {
      const v = Array.isArray(j.foto) ? j.foto[x] : null;
      if (v !== 0 && v !== 1) return null;
      return Array.isArray(p.foto) && p.foto[x] === 'T' ? 1 - v : v;
    });
    const kes = p.kes || kesAwal(kunci, r);
    const n = i + 6;
    const nilai = [
      kk.prov || 'Provinsi ' + d.prov, kk.daerah || (/^Kota /.test(d.kab) ? d.kab : 'Kab. ' + d.kab),
      kk.tem || '', kk.rin || r.rin, kk.det || r.kode + ' - ' + r.nama, r.vol ?? '', r.sat || '', kk.hs ?? '', r.pagu ?? '', kk.ket || '',
      akhir('fisik') ?? '', akhir('keu') ?? '', akhir('kontrak') ?? '', akhir('real') ?? '', pho,
      ...lk.map(lengkap), ...foto.map(lengkap),
      ...kes.map(x => x === 'S' ? 'Sesuai' : x === 'T' ? 'Tidak Sesuai' : ''),
      teksKendala(j), p.tl || ''
    ];
    const gaya = c => [7, 8, 12, 13].includes(c) ? 6 : [5, 10, 11].includes(c) ? 7 : (c === 6 || (c >= 14 && c <= 30)) ? 8 : 5;
    baris.push({ r: n, sel: nilai.map((v, c) => kkSel(H(c) + n, v, gaya(c))) });

    status.push({ kunci, d, r, j, p, f, kk });
  });

  const lembar1 = kkLembar({ lebar: KK_LEBAR, baris, gabung, beku: 6,
    tinggi: { 1: 25.5, 2: 25.5, 3: 32.25, 4: 32.25, 5: 52.5, '*': 27 },
    filter: `A5:${H(KK_KEPALA.length - 1)}${urutan.length + 5}` });

  /* ── Lembar 2: jejak isian pemda dan verifikasi V1 per ruas ──
     Lembar 1 mengikuti format kertas kerja rakor dan hanya memuat angka
     akhir; lembar ini menyimpan semua isian yang tidak punya kolom di sana.
     Progres verifikasi = poin "sesuai" seperti bilah di halaman V1: fisik
     dan keuangan 100%, PHO, foto, kelengkapan eMon (tanpa justifikasi
     teknis), dan kesesuaian item. */
  const waktu = ms => {
    if (!ms) return '';
    const t = new Date(ms), dd = x => String(x).padStart(2, '0');
    return `${t.getDate()} ${BULAN[t.getMonth()]} ${t.getFullYear()} ${dd(t.getHours())}.${dd(t.getMinutes())}`;
  };
  const adaBelum = v => v === 1 ? 'Ada' : v === 0 ? 'Belum' : '-';
  const sesuaiTidak = v => v === 'S' ? 'Sesuai' : v === 'T' ? 'Tidak sesuai' : '-';
  const perubahan = (f, r) => KOLOM.filter(c => c.k !== 'pho' && f[c.k] && f[c.k].s === 'ubah').map(c => {
    const x = f[c.k];
    const lama = r.e[c.k];
    const tunda = x.ok === false ? ' (belum dikonfirmasi pemda)' : '';
    return `${c.label}: ${fmtNilai(c.tipe, lama)} → ${x.v == null ? '-' : fmtNilai(c.tipe, x.v)}${tunda}`;
  }).join('; ');
  const KOLOM2 = [
    ['Provinsi', 20, x => x.kk.prov || 'Provinsi ' + x.d.prov],
    ['Daerah', 20, x => x.kk.daerah || x.d.kab],
    ['Detail Rincian', 38, x => x.r.kode + ' - ' + x.r.nama],
    ['Status Pemda', 15, x => ({ belum: 'Belum diperiksa', draf: 'Draf', dikirim: 'Dikirim', kembali: 'Dikirim', verif: 'Dikirim' }[statusRuas(x.kunci, x.r.id)])],
    ['Diisi oleh (pemda)', 22, x => (x.j.oleh && x.j.oleh.nama) || ''],
    ['Dikirim pemda', 18, x => waktu(x.j.dikirimAt)],
    ['Angka diperbarui pemda (eMon → pemda)', 46, x => perubahan(x.f, x.r)],
    ['PHO menurut pemda', 18, x => x.f.pho ? (x.f.pho.s === 'sudah' ? 'Sudah, ' + fmtTgl(x.f.pho.v) : 'Belum') : ''],
    ['Foto menurut pemda (0% / 50% / 100%)', 24, x => Array.isArray(x.j.foto) ? x.j.foto.map(adaBelum).join(' / ') : ''],
    ['Penyebab Kendala', 34, x => penyebabPemda(x.j).join('; ')],
    ['Uraian Kendala', 40, x => String(x.j.kendala || '').trim()],
    ['Status Verifikasi', 16, x => x.p.status === 'terverifikasi' ? 'Terverifikasi' : x.p.status === 'dikembalikan' ? 'Dikembalikan' : ''],
    ['Waktu Verifikasi', 18, x => x.p.status ? waktu(x.p.at) : ''],
    ['Verifikator V1', 20, x => (x.p.oleh && x.p.oleh.nama) || ''],
    ['Progres Verifikasi V1 (%)', 14, x => skorRuas(x.kunci, x.r).persen, 8],
    ['Poin Sesuai', 12, x => { const k = skorRuas(x.kunci, x.r); return `${k.dapat} dari ${k.dari}`; }, 8],
    ['Rincian Poin', 34, x => skorRuas(x.kunci, x.r).kelompok.map(g => `${g.label} ${g.dapat}/${g.dari}`).join(', ')],
    ['Cek Foto V1 (0% / 50% / 100%)', 30, x => Array.isArray(x.p.foto) ? x.p.foto.map(sesuaiTidak).join(' / ') : ''],
    ['Tindak Lanjut V1', 34, x => x.p.tl || ''],
    ['Catatan Verifikator', 34, x => x.p.catatan || ''],
    ['Pejabat Balai', 26, x => (x.p.balai || {}).nama || ''],
    ['Gelar', 14, x => (x.p.balai || {}).gelar || ''],
    ['NIP', 22, x => (x.p.balai || {}).nip ? String(x.p.balai.nip) : '', 8]
  ];
  const baris2 = [{ r: 1, sel: KOLOM2.map(([t], c) => kkSel(H(c) + 1, t, 3)) },
    ...status.map((x, i) => ({ r: i + 2, sel: KOLOM2.map(([, , isi, g], c) => kkSel(H(c) + (i + 2), isi(x), g || 5)) }))];
  const lembar2 = kkLembar({ lebar: KOLOM2.map(k => k[1]), baris: baris2, gabung: [], beku: 2,
    tinggi: { 1: 30 }, filter: `A1:${H(KOLOM2.length - 1)}${status.length + 1}` });

  const zip = new window.PizZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`);
  zip.folder('_rels').file('.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`);
  const xl = zip.folder('xl');
  xl.file('workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Kertas Kerja" sheetId="1" r:id="rId1"/><sheet name="Status Verifikasi" sheetId="2" r:id="rId2"/></sheets>
<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Kertas Kerja'!$A$5:$${H(KK_KEPALA.length - 1)}$${urutan.length + 5}</definedName></definedNames></workbook>`);
  xl.folder('_rels').file('workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`);
  xl.file('styles.xml', KK_GAYA);
  xl.folder('worksheets').file('sheet1.xml', lembar1);
  xl.folder('worksheets').file('sheet2.xml', lembar2);

  const blob = zip.generate({ type: 'blob', compression: 'DEFLATE',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const t = new Date(), pd = x => String(x).padStart(2, '0');
  const nama = `Kertas Kerja Rakor TW IV TA 2026 - konfirmasi ${t.getFullYear()}${pd(t.getMonth() + 1)}${pd(t.getDate())}-${pd(t.getHours())}${pd(t.getMinutes())}.xlsx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nama;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast(nama + ' terunduh.');
}


/* ═══════════════════════════════════════════════════════════════
   7. DAFTAR NAMA UNTUK MASUK
   Pemda masuk dengan memilih namanya dari daftar akun daerahnya. Daftar
   itu dibentuk dari koleksi `peserta` (yang hanya boleh dibaca admin),
   jadi admin menyusunnya sekali; selanjutnya tiap akun memperbarui
   barisnya sendiri setiap kali masuk atau mendaftar.
   ═══════════════════════════════════════════════════════════════ */
async function susunAkun() {
  const tombol = el('#konfSusunAkun');
  if (tombol) { tombol.disabled = true; tombol.textContent = 'Menyusun…'; }
  try {
    const semua = await store.semuaPeserta();
    const sah = new Set(Object.keys(DATA));
    const akun = semua.filter(p => p.email && p.kab && !/jalan/i.test(p.nama || '') && !/jalan/i.test(String(p.email).split('@')[0])
                                   && sah.has(slugK(p.kab)));
    if (pakaiFirebase()) {
      const { doc, writeBatch, serverTimestamp } = store.fs;
      for (let i = 0; i < akun.length; i += 400) {
        const b = writeBatch(store.db);
        akun.slice(i, i + 400).forEach(p => b.set(doc(store.db, 'akunDaerah', slugK(p.kab), 'akun', p.pid), {
          uid: p.pid, nama: p.nama, email: p.email, kab: p.kab, prov: p.prov || '', diperbaruiAt: serverTimestamp()
        }, { merge: true }));
        await b.commit();
      }
    }
    toast(akun.length + ' akun pemda tersusun di daftar masuk.');
    if (tombol) tombol.textContent = akun.length + ' akun tersusun';
  } catch (e) {
    console.error(e);
    toast('Gagal menyusun daftar akun: ' + (e.code || e.message));
    if (tombol) { tombol.disabled = false; tombol.textContent = 'Susun daftar nama masuk'; }
  }
}


/* ═══════════════════════════════════════════════════════════════
   8. TITIK MASUK
   ═══════════════════════════════════════════════════════════════ */
function gambarGalat(e) {
  WADAH.innerHTML = `<div class="glass rounded-3xl border border-rose-400/30 p-7">
    <h2 class="text-[18px] font-semibold">Data konfirmasi belum dapat dibaca</h2>
    <p class="mt-2 text-[14px] leading-[1.7] text-white/65">${e && e.code === 'permission-denied'
      ? 'Basis data menolak permintaan. Aturan Firestore untuk koleksi konfirmasi belum dipasang — tempel ulang firestore.rules di Firebase Console.'
      : 'Periksa koneksi internet, lalu muat ulang.'}</p>
    <button type="button" onclick="KONF.muatUlang()" class="mt-5 rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-black">Coba lagi</button>
  </div>`;
}

/** Petugas PFID yang belum diberi daerah oleh admin. */
function gambarBelumTugas() {
  WADAH.innerHTML = `<div class="glass konf-muncul rounded-3xl p-8">
    <p class="text-[12px] font-semibold uppercase tracking-[0.2em] text-teal-300/80">Verifikator V1 · Triwulan IV</p>
    <h1 class="mt-3 text-[24px] font-semibold leading-snug">Belum ada daerah yang ditugaskan kepada Anda</h1>
    <p class="mt-3 max-w-[560px] text-[14px] leading-[1.7] text-white/60">Verifikasi TW IV dibagi per daerah. Minta admin menambahkan akun
      <strong class="font-semibold text-white/85">${aman((akunSaya() && akunSaya().email) || '')}</strong> sebagai verifikator V1, lalu muat ulang halaman ini.</p>
    <button type="button" onclick="KONF.muatUlang()" class="mt-6 rounded-full border border-white/25 px-5 py-2.5 text-[13px] font-medium text-white/90 transition hover:bg-white/10">Muat ulang</button>
  </div>`;
}

function gambarMemuat() {
  WADAH.innerHTML = `<div class="space-y-4">${[0, 1, 2].map(i =>
    `<div class="glass konf-kerangka h-28 rounded-3xl" style="animation-delay:${i * 0.12}s"></div>`).join('')}</div>`;
}

function tandaiNav() {
  if (!akunSaya() || iniPusat()) {
    setLabelNav('');
    return;
  }
  const k = kunciSaya();
  const n = DATA[k] ? hitungDaerah(k) : null;
  if (!n || !n.total) { setLabelNav(''); return; }
  const terkirim = n.dikirim + n.verif;
  setLabelNav(terkirim === n.total ? 'hijau' : terkirim === 0 ? 'merah' : 'kuning');
}

/** Label NEW di menu: merah (belum dikirim), kuning (sebagian), hijau (semua terkirim). */
function setLabelNav(warna) {
  els('[data-nav="konfirmasi"]').forEach(b => {
    b.classList.remove('nav-belum', 'nav-new', 'nav-new--merah', 'nav-new--kuning', 'nav-new--hijau');
    if (warna) b.classList.add('nav-new', 'nav-new--' + warna);
  });
}

/** Berita acara TW IV (assets/berita-acara-tw4.js). Gagal dibaca tidak
    menghalangi konfirmasi: panelnya saja yang kosong. */
async function muatBa(daftar, admin) {
  if (!window.BA4) return;
  try { await window.BA4.muat(daftar, admin); }
  catch (e) { console.warn('[MonevDAK] berita acara TW IV tak terbaca:', e); }
}

window.KONF = {
  /** Data satu daerah untuk modul berita acara TW IV. */
  konteks(kunci) {
    return {
      d: DATA[kunci], konf: KONF[kunci], verif: VERIF[kunci],
      status: id => statusRuas(kunci, id),
      wadah: WADAH, pusat: iniPusat()
    };
  },

  /** V1 yang ditugaskan di daerah ini: { nama, email }, atau null. */
  v1Daerah(kunci) {
    const cocok = t => t && Array.isArray(t.daerah) && t.daerah.includes(kunci);
    const lain = (SEMUA_TUGAS || []).find(cocok);
    if (lain) return { nama: lain.nama || '', email: lain.email || '' };
    if (cocok(TUGAS)) { const m = akunSaya(); return { nama: TUGAS.nama || '', email: (m && m.email) || '' }; }
    return null;
  },
  teksKendala,
  /** Kesesuaian item yang tampil di halaman V1: hasil verifikasi, atau isian awal TW III. */
  kesAkhir(kunci, r) {
    const p = putusanPusat(kunci, r.id);
    return p && Array.isArray(p.kes) ? p.kes.slice() : kesAwal(kunci, r);
  },

  /** Menu aplikasi: pemda melihat daerahnya, petugas PFID melihat semua. */
  async render() {
    MODE_ADMIN = false;
    WADAH = el('#view-konfirmasi');
    if (!WADAH || !akunSaya()) return;
    gambarMemuat();
    try {
      if (iniPusat()) {
        await muatTugas();
        if (!daerahTugas().length) { gambarBelumTugas(); tandaiNav(); return; }
        await muatSemua(); await muatBa(daerahTugas(), false); renderPusat();
      }
      /* Pemda baru boleh mengonfirmasi setelah pre test TW IV dikerjakan. */
      else if (typeof preBeres === 'function' && !preBeres() && window.TUTOR) WADAH.innerHTML = window.TUTOR.layarTerkunci();
      else { await muatDaerah(kunciSaya()); await muatBa([kunciSaya()], false); renderPemda(); }
      tandaiNav();
    } catch (e) { console.error(e); gambarGalat(e); }
  },

  /** Tab di panel admin. */
  async renderAdmin(paksa) {
    MODE_ADMIN = true;
    WADAH = el('#adKonf');
    if (!WADAH) return;
    gambarMemuat();
    try {
      await muatSemua(paksa);
      try { await semuaTugas(paksa); } catch (e) { console.warn('[MonevDAK] penugasan V1 tak terbaca:', e); SEMUA_TUGAS = []; }
      await muatBa(Object.keys(DATA), true);
      renderPusat();
    }
    catch (e) { console.error(e); gambarGalat(e); }
  },

  /** Tab "Admin Setting" di panel admin. */
  async renderSetting(paksa) {
    MODE_ADMIN = true;
    if (!WADAH) WADAH = el('#adKonf');
    const w = el('#adSetting');
    if (!w) return;
    w.innerHTML = '<div class="glass konf-kerangka h-40 rounded-3xl"></div>';
    try {
      await muatSemua(paksa);
      try { await semuaTugas(paksa); } catch (e) { console.warn('[MonevDAK] penugasan V1 tak terbaca:', e); SEMUA_TUGAS = []; }
      await muatBa(Object.keys(DATA), true);
      gambarSetting();
    } catch (e) {
      console.error(e);
      w.innerHTML = `<p class="rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-100">Data belum dapat dibaca: ${aman(e.code || e.message)}</p>`;
    }
  },

  /** Saringan verifikator V1 pada daftar daerah admin. */
  pilihV1(email) {
    V1_PILIH = email || '';
    berhentiDengar(); PILIH = null; BUKA = new Set();
    renderPusat();
  },

  /** Muat data TW IV untuk tab Berita Acara admin (dibaca berita-acara-tw4.js). */
  async siapkanAdmin(paksa) {
    MODE_ADMIN = true;
    await muatSemua(paksa);
    try { await semuaTugas(paksa); } catch (e) { SEMUA_TUGAS = []; }
    await muatBa(Object.keys(DATA), true);
    return { tugas: SEMUA_TUGAS || [] };
  },

  /** Angka akhir tiap ruas satu daerah: perbaikan pemda yang dikirim bila
      ada, selain itu eMon. `at` = waktu kiriman pemda terakhir (ms) atau 0. */
  angkaAkhir(kunci) {
    const d = DATA[kunci];
    if (!d) return null;
    const ruas = d.ruas.map(r => {
      const j = jawabanPemda(kunci, r.id);
      return { id: r.id, pagu: Number(r.pagu) || 0, fisik: nilaiPemda(j, r, 'fisik'), keu: nilaiPemda(j, r, 'keu'),
               at: (j && j.status === 'dikirim' && Number(j.dikirimAt)) || 0 };
    });
    return { prov: d.prov, kab: d.kab, ruas, at: Math.max(0, ...ruas.map(x => x.at)) };
  },

  /** Ringkasan untuk kartu di dashboard pemda. `paksa` membaca ulang dari
      server, supaya verifikasi V1 yang baru masuk ikut terhitung. */
  async ringkasSaya(paksa) {
    const k = kunciSaya();
    if (!DATA[k]) return null;
    await muatDaerah(k, paksa);
    tandaiNav();
    return hitungDaerah(k);
  },

  syncNav() {
    els('[data-nav="konfirmasi"]').forEach(b => b.classList.toggle('hidden', !akunSaya()));
  },

  reset() {
    KONF = {}; VERIF = {}; SEBELUM = {}; DIMUAT = {}; BUKA = new Set(); EDIT = {}; PUTUS = {}; BALAI = {};
    PILIH = null; SARING = { prov: '', status: '', cari: '' }; SIBUK = ''; PROV_BUKA = new Set();
    TUGAS = undefined; SEMUA_TUGAS = null; V1_PILIH = '';
    if (window.BA4) window.BA4.reset();
    berhentiDengar();
  },

  buka(id) {
    if (BUKA.has(id)) BUKA.delete(id); else BUKA.add(id);
    gambarUlangKartu(id, true);
  },
  pilih, isi, ketik, terapkan, ubahLagi, lk, foto, kendala, penyebab, semuaSesuai, simpan, ulangRuas, ulangSemua, hapusDataDaerah,
  simpanBalai, ubahTugas, hapusTugas, terapkanJadwal,
  /** Dipakai panel akun PFID saat akun petugas dihapus: penugasannya ikut
      dilepas tanpa dialog kedua, lalu halaman admin digambar ulang. */
  async lepasTugas(email) {
    await tulisTugas(email, null);
    await semuaTugas(true);
    gambarUlangAdmin();
  },
  ketikBalai(k, v) { if (PILIH) salinanBalai(PILIH)[k] = v; },
  cekFoto(id, i, v) {
    const r = DATA[PILIH].ruas.find(x => x.id === id);
    const w = salinanPutusan(PILIH, r);
    w.foto[i] = v;
    if (w.galatFoto && w.foto.every(x => x === 'S' || x === 'T')) { w.galat = ''; w.galatFoto = false; }
    gambarUlangKartu(id);
    tandaiDraf(id, 'foto');
  },

  periksa(kunci) {
    PILIH = kunci; BUKA = new Set(); PUTUS = {};
    renderDetailPusat();
    dengarDaerah(kunci);
    (MODE_ADMIN ? el('#adKonf') : WADAH).scrollIntoView({ block: 'start', behavior: 'smooth' });
  },
  kembaliDaftar() { berhentiDengar(); PILIH = null; BUKA = new Set(); renderPusat(); },
  bukaProv(p) {
    if (PROV_BUKA.has(p)) PROV_BUKA.delete(p); else PROV_BUKA.add(p);
    renderPusat();
    const t = Array.from(WADAH.querySelectorAll('[aria-controls^="konfProv-"]')).find(b => b.textContent.includes(p));
    if (t) t.focus();
  },
  bukaSemuaProv(buka) {
    PROV_BUKA = buka ? new Set(daftarDaerah().map(x => x.prov)) : new Set();
    renderPusat();
  },
  kes(id, i, v) {
    const r = DATA[PILIH].ruas.find(x => x.id === id);
    salinanPutusan(PILIH, r).kes[i] = v;
    gambarUlangKartu(id);
    tandaiDraf(id, 'kes');
  },
  teksPusat(id, k, v) {
    const r = DATA[PILIH].ruas.find(x => x.id === id);
    salinanPutusan(PILIH, r)[k] = v;
    tandaiDraf(id, k);
  },
  putuskan,

  saring(k, v) {
    SARING[k] = v;
    renderPusat();
    if (k === 'cari') {
      const c = el('#konfCari');
      if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); }
    }
  },
  async muatUlang() {
    DIMUAT = {}; EDIT = {}; PUTUS = {}; BALAI = {}; TUGAS = undefined;
    if (MODE_ADMIN) return this.renderAdmin(true);
    return this.render();
  },
  unduh,
  susunAkun,

  /** Panel admin: kosongkan data konfirmasi satu daerah (reset uji coba). */
  async hapusDaerahAdmin(kunci) {
    await hapusDaerah(kunci);
    delete DIMUAT[kunci];
    ((DATA[kunci] || {}).ruas || []).forEach(r => { delete EDIT[r.id]; });
    try { const c = cadangan(); delete c[kunci]; localStorage.setItem(LS_CADANGAN, JSON.stringify(c)); } catch (e) {}
  }
};

})();
