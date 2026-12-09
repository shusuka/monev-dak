/* ═══════════════════════════════════════════════════════════════════════
   URAI KETERANGAN KERTAS KERJA RAKOR → INFORMASI UMUM BERITA ACARA

   Kolom Keterangan kertas kerja (data-tw4.js, r.kk.ket) memuat rencana tiap
   ruas dalam tulisan bebas, mis.
     "Perkerasan = Agregat -> Aspal (1 lapis AC-WC tebal 5 cm), Bahu = Beton
      fc' 15 MPa, Menerus. Lebar perkerasan = 4,0 meter. Marka Termoplastic"
     "Existing : aspal, Lebar badan jalan : 3 m, Lebar bahu jalan beton
      fc'15 MPa: 1,00 m (0,50 m kanan dan kiri), Jenis perkerasan AC-WC 6 cm"

   uraiKertasKerja(teks) mengembalikan isian kolom Informasi Umum yang bisa
   dikenali, dengan kunci yang sama dengan berita acara TW IV:
     lpE lpR  lebar perkerasan      jpE jpR  jenis perkerasan
     lbR      lebar bahu            jbR      jenis bahu
     tbR      tebal bahu            mkR      marka
   Tulisan di kertas kerja tidak seragam, jadi hasilnya tebakan: pemanggil
   hanya mengisi kotak yang masih kosong, dan petugas tetap memeriksanya.
   ═══════════════════════════════════════════════════════════════════════ */
(() => {
'use strict';

/* Ejaan di kertas kerja beragam: eksisting, existing, exsisting; rencana, rencaana. */
const EKS = /\b(?:e[kx]s*isting|existing)\b/ig;
const REN = /\bren(?:c|ca)a*na\b/i;

const KATA = 'jenis perkerasan|perkerasan|bahu|lebar|l(?=\\s*(?:e[kx]s*isting|existing|renc\\w*)\\b)|marka|komponen|kecepatan|kec\\.|panjang|'
  + 'target|lokasi|catatan|pemeliharaan|berkala|rekon\\w*|peningkatan|existing|e[kx]s*isting|kondisi|prioritas|pasangan|drainase|'
  + 'pelebaran|direncanakan|renc\\w*na';
/* Pemisah antarbagian: " / ", titik koma, nomor butir "1.", tanda "-" di
   awal butir, koma/titik yang diikuti kata kunci, atau spasi sebelum
   "Bahu =", "Lebar :", "Marka (" dan sejenisnya. Baris baru diperlakukan
   sebagai spasi: banyak keterangan terpotong baris di tengah kalimat. */
const PISAH = new RegExp('\\s*(?:\\s\\/\\s|;'
  + '|(?:^|\\s)\\d+\\.(?:\\s|(?=[a-z]))'
  + `|(?:^|\\s)-\\s(?=(?:${KATA})\\b)`
  + `|[,.](?=\\s*(?:-\\s*)?(?:${KATA})\\b)`
  + '|(?<!\\b(?:lebar|jenis))\\s(?=(?:bahu|lebar|marka|komponen|perkerasan)(?:\\s+jalan)?\\s*[:=(])'
  + '|\\s(?=lebar\\s+(?:\\d|e[kx]s*isting\\b|existing\\b|renc\\w*na\\b))'
  + '|\\s(?=marka\\s+jalan\\b)'
  + '|\\s(?=lebar\\s+(?:perkerasan|badan)\\b)'
  + '|\\.{2,}'
  + '|\\s(?=(?:peningkatan|pemeliharaan|rekonstruksi|kecepatan|komponen)\\b)'
  + '|\\s(?=bahu\\s+(?:beton|rabat|jalan)\\b)'
  + ')\\s*', 'i');

const PANAH = /\s*(?:-{1,3}[>˃]|→|➔|=>|\.{3,}|\s>\s|\s[–�]\s|\s--\s)\s*/;

/* Titik koma di dalam kurung bukan pemisah bagian: "(AC-BC 8 cm; AC-WC 4 cm)". */
function lindungiKurung(t) {
  let d = 0, out = '';
  for (const ch of t) {
    if (ch === '(') d++;
    if (ch === ')') d = Math.max(0, d - 1);
    out += (d > 0 && ch === ';') ? ',' : ch;
  }
  return out;
}

const rapikan = s => String(s || '')
  .replace(/�/g, "'")
  .replace(/^(penanganan|menjadi)\s*[:=]?\s*/i, '')
  .replace(/^[\s:=,.\-]+|[\s:=,;.(\-]+$/g, '')
  .replace(/^\(([^()]*)\)?$/, '$1')
  .replace(/\s+/g, ' ')
  .trim();
const besarAwal = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const UKURAN = /(\d+(?:[.,]\d+)?)\s*(?:m|meter)\b(?:\s*\([^)]*\))?/i;
const ukur = s => {
  const m = UKURAN.exec(s || '');
  return m ? m[0].replace(/\s*meter/i, ' m').replace(/(\d)\s*m\b/i, '$1 m').replace(/\s+/g, ' ').trim() : '';
};
const tanpaEks = s => s.replace(EKS, ' ').replace(/\bperkerasan\b/ig, ' ');

/** "eksisting X -> rencana Y" atau "X --> Y" menjadi { e, r }. */
function eksRen(teks) {
  const t = String(teks || '');
  const iRen = t.search(REN);
  if (iRen >= 0) {
    return {
      e: rapikan(tanpaEks(t.slice(0, iRen)).replace(PANAH, ' ')),
      r: rapikan(t.slice(iRen).replace(REN, ''))
    };
  }
  const p = t.split(PANAH);
  if (p.length > 1 && rapikan(p[0]) && rapikan(p.slice(1).join(' '))) {
    return { e: rapikan(tanpaEks(p[0])), r: rapikan(p.slice(1).join(' → ')) };
  }
  if (EKS.test(t)) { EKS.lastIndex = 0; return { e: rapikan(tanpaEks(t)), r: '' }; }
  return { e: '', r: rapikan(t) };
}

function uraiKertasKerja(teks) {
  const o = {};
  const set = (k, v) => { v = rapikan(v); if (v && v.length <= 160 && !o[k]) o[k] = besarAwal(v); };
  const setLebar = (k, v) => { const u = ukur(v); if (u) set(k, u); };

  /* Bahu: bahan, lebar (m), tebal (cm) dari satu potongan teks rencana. */
  const bahu = isi => {
    const tebal = /(?:tebal|t\s*=|tbl)\s*[:=]?\s*(\d+(?:[.,]\d+)?\s*cm)/i.exec(isi);
    if (tebal) set('tbR', tebal[1]);
    else {
      const cm = /(\d+(?:[.,]\d+)?\s*cm)/i.exec(isi);
      if (cm && !/pelebaran|lebar\s*\d/i.test(isi)) set('tbR', cm[1]);
    }
    setLebar('lbR', isi.replace(/\d+(?:[.,]\d+)?\s*cm/ig, ''));
    /* Bahan disebut bisa lebih dari sekali ("Beton (menerus, Beton Fc'15
       Mpa)"); yang dipakai sebutan terpanjang, biasanya yang memuat mutunya. */
    const calon = Array.from(isi.matchAll(/((?:rabat\s+)?beton\b(?:[^,;()]{0,30}?mpa\b|[^,;()]{0,20}?f\s*'?\s*c\s*'?\s*\.?\s*\d+(?:\s*mpa\b)?)?|agregat(?:\s+kelas)?(?:\s+[abc]\b)?|aspal|paving|(?:f\s*'?\s*c|fc)\s*'?\s*\.?\s*\d+\s*mpa)/ig))
      .map(m => m[1].replace(/\s+(?:lebar|tebal|menerus)\b.*$/i, ''))
      .sort((a, b) => b.length - a.length);
    if (calon.length) set('jbR', calon[0]);
  };

  let terakhir = '';   // bagian sebelumnya, untuk potongan "Rencana : ..." yang berdiri sendiri
  lindungiKurung(String(teks || '').replace(/\s*\n\s*/g, ' ')).split(PISAH).map(s => s && s.trim()).filter(Boolean).forEach(seg => {
    const s = seg.replace(/^[-–•]\s*/, '').replace(/^direncanakan(\s+menjadi)?\s*/i, '');
    const kecil = s.toLowerCase();

    if (/^renc\w*na\s+lebar(\s+(badan|perkerasan))?(?!\s+bahu)/.test(kecil)) {
      terakhir = 'lp';
      setLebar('lpR', s);
      return;
    }
    if (/^renc\w*na\s*[:=(]/.test(kecil) || /^renc\w*na\s+(?!bahu|perkerasan|lebar)/.test(kecil) || /^renc\w*na$/.test(kecil)) {
      const isi = rapikan(s.replace(/^renc\w*na\s*(penanganan)?\s*[:=]?\s*/i, ''));
      /* "Rencana : Aspal 2 lapis ..." sesudah "lebar 6 m" tetap rencana
         perkerasan; hanya yang diawali angka yang dianggap lebar. */
      if (terakhir === 'jp' || (terakhir === 'lp' && !/^\d/.test(isi))) set('jpR', isi);
      else if (terakhir === 'bahu') bahu(isi);
      else if (terakhir === 'lp') setLebar('lpR', isi);
      return;
    }
    if (/^(renc\w*na\s+)?(lebar\s+)?(jenis\s+)?(perkerasan\s+)?bahu/.test(kecil)
        || (terakhir === 'bahu' && /^(lebar|tebal)\s+(kiri|kanan)/.test(kecil))
        /* "Bahu = ..., Lebar 0,75 m" masih lebar bahu; "Lebar 3,5 m" lebar
           jalan. Bahu jalan hampir selalu di bawah 2 m. */
        || (terakhir === 'bahu' && /^tebal\s+\d/.test(kecil))
        || (terakhir === 'bahu' && /^lebar\s+(\d+(?:[.,]\d+)?)/.test(kecil)
            && parseFloat(/^lebar\s+(\d+(?:[.,]\d+)?)/.exec(kecil)[1].replace(',', '.')) < 2)) {
      terakhir = 'bahu';
      const isi = s.replace(/^(renc\w*na\s+)?(lebar\s+)?(jenis\s+)?(perkerasan\s+)?bahu(\s+jalan)?(\s+renc\w*na)?\s*[:=]?\s*/i, '');
      const { r } = eksRen(isi);
      bahu(r || isi);
      return;
    }
    if (/^marka/.test(kecil)) {
      terakhir = 'mk';
      set('mkR', s.replace(/^marka(\s+jalan)?\s*[:=]?\s*(marka(\s+jalan)?\s+)?/i, '').split(/\s*[.:(]\s|\s+(?:komponen|peningkatan|pemeliharaan|rekon\w*|kecepatan)\b/i)[0]);
      return;
    }
    if (/^(e[kx]s*isting|existing)\s+perkerasan/.test(kecil)) {
      terakhir = 'jp';
      set('jpE', s.replace(/^(e[kx]s*isting|existing)\s+perkerasan\s*[:=]?\s*/i, ''));
      return;
    }
    if (/^(jenis\s+)?perkerasan|^renc\w*na\s+perkerasan/.test(kecil)) {
      terakhir = 'jp';
      const isi = s.replace(/^(renc\w*na\s+)?(jenis\s+)?perkerasan(\s+badan\s+jalan)?\s*[:=]?\s*/i, '');
      const { e, r } = eksRen(isi);
      set('jpE', e); set('jpR', r);
      return;
    }
    if (/^(e[kx]s*isting|existing)\s*[:=]/.test(kecil)) {
      terakhir = 'jp';
      set('jpE', s.replace(/^(e[kx]s*isting|existing)\s*[:=]\s*/i, ''));
      return;
    }
    if (/^(lebar|l\s+(e[kx]s*isting|existing|renc\w*na))/.test(kecil) && !/^lebar\s+(kiri|kanan)/.test(kecil)) {
      terakhir = 'lp';
      const isi = s.replace(/^(lebar|l)(\s+(perkerasan|badan)(\s+jalan)?)?\s*/i, '');
      const { e, r } = eksRen(isi);
      if (e) setLebar('lpE', e);
      if (r) setLebar('lpR', r);
      return;
    }
    terakhir = '';
  });
  return o;
}

/* ── paket jembatan ─────────────────────────────────────────────────
   Keterangan paket jembatan ditulis per item, mis.
     "Tipe Jembatan = Eksisting Gelagar Beton -> Gelagar Beton; Bentang 12 meter"
     "Target Efektif : 14,6 m\nTipe Abutmen : Dinding Penuh (Beton Bertulang)"
     "Tipe Lantai Jembatan :\n- Ekstisting : Kayu\n- Rencana : Beton Bertulang"
   uraiJembatan(teks) mengembalikan kunci item jembatan berita acara TW IV:
     te target efektif, bj bentang, tj tipe jembatan, ta tipe abutmen,
     tf tipe pondasi, tl tipe lantai, lj lebar   (akhiran E eksisting, R rencana) */
const J_EKS = /\be[kx]s\w*ting\b/i;
const J_REN = /\bren\w*\b/i;
const J_ITEM = [
  ['te', /^target\s+efektif\b/i],
  ['bj', /^bentang\b(?:\s+(?:jembatan|jmbt|jembt)\b\.?)?/i],
  ['tj', /^(?:tipe\s+(?:jembatan|jmbt|jembt)\b\.?|(?:jembatan|jmbt)\b(?=\s*[:=])|bangunan\s+atas\b)/i],
  ['ta', /^(?:tipe\s+)?abut\w*/i],
  ['tf', /^(?:tipe\s+)?p[o]n?dasi\b(?=\s*[:=]|\s+\w)/i],
  ['tl', /^(?:tipe\s+)?lantai\b(?:\s+(?:jembatan|jmbt|jembt)\b\.?)?/i],
  ['lj', /^lebar\b(?:\s+j*(?:jembatan|jmbt|jembt)\b\.?)?/i]
];
const J_UKURAN = new Set(['te', 'bj', 'lj']);

function uraiJembatan(teks) {
  const o = {};
  const bersih = v => String(v || '').replace(/^[\s:=.\-]+|[\s:=,;.\-]+$/g, '')
    .replace(/^\(([^()]*)\)$/, '$1').replace(/\s+/g, ' ').trim();
  const set = (k, v) => {
    v = bersih(v);
    if (J_UKURAN.has(k.slice(0, 2))) {
      /* Satuan kadang tidak ditulis ("Lebar Jmbt : 6,30"); keterangan dalam
         kurung ikut, kecuali rincian biaya "(Rp. ...)". */
      const m = /(\d+(?:[.,]\d+)?)\s*(?:m|meter)?\b(\s*\([^)]*\))?/i.exec(v);
      v = m ? m[1] + ' m' + (m[2] && !/rp/i.test(m[2]) ? m[2] : '') : '';
    }
    if (v && v !== '-' && v.length <= 160 && !o[k]) o[k] = besarAwal(v);
  };
  /* "Eksisting X -> Y", "Eksisting (X) -> Rencana (Y)", "X > Y", atau satu nilai (rencana). */
  const isi = (k, v) => {
    const p = String(v).split(/\s*(?:-{1,2}>|→|➔|=>|\s>\s)\s*/);
    if (p.length > 1) {
      set(k + 'E', p[0].replace(J_EKS, ''));
      set(k + 'R', p.slice(1).join(' ').replace(J_REN, ''));
    } else if (J_EKS.test(v) && !J_REN.test(v)) set(k + 'E', v.replace(J_EKS, ''));
    else set(k + 'R', v.replace(J_REN, ''));
  };

  let kini = '';   // item terakhir, untuk baris "- Eksisting : ..." / "- Rencana : ..." di bawahnya
  String(teks || '').split(/\s*(?:\n|;|,\s*(?=(?:bentang|lebar)\b))\s*/i).forEach(baris => {
    const s = baris.replace(/\t/g, ' ').trim();
    if (!s) return;
    const sub = /^-\s*(e[kx]s\w*ting|ren\w*)\s*[:=]?\s*(.*)$/i.exec(s);
    if (sub && kini) { set(kini + (J_EKS.test(sub[1]) ? 'E' : 'R'), sub[2]); return; }
    const item = J_ITEM.find(([, re]) => re.test(s));
    if (!item) { kini = ''; return; }
    kini = item[0];
    const sisa = s.replace(item[1], '').replace(/^\s*[.:=]+\s*/, '');
    if (sisa.trim()) isi(kini, sisa);
  });
  return o;
}

window.uraiKertasKerja = uraiKertasKerja;
window.uraiJembatan = uraiJembatan;
})();
