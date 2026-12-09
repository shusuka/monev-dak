/* ═══════════════════════════════════════════════════════════════════════
   BERITA ACARA · TRIWULAN IV

   Berbeda dengan TW II (screenshot dibaca AI), berita acara TW IV disusun dari
   data yang sudah ada di aplikasi:
     angka eMon (assets/data-tw4.js) → diperiksa pemda (konfirmasiTw4)
     → diverifikasi V1 (verifikasiTw4) → disusun dan diterbitkan V1 di sini.

   Formatnya dua, dipilih sendiri dari progres akhir seluruh ruas:
     fisik semua ruas 100%  → assets/ba-tw4-100.docx      (tabel Kesimpulan)
     ada yang belum   → assets/ba-tw4-masalah.docx  (tabel Permasalahan)
   Kedua template dibangkitkan scripts/build-ba-tw4-template.py dari contoh
   notulensi pusat; isinya penanda docxtemplater.

   Yang boleh melihat (dijaga juga oleh firestore.rules):
     admin  seluruh daerah, draf maupun terbit
     V1     daerah yang ditugaskan kepadanya, menyusun dan menerbitkan
     pemda  daerahnya sendiri, setelah terbit saja

   Koleksi beritaAcaraTw4/{kunciDaerah}. Isian yang dihitung (fisik, keuangan,
   kesesuaian item, format) dibekukan ke dokumen saat terbit, sehingga pemda
   cukup membaca satu dokumen itu untuk mengunduh berkas Word-nya.
   ═══════════════════════════════════════════════════════════════════════ */
(() => {
'use strict';

const el  = s => document.querySelector(s);
const aman = s => String(s == null ? '' : s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const COL = 'beritaAcaraTw4';
const LS = 'monevdak_ba_tw4';
const TEMPLATE = { '100': 'assets/ba-tw4-100.docx', masalah: 'assets/ba-tw4-masalah.docx' };
const NAMA_FORMAT = { '100': 'Format 100%', masalah: 'Format daerah bermasalah' };
const CDN_PIZZIP  = 'https://unpkg.com/pizzip@3.2.0/dist/pizzip.min.js';
const CDN_DOCXTPL = 'https://unpkg.com/docxtemplater@3.66.7/build/docxtemplater.js';
const CDN_MAMMOTH = 'https://unpkg.com/mammoth@1.11.0/mammoth.browser.min.js';

/* Baris tabel Informasi Umum. Ruas jalan enam baris; empat yang pertama ada
   di berita acara TW II (lp, jp, lb, jb) dan diisi awal dari sana. `cetak`
   adalah tulisan di berkas Word: template mencetak label dari sini ({l0}..{l6}). */
const UMUM = [
  { k: 'lp', label: 'Lebar perkerasan jalan (di luar bahu)', cetak: 'Lebar Perkerasan Jalan (Diluar Bahu)' },
  { k: 'jp', label: 'Jenis perkerasan', cetak: 'Jenis Perkerasan' },
  { k: 'lb', label: 'Lebar bahu jalan', cetak: 'Lebar bahu Jalan' },
  { k: 'jb', label: 'Jenis bahu jalan', cetak: 'Jenis Bahu Jalan' },
  { k: 'tb', label: 'Tebal bahu jalan', cetak: 'Tebal Bahu Jalan' },
  { k: 'mk', label: 'Marka', cetak: 'Marka' }
];
/* Paket jembatan tujuh baris; baris ketujuh template hanya tercetak untuknya. */
const JEMBATAN = [
  { k: 'te', label: 'Target efektif', cetak: 'Target Efektif' },
  { k: 'bj', label: 'Bentang jembatan', cetak: 'Bentang Jembatan' },
  { k: 'tj', label: 'Tipe jembatan', cetak: 'Tipe Jembatan' },
  { k: 'ta', label: 'Tipe abutmen', cetak: 'Tipe Abutmen' },
  { k: 'tf', label: 'Tipe pondasi', cetak: 'Tipe Pondasi' },
  { k: 'tl', label: 'Tipe lantai jembatan', cetak: 'Tipe Lantai Jembatan' },
  { k: 'lj', label: 'Lebar jembatan', cetak: 'Lebar Jembatan' }
];
/** Paket jembatan dikenali dari rincian penanganannya ("Penggantian Jembatan"). */
const jembatan = r => /jembatan/i.test(String((r && r.rin) || ''));
const itemUmum = jbt => jbt ? JEMBATAN : UMUM;
const KOLOM_UMUM = [['E', 'Eksisting'], ['R', 'Rencana'], ['S', 'Realisasi'], ['K', 'Keterangan']];
const KES = ['Ruas dalam RK', 'DED', 'Jenis penanganan', 'Target penanganan', 'Bahu', 'Marka'];

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
               'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

let CACHE = {};      // kunci → dokumen tersimpan, null = belum ada
let DRAF = {};       // kunci → salinan kerja editor
let SUMBER = {};     // kunci → keterangan isian awal dari TW II
let SIBUK = '';
let EDITOR = null;   // kunci yang sedang disunting


/* ═══════════════════════════════════════════════════════════════
   1. UTIL
   ═══════════════════════════════════════════════════════════════ */
const pakaiFirebase = () => store.mode === 'firebase' && !!store.db;
const akunSaya = () => (typeof ME !== 'undefined' && ME) ? ME : null;
const ctx = kunci => window.KONF.konteks(kunci);

const isoHariIni = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function tanggalIndo(iso) {
  const d = iso ? new Date(iso + 'T00:00:00') : null;
  if (!d || isNaN(d.getTime())) return '';
  return `${HARI[d.getDay()]}/ ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
}
const tanggalPendek = ms => {
  const d = new Date(Number(ms) || 0);
  return isNaN(d.getTime()) || !ms ? '' : `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
};
const angka = n => (n == null || n === '' || isNaN(n)) ? '-'
  : Number(n).toLocaleString('id-ID', { maximumFractionDigits: 2 });
const waktu = t => (t && typeof t.toMillis === 'function') ? t.toMillis() : Number(t || 0);

const sudahDimuat = {};
function muatSkrip(url) {
  if (sudahDimuat[url]) return sudahDimuat[url];
  sudahDimuat[url] = new Promise((res, tolak) => {
    const s = document.createElement('script');
    s.src = url;
    s.onload = res;
    s.onerror = () => { delete sudahDimuat[url]; tolak(new Error('gagal memuat ' + url)); };
    document.head.appendChild(s);
  });
  return sudahDimuat[url];
}

function lokal() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } }
function simpanLokal(x) { try { localStorage.setItem(LS, JSON.stringify(x)); } catch (e) {} }

/** "Kab. Sukabumi" / "Kota Malang", sama dengan kertas kerja rakor. */
function namaDaerah(d) {
  const kk = d.ruas && d.ruas[0] && d.ruas[0].kk;
  if (kk && kk.daerah) return kk.daerah;
  return /^kota\b/i.test(d.kab) ? d.kab : 'Kab. ' + d.kab;
}


/* ═══════════════════════════════════════════════════════════════
   2. ANGKA AKHIR DARI KONFIRMASI DAN VERIFIKASI
   ═══════════════════════════════════════════════════════════════ */
/** Fisik/keuangan akhir: angka perbaikan pemda bila ada, selain itu eMon. */
function nilaiAkhir(r, j, k) {
  const a = j && j.f && j.f[k];
  if (a && a.s === 'ubah' && a.v != null && !isNaN(a.v)) return Number(a.v);
  return Number(r.e[k] || 0);
}

function hitung(kunci) {
  const c = ctx(kunci);
  const ruas = c.d.ruas.map(r => {
    const j = ((c.konf || {}).ruas || {})[r.id] || null;
    const p = ((c.verif || {}).ruas || {})[r.id] || null;
    return {
      r, j, p,
      fisik: nilaiAkhir(r, j, 'fisik'),
      keu: nilaiAkhir(r, j, 'keu'),
      verif: c.status(r.id) === 'verif'
    };
  });
  /* Format 100% cukup bila progres fisik seluruh ruas sudah 100%;
     keuangan tidak ikut menentukan. */
  const belum100 = ruas.filter(x => x.fisik < 100);
  return {
    c, ruas, belum100,
    jenis: ruas.length && !belum100.length ? '100' : 'masalah',
    terverifikasi: ruas.filter(x => x.verif).length
  };
}


/* ═══════════════════════════════════════════════════════════════
   3. BACA DAN TULIS
   ═══════════════════════════════════════════════════════════════ */
async function bacaSatu(kunci) {
  if (!pakaiFirebase()) return lokal()[kunci] || null;
  const { doc, getDoc, getDocFromServer } = store.fs;
  const ref = doc(store.db, COL, kunci);
  let d;
  try { d = await (getDocFromServer ? getDocFromServer(ref) : getDoc(ref)); }
  catch (e) {
    /* Pemda tidak boleh membaca draf maupun dokumen yang belum ada:
       basis data menolak, dan bagi pemda artinya memang belum terbit. */
    if (e && e.code === 'permission-denied' && !window.KONF.konteks(kunci).pusat) return null;
    if (e && e.code === 'unavailable') d = await getDoc(ref); else throw e;
  }
  return d.exists() ? d.data() : null;
}

/** Muat berita acara beberapa daerah. Admin membaca seluruh koleksi sekaligus. */
async function muat(daftar, admin) {
  if (pakaiFirebase() && admin) {
    const { collection, getDocs } = store.fs;
    const snap = await getDocs(collection(store.db, COL));
    CACHE = {};
    daftar.forEach(k => { CACHE[k] = null; });
    snap.docs.forEach(d => { CACHE[d.id] = d.data(); });
    return;
  }
  await Promise.all(daftar.filter(Boolean).map(async k => { CACHE[k] = await bacaSatu(k); }));
}

/** Hapus berita acara satu daerah sama sekali (reset admin): statusnya
    kembali "belum disusun" dan draf berikutnya disusun ulang dari awal. */
async function hapus(kunci) {
  if (pakaiFirebase()) {
    const { doc, deleteDoc } = store.fs;
    await deleteDoc(doc(store.db, COL, kunci));
  } else {
    const L = lokal(); delete L[kunci]; simpanLokal(L);
  }
  CACHE[kunci] = null;
  delete DRAF[kunci]; delete SUMBER[kunci];
  if (EDITOR === kunci) EDITOR = null;
}

async function tulis(kunci, isi) {
  if (pakaiFirebase()) {
    const { doc, setDoc } = store.fs;
    await setDoc(doc(store.db, COL, kunci), isi);
  } else {
    const L = lokal(); L[kunci] = isi; simpanLokal(L);
  }
  CACHE[kunci] = isi;
}

/* ── isian awal dari berita acara TW II ─────────────────────────── */
/* "JALAN LATENG – BATIH", "Jl. Lateng - Batih", dan "LATENG - BATIH" dianggap sama. */
const normal = s => String(s || '').toUpperCase()
  .replace(/^\s*(?:JL|JLN|JALAN|RUAS(?:\s+JALAN)?)\b\.?\s*/, '')
  .replace(/[^A-Z0-9]+/g, ' ').trim();

function cocokRuas(r, daftar, satuSatu) {
  if (satuSatu && daftar.length === 1) return daftar[0];
  const nama = normal(r.nama);
  return daftar.find(x => {
    const n = normal(x.namaRuas);
    return n && (n.includes(nama) || nama.includes(n) || (r.kode && n.split(' ').includes(r.kode)));
  }) || null;
}

async function ambilTw2(kunci) {
  if (!pakaiFirebase()) return null;
  const { doc, getDoc } = store.fs;
  const indeks = await getDoc(doc(store.db, 'indeksDaerah', kunci));
  const daftar = indeks.exists() ? Object.entries(indeks.data().daftar || {}) : [];
  if (!daftar.length) return null;
  daftar.sort((a, b) => waktu(b[1].diperbaruiAt) - waktu(a[1].diperbaruiAt));
  const ba = await getDoc(doc(store.db, 'beritaAcara', daftar[0][0]));
  if (!ba.exists()) return null;
  /* Isi notulensi TW II disimpan di field `data` (lihat simpanArsip di
     assets/berita-acara.js); tingkat atas dokumen hanya ringkasan. */
  const dok = ba.data();
  const isi = dok.data || dok;
  const ringkas = daftar[0][1];
  return {
    ...isi,
    notulis1: isi.notulis1 || ringkas.notulis1 || '',
    notulis2: isi.notulis2 || ringkas.notulis2 || '',
    tanggalTeks: ringkas.tanggalTeks || dok.tanggalTeks || ''
  };
}

/* ── notulis ───────────────────────────────────────────────────────
   Notulis 1 adalah verifikator V1 daerah itu, notulis 2 selalu Imam Syafiq.
   Nama V1 diambil dari penugasannya (nama tampilan, mis. "Sinta") atau dari
   akunnya ("sintajalan"), lalu dilengkapi menjadi nama lengkap lewat kata
   kunci yang sama dengan tanda tangannya. */
const NOTULIS_2 = 'Imam Syafiq .M';
const VERSI_NOTULIS = 2;   // draf lama (pasangan notulis TW II) diganti sekali
const NAMA_LENGKAP = {
  yolanda: 'Brigitta Yolanda', sinta: 'Sinta Nur Indah', akram: 'Akram Yonda Putra',
  robby: 'Robby Hidayat', yusrel: 'Yusrel Ikhsan Wibawa', dyah: 'Dyah Nurnaningtyas',
  frandi: 'Frandi Sahabat', yusuf: 'Amiruddin Yusuf', imam: NOTULIS_2
};

/** Nama akun petugas (mis. "amiruddinyusufjalan") bukan nama notulis. */
const namaAkun = s => /^[a-z0-9_.]*jalan[a-z0-9_.]*$/i.test(String(s || '').trim());

/** Kunci tanda tangan dari sebuah nama, mis. "Roby" → "robby". */
function kunciTtd(nama) {
  const n = String(nama || '').toLowerCase().replace(/jalan/g, ' ');
  const c = n.trim() && TTD.find(([re]) => re.test(n));
  return c ? c[1] : '';
}

/** Notulis 1 bawaan: V1 yang ditugaskan di daerah ini, atau petugas yang
    sedang masuk bila penugasannya tidak terbaca. */
function namaV1(kunci) {
  const v = window.KONF.v1Daerah ? window.KONF.v1Daerah(kunci) : null;
  const m = akunSaya();
  const calon = [v && v.nama, v && v.email && v.email.split('@')[0], m && m.nama, m && m.email && m.email.split('@')[0]];
  for (const c of calon) {
    const k = kunciTtd(c);
    if (k && k !== 'imam') return NAMA_LENGKAP[k];
  }
  const ada = calon.find(c => c && !namaAkun(c));
  return ada ? String(ada).trim() : '';
}

const notulisBawaan = kunci => [namaV1(kunci), NOTULIS_2];

/** Salin informasi umum (dan rencana output) BA TW II ke salinan kerja.
    `timpa` = isian TW II menggantikan isi kotak; tanpanya hanya kotak kosong.
    Pada format daerah bermasalah kolom Keterangan tidak ikut disalin: "Sesuai"
    dari TW II belum tentu berlaku, jadi V1 mengisinya sendiri.
    Mengembalikan ruas yang cocok. */
function terapkanTw2(kunci, w, tw2, timpa) {
  const ruas = ctx(kunci).d.ruas;
  const kolom = hitung(kunci).jenis === 'masalah' ? KOLOM_UMUM.filter(([s]) => s !== 'K') : KOLOM_UMUM;
  const umum2 = (tw2 && tw2.infoUmum) || [];
  const progres2 = (tw2 && tw2.progres) || [];
  const cocok = [];
  w.umum.forEach(u => {
    const r = ruas.find(x => x.id === u.id);
    /* Informasi umum TW II berisi item jalan; paket jembatan diisi sendiri. */
    const lama = r && !jembatan(r) && cocokRuas(r, umum2, ruas.length === 1);
    if (!lama) return;
    cocok.push(u.nama);
    UMUM.forEach(({ k }) => kolom.forEach(([s]) => {
      const v = String(lama[k + ({ E: 'Eksisting', R: 'Rencana', S: 'Realisasi', K: 'Keterangan' })[s]] || '').trim();
      if (v && (timpa || !String(u[k + s] || '').trim())) u[k + s] = v;
    }));
  });
  w.progres.forEach(p => {
    const r = ruas.find(x => x.id === p.id);
    const lama = r && cocokRuas(r, progres2, ruas.length === 1);
    if (lama && lama.output && (timpa || !String(p.output || '').trim())) p.output = lama.output;
  });
  return cocok;
}


/* ═══════════════════════════════════════════════════════════════
   4. SALINAN KERJA
   ═══════════════════════════════════════════════════════════════ */
/** Isi kotak informasi umum yang masih kosong dari keterangan kertas kerja
    rakor (assets/urai-kertas-kerja.js). Isian yang sudah ada tidak ditimpa.
    Mengembalikan banyaknya kotak yang terisi. */
function isiDariKertasKerja(o, r) {
  const urai = jembatan(r) ? window.uraiJembatan : window.uraiKertasKerja;
  if (!urai || !r || !r.kk || !r.kk.ket) return 0;
  const hasil = urai(r.kk.ket);
  let n = 0;
  Object.entries(hasil).forEach(([k, v]) => {
    if (v && !String(o[k] || '').trim()) { o[k] = v; n++; }
  });
  return n;
}

/* ── baris "Dihadiri balai" ─────────────────────────────────────────
   Diambil dari identitas pejabat balai yang disimpan V1 di halaman tinjau
   daerah (verifikasiTw4/{kunci}.balai), atau dari ruas terakhir yang
   diverifikasi. Identitas itu sering baru diisi sesudah draf dibuat, jadi
   barisnya diselaraskan setiap kali editor digambar dan disimpan. */
function balaiDaerah(kunci) {
  const v = ctx(kunci).verif || {};
  if (v.balai && v.balai.nama) return v.balai;
  const dariRuas = Object.values(v.ruas || {}).filter(p => p && p.balai && p.balai.nama)
    .sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  return dariRuas ? dariRuas.balai : null;
}
function barisBalai(kunci) {
  const b = balaiDaerah(kunci);
  if (!b) return '';
  /* Format: "Dihadiri balai: Nama, Gelar (NIP 1980...)". */
  const t = v => String(v || '').trim();
  const nip = t(b.nip).replace(/\D/g, '');
  return 'Dihadiri balai: ' + t(b.nama) + (t(b.gelar) ? ', ' + t(b.gelar) : '') + (nip ? ' (NIP ' + nip + ')' : '');
}
/** Butir pertama catatan yang masih berupa "Dihadiri balai ..." diganti
    identitas terbaru; butir yang sudah diubah menjadi kalimat lain dibiarkan. */
function selaraskanBalai(kunci, w) {
  if (!w || w.status === 'terbit') return;
  const baris = barisBalai(kunci);
  if (!baris) return;
  if (!Array.isArray(w.catatan) || !w.catatan.length) { w.catatan = [baris]; return; }
  const i = w.catatan.findIndex(t => /^\s*di\s*hadiri\s+balai\b/i.test(String(t || '')));
  if (i >= 0) w.catatan[i] = baris; else w.catatan.unshift(baris);
}

function drafBaru(kunci, tw2, catatSumber) {
  const h = hitung(kunci);
  const banyak = h.ruas.length > 1;
  const [notulis1, notulis2] = notulisBawaan(kunci);

  const umum = h.ruas.map(({ r }) => {
    const o = { id: r.id, nama: r.nama };
    itemUmum(jembatan(r)).forEach(({ k }) => KOLOM_UMUM.forEach(([s]) => { o[k + s] = ''; }));
    return o;
  });

  const masalah = h.ruas
    .filter(x => window.KONF.teksKendala(x.j) || (x.p && x.p.tl))
    .map(x => ({
      masalah: (banyak ? x.r.nama + ': ' : '') + window.KONF.teksKendala(x.j),
      tl: (x.p && x.p.tl) || '', status: '', alasan: ''
    }));

  const w = {
    tanggalIso: isoHariIni(),
    notulis1, notulis2, notulisVersi: VERSI_NOTULIS,
    progres: h.ruas.map(({ r }) => {
      const vol = r.vol != null ? angka(r.vol) + (r.sat ? ' ' + r.sat : '') : '';
      return { id: r.id, input: vol, output: '' };
    }),
    umum,
    keterangan: Object.fromEntries(h.ruas.map(({ r }) => [r.id, KES.map(() => '-')])),
    masalah: masalah.length ? masalah : [{ masalah: '', tl: '', status: '', alasan: '' }],
    catatan: [barisBalai(kunci) || 'Dihadiri balai'],
    status: 'draf'
  };

  /* Urutan isian awal: BA TW II (sudah dibahas di rakor sebelumnya), lalu
     kotak yang masih kosong dari keterangan kertas kerja rakor. */
  const cocok = tw2 ? terapkanTw2(kunci, w, tw2, true) : [];
  w.umum.forEach(u => isiDariKertasKerja(u, h.ruas.find(a => a.r.id === u.id).r));
  w.progres.forEach(p => { if (!p.output) p.output = p.input; });
  if (catatSumber) SUMBER[kunci] = (cocok.length
    ? `Informasi umum ${cocok.length} dari ${h.ruas.length} ruas diambil dari berita acara TW II${tw2.tanggalTeks ? ' (' + tw2.tanggalTeks + ')' : ''}; kotak yang masih kosong dari kertas kerja rakor.`
    : tw2 ? 'Berita acara TW II daerah ini ada, tetapi nama ruasnya tidak cocok dengan data TW IV; informasi umum diisi dari kertas kerja rakor.'
      : 'Berita acara TW II daerah ini tidak ditemukan; informasi umum diisi dari kertas kerja rakor.')
    + ' Periksa isinya dan sesuaikan dengan kondisi TW IV.';
  return w;
}

/** Salinan kerja dari dokumen tersimpan; ruas yang belum tercatat ditambahkan. */
function drafDari(kunci, dok) {
  const baru = drafBaru(kunci, null);
  const byId = (arr, id) => (arr || []).find(x => x.id === id);
  /* Draf lama berisi pasangan notulis TW II; selama belum terbit, diganti
     V1 daerah ini dan Imam Syafiq. Yang sudah terbit dibiarkan apa adanya. */
  const notulisLama = dok.status !== 'terbit' && (dok.notulisVersi || 0) < VERSI_NOTULIS;
  return {
    ...baru, ...JSON.parse(JSON.stringify(dok)),
    progres: baru.progres.map(x => ({ ...x, ...(byId(dok.progres, x.id) || {}) })),
    umum: baru.umum.map(x => ({ ...x, ...(byId(dok.umum, x.id) || {}) })),
    keterangan: { ...baru.keterangan, ...(dok.keterangan || {}) },
    ...(notulisLama || namaAkun(dok.notulis1)
      ? { notulis1: baru.notulis1 || dok.notulis1 || '', notulis2: baru.notulis2, notulisVersi: VERSI_NOTULIS } : {})
  };
}

async function siapkanDraf(kunci) {
  if (DRAF[kunci]) return DRAF[kunci];
  const dok = CACHE[kunci];
  if (dok) { DRAF[kunci] = drafDari(kunci, dok); return DRAF[kunci]; }
  let tw2 = null;
  try { tw2 = await ambilTw2(kunci); }
  catch (e) { console.warn('[MonevDAK] berita acara TW II tak terbaca:', e); }
  DRAF[kunci] = drafBaru(kunci, tw2, true);
  return DRAF[kunci];
}

/** Data lengkap untuk template: dari dokumen terbit apa adanya, atau dari
    salinan kerja ditambah angka yang dihitung saat ini. */
function dataDokumen(kunci, w) {
  if (w.status === 'terbit' && w.beku) return w;
  const h = hitung(kunci);
  const per = id => h.ruas.find(x => x.r.id === id);
  return {
    ...w,
    jenis: h.jenis,
    daerah: namaDaerah(h.c.d),
    kab: h.c.d.kab, prov: h.c.d.prov,
    progres: w.progres.filter(x => per(x.id)).map(x => {
      const a = per(x.id);
      return { ...x, nama: a.r.nama, fisik: a.fisik, keu: a.keu };
    }),
    umum: w.umum.filter(x => per(x.id)).map(x => ({ ...x, nama: per(x.id).r.nama, jbt: jembatan(per(x.id).r) })),
    /* Kesesuaian sama dengan isian "Kesesuaian item" di halaman verifikasi
       V1: hasil verifikasinya, atau isian awal dari verifikasi TW III. */
    kesimpulan: h.ruas.map(a => ({
      id: a.r.id, nama: a.r.nama,
      kes: KES.map((_, i) => {
        const v = window.KONF.kesAkhir(kunci, a.r)[i] || '';
        return v === 'S' ? 'Sesuai' : v === 'T' ? 'Tidak Sesuai' : '-';
      }),
      ket: (w.keterangan[a.r.id] || []).slice()
    }))
  };
}

function isiTemplate(x) {
  const strip = v => (String(v == null ? '' : v).trim() || '-');
  const masalah = (x.masalah || []).filter(m => m.masalah.trim() || m.tl.trim());
  return {
    hariTanggal: tanggalIndo(x.tanggalIso),
    daerah: x.daerah,
    notulis1: x.notulis1,
    notulis2: x.notulis2,
    progres: x.progres.map(p => ({ nama: p.nama, input: strip(p.input), output: strip(p.output), fisik: angka(p.fisik), keu: angka(p.keu) })),
    /* Slot template: label l0..l6 dan isian s0E..s6K. Ruas jalan memakai
       enam slot; baris ketujuh hanya tercetak bila baris7 benar (jembatan). */
    umum: x.umum.map(u => {
      const item = itemUmum(u.jbt);
      const o = { nama: u.nama, baris7: item.length > 6 };
      item.forEach(({ k, cetak }, i) => {
        o['l' + i] = cetak;
        KOLOM_UMUM.forEach(([s]) => { o['s' + i + s] = strip(u[k + s]); });
      });
      return o;
    }),
    kesimpulan: x.kesimpulan.map(k => {
      const o = { nama: k.nama };
      KES.forEach((_, i) => { o['k' + i] = k.kes[i]; o['c' + i] = strip(k.ket[i]); });
      return o;
    }),
    masalah: (masalah.length ? masalah : [{ masalah: '-', tl: '-', status: '', alasan: '' }]).map((m, i) => ({
      no: i + 1, masalah: strip(m.masalah), tl: strip(m.tl),
      tuntas: m.status === 'tuntas' ? strip(m.alasan) : '',
      tidakTuntas: m.status === 'tidak' ? strip(m.alasan) : ''
    })),
    catatan: (x.catatan || []).map(s => s.trim()).filter(Boolean)
  };
}


/* ═══════════════════════════════════════════════════════════════
   5. BERKAS WORD
   ═══════════════════════════════════════════════════════════════ */
/* Tanda tangan notulis di assets/ttd/. Nama dicocokkan dari kata yang khas,
   karena notulis boleh diketik bebas ("Brigitta Yolanda", "Yolanda", "Robby
   Hidayat", "Roby"). Yusrel dicek sebelum Yusuf. */
const TTD = [
  [/imam|syafiq/, 'imam'],
  [/yolanda|brigitta/, 'yolanda'],
  [/sinta/, 'sinta'],
  [/akram/, 'akram'],
  [/rob+y|hidayat/, 'robby'],
  [/yusrel|wibawa/, 'yusrel'],
  [/dyah|nurnaningtyas/, 'dyah'],
  [/frandi/, 'frandi'],
  [/amiruddin|yusuf/, 'yusuf']
];
function berkasTtd(nama) {
  const k = kunciTtd(nama);
  return k ? 'assets/ttd/' + k + '.png' : '';
}

async function susunBlob(x) {
  await Promise.all([muatSkrip(CDN_PIZZIP), muatSkrip(CDN_DOCXTPL)]);
  const res = await fetch(TEMPLATE[x.jenis]);
  if (!res.ok) throw new Error('Template berita acara tidak ditemukan (' + res.status + ').');
  const zip = new window.PizZip(await res.arrayBuffer());
  const doc = new window.docxtemplater(zip, { paragraphLoop: true, linebreaks: true, nullGetter: () => '' });
  doc.render(isiTemplate(x));
  /* Slot tanda tangan di template berisi PNG transparan; bytenya ditukar
     dengan tanda tangan notulis yang dikenali dari namanya. */
  const keluar = doc.getZip();
  for (const [n, nama] of [[1, x.notulis1], [2, x.notulis2]]) {
    const berkas = berkasTtd(nama);
    if (!berkas) continue;
    try {
      const r = await fetch(berkas);
      if (r.ok) keluar.file(`word/media/ttd${n}.png`, await r.arrayBuffer(), { binary: true });
    } catch (e) { console.warn('[MonevDAK] tanda tangan tak termuat:', berkas, e); }
  }
  return keluar.generate({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    compression: 'DEFLATE'
  });
}

const namaBerkas = x => (x.daerah || 'Daerah').replace(/[\\/:*?"<>|]/g, ' ')
  + ' - Notulensi Rakor PE DAK Jalan TA 2026 TW IV' + (x.jenis === '100' ? ' (100%)' : '') + '.docx';

function dokumenUntuk(kunci) {
  const diEditor = EDITOR === kunci && DRAF[kunci];
  const w = diEditor ? DRAF[kunci] : CACHE[kunci];
  if (!w) throw new Error('Berita acara daerah ini belum disusun.');
  if (w.beku) return w;
  const kerja = diEditor ? w : drafDari(kunci, w);
  selaraskanBalai(kunci, kerja);
  return dataDokumen(kunci, kerja);
}

async function unduh(kunci) {
  if (SIBUK) return;
  SIBUK = 'unduh';
  try {
    const x = dokumenUntuk(kunci);
    const blob = await susunBlob(x);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = namaBerkas(x);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Berkas ' + a.download + ' diunduh.');
  } catch (e) {
    console.error('[MonevDAK] berita acara TW IV gagal dibuat:', e);
    toast('Gagal membuat berkas Word: ' + (e.message || e));
  } finally { SIBUK = ''; }
}

/* ── pratinjau di layar ─────────────────────────────────────────── */
function tutupPratinjau() {
  const l = el('#ba4Pratinjau');
  if (l) l.remove();
  document.removeEventListener('keydown', escPratinjau);
  if (tutupPratinjau.asal && tutupPratinjau.asal.focus) tutupPratinjau.asal.focus();
}
function escPratinjau(e) { if (e.key === 'Escape') tutupPratinjau(); }

async function pratinjau(kunci) {
  tutupPratinjau();
  tutupPratinjau.asal = document.activeElement;
  const lapis = document.createElement('div');
  lapis.id = 'ba4Pratinjau';
  lapis.className = 'fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/70 px-3 py-6 md:py-10';
  lapis.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="ba4PratinjauJudul" class="w-full max-w-[820px]">
      <div class="mb-3 flex items-center justify-between gap-3">
        <p id="ba4PratinjauJudul" class="text-[14px] font-semibold text-white">Pratinjau berita acara</p>
        <button type="button" id="ba4PratinjauTutup" class="min-h-[44px] rounded-full border border-white/30 px-5 text-[13px] font-medium text-white hover:bg-white/10">Tutup</button>
      </div>
      <div id="ba4PratinjauIsi" class="rounded-2xl bg-white px-5 py-8 text-[13px] leading-[1.6] text-neutral-900 md:px-12">Menyusun pratinjau…</div>
    </div>`;
  lapis.addEventListener('click', e => { if (e.target === lapis) tutupPratinjau(); });
  document.body.appendChild(lapis);
  document.addEventListener('keydown', escPratinjau);
  el('#ba4PratinjauTutup').onclick = tutupPratinjau;
  el('#ba4PratinjauTutup').focus();
  const isi = el('#ba4PratinjauIsi');
  try {
    const x = dokumenUntuk(kunci);
    const [blob] = await Promise.all([susunBlob(x), muatSkrip(CDN_MAMMOTH)]);
    const hasil = await window.mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
    isi.innerHTML = `<style>#ba4PratinjauIsi table{border-collapse:collapse;width:100%;margin:8px 0 16px}
      #ba4PratinjauIsi td,#ba4PratinjauIsi th{border:1px solid #999;padding:4px 6px;vertical-align:top}
      #ba4PratinjauIsi p{margin:4px 0}#ba4PratinjauIsi img{max-height:70px}</style>` + hasil.value;
  } catch (e) {
    isi.textContent = 'Pratinjau gagal disusun: ' + (e.message || e) + '. Berkas Word tetap bisa diunduh.';
  }
}


/* ═══════════════════════════════════════════════════════════════
   6. TAMPILAN
   ═══════════════════════════════════════════════════════════════ */
const RGB = { terbit: '52 211 153', draf: '251 191 36', siap: '56 189 248', belum: '148 163 184' };
const chipStatus = (st, teks) => `<span class="konf-chip konf-chip--kecil" style="--st:${RGB[st]}"><span class="konf-chip__titik"></span>${teks}</span>`;

const KELAS_TOMBOL = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-white/25 px-5 text-[13px] font-medium text-white/90 transition hover:bg-white/10 disabled:opacity-40';
const KELAS_UTAMA  = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-white px-6 text-[13px] font-semibold text-black transition disabled:opacity-40';

/** Status berita acara satu daerah untuk daftar V1/admin:
    terbit · draf · siap (semua ruas terverifikasi, belum disusun) · ''. */
function statusBa(kunci) {
  const dok = CACHE[kunci];
  if (dok) return dok.status === 'terbit' ? 'terbit' : 'draf';
  const c = ctx(kunci);
  const ruas = (c.d && c.d.ruas) || [];
  return ruas.length && ruas.every(r => c.status(r.id) === 'verif') ? 'siap' : '';
}

/** Chip kecil pada daftar daerah V1/admin. */
function chip(kunci) {
  const st = statusBa(kunci);
  return st === 'terbit' ? chipStatus('terbit', 'BA terbit')
    : st === 'draf' ? chipStatus('draf', 'BA draf')
    : st === 'siap' ? chipStatus('siap', 'BA siap disusun') : '';
}

/** Panel di halaman tinjau satu daerah (V1 dan admin). */
function panelPusat(kunci) {
  const h = hitung(kunci);
  const dok = CACHE[kunci];
  const total = h.ruas.length;
  const semuaVerif = h.terverifikasi === total;
  const jenis = dok && dok.status === 'terbit' && dok.jenis ? dok.jenis : h.jenis;
  const status = dok ? dok.status : 'belum';

  return `<section class="glass konf-muncul rounded-3xl p-5 md:p-6" aria-labelledby="ba4PanelJudul">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-[220px] flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <h2 id="ba4PanelJudul" class="text-[16px] font-semibold">Berita acara rakor TW IV</h2>
          ${status === 'terbit' ? chipStatus('terbit', 'Terbit ' + aman(tanggalPendek(dok.terbitAt)))
            : status === 'draf' ? chipStatus('draf', 'Draf tersimpan') : chipStatus('belum', 'Belum disusun')}
        </div>
        <p class="mt-1.5 text-[13px] leading-[1.6] text-white/65">${NAMA_FORMAT[jenis]}: ${jenis === '100'
          ? 'progres fisik seluruh ruas sudah 100%.'
          : aman(h.belum100.length + ' dari ' + total) + ' ruas belum mencapai fisik 100%.'}
          ${status === 'terbit' ? ' Pemda sudah dapat mengunduhnya.' : semuaVerif
            ? ' Semua ruas sudah terverifikasi, berita acara siap disusun.'
            : ` Terbit setelah semua ruas terverifikasi (${h.terverifikasi}/${total}).`}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        ${dok ? `<button type="button" onclick="BA4.pratinjau('${kunci}')" class="${KELAS_TOMBOL}">Pratinjau</button>
        <button type="button" onclick="BA4.unduh('${kunci}')" class="${KELAS_TOMBOL}">Unduh Word</button>` : ''}
        <button type="button" onclick="BA4.buka('${kunci}')" class="${KELAS_UTAMA}">${status === 'belum' ? 'Susun berita acara' : status === 'draf' ? 'Lanjutkan menyusun' : 'Buka berita acara'}</button>
      </div>
    </div>
  </section>`;
}

/** Kartu di halaman konfirmasi pemda. */
function panelPemda(kunci) {
  const dok = CACHE[kunci];
  if (!dok || dok.status !== 'terbit') {
    return `<div class="konf-muncul rounded-3xl border border-white/10 bg-white/[.03] px-5 py-4 text-[13.5px] leading-[1.65] text-white/65">
      <span class="font-semibold text-white/85">Berita acara rakor TW IV</span> belum terbit. Verifikator V1 menyusunnya setelah semua ruas daerah Anda terverifikasi, lalu berkasnya bisa diunduh di sini.
    </div>`;
  }
  return `<section class="glass konf-muncul rounded-3xl p-5 md:p-6" style="border-color:rgb(52 211 153 / .35)" aria-labelledby="ba4PemdaJudul">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="min-w-[220px] flex-1">
        <h2 id="ba4PemdaJudul" class="text-[16px] font-semibold">Berita acara rakor TW IV sudah terbit</h2>
        <p class="mt-1 text-[13px] text-white/65">${aman(NAMA_FORMAT[dok.jenis] || '')} · rapat ${aman(tanggalIndo(dok.tanggalIso).replace('/ ', ', '))} · diterbitkan ${aman(tanggalPendek(dok.terbitAt))}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" onclick="BA4.pratinjau('${kunci}')" class="${KELAS_TOMBOL}">Pratinjau</button>
        <button type="button" onclick="BA4.unduh('${kunci}')" class="${KELAS_UTAMA}">Unduh Word</button>
      </div>
    </div>
  </section>`;
}

/* ── editor ─────────────────────────────────────────────────────── */
function kendalaTerbit(kunci, w) {
  const h = hitung(kunci);
  const k = [];
  if (h.terverifikasi < h.ruas.length) k.push(`${h.ruas.length - h.terverifikasi} ruas belum terverifikasi.`);
  if (!w.tanggalIso) k.push('Tanggal rapat belum diisi.');
  if (!w.notulis1.trim() || !w.notulis2.trim()) k.push('Nama kedua notulis belum lengkap.');
  if (h.jenis === 'masalah') {
    const isi = w.masalah.filter(m => m.masalah.trim());
    if (!isi.length) k.push('Tabel permasalahan masih kosong.');
    if (isi.some(m => !m.status)) k.push('Pilih Tuntas atau Tidak tuntas untuk setiap permasalahan.');
    if (isi.some(m => m.status && !m.alasan.trim())) k.push('Tulis alasan ketuntasan atau ketidaktuntasan setiap permasalahan.');
  }
  return k;
}

const kotakKendala = kendala => kendala.length
  ? `<div class="rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-[13px] leading-[1.6] text-amber-100">
      <p class="font-semibold">Belum bisa diterbitkan:</p>
      <ul class="mt-1 list-disc pl-5">${kendala.map(k => `<li>${aman(k)}</li>`).join('')}</ul></div>`
  : '<p class="text-[13px] text-emerald-200">Semua syarat terpenuhi. Berita acara siap diterbitkan.</p>';

const input = (p, v, label, opsi = {}) => `<input ${opsi.id ? `id="${opsi.id}"` : ''} data-p="${p}" value="${aman(v)}" oninput="BA4.isi(this)"
  aria-label="${aman(label)}" ${opsi.type ? `type="${opsi.type}"` : ''} ${opsi.kunci ? 'disabled' : ''} placeholder="${aman(opsi.ph || '')}"
  class="konf-input w-full min-h-[44px] text-[13px] disabled:opacity-60" />`;
const area = (p, v, label, kunci, ph) => `<textarea data-p="${p}" rows="2" oninput="BA4.isi(this)" aria-label="${aman(label)}" ${kunci ? 'disabled' : ''}
  placeholder="${aman(ph || '')}" class="konf-input w-full resize-y text-[13px] leading-[1.55] disabled:opacity-60">${aman(v)}</textarea>`;
const judulBagian = (t, ket) => `<h2 class="text-[15px] font-semibold">${t}</h2>${ket ? `<p class="mt-1 text-[12.5px] leading-[1.6] text-white/55">${ket}</p>` : ''}`;

function renderEditor() {
  const kunci = EDITOR;
  const c = ctx(kunci);
  const wadah = c.wadah;
  const w = DRAF[kunci];
  if (!wadah || !w) return;
  selaraskanBalai(kunci, w);
  const x = dataDokumen(kunci, w);
  const terkunci = w.status === 'terbit';
  const kendala = kendalaTerbit(kunci, w);
  const h = hitung(kunci);

  wadah.innerHTML = `
    <button type="button" onclick="BA4.tutup()" class="mb-6 flex min-h-[44px] items-center gap-2 text-[13px] font-medium text-white/65 transition hover:text-white">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="h-4 w-4" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>Kembali ke ruas ${aman(c.d.kab)}
    </button>
    <p class="text-[12px] font-semibold uppercase tracking-[0.2em] text-teal-300/80">Berita acara · Triwulan IV</p>
    <h1 class="mt-2 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] md:text-[36px]">${aman(x.daerah)}</h1>
    <div class="mt-3 flex flex-wrap items-center gap-2">
      ${terkunci ? chipStatus('terbit', 'Terbit ' + aman(tanggalPendek(w.terbitAt))) : chipStatus('draf', CACHE[kunci] ? 'Draf tersimpan' : 'Draf baru')}
      <span class="text-[13px] text-white/70">${NAMA_FORMAT[x.jenis]} · ${x.jenis === '100'
        ? 'fisik seluruh ruas 100%'
        : h.belum100.length > 3
          ? aman(h.belum100.length + ' dari ' + h.ruas.length) + ' ruas belum fisik 100%'
          : aman(h.belum100.map(a => a.r.nama + ' (fisik ' + angka(a.fisik) + '%)').join(', ')) + ' belum fisik 100%'}</span>
    </div>
    ${terkunci ? `<p class="mt-4 max-w-[720px] rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-[13px] leading-[1.6] text-emerald-100">
      Berita acara ini sudah terbit dan terlihat oleh pemda. Untuk mengubah isinya, tarik kembali ke draf, perbaiki, lalu terbitkan lagi.</p>` : ''}
    ${!terkunci && SUMBER[kunci] ? `<p class="mt-4 max-w-[720px] text-[13px] leading-[1.6] text-white/60">${aman(SUMBER[kunci])}</p>` : ''}

    <section class="glass mt-8 rounded-3xl p-5 md:p-6">
      ${judulBagian('Informasi rapat', 'Tempat tercetak tetap: Online melalui Zoom Meeting. Notulis 1 adalah verifikator V1 daerah ini, notulis 2 Imam Syafiq. Tanda tangan keduanya tercetak di bagian Tim penyusun.')}
      <div class="mt-4 grid gap-4 md:grid-cols-3">
        <label class="block text-[12.5px] text-white/70">Tanggal rapat${input('tanggalIso', w.tanggalIso, 'Tanggal rapat', { type: 'date', kunci: terkunci })}</label>
        <label class="block text-[12.5px] text-white/70">Notulis 1 (verifikator V1)${input('notulis1', w.notulis1, 'Notulis 1', { kunci: terkunci, ph: 'Nama verifikator V1' })}
          ${!terkunci && w.notulis1.trim() && !berkasTtd(w.notulis1) ? '<span class="mt-1 block text-[11.5px] text-amber-200/85">Tanda tangan untuk nama ini belum ada; kolomnya dibiarkan kosong.</span>' : ''}</label>
        <label class="block text-[12.5px] text-white/70">Notulis 2${input('notulis2', w.notulis2, 'Notulis 2', { kunci: terkunci, ph: NOTULIS_2 })}</label>
      </div>
    </section>

    <section class="glass mt-5 rounded-3xl p-5 md:p-6">
      ${judulBagian('Progres kegiatan', 'Fisik dan keuangan diambil dari angka akhir konfirmasi: perbaikan pemda bila ada, selain itu eMon.')}
      <div class="mt-4 space-y-3">${x.progres.map((p, i) => `
        <div class="grid gap-3 rounded-2xl bg-white/[.035] p-3.5 sm:grid-cols-[1.4fr,1fr,1fr,auto]">
          <p class="self-center text-[13.5px] font-semibold">${aman(p.nama)}</p>
          <label class="block text-[12px] text-white/65">Input (sesuai RK)${input(`progres.${i}.input`, p.input, 'Input sesuai RK ' + p.nama, { kunci: terkunci })}</label>
          <label class="block text-[12px] text-white/65">Rencana output${input(`progres.${i}.output`, p.output, 'Rencana output ' + p.nama, { kunci: terkunci })}</label>
          <div class="flex gap-4 self-end pb-2 text-[13px] tabular-nums">
            <span><span class="block text-[11.5px] text-white/55">Fisik</span>${angka(p.fisik)}%</span>
            <span><span class="block text-[11.5px] text-white/55">Keuangan</span>${angka(p.keu)}%</span>
          </div>
        </div>`).join('')}</div>
    </section>

    <section class="glass mt-5 rounded-3xl p-5 md:p-6">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-[240px] flex-1">${judulBagian('Informasi umum kegiatan', 'Eksisting: kondisi jalan sebelum ditangani. Rencana: sesuai RK/kontrak. Realisasi: hasil di lapangan. Keterangan: alasan bila realisasi berbeda dari rencana, atau "Sesuai". Isian kosong tercetak sebagai strip (-); baris baru dengan Enter.')}</div>
        ${terkunci || !pakaiFirebase() ? '' : `<button type="button" onclick="BA4.ambilTw2()" ${SIBUK ? 'disabled' : ''} class="${KELAS_TOMBOL}">${SIBUK === 'tw2' ? 'Mengambil…' : 'Ambil dari BA TW II'}</button>`}
      </div>
      <div class="mt-4 space-y-6">${x.umum.map((u, i) => {
        const ket = ((c.d.ruas.find(r => r.id === u.id) || {}).kk || {}).ket || '';
        return `
        <div>
          <p class="text-[13.5px] font-semibold">${aman(u.nama)}</p>
          ${ket.trim() ? `<div class="mt-2 rounded-2xl border border-sky-300/20 bg-sky-400/[.06] px-4 py-3">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <p class="text-[11.5px] font-semibold text-sky-200">Rujukan dari kertas kerja rakor</p>
              ${terkunci ? '' : `<button type="button" onclick="BA4.isiKertasKerja(${i})" class="min-h-[36px] rounded-full border border-sky-300/40 px-3.5 text-[12px] font-medium text-sky-100 transition hover:bg-sky-400/10">Isi kotak kosong dari rujukan</button>`}
            </div>
            <p class="mt-1 whitespace-pre-line text-[12.5px] leading-[1.6] text-white/75">${aman(ket.trim())}</p>
          </div>` : ''}
          <div class="mt-2 space-y-2">${itemUmum(u.jbt).map(({ k, label }) => `
            <fieldset class="grid gap-2 rounded-2xl bg-white/[.035] p-3 md:grid-cols-[180px,1fr,1fr,1fr,1fr]">
              <legend class="sr-only">${label}</legend>
              <p class="self-center text-[12.5px] text-white/75" aria-hidden="true">${label}</p>
              ${KOLOM_UMUM.map(([s, nm]) => `<div>${area(`umum.${i}.${k}${s}`, u[k + s], label + ' ' + nm + ' ' + u.nama, terkunci, nm)}</div>`).join('')}
            </fieldset>`).join('')}</div>
        </div>`;
      }).join('')}</div>
    </section>

    ${x.jenis === '100' ? `
    <section class="glass mt-5 rounded-3xl p-5 md:p-6">
      ${judulBagian('Kesimpulan', 'Kesesuaian item mengikuti hasil verifikasi V1. Keterangan boleh ditambahkan, terutama untuk item yang tidak sesuai.')}
      <div class="mt-4 space-y-5">${x.kesimpulan.map(k => `
        <div>
          <p class="text-[13.5px] font-semibold">${aman(k.nama)}</p>
          <div class="mt-2 grid gap-2 md:grid-cols-2">${KES.map((t, i) => `
            <div class="grid grid-cols-[1fr,auto] items-center gap-x-3 gap-y-2 rounded-2xl bg-white/[.035] p-3">
              <span class="text-[13px]">${t}</span>
              <span class="text-[12.5px] font-semibold ${k.kes[i] === 'Sesuai' ? 'text-emerald-300' : k.kes[i] === 'Tidak Sesuai' ? 'text-rose-300' : 'text-white/55'}">${k.kes[i]}</span>
              <div class="col-span-2">${input(`keterangan.${k.id}.${i}`, k.ket[i], 'Keterangan ' + t + ' ' + k.nama, { kunci: terkunci, ph: 'Keterangan' })}</div>
            </div>`).join('')}</div>
        </div>`).join('')}</div>
    </section>` : `
    <section class="glass mt-5 rounded-3xl p-5 md:p-6">
      ${judulBagian('Permasalahan', 'Diisi awal dari kendala pemda dan tindak lanjut V1. Tentukan statusnya dan tulis alasannya.')}
      <div class="mt-4 space-y-3">${w.masalah.map((m, i) => `
        <fieldset class="rounded-2xl bg-white/[.035] p-3.5">
          <legend class="sr-only">Permasalahan ${i + 1}</legend>
          <div class="flex items-center justify-between gap-3">
            <p class="text-[13px] font-semibold">Permasalahan ${i + 1}</p>
            ${!terkunci && w.masalah.length > 1 ? `<button type="button" onclick="BA4.hapusBaris('masalah',${i})" class="min-h-[44px] rounded-full px-3 text-[12.5px] text-rose-200 hover:bg-rose-500/10">Hapus</button>` : ''}
          </div>
          <div class="mt-2 grid gap-3 md:grid-cols-2">
            <label class="block text-[12px] text-white/65">Permasalahan teknis${area(`masalah.${i}.masalah`, m.masalah, 'Permasalahan teknis ' + (i + 1), terkunci)}</label>
            <label class="block text-[12px] text-white/65">Tindak lanjut${area(`masalah.${i}.tl`, m.tl, 'Tindak lanjut ' + (i + 1), terkunci)}</label>
          </div>
          <div class="mt-3 flex flex-wrap items-end gap-3">
            <div class="konf-segmen" role="radiogroup" aria-label="Status permasalahan ${i + 1}">
              ${[['tuntas', 'Tuntas'], ['tidak', 'Tidak tuntas']].map(([v, t]) => `<button type="button" role="radio" aria-checked="${m.status === v}" ${terkunci ? 'disabled' : ''}
                onclick="BA4.status(${i},'${v}')" class="konf-segmen__opsi ${v === 'tuntas' ? 'konf-segmen__opsi--ok' : ''} ${m.status === v ? 'on' : ''}">${t}</button>`).join('')}
            </div>
            <label class="block min-w-[220px] flex-1 text-[12px] text-white/65">${m.status === 'tidak' ? 'Alasan ketidaktuntasan' : 'Alasan ketuntasan'}${input(`masalah.${i}.alasan`, m.alasan, 'Alasan status permasalahan ' + (i + 1), { kunci: terkunci })}</label>
          </div>
        </fieldset>`).join('')}</div>
      ${terkunci ? '' : `<button type="button" onclick="BA4.tambahBaris('masalah')" class="${KELAS_TOMBOL} mt-3">Tambah permasalahan</button>`}
    </section>`}

    <section class="glass mt-5 rounded-3xl p-5 md:p-6">
      ${judulBagian('Catatan', 'Tiap baris menjadi satu butir bernomor. Baris "Dihadiri balai" terisi sendiri dari identitas pejabat balai yang disimpan di halaman daerah.')}
      ${!barisBalai(kunci) ? `<div class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-[13px] leading-[1.6] text-amber-100">
        <p class="min-w-[220px] flex-1">Identitas pejabat balai belum disimpan (tidak wajib). Bila diisi di halaman daerah, baris "Dihadiri balai" terisi sendiri.</p>
        <button type="button" onclick="BA4.keBalai()" class="${KELAS_TOMBOL}">Isi identitas balai</button>
      </div>` : terkunci && !(w.catatan || []).some(t => String(t).trim() === barisBalai(kunci)) ? `<p class="mt-3 rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-[13px] leading-[1.6] text-amber-100">
        Berita acara ini terbit sebelum identitas pejabat balai tersimpan, jadi baris balainya belum ikut. Tarik kembali ke draf lalu terbitkan lagi untuk memperbaruinya.</p>` : ''}
      <div class="mt-4 space-y-2">${w.catatan.map((s, i) => `
        <div class="flex items-center gap-2">
          <span class="w-6 shrink-0 text-right text-[13px] tabular-nums text-white/55">${i + 1}.</span>
          ${input(`catatan.${i}`, s, 'Catatan ' + (i + 1), { kunci: terkunci })}
          ${!terkunci && w.catatan.length > 1 ? `<button type="button" onclick="BA4.hapusBaris('catatan',${i})" aria-label="Hapus catatan ${i + 1}" class="min-h-[44px] shrink-0 rounded-full px-3 text-[12.5px] text-rose-200 hover:bg-rose-500/10">Hapus</button>` : ''}
        </div>`).join('')}</div>
      ${terkunci ? '' : `<button type="button" onclick="BA4.tambahBaris('catatan')" class="${KELAS_TOMBOL} mt-3">Tambah catatan</button>`}
    </section>

    <div class="mt-8 flex flex-wrap items-center gap-3">
      ${terkunci ? '' : `<div id="ba4Kendala" class="w-full" aria-live="polite">${kotakKendala(kendala)}</div>`}
      <button type="button" onclick="BA4.pratinjau('${kunci}')" class="${KELAS_TOMBOL}">Pratinjau</button>
      <button type="button" onclick="BA4.unduh('${kunci}')" class="${KELAS_TOMBOL}">Unduh Word</button>
      <span class="flex-1"></span>
      ${terkunci
        ? `<button type="button" onclick="BA4.tarik()" ${SIBUK ? 'disabled' : ''} class="${KELAS_TOMBOL}">Tarik kembali ke draf</button>`
        : `<button type="button" onclick="BA4.simpan(false)" ${SIBUK ? 'disabled' : ''} class="${KELAS_TOMBOL}">${SIBUK === 'simpan' ? 'Menyimpan…' : 'Simpan draf'}</button>
           <button type="button" id="ba4Terbitkan" onclick="BA4.simpan(true)" ${SIBUK || kendala.length ? 'disabled' : ''} class="${KELAS_UTAMA}">${SIBUK === 'terbit' ? 'Menerbitkan…' : 'Terbitkan'}</button>`}
    </div>`;
}

function gambarMemuat(wadah) {
  wadah.innerHTML = `<div class="space-y-4" aria-busy="true" aria-label="Menyiapkan berita acara">${[0, 1, 2].map(i =>
    `<div class="glass konf-kerangka h-28 rounded-3xl" style="animation-delay:${i * 0.12}s"></div>`).join('')}</div>`;
}


/* ═══════════════════════════════════════════════════════════════
   7. AKSI
   ═══════════════════════════════════════════════════════════════ */
function setJalur(obj, jalur, nilai) {
  const k = jalur.split('.');
  let o = obj;
  for (let i = 0; i < k.length - 1; i++) {
    if (o[k[i]] == null) o[k[i]] = /^\d+$/.test(k[i + 1]) ? [] : {};
    o = o[k[i]];
  }
  o[k[k.length - 1]] = nilai;
}

/** Dokumen yang ditulis ke basis data. Saat terbit, angka hitungan ikut
    dibekukan supaya yang diunduh pemda sama dengan yang diterbitkan. */
function bentukSimpan(kunci, w, terbit) {
  selaraskanBalai(kunci, w);
  const m = akunSaya();
  const oleh = m ? { nama: m.nama || '', email: m.email || '' } : { nama: 'Admin', email: '' };
  const c = ctx(kunci);
  const dasar = {
    kunciDaerah: kunci, kab: c.d.kab, prov: c.d.prov,
    tanggalIso: w.tanggalIso, notulis1: w.notulis1.trim(), notulis2: w.notulis2.trim(), notulisVersi: VERSI_NOTULIS,
    progres: w.progres.map(p => ({ id: p.id, input: p.input, output: p.output })),
    umum: w.umum, keterangan: w.keterangan,
    masalah: w.masalah, catatan: w.catatan.map(s => s.trim()).filter(Boolean),
    status: terbit ? 'terbit' : 'draf',
    diubahAt: Date.now(), diubahOleh: oleh
  };
  if (!terbit) return { ...dasar, jenis: hitung(kunci).jenis };
  const x = dataDokumen(kunci, { ...w, status: 'draf' });
  return {
    ...dasar, beku: true, jenis: x.jenis, daerah: x.daerah,
    progres: x.progres, umum: x.umum, kesimpulan: x.kesimpulan,
    terbitAt: Date.now(), terbitOleh: oleh
  };
}

async function simpan(terbit) {
  const kunci = EDITOR, w = DRAF[kunci];
  if (!w || SIBUK) return;
  if (terbit && kendalaTerbit(kunci, w).length) return renderEditor();
  SIBUK = terbit ? 'terbit' : 'simpan';
  renderEditor();
  try {
    const isi = bentukSimpan(kunci, w, terbit);
    await tulis(kunci, isi);
    DRAF[kunci] = drafDari(kunci, isi);
    toast(terbit ? 'Berita acara terbit. Pemda sudah dapat mengunduhnya.' : 'Draf berita acara tersimpan.');
  } catch (e) {
    console.error('[MonevDAK] berita acara TW IV gagal disimpan:', e);
    toast('Gagal menyimpan: ' + (e.code === 'permission-denied'
      ? 'basis data menolak. Tempel ulang firestore.rules di Firebase Console.' : (e.message || e.code)));
  } finally {
    SIBUK = '';
    renderEditor();
  }
}

async function tarik() {
  const kunci = EDITOR, dok = CACHE[kunci];
  if (!dok || SIBUK) return;
  if (!confirm('Tarik berita acara ini kembali ke draf? Pemda tidak dapat mengunduhnya sampai diterbitkan lagi.')) return;
  SIBUK = 'tarik';
  try {
    const { beku, kesimpulan, terbitAt, terbitOleh, daerah, ...sisa } = dok;
    const isi = {
      ...sisa, status: 'draf', diubahAt: Date.now(),
      progres: (dok.progres || []).map(p => ({ id: p.id, input: p.input, output: p.output }))
    };
    await tulis(kunci, isi);
    DRAF[kunci] = drafDari(kunci, isi);
    toast('Berita acara kembali menjadi draf.');
  } catch (e) {
    toast('Gagal menarik berita acara: ' + (e.message || e.code));
  } finally {
    SIBUK = '';
    renderEditor();
  }
}

/* ── reset berita acara (panel admin) ──────────────────────────────
   Untuk membersihkan berita acara hasil latihan. Dokumennya dihapus, bukan
   ditarik ke draf, sehingga daerahnya kembali "belum disusun". */
let RESET = { wadah: null, daftar: [], pilih: new Set(), sibuk: false, buka: false };

function gambarReset() {
  const { wadah, daftar, pilih, sibuk, buka } = RESET;
  if (!wadah) return;
  const ada = daftar.filter(x => CACHE[x.kunci])
    .map(x => ({ ...x, st: CACHE[x.kunci].status === 'terbit' ? 'terbit' : 'draf' }))
    .sort((a, b) => (a.st === b.st ? 0 : a.st === 'terbit' ? -1 : 1) || a.prov.localeCompare(b.prov, 'id') || a.kab.localeCompare(b.kab, 'id'));
  [...pilih].forEach(k => { if (!ada.some(x => x.kunci === k)) pilih.delete(k); });
  const terbit = ada.filter(x => x.st === 'terbit');
  const n = pilih.size;
  wadah.innerHTML = `<section class="glass konf-muncul rounded-3xl p-5 md:p-6" aria-labelledby="ba4ResetJudul">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-[240px] flex-1">
        <h2 id="ba4ResetJudul" class="text-[16px] font-semibold">Reset berita acara TW IV</h2>
        <p class="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-white/55">${terbit.length} terbit, ${ada.length - terbit.length} draf.
          Reset menghapus berita acara daerah terpilih: pemda tidak lagi bisa mengunduhnya dan V1 menyusun ulang dari awal. Hasil verifikasi ruas tidak ikut terhapus.</p>
      </div>
      ${ada.length ? `<button type="button" onclick="BA4.resetBuka()" aria-expanded="${buka}" aria-controls="ba4ResetIsi"
        class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10">${buka ? 'Tutup' : 'Pilih daerah'}</button>` : ''}
    </div>
    ${!ada.length ? '<p class="mt-4 rounded-2xl bg-white/[.04] px-4 py-3 text-[13px] text-white/60">Belum ada berita acara yang tersimpan.</p>'
    : buka ? `<div id="ba4ResetIsi" class="mt-4">
      <div class="flex flex-wrap items-center gap-2">
        ${terbit.length ? `<button type="button" onclick="BA4.resetPilihSemua('terbit')" class="min-h-[40px] rounded-full border border-white/20 px-4 text-[12.5px] font-medium text-white/85 hover:bg-white/10">Pilih semua yang terbit</button>` : ''}
        <button type="button" onclick="BA4.resetPilihSemua('semua')" class="min-h-[40px] rounded-full border border-white/20 px-4 text-[12.5px] font-medium text-white/85 hover:bg-white/10">Pilih semua</button>
        ${n ? `<button type="button" onclick="BA4.resetPilihSemua('')" class="min-h-[40px] rounded-full px-4 text-[12.5px] font-medium text-white/65 hover:bg-white/10">Kosongkan pilihan</button>` : ''}
      </div>
      <ul class="mt-3 max-h-[360px] divide-y divide-white/[.07] overflow-y-auto rounded-2xl bg-white/[.03]">${ada.map(x => `
        <li><label class="flex min-h-[44px] cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-white/[.03]">
          <input type="checkbox" ${pilih.has(x.kunci) ? 'checked' : ''} ${sibuk ? 'disabled' : ''} onchange="BA4.resetCentang('${x.kunci}',this.checked)" class="h-4 w-4 accent-rose-400" />
          <span class="min-w-0 flex-1 text-[13.5px]"><span class="font-semibold">${aman(x.kab)}</span> <span class="text-white/45">· ${aman(x.prov)}</span></span>
          ${x.st === 'terbit' ? chipStatus('terbit', 'Terbit ' + aman(tanggalPendek(CACHE[x.kunci].terbitAt))) : chipStatus('draf', 'Draf')}
        </label></li>`).join('')}</ul>
      <div class="mt-4 flex justify-end">
        <button type="button" onclick="BA4.resetJalankan()" ${n && !sibuk ? '' : 'disabled'}
          class="rounded-full bg-rose-500 px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-rose-400 disabled:opacity-40">${sibuk ? 'Mereset…' : 'Reset ' + (n ? n + ' berita acara' : 'terpilih')}</button>
      </div>
    </div>` : ''}
  </section>`;
}

/* ── tab Berita Acara di panel admin, TW IV ─────────────────────────
   Peta dan daftar seluruh daerah dari data yang tersimpan di basis data:
   angka akhir konfirmasi pemda (atau eMon) untuk yang belum terbit, angka
   yang dibekukan untuk yang sudah terbit. Setiap kali V1 menerbitkan berita
   acara, daerahnya muncul di sini begitu tab dibuka atau dimuat ulang. */
let TAB = { peta: null, daftar: null, cari: '', status: '', v1: '' };

/** Angka satu daerah untuk peta dan daftar. */
function ringkasDaerah(kunci) {
  const dok = CACHE[kunci];
  const h = hitung(kunci);
  const beku = dok && dok.status === 'terbit' && dok.beku && Array.isArray(dok.progres) ? dok.progres : null;
  const progres = h.ruas.map(a => {
    const b = beku && beku.find(x => x.id === a.r.id);
    return { fisik: b ? Number(b.fisik) : a.fisik, keu: b ? Number(b.keu) : a.keu, kontrak: Number(a.r.e.kontrak) || 0, real: Number(a.r.e.real) || 0 };
  });
  const rata = k => progres.length ? progres.reduce((t, x) => t + (Number(x[k]) || 0), 0) / progres.length : null;
  const v1 = window.KONF.v1Daerah ? window.KONF.v1Daerah(kunci) : null;
  return {
    kunci, kab: h.c.d.kab, prov: h.c.d.prov,
    status: statusBa(kunci) || 'belum',
    jenis: dok && dok.status === 'terbit' && dok.jenis ? dok.jenis : h.jenis,
    fisik: rata('fisik'), keu: rata('keu'), paket: progres.length,
    kontrak: progres.reduce((t, x) => t + x.kontrak, 0), real: progres.reduce((t, x) => t + x.real, 0),
    v1: (v1 && (v1.nama || v1.email)) || '', v1Email: (v1 && v1.email) || '',
    terbitAt: dok && dok.terbitAt, oleh: dok && dok.terbitOleh && dok.terbitOleh.nama,
    terverifikasi: h.terverifikasi, ruas: h.ruas.length
  };
}

const LABEL_ST = { terbit: 'Terbit', draf: 'Draf', siap: 'Siap disusun', belum: 'Belum disusun' };

function gambarPetaTab(semua) {
  if (!TAB.peta || !window.PETA_DAK) return;
  window.PETA_DAK.render(TAB.peta, {
    rekaman: semua.map(x => ({ ...x, id: x.kunci, tanpaBa: x.status !== 'terbit' && x.status !== 'draf',
      tanggalTeks: x.status === 'terbit' ? 'terbit ' + tanggalPendek(x.terbitAt) : (LABEL_ST[x.status] || '').toLowerCase(),
      penyusun: x.v1 ? 'V1 ' + x.v1 : '' })),
    kunciDari: x => x.kunci,
    ringkasan: x => ({ id: x.kunci, fisik: x.fisik, keuangan: x.keu, paket: x.paket, anggaran: x.kontrak || null, realisasi: x.real || null }),
    teks: {
      judul: 'Sebaran progres DAK Fisik Bidang Jalan · TW IV',
      ket: 'Angka diambil dari data terakhir yang tersimpan di basis data: perbaikan pemda pada konfirmasi bila ada, selain itu eMon, dan angka yang dibekukan saat berita acara terbit. Klik satu daerah untuk melihat progres, nilai kontrak, dan berita acara TW IV yang disusun V1.',
      rapat: 'Berita acara ',
      tanpaBa: 'Berita acara TW IV daerah ini belum disusun V1.'
    },
    aksi: { lihat: k => pratinjau(k), unduh: k => unduh(k) }
  });
}

function gambarDaftarTab() {
  const w = TAB.daftar;
  if (!w) return;
  const semua = Object.keys(window.DATA_TW4 || {}).map(ringkasDaerah);
  const hitungSt = st => semua.filter(x => x.status === st).length;
  const q = TAB.cari.trim().toLowerCase();
  const v1s = [...new Set(semua.map(x => x.v1).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
  const urut = { terbit: 0, draf: 1, siap: 2, belum: 3 };
  const tampil = semua
    .filter(x => (!TAB.status || x.status === TAB.status) && (!TAB.v1 || x.v1 === TAB.v1)
      && (!q || (x.kab + ' ' + x.prov + ' ' + x.v1).toLowerCase().includes(q)))
    .sort((a, b) => urut[a.status] - urut[b.status] || (b.terbitAt || 0) - (a.terbitAt || 0) || a.kab.localeCompare(b.kab, 'id'));
  const kartu = (n, label, rgb) => `<div class="glass rounded-3xl p-5">
      <p class="text-[28px] font-semibold tabular-nums leading-none" style="color:rgb(${rgb})">${n}</p>
      <p class="mt-2 text-[12.5px] text-white/55">${label}</p></div>`;
  const persen = v => v == null ? '-' : angka(v) + '%';
  const sel = 'glass rounded-full px-5 py-2.5 text-[13px] font-medium text-white outline-none [&>option]:bg-ink';
  w.innerHTML = `
    <h2 class="mt-10 text-[20px] font-semibold tracking-[-0.01em]">Berita acara TW IV per daerah</h2>
    <div class="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      ${kartu(hitungSt('terbit') + '<span class="text-[15px] text-white/40">/' + semua.length + '</span>', 'Berita acara terbit', RGB.terbit)}
      ${kartu(hitungSt('draf'), 'Masih draf', RGB.draf)}
      ${kartu(hitungSt('siap'), 'Siap disusun (semua ruas terverifikasi)', RGB.siap)}
      ${kartu(hitungSt('belum'), 'Belum disusun', RGB.belum)}
    </div>
    <div class="mt-6 flex flex-wrap items-center gap-3">
      <select onchange="BA4.saringTab('status',this.value)" aria-label="Saring status berita acara" class="${sel}">
        <option value="">Semua status</option>${Object.entries(LABEL_ST).map(([k, t]) => `<option value="${k}" ${TAB.status === k ? 'selected' : ''}>${t}</option>`).join('')}
      </select>
      <select onchange="BA4.saringTab('v1',this.value)" aria-label="Saring verifikator V1" class="${sel}">
        <option value="">Semua verifikator V1</option>${v1s.map(v => `<option ${TAB.v1 === v ? 'selected' : ''}>${aman(v)}</option>`).join('')}
      </select>
      <div class="glass flex items-center gap-2 rounded-full px-5 py-2.5">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" class="h-4 w-4 text-white/50" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="ba4TabCari" value="${aman(TAB.cari)}" oninput="BA4.saringTab('cari',this.value)" placeholder="Cari daerah atau V1" aria-label="Cari daerah atau V1" class="w-44 bg-transparent text-[13px] outline-none placeholder:text-white/40" />
      </div>
      <p class="ml-auto text-[12.5px] text-white/50">${tampil.length} daerah</p>
    </div>
    <div class="glass mt-4 overflow-hidden rounded-3xl">
      ${tampil.length ? `<ul class="divide-y divide-white/[.07]">${tampil.map(x => `
        <li class="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3.5 md:px-6">
          <div class="min-w-[180px] flex-[1.2]">
            <p class="text-[15px] font-semibold">${aman(x.kab)}</p>
            <p class="text-[12px] text-white/50">${aman(x.prov)}${x.v1 ? ' · V1 ' + aman(x.v1) : ''}</p>
          </div>
          <div class="min-w-[160px] flex-1 text-[12.5px] tabular-nums text-white/70">
            Fisik ${persen(x.fisik)} · Keuangan ${persen(x.keu)}
            <span class="block text-[11.5px] text-white/45">${x.terverifikasi}/${x.ruas} ruas terverifikasi${x.status === 'terbit' || x.status === 'draf' ? ' · ' + aman(NAMA_FORMAT[x.jenis] || '') : ''}</span>
          </div>
          <div class="flex flex-wrap items-center gap-2 sm:justify-end">
            ${x.status === 'terbit' ? chipStatus('terbit', 'Terbit ' + aman(tanggalPendek(x.terbitAt))) : chipStatus(x.status, LABEL_ST[x.status])}
            ${CACHE[x.kunci] ? `<button type="button" onclick="BA4.pratinjau('${x.kunci}')" class="min-h-[40px] rounded-full border border-white/20 px-4 text-[12.5px] font-medium text-white/85 hover:bg-white/10">Pratinjau</button>
            <button type="button" onclick="BA4.unduh('${x.kunci}')" class="min-h-[40px] rounded-full bg-white px-4 text-[12.5px] font-semibold text-black">Unduh Word</button>` : ''}
          </div>
        </li>`).join('')}</ul>`
      : '<p class="px-6 py-10 text-center text-[14px] text-white/55">Tidak ada daerah yang cocok dengan saringan.</p>'}
    </div>`;
  return semua;
}

window.BA4 = {
  muat, statusBa, chip, panelPusat, panelPemda, unduh, pratinjau, tarik,
  simpan,

  /** Tab "Berita Acara" panel admin, TW IV. Mengembalikan banyaknya yang terbit. */
  async renderAdminTab(peta, daftar, paksa) {
    TAB.peta = peta; TAB.daftar = daftar;
    if (daftar) daftar.innerHTML = '<div class="glass konf-kerangka mt-9 h-40 rounded-3xl"></div>';
    try {
      /* Selalu dibaca ulang: berita acara yang baru diterbitkan V1 harus langsung terlihat. */
      await window.KONF.siapkanAdmin(true);
    } catch (e) {
      console.error('[MonevDAK] berita acara TW IV tak terbaca:', e);
      if (daftar) daftar.innerHTML = `<p class="mt-9 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-100">Data TW IV belum dapat dibaca: ${aman(e.code || e.message)}</p>`;
      return null;
    }
    const semua = gambarDaftarTab();
    gambarPetaTab(semua || []);
    return (semua || []).filter(x => x.status === 'terbit').length;
  },
  saringTab(k, v) {
    TAB[k] = v;
    gambarDaftarTab();
    if (k === 'cari') { const c = el('#ba4TabCari'); if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }
  },

  /** Panel admin: daftar daerah yang berita acaranya bisa di-reset.
      `daftar` = [{ kunci, kab, prov }], `selesai` dipanggil setelah reset. */
  isiPanelReset(wadah, daftar, selesai) {
    RESET.wadah = wadah; RESET.daftar = daftar || []; RESET.selesai = selesai;
    gambarReset();
  },
  resetBuka() { RESET.buka = !RESET.buka; gambarReset(); },
  resetCentang(kunci, on) { if (on) RESET.pilih.add(kunci); else RESET.pilih.delete(kunci); gambarReset(); },
  resetPilihSemua(jenis) {
    RESET.pilih = new Set(jenis ? RESET.daftar.map(x => x.kunci)
      .filter(k => CACHE[k] && (jenis === 'semua' || CACHE[k].status === 'terbit')) : []);
    gambarReset();
  },
  async resetJalankan() {
    const kunci = [...RESET.pilih];
    if (!kunci.length || RESET.sibuk) return;
    const terbit = kunci.filter(k => CACHE[k] && CACHE[k].status === 'terbit').length;
    if (!confirm(`Reset ${kunci.length} berita acara${terbit ? ` (${terbit} sudah terbit)` : ''}?\n\n`
      + 'Berita acaranya dihapus dan tidak bisa dikembalikan. Pemda tidak lagi dapat mengunduhnya, dan V1 perlu menyusun ulang.')) return;
    RESET.sibuk = true;
    gambarReset();
    const gagal = [];
    for (const k of kunci) {
      try { await hapus(k); RESET.pilih.delete(k); }
      catch (e) {
        console.error('[MonevDAK] berita acara gagal di-reset:', k, e);
        gagal.push(((RESET.daftar.find(x => x.kunci === k) || {}).kab || k) + (e && e.code === 'permission-denied' ? ' (ditolak basis data)' : ''));
      }
    }
    RESET.sibuk = false;
    toast(gagal.length ? 'Sebagian gagal di-reset: ' + gagal.join(', ')
      : kunci.length + ' berita acara di-reset. Daerahnya kembali belum disusun.');
    if (typeof RESET.selesai === 'function') RESET.selesai(); else gambarReset();
  },

  /** Buka editor satu daerah di wadah halaman konfirmasi. */
  async buka(kunci) {
    const c = ctx(kunci);
    EDITOR = kunci;
    gambarMemuat(c.wadah);
    c.wadah.scrollIntoView({ block: 'start', behavior: 'smooth' });
    try {
      CACHE[kunci] = await bacaSatu(kunci);
      delete DRAF[kunci];
      await siapkanDraf(kunci);
      renderEditor();
    } catch (e) {
      console.error('[MonevDAK] berita acara TW IV tak terbaca:', e);
      c.wadah.innerHTML = `<div class="glass rounded-3xl border border-rose-400/30 p-7">
        <h2 class="text-[18px] font-semibold">Berita acara belum dapat dibuka</h2>
        <p class="mt-2 text-[14px] leading-[1.7] text-white/65">${e && e.code === 'permission-denied'
          ? 'Basis data menolak permintaan. Aturan Firestore untuk koleksi beritaAcaraTw4 belum dipasang: tempel ulang firestore.rules di Firebase Console.'
          : 'Periksa koneksi internet, lalu coba lagi.'}</p>
        <div class="mt-5 flex flex-wrap gap-2">
          <button type="button" onclick="BA4.buka('${kunci}')" class="${KELAS_UTAMA}">Coba lagi</button>
          <button type="button" onclick="BA4.tutup()" class="${KELAS_TOMBOL}">Kembali</button>
        </div>
      </div>`;
    }
  },

  tutup() {
    const kunci = EDITOR;
    EDITOR = null;
    if (kunci) window.KONF.periksa(kunci);
  },

  isi(inp) {
    const w = DRAF[EDITOR];
    if (!w) return;
    setJalur(w, inp.dataset.p, inp.value);
    /* Syarat terbit diperbarui tanpa menggambar ulang kolom yang sedang
       diketik, supaya kursor tidak melompat. */
    const k = kendalaTerbit(EDITOR, w);
    const kotak = el('#ba4Kendala'), tombol = el('#ba4Terbitkan');
    if (kotak) kotak.innerHTML = kotakKendala(k);
    if (tombol) tombol.disabled = !!(SIBUK || k.length);
  },

  status(i, v) {
    const w = DRAF[EDITOR];
    if (!w || !w.masalah[i]) return;
    w.masalah[i].status = v;
    renderEditor();
    const t = document.querySelector(`[data-p="masalah.${i}.alasan"]`);
    if (t) t.focus();
  },

  /** Tutup editor dan arahkan ke isian pejabat balai di halaman daerah. */
  keBalai() {
    const kunci = EDITOR;
    EDITOR = null;
    if (!kunci) return;
    window.KONF.periksa(kunci);
    setTimeout(() => {
      const kotak = el('#konfBalai'), nama = el('#konf-balai-nama');
      if (kotak) kotak.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (nama) nama.focus({ preventScroll: true });
    }, 350);
  },

  /** Isi ulang informasi umum dan rencana output dari BA TW II daerah ini.
      Isian TW II menggantikan isi kotak; kotak yang di TW II kosong dibiarkan. */
  async ambilTw2() {
    const kunci = EDITOR, w = DRAF[kunci];
    if (!w || SIBUK) return;
    SIBUK = 'tw2';
    renderEditor();
    try {
      const tw2 = await ambilTw2(kunci);
      if (!tw2) { toast('Berita acara TW II daerah ini tidak ditemukan di arsip.'); return; }
      const cocok = terapkanTw2(kunci, w, tw2, true);
      const total = w.umum.length;
      toast(cocok.length
        ? `Informasi umum ${cocok.length} dari ${total} ruas diambil dari BA TW II${tw2.tanggalTeks ? ' (' + tw2.tanggalTeks + ')' : ''}.`
          + (cocok.length < total ? ' Ruas lain namanya tidak cocok, isi manual.' : '') + ' Simpan draf supaya tersimpan.'
        : 'BA TW II ada, tetapi tidak ada nama ruas yang cocok dengan data TW IV.');
    } catch (e) {
      console.error('[MonevDAK] BA TW II gagal diambil:', e);
      toast('BA TW II gagal diambil: ' + (e.code === 'permission-denied' ? 'akun ini tidak berizin membaca arsip TW II.' : (e.message || e.code)));
    } finally {
      SIBUK = '';
      renderEditor();
    }
  },

  /** Tombol per ruas: isi kotak kosong informasi umum dari kertas kerja. */
  isiKertasKerja(i) {
    const w = DRAF[EDITOR];
    const u = w && w.umum[i];
    if (!u) return;
    const r = ctx(EDITOR).d.ruas.find(x => x.id === u.id);
    const n = isiDariKertasKerja(u, r);
    renderEditor();
    toast(n ? n + ' kotak terisi dari kertas kerja. Periksa isinya sebelum diterbitkan.'
      : 'Tidak ada kotak kosong yang bisa diisi dari rujukan ini.');
  },

  tambahBaris(jenis) {
    const w = DRAF[EDITOR];
    if (!w) return;
    w[jenis].push(jenis === 'masalah' ? { masalah: '', tl: '', status: '', alasan: '' } : '');
    renderEditor();
    const i = w[jenis].length - 1;
    const t = document.querySelector(`[data-p="${jenis}.${i}${jenis === 'masalah' ? '.masalah' : ''}"]`);
    if (t) t.focus();
  },

  hapusBaris(jenis, i) {
    const w = DRAF[EDITOR];
    if (!w || w[jenis].length <= 1) return;
    w[jenis].splice(i, 1);
    renderEditor();
  },

  /** Editor sedang terbuka untuk daerah ini (dipakai saat halaman digambar ulang). */
  terbuka: () => EDITOR,

  reset() {
    CACHE = {}; DRAF = {}; SUMBER = {}; EDITOR = null; SIBUK = '';
    RESET = { wadah: null, daftar: [], pilih: new Set(), sibuk: false, buka: false };
    TAB = { peta: null, daftar: null, cari: '', status: '', v1: '' };
  }
};

})();
