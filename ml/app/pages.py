"""Yuklenen belgeyi asistanin okuyacagi sayfa goruntulerine cevirir (backend/internal/assistant/invoice.go).

PDF sayfalari goruntu olur; fotograf EXIF yonune gore dondurulur ve kucultulur. Metin cikarimi YAPMAZ.
"""
from __future__ import annotations

import io

from PIL import Image, ImageOps

MAX_PAGES = 10
_LONG_SIDE = 2200  # A4 icin ~190 DPI: kucuk yazi okunur, istek model servislerinin sinirini asmaz


class UnreadableDocumentError(Exception):
    """Belge acilamadi ya da cok uzun."""


def render_pages(content: bytes) -> list[bytes]:
    try:
        images = _pdf_pages(content) if content[:5] == b"%PDF-" else [_upright(Image.open(io.BytesIO(content)))]
        return [_jpeg(img) for img in images]
    except UnreadableDocumentError:
        raise
    except Exception as e:  # bozuk/sifreli PDF, bozuk goruntu
        raise UnreadableDocumentError(f"belge acilamadi: {e}") from e


def _pdf_pages(content: bytes) -> list[Image.Image]:
    import pypdfium2 as pdfium

    pdf = pdfium.PdfDocument(content)
    try:
        if len(pdf) > MAX_PAGES:
            raise UnreadableDocumentError(f"belge en fazla {MAX_PAGES} sayfa olabilir, bu belge {len(pdf)} sayfa")
        return [page.render(scale=_LONG_SIDE / max(page.get_size())).to_pil().convert("RGB") for page in pdf]
    finally:
        pdf.close()


def _upright(img: Image.Image) -> Image.Image:
    img = ImageOps.exif_transpose(img)
    if img.has_transparency_data:
        rgba = img.convert("RGBA")
        img = Image.alpha_composite(Image.new("RGBA", rgba.size, "white"), rgba)  # saydam zemin siyaha donmesin
    return img.convert("RGB")


def _jpeg(img: Image.Image) -> bytes:
    img.thumbnail((_LONG_SIDE, _LONG_SIDE))
    out = io.BytesIO()
    img.save(out, "JPEG", quality=88)
    return out.getvalue()
