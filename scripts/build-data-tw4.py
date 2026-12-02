"""Bangkitkan assets/data-tw4.js dari ekspor eMonitoring "FisikJalan.xlsx".

    python -I scripts/build-data-tw4.py FisikJalan.xlsx "27 November 2026" "Kertas Kerja.xlsx"

Argumen kedua adalah tanggal tarikan eMon yang ditampilkan ke pemda.

Ekspor ini tidak memuat nilai kontrak dan kelengkapan tenaga kerja, jadi
keduanya diambil dari data TW III (assets/data-tw3.js) untuk ruas yang sama.
Baris tanpa provinsi/kabupaten dicocokkan lewat kode ruas pada data TW III.
Hanya menu Penanganan Jalan dan Penanganan Jembatan yang dipakai; baris
penunjang (konsultan, perjalanan dinas) dilewati, sama seperti TW III.
"""
import html
import json
import re
import sys
from pathlib import Path

import openpyxl

AKAR = Path(__file__).resolve().parent.parent


def slug(s):
    s = re.sub(r'[^a-z0-9 ]', '', str(s or '').lower()).strip()
    return re.sub(r'\s+', '-', s)


def baca_js(nama, var):
    teks = (AKAR / 'assets' / nama).read_text(encoding='utf-8')
    m = re.search(r'window\.' + var + r'\s*=\s*(\{.*\});?\s*$', teks, re.S)
    return json.loads(m.group(1))


def baca_kertas_kerja(berkas):
    """Kolom A..J kertas kerja rakor, dikunci dengan id ruas."""
    ws = openpyxl.load_workbook(berkas, read_only=True, data_only=True).worksheets[0]
    hasil = {}
    for i, r in enumerate(ws.iter_rows(min_row=6, max_col=10, values_only=True)):
        if not r[4]:
            continue
        kode = str(r[4]).split(' - ')[0].strip()
        rid = kode + ('-jbt' if 'Jembatan' in str(r[3] or '') else '-ls')
        hasil[rid] = {'urut': i, 'prov': r[0] or '', 'daerah': r[1] or '', 'tem': r[2] or '', 'det': str(r[4]),
                      'rin': r[3] or '', 'hs': angka(r[7]), 'ket': str(r[9] or '')}
    return hasil


def foto_emon(v):
    v = str(v or '').strip().lower()
    return 1 if v == 'ada' else 0 if v else None


def angka(v):
    if v in (None, '', 'NULL'):
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def bulat(n, d=2):
    return None if n is None else round(n, d)


def main():
    if len(sys.argv) < 3:
        sys.exit('pakai: build-data-tw4.py <FisikJalan.xlsx> "<tanggal eMon>" [<kertas kerja.xlsx>]')
    berkas, tgl_emon = sys.argv[1], sys.argv[2]
    # Tanpa berkas kertas kerja, kolom kk diambil dari data-tw4.js yang sudah
    # ada: tarikan eMon baru tidak mengubah tematik, harga satuan, dan urutan.
    if len(sys.argv) > 3:
        kk = baca_kertas_kerja(sys.argv[3])
    else:
        kk = {r['id']: r['kk'] for d in baca_js('data-tw4.js', 'DATA_TW4').values() for r in d['ruas'] if r.get('kk')}

    tw3 = baca_js('data-tw3.js', 'DATA_TW3')
    ruas3 = {r['id']: (k, r) for k, d in tw3.items() for r in d['ruas']}

    wb = openpyxl.load_workbook(berkas, read_only=True, data_only=True)
    baris = list(wb.worksheets[0].iter_rows(values_only=True))
    kepala = [str(h or '') for h in baris[0]]
    kol = {h: i for i, h in enumerate(kepala)}
    kol_kecil = {h.lower(): i for i, h in enumerate(kepala)}

    def ambil(r, nama):
        # Nama kolom ekspor eMon berganti huruf besar-kecil antar tarikan
        # (tglded / tglDED); kolom yang tidak ada dibaca kosong.
        i = kol.get(nama, kol_kecil.get(nama.lower()))
        return r[i] if i is not None else None

    # Baris berprovinsi lebih dulu: beberapa baris tanpa provinsi di awal
    # ekspor adalah salinan ruas yang sama dengan angka nol.
    data = sorted(baris[1:], key=lambda r: not ambil(r, 'Provinsi'))
    hasil, lewat, sudah = {}, [], set()
    for r in data:
        menu = str(ambil(r, 'Menu') or '')
        if menu.startswith('01'):
            akhiran, rin = 'ls', 'Penanganan Long Segment'
        elif menu.startswith('02'):
            akhiran, rin = 'jbt', 'Penggantian Jembatan'
        else:
            continue
        sistem = str(ambil(r, 'Sistem') or '')
        kode, _, nama = sistem.partition(' - ')
        kode = kode.strip()
        rid = f'{kode}-{akhiran}'
        lama = ruas3.get(rid)
        if rid in sudah:
            continue

        # Ejaan daerah di ekspor eMon tidak selalu sama dengan wilayah.js
        # ("Kota Pare Pare", "Kab. Kep. Siau ..."), jadi kode ruas TW III
        # yang dipakai lebih dulu.
        kab = re.sub(r'^kab\.\s*', '', str(ambil(r, 'Kab/Kota') or ''), flags=re.I).strip()
        kunci = lama[0] if lama else slug(kab)
        if kunci not in tw3:
            lewat.append(f'{ambil(r, "No")}: {sistem} ({ambil(r, "Kab/Kota")})')
            continue
        sudah.add(rid)
        d = hasil.setdefault(kunci, {'prov': tw3[kunci]['prov'], 'kab': tw3[kunci]['kab'], 'ruas': []})

        pagu = angka(ambil(r, 'Dana DAK'))
        real = angka(ambil(r, 'Realisasi TW IV'))
        fisik = angka(ambil(r, 'Fisik TW IV (%)'))
        r3 = lama[1] if lama else None
        lk3 = r3['lk'] if r3 else [0, 0, 0, 0]
        tglpho = str(ambil(r, 'tglpho') or '')[:10]
        ada = lambda nama: 1 if ambil(r, nama) else 0
        k = kk.get(rid, {})
        d['ruas'].append({
            'id': rid, 'rin': rin, 'nama': html.unescape(nama).strip(), 'kode': kode,
            'vol': angka(ambil(r, 'Kuantitas Output')), 'sat': ambil(r, 'Satuan Output') or '',
            'pagu': pagu,
            'e': {
                'fisik': bulat(fisik) if fisik is not None else 0,
                'keu': bulat(real / pagu * 100) if real and pagu else 0,
                'kontrak': r3['e']['kontrak'] if r3 else None,
                'real': real or 0,
                'pho': 'BA PHO terunggah' if tglpho else '',
            },
            # Angka TW III dari ekspor yang sama, untuk melihat kenaikannya.
            'e3': {'fisik': bulat(angka(ambil(r, 'Fisik TW III (%)')) or 0),
                   'real': angka(ambil(r, 'Realisasi TW III')) or 0},
            # Kelengkapan eMon, urutan kolom P..V kertas kerja: ada tanggal unggah
            # berarti lengkap. Tenaga kerja tidak ada di ekspor, jadi dari TW III.
            'lk': [ada('tglkontrak'), ada('tglDED'), ada('tglDEDKontrak'), ada('tglABD'),
                   1 if tglpho else 0, ada('tglJustifikasiTeknis'), lk3[2]],
            # Status verifikasi dokumen di eMon, sejajar dengan lk (kosong bila
            # ekspor tidak memuatnya): Terverifikasi / Revisi / Belum Upload.
            'stl': [ambil(r, 'Status Kontrak') or '', ambil(r, 'Status DED') or '',
                    ambil(r, 'Status DED Kontrak') or '', '', ambil(r, 'Status PHO') or '',
                    ambil(r, 'Status Jastek') or '', ''],
            # Foto 0/50/100% menurut eMon: 1 = ada, 0 = belum, null = tak diketahui.
            'foto': [foto_emon(ambil(r, f'Foto {x}%')) for x in (0, 50, 100)],
            'kes': r3['tw2'] if r3 else ['', '', '', '', '', ''],
            # Kolom kertas kerja yang tidak ada di ekspor eMon.
            'kk': {'urut': k.get('urut', 9999), 'prov': k.get('prov', ''), 'daerah': k.get('daerah', ''),
                   'tem': k.get('tem', ''), 'det': k.get('det', ''), 'rin': k.get('rin', ''), 'hs': k.get('hs'), 'ket': k.get('ket', '')},
        })

    for d in hasil.values():
        d['ruas'].sort(key=lambda x: (x['rin'] != 'Penanganan Long Segment', x['kode']))

    jumlah = sum(len(d['ruas']) for d in hasil.values())
    isi = (
        '/* Data ruas DAK Fisik Jalan TA 2026 untuk konfirmasi Triwulan IV.\n'
        '   Dibangkitkan oleh scripts/build-data-tw4.py dari ekspor eMonitoring\n'
        f'   "FisikJalan.xlsx" (tarikan {tgl_emon}): {len(hasil)} daerah, {jumlah} ruas.\n'
        '     e   = angka eMon TW IV (fisik %, keuangan % thd pagu, nilai kontrak\n'
        '           dari data TW III, realisasi, status BA PHO)\n'
        '     e3  = fisik dan realisasi TW III dari ekspor yang sama\n'
        '     lk  = kelengkapan eMon [kontrak, DED/RAB RK, DED/RAB kontrak, as build\n'
        '           drawing, PHO, justifikasi teknis, tenaga kerja], 1 = lengkap\n'
        '     stl = status verifikasi dokumen di eMon, sejajar dengan lk\n'
        '     foto= foto 0/50/100% di eMon, 1 = ada, 0 = belum upload\n'
        '     kk  = kolom kertas kerja rakor (urutan baris, tematik, rincian,\n'
        '           harga satuan, keterangan) dari berkas kertas kerja\n'
        '     kes = kesesuaian item hasil rakor sebelumnya (cadangan bila\n'
        '           verifikasi TW III belum terbaca)\n'
        '   Jangan ubah `id` ruas setelah pemda mulai mengonfirmasi. */\n'
        f'window.TGL_EMON_TW4 = {json.dumps(tgl_emon)};\n'
        'window.DATA_TW4 = ' + json.dumps(hasil, ensure_ascii=False, separators=(',', ':')) + ';\n'
    )
    (AKAR / 'assets' / 'data-tw4.js').write_text(isi, encoding='utf-8')
    print(f'{len(hasil)} daerah, {jumlah} ruas ditulis ke assets/data-tw4.js')
    for x in lewat:
        print('dilewati:', x)


if __name__ == '__main__':
    main()
