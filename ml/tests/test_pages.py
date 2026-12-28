"""Belge -> sayfa goruntusu (app/pages.py): asistan belgeyi dik ve makul boyda gorur."""
import base64
import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import pages
from app.main import app
from invoicegen.cli import build_efatura, build_efatura_pdf


def _sizes(content):
    return [Image.open(io.BytesIO(p)).size for p in pages.render_pages(content)]


def _save(img, fmt, **kw):
    buf = io.BytesIO()
    img.save(buf, fmt, **kw)
    return buf.getvalue()


def test_dijital_ve_taranmis_pdf_sayfa_goruntusu_olur():
    for pdf in (build_efatura_pdf(), _save(build_efatura().convert("RGB"), "PDF", resolution=200)):
        (w, h), = _sizes(pdf)
        assert h == 2200 and w < h
        page = Image.open(io.BytesIO(pages.render_pages(pdf)[0])).convert("L")
        assert page.getextrema()[0] < 100  # bos sayfa degil


def test_yan_duran_telefon_fotografi_dikilir_ve_kucultulur():
    exif = Image.Exif()
    exif[0x0112] = 6
    assert _sizes(_save(Image.new("RGB", (4000, 3000), "white"), "JPEG", exif=exif)) == [(1650, 2200)]
    assert _sizes(_save(Image.new("RGBA", (300, 200), (0, 0, 0, 0)), "PNG")) == [(300, 200)]  # buyutulmez
    png = pages.render_pages(_save(Image.new("RGBA", (300, 200), (0, 0, 0, 0)), "PNG"))[0]
    assert Image.open(io.BytesIO(png)).getpixel((5, 5)) == (255, 255, 255)


def test_acilamayan_veya_uzun_belge_reddedilir():
    with TestClient(app) as client:
        ok = client.post("/render/document", files={"file": ("f.pdf", build_efatura_pdf())})
        assert ok.status_code == 200 and base64.b64decode(ok.json()["pages"][0])[:2] == b"\xff\xd8"
        assert client.post("/render/document", files={"file": ("f.pdf", b"%PDF-1.4 bozuk")}).status_code == 422
    blank = Image.new("RGB", (50, 50))
    long_pdf = _save(blank, "PDF", save_all=True, append_images=[blank] * pages.MAX_PAGES)
    with pytest.raises(pages.UnreadableDocumentError, match="en fazla 10 sayfa"):
        pages.render_pages(long_pdf)
