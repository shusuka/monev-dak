/* ═══════════════════════════════════════════════════════════════════════
   KUESIONER PEMDA — TRIWULAN IV

   Wadah kuesioner di luar survei kepuasan. Isinya disalin dari survei
   kepuasan TW III. Bila daftar PERTANYAAN dikosongkan, menu, kartu
   dashboard, dan tab admin hilang sendiri.

   Tipe pertanyaan:
     { k:'kunci', tipe:'skala', judul:'...', kiri:'Sangat tidak setuju', kanan:'Sangat setuju', maks:4 }
     { k:'kunci', tipe:'pilih', judul:'...', opsi:['A', 'B', 'C'] }
     { k:'kunci', tipe:'teks' | 'paragraf', judul:'...', wajib:false }
   `bagian` (opsional) mengelompokkan pertanyaan di bawah satu judul.
   `kunci` jangan diubah setelah pemda mulai mengisi.

   Sama seperti survei kepuasan, halaman periksa menahan kiriman bila ada
   nilai skala rendah (1–2) sampai pengisi memastikannya.

   Penyimpanan: kuesionerTw4/{pid}, satu dokumen per akun asal.
   ═══════════════════════════════════════════════════════════════════════ */
(() => {
'use strict';

const JUDUL = 'Kuesioner Triwulan IV';
const PENGANTAR = 'Kuesioner ini melengkapi survei kepuasan. Jawaban Anda hanya dibaca tim PFID.';
/* Disalin dari pertanyaan survei kepuasan TW III (assets/survei.js), atas
   permintaan PFID. Skor bintang 1–5 di survei menjadi skala 1–5 di sini. */
const PERTANYAAN = [
  { k: 'hp', tipe: 'teks', judul: 'Nomor handphone yang bisa dihubungi' },

  { k: 'prosedur', tipe: 'skala', bagian: 'Penilaian pelayanan', kiri: 'Sangat Sulit', kanan: 'Sangat Mudah',
    judul: 'Bagaimana pemahaman Saudara tentang kemudahan prosedur pelayanan pada kegiatan ini?' },
  { k: 'persyaratan', tipe: 'skala', kiri: 'Tidak Sesuai', kanan: 'Sangat Sesuai',
    judul: 'Bagaimana pendapat Saudara tentang kesesuaian persyaratan pelayanan dengan jenis pelayanannya?' },
  { k: 'kecepatan', tipe: 'skala', kiri: 'Lama', kanan: 'Sangat Cepat',
    judul: 'Bagaimana pendapat Saudara tentang kecepatan pelayanan pada kegiatan ini?' },
  { k: 'kompetensi', tipe: 'skala', kiri: 'Tidak Kompeten', kanan: 'Sangat Kompeten',
    judul: 'Bagaimana pendapat Saudara tentang kompetensi petugas dalam memberikan pelayanan?' },
  { k: 'perilaku', tipe: 'skala', kiri: 'Tidak Ramah & Sopan', kanan: 'Sangat Ramah & Sopan',
    judul: 'Bagaimana pendapat Saudara tentang perilaku petugas terkait kesopanan dan keramahan?' },
  { k: 'pengaduan', tipe: 'skala', kiri: 'Tidak Baik', kanan: 'Sangat Baik',
    judul: 'Bagaimana pendapat Saudara tentang penanganan pengaduan pengguna layanan?' },
  { k: 'informasi', tipe: 'skala', kiri: 'Tidak Informatif', kanan: 'Sangat Informatif',
    judul: 'Bagaimana pendapat Saudara tentang informasi yang didapatkan pada kegiatan ini?' },

  { k: 'biaya', tipe: 'pilih', bagian: 'Integritas', opsi: ['Tidak Ada Penarikan', 'Ada Penarikan'],
    judul: 'Apakah ada penarikan biaya/tarif dalam pelayanan pada kegiatan ini?' },
  { k: 'imbalan', tipe: 'pilih', opsi: ['Tidak', 'Ya'],
    judul: 'Apakah ada pejabat/pegawai PFID yang meminta imbalan atau menjanjikan sesuatu dalam pelaksanaan kegiatan ini?' },

  { k: 'kurang', tipe: 'teks', bagian: 'Masukan', judul: 'Hal apa yang Anda rasa kurang berkenan pada pelayanan kami?' },
  { k: 'berkesan', tipe: 'teks', judul: 'Hal apa yang menurut Anda paling berkesan pada pelayanan kami?' },
  { k: 'harapan', tipe: 'paragraf', judul: 'Apa harapan Anda untuk Rapat Koordinasi TW berikutnya?' },

  { k: 'deskWilayah', tipe: 'pilih', bagian: 'Penilaian terhadap pelayanan petugas',
    opsi: ['Sinta / Yusrel', 'Akram / Yusuf', 'Frandi / Dyah', 'Yolanda / Robby'],
    judul: 'Petugas Desk Koordinator Wilayah yang melayani daerah Anda' },
  { k: 'skorWilayah', tipe: 'skala', maks: 5, kiri: 'Sangat Kurang', kanan: 'Sangat Baik',
    judul: 'Skor pelayanan petugas Desk Koordinator Wilayah' },
  { k: 'alasanWilayah', tipe: 'teks', judul: 'Berikan alasan atas skor tersebut' },

  { k: 'deskVerifikator', tipe: 'pilih', opsi: ['Desi Meriana'],
    judul: 'Petugas Desk Verifikator yang melayani daerah Anda' },
  { k: 'skorVerifikator', tipe: 'skala', maks: 5, kiri: 'Sangat Kurang', kanan: 'Sangat Baik',
    judul: 'Skor pelayanan petugas Desk Verifikator' },
  { k: 'alasanVerifikator', tipe: 'teks', judul: 'Berikan alasan atas skor tersebut' }
];

const KOLEKSI = 'kuesionerTw4';
const LS = 'monevdak_kuesioner_tw4';

const el  = s => document.querySelector(s);
const els = s => Array.from(document.querySelectorAll(s));
const aman = s => String(s == null ? '' : s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const akun = () => (typeof ME !== 'undefined' && ME) ? ME : null;
const petugas = () => !!(akun() && window.BA && window.BA.akunPfid(akun()));
const pakaiFirebase = () => store.mode === 'firebase' && !!store.db;
const idSaya = () => { const m = akun(); return (m && (m.pid || m.uid)) || ''; };
const dibuka = () => PERTANYAAN.length > 0;
const wajib = p => p.wajib !== false && p.tipe !== 'paragraf' ? true : p.wajib === true;
const WARNA = ['#fb7185', '#fbbf24', '#7dd3fc', '#6ee7b7', '#34d399'];

let JAWAB = {};
let TERKIRIM = null;
let DIBACA = false;
let TINJAU = false;
let YAKIN = false;
let GALAT = '';
let REKAP = null;

/* ── penyimpanan ─────────────────────────────────────────────── */
const bacaLokal = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
const tulisLokal = x => { try { localStorage.setItem(LS, JSON.stringify(x)); } catch (e) {} };

async function ambilSaya() {
  const id = idSaya();
  if (!id) return null;
  if (pakaiFirebase()) {
    const { doc, getDoc } = store.fs;
    const d = await getDoc(doc(store.db, KOLEKSI, id));
    return d.exists() ? d.data() : null;
  }
  return bacaLokal()[id] || null;
}

async function kirim(ditandai) {
  const m = akun(), id = idSaya();
  const rekaman = { uid: id, sesi: m.uid || '', tw: 4, nama: m.nama || '', prov: m.prov || '', kab: m.kab || '',
                    email: m.email || '', jawaban: { ...JAWAB }, ditandai };
  if (pakaiFirebase()) {
    const { doc, setDoc, serverTimestamp } = store.fs;
    await setDoc(doc(store.db, KOLEKSI, id), { ...rekaman, dikirimAt: serverTimestamp() });
  } else {
    const L = bacaLokal(); L[id] = { ...rekaman, dikirimAt: Date.now() }; tulisLokal(L);
  }
  return { ...rekaman, dikirimAt: Date.now() };
}

async function semua() {
  if (pakaiFirebase()) {
    const { collection, getDocs } = store.fs;
    const snap = await getDocs(collection(store.db, KOLEKSI));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }
  return Object.entries(bacaLokal()).map(([id, x]) => ({ id, ...x }));
}

async function muatSaya() {
  if (DIBACA) return TERKIRIM;
  DIBACA = true;
  try {
    TERKIRIM = await ambilSaya();
    if (TERKIRIM) JAWAB = { ...(TERKIRIM.jawaban || {}) };
  } catch (e) { console.warn('[MonevDAK] kuesioner tak terbaca:', e); }
  return TERKIRIM;
}

/* ── pemeriksaan sebelum kirim ───────────────────────────────── */
const terisi = k => JAWAB[k] != null && String(JAWAB[k]).trim() !== '';
const kurang = () => PERTANYAAN.filter(p => wajib(p) && !terisi(p.k));
const rendah = () => PERTANYAAN.filter(p => p.tipe === 'skala' && Number(JAWAB[p.k]) >= 1 && Number(JAWAB[p.k]) <= 2);

/* ── tampilan pengisian ──────────────────────────────────────── */
function isian(p, i) {
  const v = JAWAB[p.k];
  const id = 'kq-' + i;
  let isi;
  if (p.tipe === 'skala') {
    const maks = p.maks === 5 ? 5 : 4;
    isi = `<div class="mt-3 grid gap-2" style="grid-template-columns:repeat(${maks},minmax(0,1fr))" role="radiogroup" aria-labelledby="${id}">
      ${Array.from({ length: maks }, (_, n) => n + 1).map(n => {
        const on = Number(v) === n;
        const w = WARNA[Math.round((n - 1) / (maks - 1) * 4)];
        return `<button type="button" role="radio" aria-checked="${on}" data-k="${aman(p.k)}" data-v="${n}"
            class="min-h-[52px] rounded-2xl border px-2 py-3 text-center text-[17px] font-semibold transition ${on ? '' : 'border-white/12 bg-white/[.04] text-white/75 hover:border-white/35'}"
            style="${on ? `border-color:${w};background:color-mix(in srgb, ${w} 20%, transparent);color:${w}` : ''}">${n}</button>`;
      }).join('')}
    </div>
    <div class="mt-1.5 flex justify-between text-[11.5px] text-white/50"><span>${aman(p.kiri || '')}</span><span>${aman(p.kanan || '')}</span></div>`;
  } else if (p.tipe === 'pilih') {
    isi = `<div class="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-labelledby="${id}">${p.opsi.map(o => {
      const on = v === o;
      return `<button type="button" role="radio" aria-checked="${on}" data-k="${aman(p.k)}" data-v="${aman(o)}"
          class="min-h-[48px] rounded-2xl border px-4 py-3 text-left text-[14px] transition ${on ? 'border-white bg-white/[.14] font-semibold' : 'border-white/12 bg-white/[.04] text-white/80 hover:border-white/35'}">${aman(o)}</button>`;
    }).join('')}</div>`;
  } else {
    isi = `<textarea data-teks="${aman(p.k)}" rows="${p.tipe === 'paragraf' ? 4 : 2}" aria-labelledby="${id}"
      class="mt-3 w-full resize-y rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-[14px] text-white outline-none placeholder:text-white/30 focus:border-white/45"
      placeholder="Tulis jawaban Anda">${aman(v || '')}</textarea>`;
  }
  return `<div class="py-5">
    <p id="${id}" class="text-[15px] font-medium leading-[1.5]"><span class="mr-2 tabular-nums text-white/40">${i + 1}.</span>${aman(p.judul)}${wajib(p) ? '' : ' <span class="text-[12px] font-normal text-white/40">(boleh dikosongkan)</span>'}</p>
    ${isi}
  </div>`;
}

function viewIsi() {
  let bagian = null;
  const baris = PERTANYAAN.map((p, i) => {
    const kepala = p.bagian && p.bagian !== bagian ? `<h2 class="pt-6 text-[13px] font-semibold text-lime-200/90">${aman(p.bagian)}</h2>` : '';
    bagian = p.bagian || bagian;
    return kepala + isian(p, i);
  }).join('');
  const n = PERTANYAAN.filter(p => terisi(p.k)).length;
  return `<div class="glass rounded-3xl p-6 md:p-8">
      <div class="flex items-center justify-between text-[12px] text-white/50"><span>${n}/${PERTANYAAN.length} terjawab</span></div>
      <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div class="h-full rounded-full bg-lime-300 transition-all duration-500" style="width:${Math.round(n / PERTANYAAN.length * 100)}%"></div></div>
      <div class="divide-y divide-white/[.07]">${baris}</div>
    </div>
    <div class="mt-5 flex justify-end"><button type="button" data-aksi="periksa" class="cta-glow rounded-full bg-white px-6 py-3 text-[14px] font-medium text-black">Periksa jawaban</button></div>`;
}

function viewTinjau() {
  const k = kurang(), r = rendah();
  const bisa = !k.length && (!r.length || YAKIN);
  return `<div class="glass rounded-3xl p-6 md:p-8">
      <h2 class="text-[19px] font-semibold">Periksa sekali lagi</h2>
      ${k.length ? `<p class="mt-4 rounded-2xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-[13px] text-rose-100" role="alert">${k.length} pertanyaan wajib belum dijawab.</p>` : ''}
      ${r.length ? `<div class="mt-4 rounded-2xl border border-amber-300/45 bg-amber-400/[.08] px-5 py-4" role="alert">
        <p class="text-[14px] font-semibold text-amber-100">Ada ${r.length} jawaban bernilai rendah</p>
        <p class="mt-1 text-[12.5px] text-white/65">Boleh dikirim bila memang begitu penilaian Anda. Pastikan tidak ada yang salah pilih.</p>
        <label class="mt-3 flex cursor-pointer items-start gap-3 rounded-xl bg-black/20 px-3.5 py-3">
          <input data-yakin type="checkbox" ${YAKIN ? 'checked' : ''} class="mt-0.5 h-5 w-5 shrink-0 accent-amber-300" />
          <span class="text-[13px] text-white/85">Saya sudah membaca ulang. Jawaban ini memang penilaian saya.</span>
        </label>
      </div>` : ''}
      <dl class="mt-5 divide-y divide-white/[.08]">${PERTANYAAN.map((p, i) => {
        const low = r.includes(p);
        return `<div class="flex items-start justify-between gap-4 py-3 ${low ? 'bg-amber-400/[.06]' : ''}">
          <dt class="max-w-[62%] text-[13px] text-white/60">${i + 1}. ${aman(p.judul)}</dt>
          <dd class="text-right text-[13px] ${!terisi(p.k) ? (wajib(p) ? 'text-rose-300' : 'text-white/40') : low ? 'font-semibold text-amber-200' : 'font-medium'}">${terisi(p.k) ? aman(JAWAB[p.k]) : (wajib(p) ? 'belum dijawab' : 'dikosongkan')}</dd>
        </div>`;
      }).join('')}</dl>
    </div>
    ${GALAT ? `<p class="mt-4 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-5 py-4 text-[13px] text-rose-200" role="alert">${aman(GALAT)}</p>` : ''}
    <div class="mt-5 flex flex-wrap justify-between gap-3">
      <button type="button" data-aksi="ubah" class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/80 transition hover:bg-white/10">Kembali mengisi</button>
      <button type="button" data-aksi="kirim" ${bisa ? '' : 'disabled'} class="cta-glow rounded-full bg-white px-6 py-3 text-[14px] font-medium text-black disabled:opacity-40">${TERKIRIM ? 'Perbarui jawaban' : 'Kirim kuesioner'}</button>
    </div>`;
}

function viewSelesai() {
  return `<div class="glass rounded-3xl px-6 py-12 text-center">
    <h2 class="text-[22px] font-semibold">Kuesioner ${aman(akun().kab)} sudah kami terima</h2>
    <p class="mx-auto mt-2 max-w-[480px] text-[14px] text-white/60">Terima kasih. Anda masih bisa mengubah jawaban selama kuesioner dibuka.</p>
    <div class="mt-7 flex flex-wrap justify-center gap-3">
      <button type="button" data-aksi="ubah" class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/80 transition hover:bg-white/10">Ubah jawaban</button>
      <button type="button" onclick="go('dashboard')" class="rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-black">Ke dashboard</button>
    </div>
  </div>`;
}

let SELESAI = false;
function gambar() {
  const w = el('#view-kuesioner');
  if (!w || !akun()) return;
  if (!dibuka()) {
    w.innerHTML = `<div class="glass rounded-3xl p-8 text-center"><h1 class="text-[20px] font-semibold">Kuesioner belum dibuka</h1>
      <p class="mt-2 text-[14px] text-white/60">Pertanyaannya sedang disiapkan tim PFID.</p></div>`;
    return;
  }
  w.innerHTML = `
    <p class="text-[12px] font-semibold uppercase tracking-[0.2em] text-lime-300/80">${aman(JUDUL)}</p>
    <h1 class="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.02em] md:text-[34px]">${aman(akun().kab)}</h1>
    <p class="mt-3 max-w-[680px] text-[15px] text-white/65">${aman(PENGANTAR)}</p>
    <div id="kqIsi" class="mt-8">${SELESAI ? viewSelesai() : TINJAU ? viewTinjau() : viewIsi()}</div>`;
  pasang(w);
}

function pasang(w) {
  w.querySelectorAll('[data-k][data-v]').forEach(b => b.onclick = () => {
    const p = PERTANYAAN.find(x => x.k === b.dataset.k);
    JAWAB[p.k] = p.tipe === 'skala' ? Number(b.dataset.v) : b.dataset.v;
    const y = window.scrollY; gambar(); window.scrollTo({ top: y });
    const t = w.querySelector(`[data-k="${CSS.escape(p.k)}"][data-v="${CSS.escape(b.dataset.v)}"]`);
    if (t) t.focus({ preventScroll: true });
  });
  w.querySelectorAll('[data-teks]').forEach(t => t.oninput = () => { JAWAB[t.dataset.teks] = t.value; });
  const y = w.querySelector('[data-yakin]');
  if (y) y.onchange = () => { YAKIN = y.checked; gambar(); const z = el('#view-kuesioner [data-yakin]'); if (z) z.focus(); };
  w.querySelectorAll('[data-aksi]').forEach(b => b.onclick = async () => {
    const a = b.dataset.aksi;
    if (a === 'periksa') { TINJAU = true; YAKIN = false; GALAT = ''; gambar(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    if (a === 'ubah') { TINJAU = false; SELESAI = false; gambar(); }
    if (a === 'kirim') {
      b.disabled = true; b.textContent = 'Mengirim…';
      try {
        TERKIRIM = await kirim(rendah().map(p => p.k));
        TINJAU = false; SELESAI = true; GALAT = '';
        syncNav();
        toast('Kuesioner terkirim. Terima kasih.');
      } catch (e) {
        GALAT = 'Kuesioner belum tersimpan: ' + (e.code === 'permission-denied' ? 'server menolak. Aturan Firestore kuesionerTw4 belum dipasang.' : (e.message || e.code));
      }
      gambar();
    }
  });
}

function syncNav() {
  const tampil = !!akun() && !petugas() && dibuka();
  els('[data-nav="kuesioner"]').forEach(b => {
    b.classList.toggle('hidden', !tampil);
    b.classList.toggle('nav-belum', tampil && DIBACA && !TERKIRIM);
  });
}

/* ── rekap admin ─────────────────────────────────────────────── */
function unduhCsv(rows) {
  const kepala = ['Provinsi', 'Kabupaten/Kota', 'Nama', 'Email', 'Dikirim', ...PERTANYAAN.map(p => p.judul), 'Nilai rendah dikonfirmasi'];
  const sel = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const waktu = t => { const d = t && t.toDate ? t.toDate() : (t ? new Date(t) : null); return d && !isNaN(d) ? d.toLocaleString('id-ID') : ''; };
  const isi = [kepala, ...rows.map(r => [r.prov, r.kab, r.nama, r.email, waktu(r.dikirimAt),
    ...PERTANYAAN.map(p => (r.jawaban || {})[p.k]), (r.ditandai || []).length])].map(b => b.map(sel).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + isi], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'Kuesioner TW IV ' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function renderAdmin(paksa) {
  const w = el('#adKues');
  if (!w) return;
  if (!dibuka()) {
    w.innerHTML = `<div class="glass rounded-3xl p-7"><h2 class="text-[17px] font-semibold">Kuesioner belum punya pertanyaan</h2>
      <p class="mt-2 max-w-[620px] text-[13.5px] leading-[1.7] text-white/60">Isi daftar <code class="text-white/85">PERTANYAAN</code> di <code class="text-white/85">assets/kuesioner.js</code>. Setelah itu menu Kuesioner muncul untuk pemda, dan jawabannya terkumpul di sini.</p></div>`;
    return;
  }
  w.innerHTML = '<div class="glass h-28 animate-pulse rounded-3xl"></div>';
  try {
    if (!REKAP || paksa) REKAP = await semua();
  } catch (e) {
    w.innerHTML = `<div class="glass rounded-3xl border border-rose-400/30 p-7"><h2 class="text-[17px] font-semibold">Jawaban kuesioner belum dapat dibaca</h2>
      <p class="mt-2 text-[13.5px] text-white/60">${e.code === 'permission-denied' ? 'Aturan Firestore untuk kuesionerTw4 belum dipasang.' : 'Periksa koneksi, lalu muat ulang.'}</p></div>`;
    return;
  }
  const el$ = document.getElementById('adTabKuesJml');
  if (el$) el$.textContent = ' · ' + REKAP.length;
  const rata = p => {
    const v = REKAP.map(r => Number((r.jawaban || {})[p.k])).filter(n => n > 0);
    return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toLocaleString('id-ID', { maximumFractionDigits: 2 }) : '-';
  };
  w.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="text-[14px] text-white/65">${REKAP.length} pemda sudah mengisi.</p>
      <div class="flex gap-2">
        <button type="button" data-kq="muat" class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10">Muat ulang</button>
        <button type="button" data-kq="unduh" ${REKAP.length ? '' : 'disabled'} class="rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-black disabled:opacity-40">Unduh CSV</button>
      </div>
    </div>
    ${REKAP.length ? `<div class="glass mt-5 overflow-x-auto rounded-3xl">
      <table class="w-full min-w-[640px] text-left text-[13px]">
        <thead><tr class="border-b border-white/10 text-[11.5px] text-white/50">
          <th class="px-5 py-3 font-medium">Daerah</th>
          ${PERTANYAAN.filter(p => p.tipe === 'skala').map((p, i) => `<th class="px-3 py-3 font-medium" title="${aman(p.judul)}">S${i + 1}</th>`).join('')}
          <th class="px-5 py-3 font-medium">Nilai rendah</th></tr></thead>
        <tbody class="divide-y divide-white/[.06]">${REKAP.sort((a, b) => String(a.kab).localeCompare(String(b.kab), 'id')).map(r => `<tr>
          <td class="px-5 py-3"><p class="font-medium">${aman(r.kab)}</p><p class="text-[11.5px] text-white/45">${aman(r.nama)}</p></td>
          ${PERTANYAAN.filter(p => p.tipe === 'skala').map(p => `<td class="px-3 py-3 tabular-nums">${aman((r.jawaban || {})[p.k] || '-')}</td>`).join('')}
          <td class="px-5 py-3 ${(r.ditandai || []).length ? 'text-amber-200' : 'text-white/45'}">${(r.ditandai || []).length || '-'}</td></tr>`).join('')}
          <tr class="bg-white/[.03] font-semibold"><td class="px-5 py-3">Rata-rata</td>
          ${PERTANYAAN.filter(p => p.tipe === 'skala').map(p => `<td class="px-3 py-3 tabular-nums">${rata(p)}</td>`).join('')}<td></td></tr>
        </tbody>
      </table></div>` : '<p class="glass mt-5 rounded-3xl px-6 py-10 text-center text-[14px] text-white/55">Belum ada pemda yang mengisi kuesioner.</p>'}`;
  w.querySelector('[data-kq="muat"]').onclick = () => renderAdmin(true);
  w.querySelector('[data-kq="unduh"]').onclick = () => unduhCsv(REKAP);
}

/* ── kartu dashboard ─────────────────────────────────────────── */
async function kartuDashboard() {
  const k = el('#dashKues');
  if (!k) return;
  k.className = 'mt-7 hidden';
  if (!akun() || petugas() || !dibuka()) return;
  await muatSaya();
  syncNav();
  if (!akun() || petugas()) return;
  k.className = 'mt-7 flex flex-wrap items-center gap-4 rounded-3xl border border-lime-300/30 bg-lime-400/[.07] px-5 py-4 md:px-6';
  k.innerHTML = TERKIRIM
    ? `<p class="min-w-[220px] flex-1 text-[13.5px] text-lime-50/85">Kuesioner TW IV ${aman(akun().kab)} sudah terkirim.</p>
       <button type="button" onclick="go('kuesioner')" class="text-[12.5px] font-semibold text-lime-200 underline decoration-lime-300/40 underline-offset-4">Lihat jawaban</button>`
    : `<div class="min-w-[220px] flex-1"><p class="text-[15px] font-semibold text-lime-50">${aman(JUDUL)}</p>
         <p class="mt-1 text-[13px] text-lime-50/70">${PERTANYAAN.length} pertanyaan. ${aman(PENGANTAR)}</p></div>
       <button type="button" onclick="go('kuesioner')" class="rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-black">Isi kuesioner</button>`;
}

window.KUES = {
  dibuka,
  syncNav,
  kartuDashboard,
  renderAdmin,
  async render() {
    if (!akun() || petugas()) return;
    await muatSaya();
    SELESAI = !!TERKIRIM && !TINJAU;
    gambar();
  },
  reset() { JAWAB = {}; TERKIRIM = null; DIBACA = false; TINJAU = false; YAKIN = false; GALAT = ''; SELESAI = false; REKAP = null; }
};

})();
