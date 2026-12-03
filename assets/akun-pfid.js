/* ═══════════════════════════════════════════════════════════════════════
   AKUN PETUGAS PFID (verifikator V1)

   Kata sandi di Firebase tersimpan teracak, jadi tidak bisa dilihat siapa
   pun. Bila petugas lupa, admin memberi kata sandi SEMENTARA dari panel ini
   (lewat api/akun.mjs). Petugas masuk dengan sandi itu, lalu aplikasi
   memintanya membuat sandi baru sebelum bisa bekerja.

   Admin juga bisa menghapus akun petugas, misalnya akun iseng yang
   memakai nama "jalan" supaya terbaca sebagai PFID.

   Panel admin juga menunjukkan dua hal yang membuat login V1 "berbeda":
     - penugasan V1 yang emailnya tidak cocok dengan akun mana pun;
     - akun ganda: satu petugas mendaftar lebih dari sekali.
   ═══════════════════════════════════════════════════════════════════════ */
(() => {
'use strict';

const el = s => document.querySelector(s);
const aman = s => String(s == null ? '' : s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MIN_SANDI = 8;

const akunPfid = p => !!(window.BA && window.BA.akunPfid(p));
const userId = email => String(email || '').split('@')[0];
const emailKecil = e => String(e || '').trim().toLowerCase();
/* "Sinta Jalan" dan "sintajalan" dianggap orang yang sama. */
const kunciNama = n => String(n || '').toLowerCase().replace(/jalan/g, '').replace(/[^a-z]/g, '');

/** Kata sandi sementara yang mudah didiktekan: tanpa huruf/angka yang mirip. */
function buatSandi() {
  const huruf = 'abcdefghjkmnpqrstuvwxyz', angka = '23456789';
  const acak = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  let s = '';
  for (let i = 0; i < 6; i++) s += huruf[acak(huruf.length)];
  for (let i = 0; i < 4; i++) s += angka[acak(angka.length)];
  return s.charAt(0).toUpperCase() + s.slice(1);
}

let AKUN = [];        // akun petugas PFID dari koleksi `peserta`
let TUGAS = [];       // penugasan V1 dari panel konfirmasi
let WADAH = null;
let GALAT = '';

async function muat() {
  const semua = await store.semuaPeserta();
  AKUN = semua.filter(p => akunPfid(p))
    .sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));
}

function gambar() {
  if (!WADAH) return;
  if (GALAT) {
    WADAH.innerHTML = `<section class="glass rounded-3xl p-5 md:p-6"><h2 class="text-[16px] font-semibold">Akun petugas PFID</h2>
      <p class="mt-2 text-[13px] text-rose-200">${aman(GALAT)}</p></section>`;
    return;
  }
  const perEmail = new Map(AKUN.map(a => [emailKecil(a.email), a]));
  const tanpaAkun = TUGAS.filter(t => !perEmail.has(emailKecil(t.email)));
  const hitungNama = {};
  AKUN.forEach(a => { const k = kunciNama(a.nama); hitungNama[k] = (hitungNama[k] || 0) + 1; });
  const tugasDari = a => TUGAS.find(t => emailKecil(t.email) === emailKecil(a.email));

  WADAH.innerHTML = `<section class="glass rounded-3xl p-5 md:p-6" aria-labelledby="akunPfidJudul">
    <h2 id="akunPfidJudul" class="text-[16px] font-semibold">Akun petugas PFID</h2>
    <p class="mt-1 max-w-[680px] text-[12.5px] leading-[1.6] text-white/55">Akun yang sudah dibuat petugas. Kata sandi tidak bisa dilihat siapa pun.
      Bila petugas lupa, beri kata sandi sementara; saat masuk dengan sandi itu, ia diminta membuat sandi baru.</p>
    ${tanpaAkun.length ? `<div class="mt-4 rounded-2xl bg-rose-500/10 px-4 py-3 text-[12.5px] leading-[1.6] text-rose-100 ring-1 ring-rose-400/35">
      <p class="font-semibold">${tanpaAkun.length} penugasan V1 tidak cocok dengan akun mana pun</p>
      <p class="mt-1 text-rose-100/80">Petugas ini tidak melihat daerahnya karena email penugasannya berbeda dari email akun yang dipakai masuk. Hapus penugasannya, lalu tugaskan ulang dengan memilih akun dari daftar.</p>
      <ul class="mt-1.5 list-disc pl-5">${tanpaAkun.map(t => `<li>${aman(t.nama || '-')} · <span class="font-mono">${aman(t.email)}</span> · ${(t.daerah || []).length} daerah</li>`).join('')}</ul>
    </div>` : ''}
    ${AKUN.length ? `<ul class="mt-4 divide-y divide-white/[.07]">${AKUN.map(a => {
      const t = tugasDari(a);
      const ganda = hitungNama[kunciNama(a.nama)] > 1;
      return `<li class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
        <div class="min-w-[220px] flex-1">
          <p class="flex flex-wrap items-center gap-2 text-[14px] font-semibold">${aman(a.nama)}
            ${a.gantiSandi ? '<span class="rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 ring-1 ring-amber-300/35">Sandi sementara, belum diganti</span>' : ''}
            ${ganda ? '<span class="rounded-full bg-fuchsia-400/15 px-2.5 py-0.5 text-[11px] font-medium text-fuchsia-200 ring-1 ring-fuchsia-300/35">Nama sama dengan akun lain</span>' : ''}</p>
          <p class="mt-0.5 text-[12px] text-white/50">User id <span class="font-mono text-white/75">${aman(userId(a.email))}</span> · ${aman(a.email)}</p>
          <p class="mt-0.5 text-[12px] ${t ? 'text-teal-200/80' : 'text-white/40'}">${t ? 'V1 untuk ' + (t.daerah || []).length + ' daerah' : 'Belum ditugaskan sebagai V1'}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" onclick="AKUN.bukaSandi('${aman(a.pid)}')" class="min-h-[40px] rounded-full border border-white/20 px-4 py-2 text-[12.5px] font-medium text-white/85 transition hover:bg-white/10">Beri sandi sementara</button>
          <button type="button" onclick="AKUN.bukaHapus('${aman(a.pid)}')" class="min-h-[40px] rounded-full px-4 py-2 text-[12.5px] font-medium text-rose-200/85 transition hover:bg-rose-500/10">Hapus akun</button>
        </div>
      </li>`;
    }).join('')}</ul>`
    : '<p class="mt-4 rounded-2xl bg-white/[.04] px-4 py-3 text-[13px] text-white/60">Belum ada akun petugas PFID.</p>'}
  </section>`;
}

/** Dialog sandi sementara untuk satu akun. */
function bukaSandi(pid) {
  const a = AKUN.find(x => x.pid === pid);
  if (!a) return;
  const lapis = document.createElement('div');
  lapis.className = 'konf-dialog';
  lapis.innerHTML = `<div class="konf-dialog__kotak" role="dialog" aria-modal="true" aria-labelledby="sandiJudul">
    <h2 id="sandiJudul" class="text-[18px] font-semibold">Sandi sementara untuk ${aman(a.nama)}</h2>
    <p class="mt-2 text-[13px] leading-[1.6] text-white/65">User id <span class="font-mono text-white">${aman(userId(a.email))}</span>.
      Sandi lama langsung tidak berlaku. Berikan sandi ini ke petugasnya; saat masuk, ia diminta membuat sandi baru.</p>
    <label class="mt-4 block">
      <span class="text-[12px] font-medium text-white/70">Kata sandi sementara</span>
      <div class="mt-1.5 flex gap-2">
        <input data-sandi value="${aman(buatSandi())}" autocomplete="off" spellcheck="false" class="konf-input min-h-[44px] w-full font-mono text-[15px]" />
        <button type="button" data-aksi="acak" class="shrink-0 rounded-full border border-white/20 px-3.5 text-[12.5px] font-medium text-white/80 transition hover:bg-white/10">Acak lagi</button>
      </div>
    </label>
    <p data-pesan class="mt-3 hidden rounded-2xl px-4 py-3 text-[13px] leading-[1.6]"></p>
    <div class="mt-5 flex flex-wrap justify-end gap-3">
      <button type="button" data-aksi="tutup" class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10">Tutup</button>
      <button type="button" data-aksi="simpan" class="rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-black disabled:opacity-50">Pasang sandi sementara</button>
    </div>
  </div>`;
  const inp = lapis.querySelector('[data-sandi]');
  const pesan = lapis.querySelector('[data-pesan]');
  const tombol = lapis.querySelector('[data-aksi="simpan"]');
  const tampil = (html, jenis) => {
    pesan.innerHTML = html;
    pesan.className = 'mt-3 rounded-2xl px-4 py-3 text-[13px] leading-[1.6] ' + (jenis === 'ok'
      ? 'bg-emerald-500/10 text-emerald-100 ring-1 ring-emerald-400/35' : 'bg-rose-500/10 text-rose-100 ring-1 ring-rose-400/35');
  };
  const tutup = () => { document.removeEventListener('keydown', esc); lapis.remove(); };
  const esc = e => { if (e.key === 'Escape') tutup(); };

  lapis.addEventListener('click', async e => {
    if (e.target === lapis) return tutup();
    const aksi = e.target.closest('[data-aksi]');
    if (!aksi) return;
    if (aksi.dataset.aksi === 'tutup') return tutup();
    if (aksi.dataset.aksi === 'acak') { inp.value = buatSandi(); inp.focus(); return; }
    if (aksi.dataset.aksi === 'salin') {
      try { await navigator.clipboard.writeText(aksi.dataset.teks); aksi.textContent = 'Tersalin'; } catch (ex) { inp.select(); }
      return;
    }
    if (aksi.dataset.aksi !== 'simpan') return;
    const sandi = inp.value.trim();
    if (sandi.length < MIN_SANDI) return tampil(`Kata sandi sementara minimal ${MIN_SANDI} karakter.`);
    tombol.disabled = true; tombol.textContent = 'Memasang…';
    try {
      await panggilApiAkun({ aksi: 'sandi', uid: a.pid, sandi });
      a.gantiSandi = true;
      gambar();
      const teks = `User id: ${userId(a.email)}\nKata sandi sementara: ${sandi}\nSetelah masuk, buat kata sandi baru.`;
      tampil(`Sandi sementara aktif. Kirim ke ${aman(a.nama)}:<br><span class="font-mono">User id ${aman(userId(a.email))} · sandi ${aman(sandi)}</span>
        <button type="button" data-aksi="salin" data-teks="${aman(teks)}" class="mt-2 block rounded-full border border-emerald-300/40 px-3.5 py-1.5 text-[12px] font-medium">Salin pesan</button>`, 'ok');
      inp.disabled = true;
      tombol.classList.add('hidden');
    } catch (ex) {
      tombol.disabled = false; tombol.textContent = 'Pasang sandi sementara';
      tampil(ex.kode === 'belum-dipasang'
        ? '<strong>Fungsi server akun belum dipasang.</strong> Buat kunci akun layanan di Firebase Console (Project settings → Service accounts → Generate new private key), simpan isinya di Vercel sebagai FIREBASE_SERVICE_ACCOUNT, lalu deploy ulang.'
        : ex.kode === 'lokal' ? 'Sandi sementara hanya bisa dipasang saat aplikasi terhubung ke Firebase.'
        : 'Gagal: ' + aman(ex.message));
    }
  });
  document.addEventListener('keydown', esc);
  document.body.appendChild(lapis);
  inp.focus(); inp.select();
}

/** Hapus akun petugas: profil, hasil tes, akun masuk, dan penugasan V1-nya.
    Untuk akun yang dibuat orang iseng memakai nama "jalan". */
function bukaHapus(pid) {
  const a = AKUN.find(x => x.pid === pid);
  if (!a) return;
  const t = TUGAS.find(x => emailKecil(x.email) === emailKecil(a.email));
  const lapis = document.createElement('div');
  lapis.className = 'konf-dialog';
  lapis.innerHTML = `<div class="konf-dialog__kotak" role="alertdialog" aria-modal="true" aria-labelledby="hapusAkunJudul" aria-describedby="hapusAkunIsi">
    <h2 id="hapusAkunJudul" class="text-[18px] font-semibold">Hapus akun ${aman(a.nama)}?</h2>
    <div id="hapusAkunIsi" class="mt-2 text-[13px] leading-[1.6] text-white/65">
      <p>User id <span class="font-mono text-white">${aman(userId(a.email))}</span> · ${aman(a.email)}</p>
      <p class="mt-2">Akun masuk, profil, dan nilai pre/post test-nya dihapus permanen. Pemiliknya tidak bisa masuk lagi dengan akun ini.</p>
      ${t ? `<p class="mt-2 text-amber-100">Akun ini V1 untuk ${(t.daerah || []).length} daerah. Penugasannya ikut dilepas; hasil verifikasi yang sudah tersimpan tetap ada.</p>` : ''}
    </div>
    <p data-pesan class="mt-3 hidden rounded-2xl bg-rose-500/10 px-4 py-3 text-[13px] leading-[1.6] text-rose-100 ring-1 ring-rose-400/35"></p>
    <div class="mt-5 flex flex-wrap justify-end gap-3">
      <button type="button" data-aksi="tutup" class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10">Batal</button>
      <button type="button" data-aksi="hapus" class="rounded-full bg-rose-500 px-5 py-2.5 text-[13px] font-semibold text-white disabled:opacity-50">Hapus akun</button>
    </div>
  </div>`;
  const pesan = lapis.querySelector('[data-pesan]');
  const tombol = lapis.querySelector('[data-aksi="hapus"]');
  const tutup = () => { document.removeEventListener('keydown', esc); lapis.remove(); };
  const esc = e => { if (e.key === 'Escape' && !tombol.disabled) tutup(); };

  lapis.addEventListener('click', async e => {
    if (e.target === lapis && !tombol.disabled) return tutup();
    const aksi = e.target.closest('[data-aksi]');
    if (!aksi) return;
    if (aksi.dataset.aksi === 'tutup') return tutup();
    if (aksi.dataset.aksi !== 'hapus') return;
    tombol.disabled = true; tombol.textContent = 'Menghapus…';
    let hasil;
    try { hasil = await store.hapusPeserta(a.pid); }
    catch (ex) {
      tombol.disabled = false; tombol.textContent = 'Hapus akun';
      pesan.textContent = 'Gagal menghapus: ' + (ex.code || ex.message);
      pesan.classList.remove('hidden');
      return;
    }
    AKUN = AKUN.filter(x => x.pid !== a.pid);
    tutup();
    const akunMasuk = !hasil || hasil.akunMasuk !== false;
    if (typeof toast === 'function') {
      toast(akunMasuk ? `Akun ${a.nama} dihapus.`
        : `Profil ${a.nama} dihapus, tetapi akun masuknya belum: ${(hasil.galat && hasil.galat.message) || 'fungsi server akun tidak menjawab'}.`);
    }
    if (t && window.KONF && window.KONF.lepasTugas) {
      try { await window.KONF.lepasTugas(t.email); return; }
      catch (ex) { if (typeof toast === 'function') toast('Penugasan V1 belum terlepas: ' + (ex.code || ex.message)); }
    }
    gambar();
  });
  document.addEventListener('keydown', esc);
  document.body.appendChild(lapis);
  lapis.querySelector('[data-aksi="tutup"]').focus();
}

/** Petugas yang masuk dengan sandi sementara wajib membuat sandi baru. */
function wajibGanti() {
  return new Promise(selesai => {
    const lapis = document.createElement('div');
    lapis.className = 'konf-dialog';
    lapis.innerHTML = `<form class="konf-dialog__kotak" role="dialog" aria-modal="true" aria-labelledby="gantiJudul" novalidate>
      <h2 id="gantiJudul" class="text-[18px] font-semibold">Buat kata sandi baru</h2>
      <p class="mt-2 text-[13px] leading-[1.6] text-white/65">Anda masuk dengan kata sandi sementara dari admin. Buat kata sandi sendiri untuk melanjutkan.</p>
      <label class="mt-4 block"><span class="text-[12px] font-medium text-white/70">Kata sandi baru (minimal ${MIN_SANDI} karakter)</span>
        <input data-baru type="password" autocomplete="new-password" class="konf-input mt-1.5 min-h-[44px] w-full" /></label>
      <label class="mt-3 block"><span class="text-[12px] font-medium text-white/70">Ulangi kata sandi baru</span>
        <input data-ulang type="password" autocomplete="new-password" class="konf-input mt-1.5 min-h-[44px] w-full" /></label>
      <p data-pesan class="mt-3 hidden text-[13px] font-medium text-rose-300" role="alert"></p>
      <div class="mt-5 flex flex-wrap justify-end gap-3">
        <button type="button" data-aksi="keluar" class="rounded-full border border-white/20 px-5 py-2.5 text-[13px] font-medium text-white/85 transition hover:bg-white/10">Keluar</button>
        <button type="submit" class="rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-black disabled:opacity-50">Simpan kata sandi</button>
      </div>
    </form>`;
    const form = lapis.querySelector('form');
    const pesan = lapis.querySelector('[data-pesan]');
    const salah = m => { pesan.textContent = m; pesan.classList.remove('hidden'); };
    lapis.querySelector('[data-aksi="keluar"]').addEventListener('click', async () => {
      lapis.remove();
      if (typeof logout === 'function') await logout();
      selesai(false);
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const baru = lapis.querySelector('[data-baru]').value;
      const ulang = lapis.querySelector('[data-ulang]').value;
      if (baru.length < MIN_SANDI) return salah(`Kata sandi minimal ${MIN_SANDI} karakter.`);
      if (baru !== ulang) return salah('Kedua kata sandi tidak sama.');
      const tombol = form.querySelector('[type="submit"]');
      tombol.disabled = true; tombol.textContent = 'Menyimpan…';
      try {
        await store.gantiSandiSaya(baru);
        lapis.remove();
        if (typeof toast === 'function') toast('Kata sandi baru tersimpan.');
        selesai(true);
      } catch (ex) {
        tombol.disabled = false; tombol.textContent = 'Simpan kata sandi';
        salah(ex && ex.code === 'auth/requires-recent-login'
          ? 'Sesi sudah lama. Klik Keluar, lalu masuk lagi dengan kata sandi sementara.'
          : ex && ex.code === 'auth/weak-password' ? 'Kata sandi terlalu lemah. Pakai yang lebih panjang.'
          : 'Gagal menyimpan: ' + ((ex && (ex.code || ex.message)) || 'periksa koneksi.'));
      }
    });
    document.body.appendChild(lapis);
    lapis.querySelector('[data-baru]').focus();
  });
}

window.AKUN = {
  async isiPanel(wadah, tugas) {
    WADAH = wadah;
    TUGAS = tugas || [];
    if (!WADAH) return;
    WADAH.innerHTML = '<p class="glass rounded-3xl px-5 py-4 text-[13px] text-white/55">Memuat akun petugas PFID…</p>';
    GALAT = '';
    try { await muat(); }
    catch (e) { GALAT = 'Daftar akun tidak terbaca: ' + (e.code || e.message); }
    if (WADAH === wadah) gambar();
  },
  bukaSandi,
  bukaHapus,
  wajibGanti
};
})();
