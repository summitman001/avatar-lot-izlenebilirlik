"""Hayvan girisi parcalama tahmini (/predict/intake).

Sozlesme: docs/hayvan-girisi-gorev-dosyasi.md Bolum 4.5. Bu surum SAHTE (stub) yanittir: sabit
oranlarla calisir, egitilmis modele ve tedarikci gecmisine bakmaz. Diger ekip uyeleri gercek
model gelene kadar bu yanita gore gelistirir; gercek modelde sayilar degisir, sekil degismez.

Tum degerler Decimal ile hesaplanir; disariya kg 3, oran 4 ondalikli string verilir.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal

from oracle.decimal_utils import dstr, qty3, ratio4
from oracle.rounding import distribute

from .datasets import CUTTING_PARTS

# Parca sirasi sozlesmede sabittir ve mevcut parcalama gorevindekiyle aynidir.
INTAKE_PARTS: tuple[str, ...] = tuple(CUTTING_PARTS)

# Gozlem alanlari; unknown_fields bu sirayla yazilir.
OBSERVATION_FIELDS: tuple[str, ...] = ("sex", "age_class", "fat_class")

INTAKE_COVERAGE = Decimal("0.80")
MAX_HISTORY = 50

SYNTHETIC_WARNING = "Model sentetik veriyle eğitildi; aralıklar gerçek kesimlerle daralacak."

STUB_MODEL_NAME = "intake_stub"
STUB_MODEL_VERSION = "0.1.0"

# Stub parca oranlari (toplami 1).
BASE_RATIO: dict[str, Decimal] = {
    "but": Decimal("0.31"),
    "kol": Decimal("0.17"),
    "sirt": Decimal("0.105"),
    "kaburga": Decimal("0.12"),
    "gerdan": Decimal("0.085"),
    "kiyma": Decimal("0.10"),
    "fire": Decimal("0.11"),
}

# Stub randiman araligi (canli mod) ve parca araligi carpanlari.
STUB_DRESSING = (Decimal("0.46"), Decimal("0.48"), Decimal("0.50"))
STUB_PART_LOW = Decimal("0.94")
STUB_PART_HIGH = Decimal("1.06")


@dataclass(frozen=True)
class IntakeInput:
    mode: str  # "live" | "carcass"
    live_weight_kg: Decimal | None
    carcass_weight_kg: Decimal | None  # soguk esdegeri; donusturmeyi backend yapar
    observations: dict[str, str | None] = field(default_factory=dict)
    cutting_history_count: int = 0
    dressing_history_count: int = 0


def _range(low: Decimal, mid: Decimal, high: Decimal, fmt) -> dict[str, str]:
    return {"low": dstr(fmt(low)), "mid": dstr(fmt(mid)), "high": dstr(fmt(high))}


def _parts(carcass_low: Decimal, carcass_mid: Decimal, carcass_high: Decimal) -> list[dict[str, str]]:
    # Ortalar toplami tam olarak carcass_mid olur; yuvarlama artigi en buyuk parcaya (but) eklenir.
    mids = distribute(carcass_mid, [BASE_RATIO[p] for p in INTAKE_PARTS], 3)
    out = []
    for p, mid in zip(INTAKE_PARTS, mids):
        low = qty3(BASE_RATIO[p] * carcass_low * STUB_PART_LOW)
        high = qty3(BASE_RATIO[p] * carcass_high * STUB_PART_HIGH)
        # Cok kucuk karkaslarda yuvarlama artigi ortayi sinirin disina itebilir; low <= mid <= high korunur.
        out.append({"part": p, "low": dstr(min(low, mid)), "mid": dstr(mid), "high": dstr(max(high, mid))})
    return out


def predict_stub(inp: IntakeInput) -> dict[str, object]:
    """Sozlesme Bolum 4.5'teki stub davranisi."""
    if inp.mode == "carcass":
        if inp.carcass_weight_kg is None:
            raise ValueError("carcass modunda carcass_weight_kg zorunlu")
        c = qty3(inp.carcass_weight_kg)
        carcass_low = carcass_mid = carcass_high = c
        carcass = {**_range(c, c, c, qty3), "source": "given"}
        dressing = None
    elif inp.mode == "live":
        if inp.live_weight_kg is None:
            raise ValueError("live modunda live_weight_kg zorunlu")
        live = inp.live_weight_kg
        d_low, d_mid, d_high = STUB_DRESSING
        carcass_low, carcass_mid, carcass_high = qty3(live * d_low), qty3(live * d_mid), qty3(live * d_high)
        carcass = {**_range(carcass_low, carcass_mid, carcass_high, qty3), "source": "predicted"}
        dressing = _range(d_low, d_mid, d_high, ratio4)
    else:
        raise ValueError(f"bilinmeyen mod: {inp.mode!r}")

    return {
        "model": {
            "name": STUB_MODEL_NAME,
            "version": STUB_MODEL_VERSION,
            "coverage": dstr(INTAKE_COVERAGE),
            "synthetic": True,
        },
        "carcass": carcass,
        "dressing_ratio": dressing,
        "parts": _parts(carcass_low, carcass_mid, carcass_high),
        "unknown_fields": [f for f in OBSERVATION_FIELDS if inp.observations.get(f) is None],
        "supplier_history_used": {
            "cutting": inp.cutting_history_count,
            "dressing": inp.dressing_history_count,
        },
        "warnings": [SYNTHETIC_WARNING],
    }
