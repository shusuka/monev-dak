"""Bangkitkan template berita acara TW IV dari dua contoh notulensi Word.

    python -I scripts/build-ba-tw4-template.py "<contoh 100%.docx>" "<contoh bermasalah.docx>"

Menulis assets/ba-tw4-100.docx dan assets/ba-tw4-masalah.docx. Isi contoh
(Jl. Pattimura, "Sesuai/Tidak Sesuai", "( Isi dengan alasan ...)") diganti
penanda docxtemplater; kop, huruf, warna, lebar kolom, dan penomoran tidak
disentuh. Jalankan ulang bila contoh dari pusat berubah.

Penanda yang dipakai assets/berita-acara-tw4.js:
  hariTanggal, daerah, notulis1, notulis2
  progres[]      nama, input, output, fisik, keu
  umum[]         nama, l0..l6 (label baris), s0E s0R s0S s0K .. s6K, baris7
                 (jalan enam baris; baris ketujuh hanya tercetak bila baris7
                 benar, yaitu paket jembatan)
  kesimpulan[]   nama, k0..k5 (kesesuaian), c0..c5 (keterangan)   (100%)
  masalah[]      no, masalah, tl, tuntas, tidakTuntas            (bermasalah)
  catatan[]      satu butir per paragraf bernomor
"""
import copy
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

AKAR = Path(__file__).resolve().parent.parent
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'

# Gambar tanda tangan 2:1, lebar 1,45 inci (muat di kolom notulis 2410 twip).
TTD_CX, TTD_CY = 1325880, 662940
GAMBAR_TTD = (
    '<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"'
    ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
    ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'
    ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    '<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">'
    f'<wp:extent cx="{TTD_CX}" cy="{TTD_CY}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>'
    '<wp:docPr id="{n}900" name="Tanda tangan notulis {n}"/>'
    '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    '<pic:pic><pic:nvPicPr><pic:cNvPr id="{n}901" name="ttd{n}.png"/><pic:cNvPicPr/></pic:nvPicPr>'
    '<pic:blipFill><a:blip r:embed="rIdTtd{n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
    f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{TTD_CX}" cy="{TTD_CY}"/></a:xfrm>'
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>'
    '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
).replace('{', '{{').replace('}', '}}').replace('{{n}}', '{n}')

# PNG 1x1 transparan: isi bawaan slot tanda tangan.
import base64
PNG_KOSONG = base64.b64decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==')


def teks(e):
    return ''.join(t.text or '' for t in e.iter(W + 't'))


def isi_paragraf(p, nilai):
    """Teks paragraf diganti `nilai` dengan gaya run pertamanya."""
    runs = [r for r in p.findall(W + 'r') if r.find(W + 't') is not None]
    if not runs:
        r = ET.SubElement(p, W + 'r')
        ET.SubElement(r, W + 't')
        runs = [r]
    for r in runs[1:]:
        p.remove(r)
    t = runs[0].find(W + 't')
    t.text = nilai
    t.set('{http://www.w3.org/XML/1998/namespace}space', 'preserve')


def isi_sel(tc, nilai):
    """Sel berisi satu paragraf saja, bertuliskan `nilai`."""
    ps = tc.findall(W + 'p')
    for p in ps[1:]:
        tc.remove(p)
    isi_paragraf(ps[0], nilai)


def sel(tr):
    return tr.findall(W + 'tc')


W14 = '{http://schemas.microsoft.com/office/word/2010/wordml}'


def isi_umum(tbl):
    """Informasi Umum: label dan isian per slot, kolom pertama digabung.
    Enam baris contoh (jalan) ditambah satu baris salinan untuk item ketujuh
    paket jembatan, dibungkus {#baris7} sehingga hilang pada ruas jalan."""
    rows = tbl.findall(W + 'tr')[1:7]
    for i, tr in enumerate(rows):
        c = sel(tr)
        if i == 0:
            isi_sel(c[0], '{#umum}{nama}')
        isi_sel(c[1], '{l%d}' % i)
        for j, s in enumerate('ERSK'):
            isi_sel(c[2 + j], '{s%d%s}' % (i, s))
    baru = copy.deepcopy(rows[5])
    for p in baru.iter(W + 'p'):
        for a in (W14 + 'paraId', W14 + 'textId'):
            p.attrib.pop(a, None)
    c = sel(baru)
    isi_sel(c[1], '{#baris7}{l6}')
    for j, s in enumerate('ERSK'):
        isi_sel(c[2 + j], '{s6%s}' % s + ('{/baris7}{/umum}' if s == 'K' else ''))
    tbl.insert(list(tbl).index(rows[5]) + 1, baru)


def ubah(dok, jenis):
    body = dok.find(W + 'body')
    tabel = body.findall(W + 'tbl')

    # Informasi Rapat
    rapat = tabel[0].findall(W + 'tr')
    isi_sel(sel(rapat[0])[2], '{hariTanggal}')
    isi_sel(sel(rapat[2])[2], '{daerah}')
    p1, p2 = sel(rapat[3])[2].findall(W + 'p')[:2]
    isi_paragraf(p1, '{notulis1}')
    isi_paragraf(p2, '{notulis2}')

    # Progres kegiatan: satu baris per ruas
    baris = tabel[1].findall(W + 'tr')[2]
    for c, v in zip(sel(baris), ['{#progres}{nama}', '{input}', '{output}', '{fisik}', '{keu}{/progres}']):
        isi_sel(c, v)

    isi_umum(tabel[2])

    if jenis == '100':
        # Kesimpulan: kesesuaian enam item per ruas
        rows = tabel[3].findall(W + 'tr')[1:7]
        for i, tr in enumerate(rows):
            c = sel(tr)
            if i == 0:
                isi_sel(c[0], '{#kesimpulan}{nama}')
            isi_sel(c[2], '{k%d}' % i)
            isi_sel(c[3], '{c%d}' % i + ('{/kesimpulan}' if i == 5 else ''))
    else:
        # Permasalahan: satu baris contoh dipakai, sisanya dibuang
        t = tabel[3]
        rows = t.findall(W + 'tr')
        for tr in rows[3:]:
            t.remove(tr)
        for c, v in zip(sel(rows[2]), ['{#masalah}{no}', '{masalah}', '{tl}', '{tuntas}', '{tidakTuntas}{/masalah}']):
            isi_sel(c, v)

    # Catatan: paragraf bernomor diulang per butir; "2.", "3.", "..." dibuang
    anak = list(body)
    awal = next(i for i, e in enumerate(anak) if e.tag == W + 'p' and teks(e).strip().lower().startswith('di hadiri'))
    for e in anak[awal + 1:]:
        if e.tag != W + 'p' or teks(e).strip().lower().startswith('tim penyusun'):
            break
        body.remove(e)
    # paragraphLoop docxtemplater butuh tag buka dan tutup di paragrafnya
    # sendiri; keduanya ikut dibuang saat dirender, butirnya tetap bernomor.
    butir = anak[awal]
    letak = list(body).index(butir)
    buka, tutup = copy.deepcopy(butir), copy.deepcopy(butir)
    isi_paragraf(buka, '{#catatan}')
    isi_paragraf(butir, '{.}')
    isi_paragraf(tutup, '{/catatan}')
    body.insert(letak, buka)
    body.insert(letak + 2, tutup)

    # Tim penyusun: nama kedua notulis
    ttd = tabel[4].findall(W + 'tr')[2]
    isi_sel(sel(ttd)[0], '{notulis1}')
    isi_sel(sel(ttd)[1], '{notulis2}')

    # Baris kosong di atas nama: slot gambar tanda tangan kedua notulis.
    # Gambarnya word/media/ttd1.png dan ttd2.png; aplikasi menukar bytenya
    # dengan tanda tangan notulis (assets/ttd/*.png), atau membiarkannya
    # transparan bila tanda tangannya tidak ada.
    kosong = tabel[4].findall(W + 'tr')[1]
    for n, tc in enumerate(sel(kosong)[:2], start=1):
        ps = tc.findall(W + 'p')
        for p in ps[1:]:
            tc.remove(p)
        ps[0].append(ET.fromstring(GAMBAR_TTD.format(n=n)))


def bangun(sumber, tujuan, jenis):
    with zipfile.ZipFile(sumber) as z:
        asli = z.read('word/document.xml').decode('utf-8')
        dok = baca_dok(asli)
        ubah(dok, jenis)
        baru = tulis_dok(asli, dok)
        rels = z.read('word/_rels/document.xml.rels').decode('utf-8')
        tambahan = ''.join(
            f'<Relationship Id="rIdTtd{n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/ttd{n}.png"/>'
            for n in (1, 2) if f'rIdTtd{n}' not in rels)
        rels = rels.replace('</Relationships>', tambahan + '</Relationships>')
        with zipfile.ZipFile(tujuan, 'w', zipfile.ZIP_DEFLATED) as keluar:
            for info in z.infolist():
                if info.filename == 'word/document.xml':
                    data = baru.encode('utf-8')
                elif info.filename == 'word/_rels/document.xml.rels':
                    data = rels.encode('utf-8')
                else:
                    data = z.read(info.filename)
                keluar.writestr(info, data)
            for n in (1, 2):
                keluar.writestr(f'word/media/ttd{n}.png', PNG_KOSONG)
    print('ditulis', tujuan)


def baca_dok(asli):
    # ElementTree membuang deklarasi namespace yang tak terpakai, padahal
    # mc:Ignorable merujuknya. Tag pembuka aslinya dipasang kembali.
    for p, u in re.findall(r'xmlns:(\w+)="([^"]+)"', asli[:6000]):
        ET.register_namespace(p, u)
    return ET.fromstring(asli.encode('utf-8'))


def tulis_dok(asli, dok):
    baru = ET.tostring(dok, encoding='unicode')
    pembuka = re.match(r'<w:document[^>]*>', asli[asli.index('<w:document'):]).group(0)
    baru = re.sub(r'^<w:document[^>]*>', pembuka, baru, count=1)
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + baru


def tambal(berkas):
    """Ganti tabel Informasi Umum template yang sudah jadi ke bentuk slot
    (tanpa contoh asli dari pusat). Template yang sudah berslot dilewati."""
    with zipfile.ZipFile(berkas) as z:
        isi = {i.filename: (i, z.read(i.filename)) for i in z.infolist()}
    asli = isi['word/document.xml'][1].decode('utf-8')
    if '{l0}' in asli:
        print('sudah berslot', berkas)
        return
    dok = baca_dok(asli)
    tbl = next(t for t in dok.find(W + 'body').findall(W + 'tbl') if '{#umum}' in teks(t))
    isi_umum(tbl)
    with zipfile.ZipFile(berkas, 'w', zipfile.ZIP_DEFLATED) as keluar:
        for nama, (info, data) in isi.items():
            keluar.writestr(info, tulis_dok(asli, dok).encode('utf-8') if nama == 'word/document.xml' else data)
    print('ditambal', berkas)


if __name__ == '__main__':
    if sys.argv[1:] == ['--tambal']:
        for jenis in ('100', 'masalah'):
            tambal(AKAR / 'assets' / f'ba-tw4-{jenis}.docx')
        sys.exit()
    if len(sys.argv) < 3:
        sys.exit('pakai: build-ba-tw4-template.py <contoh 100%.docx> <contoh bermasalah.docx>\n'
                 '       build-ba-tw4-template.py --tambal   (template yang ada, tabel Informasi Umum saja)')
    bangun(sys.argv[1], AKAR / 'assets' / 'ba-tw4-100.docx', '100')
    bangun(sys.argv[2], AKAR / 'assets' / 'ba-tw4-masalah.docx', 'masalah')
