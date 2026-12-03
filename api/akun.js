/* ═══════════════════════════════════════════════════════════════════════
   POST /api/akun — tindakan admin atas akun Firebase Authentication

   Aplikasi berjalan di peramban, dan peramban tidak bisa mengganti kata
   sandi atau menghapus akun orang lain. Fungsi ini memakai Firebase Admin
   SDK untuk dua hal itu, dan hanya melayani akun admin.

     { aksi: 'sandi', uid, sandi }  kata sandi sementara untuk petugas PFID.
                                    peserta/{uid}.gantiSandi = true, sehingga
                                    aplikasi meminta sandi baru saat ia masuk.
     { aksi: 'hapus', uid }         hapus akun masuk (dokumennya dihapus
                                    aplikasi sendiri lebih dulu).
     { aksi: 'cek' }                hanya memastikan fungsi ini terpasang.

   Pemasangan (sekali): Firebase Console → Project settings → Service
   accounts → Generate new private key. Isi berkas JSON itu disimpan di
   Vercel sebagai variabel lingkungan FIREBASE_SERVICE_ACCOUNT, lalu deploy
   ulang. Lihat README.
   ═══════════════════════════════════════════════════════════════════════ */
const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

/* Sama dengan adminEmail() di firestore.rules. ADMIN_EMAILS (dipisah koma)
   menggantinya bila diisi di Vercel. */
const ADMIN = (process.env.ADMIN_EMAILS || 'pfidbidangjalan@gmail.com')
  .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const DOMAIN_PFID = 'pfid.monevdak.id';

function app() {
  if (getApps().length) return getApps()[0];
  const mentah = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!mentah) return null;
  return initializeApp({ credential: cert(JSON.parse(mentah)) });
}

const balas = (res, kode, isi) => res.status(kode).json(isi);

/** Petugas PFID: user id atau namanya memuat "jalan" (sama dengan aplikasi). */
const akunPfid = (email, nama) => {
  const id = String(email || '').toLowerCase().split('@')[0];
  return String(email || '').toLowerCase().endsWith('@' + DOMAIN_PFID) || /jalan/.test(id) || /jalan/i.test(String(nama || ''));
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return balas(res, 405, { pesan: 'Pakai POST.' });
  const a = app();
  if (!a) return balas(res, 503, { kode: 'belum-dipasang', pesan: 'FIREBASE_SERVICE_ACCOUNT belum diisi di Vercel.' });

  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  let saya;
  try { saya = await getAuth(a).verifyIdToken(token); }
  catch (e) { return balas(res, 401, { pesan: 'Sesi tidak sah. Masuk ulang sebagai admin.' }); }
  if (!saya.email || !ADMIN.includes(String(saya.email).toLowerCase())) {
    return balas(res, 403, { pesan: 'Hanya admin yang boleh melakukan ini.' });
  }

  const isi = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  if (isi.aksi === 'cek') return balas(res, 200, { ok: true });

  const uid = String(isi.uid || '');
  if (!uid) return balas(res, 400, { pesan: 'uid kosong.' });
  const auth = getAuth(a), db = getFirestore(a);

  if (isi.aksi === 'hapus') {
    if (uid === saya.uid) return balas(res, 400, { pesan: 'Akun admin tidak bisa dihapus dari sini.' });
    try { await auth.deleteUser(uid); }
    catch (e) { if (e.code !== 'auth/user-not-found') return balas(res, 500, { pesan: e.message }); }
    return balas(res, 200, { ok: true });
  }

  if (isi.aksi === 'sandi') {
    const sandi = String(isi.sandi || '');
    if (sandi.length < 8) return balas(res, 400, { pesan: 'Kata sandi sementara minimal 8 karakter.' });
    let pengguna;
    try { pengguna = await auth.getUser(uid); }
    catch (e) { return balas(res, 404, { pesan: 'Akun masuk untuk petugas ini tidak ditemukan di Authentication.' }); }
    const profil = await db.doc('peserta/' + uid).get();
    const nama = profil.exists ? profil.data().nama : pengguna.displayName;
    if (!akunPfid(pengguna.email, nama)) return balas(res, 403, { pesan: 'Sandi sementara hanya untuk akun petugas PFID.' });
    await auth.updateUser(uid, { password: sandi });
    await db.doc('peserta/' + uid).set({
      gantiSandi: true, sandiSementaraAt: FieldValue.serverTimestamp(), sandiSementaraOleh: saya.email
    }, { merge: true });
    return balas(res, 200, { ok: true, email: pengguna.email });
  }

  return balas(res, 400, { pesan: 'Aksi tidak dikenal.' });
};
