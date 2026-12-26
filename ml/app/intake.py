"""Hayvan girisi parcalama tahmini (/predict/intake).

Sozlesme: docs/hayvan-girisi-gorev-dosyasi.md Bolum 4.5; hesap: Bolum 6.1 adim 4-8.
Dana eklentisi: docs/main-kontrol-raporu-ve-faz4-gorev-dosyasi.md Bolum 3.3.

Oranlar float ile hesaplanir; karkas ve parca kg degerleri Decimal'dir. Disariya kg 3, oran
4 ondalikli string verilir.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal
from itertools import product

import numpy as np
import pandas as pd

from oracle.decimal_utils import dstr, qty3, ratio4
from oracle.rounding import distribute

from . import model_store
from .conformal import finite_sample_quantile
from .datasets import BEEF_BONE_PART, BEEF_MEAT_PARTS, BEEF_PARTS, CUTTING_PARTS
from .models.intake_beef_ridge import DressingBeefRidge, IntakeCuttingBeefBonelessRidge, IntakeCuttingBeefRidge
from .models.intake_ridge import OBSERVATION_VALUES, DressingRidge, IntakeCuttingRidge

# Parca sirasi sozlesmede sabittir ve mevcut parcalama gorevindekiyle aynidir.
INTAKE_PARTS: tuple[str, ...] = tuple(CUTTING_PARTS)
SPECIES_PARTS: dict[str, tuple[str, ...]] = {"lamb": INTAKE_PARTS, "beef": tuple(BEEF_PARTS)}

# Gozlem alanlari; unknown_fields bu sirayla yazilir.
OBSERVATION_FIELDS: tuple[str, ...] = ("sex", "age_class", "fat_class")

INTAKE_COVERAGE = Decimal("0.80")
MAX_HISTORY = 50

# Tedarikci gecmisinden ogrenme: n kayitta duzeltmenin n/(n+k) kadari uygulanir; tedarikcinin
# kendi hatasi ancak yeterli kayit olunca kullanilir.
LEARNING_K = 5
OWN_ERROR_MIN_HISTORY = 10

SYNTHETIC_WARNING = "Model sentetik veriyle eğitildi; aralıklar gerçek kesimlerle daralacak."

def _beef_age_label(age: str, sex: str | None) -> str:
    if age == "young":
        return "Buzağı (<12 ay)"
    if age == "yearling":
        return "Düve (12–24 ay)" if sex == "female" else "Dana (12–24 ay)"
    if sex == "female":
        return "İnek (24+ ay)"
    if sex == "male":
        return "Tosun (24+ ay)"
    return "Sığır (24+ ay)"


BEEF_TYPICAL_WEIGHT_KG: dict[str, dict[str, tuple[Decimal, Decimal]]] = {
    "carcass": {
        "young": (Decimal("80"), Decimal("280")),
        "yearling": (Decimal("190"), Decimal("460")),
        "adult": (Decimal("280"), Decimal("700")),
    },
    "live": {
        "young": (Decimal("150"), Decimal("500")),
        "yearling": (Decimal("350"), Decimal("820")),
        "adult": (Decimal("500"), Decimal("1250")),
    },
}


def _weight_age_warning(inp: IntakeInput) -> str | None:
    if inp.species != "beef":
        return None
    age = inp.observations.get("age_class")
    if age not in BEEF_TYPICAL_WEIGHT_KG[inp.mode]:
        return None
    weight = inp.carcass_weight_kg if inp.mode == "carcass" else inp.live_weight_kg
    if weight is None:
        return None
    low, high = BEEF_TYPICAL_WEIGHT_KG[inp.mode][age]
    w_str = f"{weight:.1f}".replace(".", ",")
    label = "karkas ağırlığı" if inp.mode == "carcass" else "canlı ağırlık"
    age_label = _beef_age_label(age, inp.observations.get("sex"))
    if weight < low:
        return (
            f"Girilen {label} ({w_str} kg), seçilen yaş sınıfı ({age_label}) için "
            f"tipik aralığın ({int(low)}–{int(high)} kg) altında; yaş sınıfını veya yarım karkas girişini kontrol edin."
        )
    if weight > high:
        return (
            f"Girilen {label} ({w_str} kg), seçilen yaş sınıfı ({age_label}) için "
            f"tipik aralığın ({int(low)}–{int(high)} kg) üzerinde; yaş sınıfını veya tartımı kontrol edin."
        )
    return None


@dataclass(frozen=True)
class IntakeInput:
    mode: str  # "live" | "carcass"
    live_weight_kg: Decimal | None
    carcass_weight_kg: Decimal | None  # soguk esdegeri; donusturmeyi backend yapar
    observations: dict[str, str | None] = field(default_factory=dict)
    cutting_history: list[tuple[Decimal, dict[str, Decimal]]] = field(default_factory=list)  # (karkas, parcalar)
    dressing_history: list[tuple[Decimal, Decimal]] = field(default_factory=list)  # (canli, karkas)
    species: str = "lamb"
    carcass_kind: str | None = None  # yalniz dana: bone_in (bos ise) | boneless


@dataclass(frozen=True)
class RatioRange:
    """Hedef basina oran araligi (parcalar icin 7, randiman icin 1 eleman)."""

    low: np.ndarray
    mid: np.ndarray
    high: np.ndarray


def _combinations(
    observations: dict[str, str | None], frequencies: dict[str, dict[str, float]]
) -> tuple[list[dict[str, str]], np.ndarray]:
    """Bilinen alanlar sabit, bos alanlarin tum degerleri; agirlik = marjinal frekanslarin carpimi."""
    options = []
    for name, values in OBSERVATION_VALUES.items():
        known = observations.get(name)
        options.append([(known, 1.0)] if known is not None else [(v, frequencies[name][v]) for v in values])
    combos = list(product(*options))
    rows = [dict(zip(OBSERVATION_VALUES, (value for value, _ in combo))) for combo in combos]
    return rows, np.array([np.prod([weight for _, weight in combo]) for combo in combos])


class RatioPredictor:
    """Bir oran modelini "Bilmiyorum" destegi, tedarikci gecmisi ve aralikla sarar."""

    def __init__(
        self, model, quantiles: dict[str, float], sums_to_one: bool, spread: dict[str, float] | None = None
    ) -> None:
        self.model = model
        self.quantiles = np.array([quantiles[name] for name in model.targets])
        # Gercek kesimler arasi sapma (yalniz dana parcalari); sentetik hatanin gormedigi pay.
        self.spread = np.array([(spread or {}).get(name, 0.0) for name in model.targets])
        self.sums_to_one = sums_to_one

    def _ratios(self, weights: list[float], rows: list[dict[str, str]]) -> np.ndarray:
        """(agirlik, kombinasyon, hedef) boyutlu model ortalari."""
        df = pd.DataFrame([{self.model.weight_column: w, **row} for w in weights for row in rows])
        return self.model.predict_ratios(df).reshape(len(weights), len(rows), len(self.model.targets))

    def _learn(self, history: list[tuple[float, np.ndarray]]) -> tuple[np.ndarray, np.ndarray]:
        """Gecmisten orta duzeltmesi ve aralik yari genisligi."""
        n = len(history)
        # Orta, tedarikcinin gecmisinden n/(n+k) kadar ogrenilir; kesimler arasi sapmanin kalani aralikta durur.
        wide = self.quantiles + self.spread * LEARNING_K / (n + LEARNING_K)
        if n == 0:
            return np.zeros_like(self.quantiles), wide
        # Gecmis kayitlarinda gozlem alani yoktur: hepsi "Bilmiyorum" kabul edilir.
        rows, weights = _combinations({}, self.model.frequencies)
        predicted = np.einsum("c,nck->nk", weights, self._ratios([w for w, _ in history], rows))
        residuals = np.array([actual for _, actual in history]) - predicted
        shift = residuals.mean(axis=0) * n / (n + LEARNING_K)
        if n < OWN_ERROR_MIN_HISTORY:
            return shift, wide
        own = np.array([finite_sample_quantile(np.abs(column), INTAKE_COVERAGE) for column in (residuals - shift).T])
        return shift, np.minimum(wide, np.maximum(0.5 * self.quantiles, own))

    def predict(
        self, weight: float, observations: dict[str, str | None], history: list[tuple[float, np.ndarray]]
    ) -> RatioRange:
        rows, weights = _combinations(observations, self.model.frequencies)
        shift, half_width = self._learn(history)
        ratios = self._ratios([weight], rows)[0] + shift
        mid = np.clip(weights @ ratios, 0.0, 1.0)
        # Normalizasyon orta ve sinirlara ayni olcekle uygulanir; yoksa orta, araligin disina kayabilir.
        scale = 1.0 / mid.sum() if self.sums_to_one else 1.0
        mid = mid * scale
        low = np.clip(ratios.min(axis=0) * scale - half_width, 0.0, 1.0)
        high = np.clip(ratios.max(axis=0) * scale + half_width, 0.0, 1.0)
        return RatioRange(low=np.minimum(low, mid), mid=mid, high=np.maximum(high, mid))


def _dec(x: float) -> Decimal:
    return Decimal(repr(float(x)))


def _range(values: tuple[Decimal, Decimal, Decimal]) -> dict[str, str]:
    return dict(zip(("low", "mid", "high"), map(dstr, values)))


def _beef_history(
    kind: str, history: list[tuple[Decimal, dict[str, Decimal]]]
) -> list[tuple[float, np.ndarray]]:
    """Gecmis kesimleri istenen karkas turunun hedeflerine cevirir.

    Kemiksizde oranlar et parcalarinin kendi toplamina goredir, bu yuzden kemikli kayitlar da
    kullanilir. Kemikli tahminde kemik payi olmayan (kemiksiz) kayit bilgi tasimaz, atlanir.
    """
    out = []
    for carcass, parts in history:
        if kind == "boneless":
            total = sum(parts[p] for p in BEEF_MEAT_PARTS)
            if total > 0:
                out.append((float(carcass), np.array([float(parts[p] / total) for p in BEEF_MEAT_PARTS])))
        elif parts[BEEF_BONE_PART] > 0:
            out.append((float(carcass), np.array([float(parts[p] / carcass) for p in BEEF_PARTS])))
    return out


class IntakePredictor:
    def __init__(
        self,
        cutting: RatioPredictor,
        dressing: RatioPredictor,
        beef_cutting: dict[str, RatioPredictor],
        beef_dressing: RatioPredictor,
    ) -> None:
        self.cutting = cutting
        self.dressing = dressing
        self.beef_cutting = beef_cutting  # carcass_kind -> tahminci
        self.beef_dressing = beef_dressing

    @classmethod
    def load(cls) -> "IntakePredictor":
        """Commitlenmis modeller ve metadata.json'daki kantiller (python -m train.train_intake)."""
        metadata = model_store.load_metadata()

        def predictor(info, sums_to_one: bool) -> RatioPredictor:
            model = model_store.load(info.task, info.name)
            entry = metadata.get(f"{info.task}__{info.name}")
            if model is None or entry is None:
                raise RuntimeError(f"egitilmis model yok: {info.task}/{info.name} (python -m train.train_intake)")
            return RatioPredictor(model, entry["residual_quantiles"], sums_to_one, entry.get("real_cut_spread"))

        return cls(
            predictor(IntakeCuttingRidge.info, True),
            predictor(DressingRidge.info, False),
            {
                "bone_in": predictor(IntakeCuttingBeefRidge.info, True),
                "boneless": predictor(IntakeCuttingBeefBonelessRidge.info, True),
            },
            predictor(DressingBeefRidge.info, False),
        )

    def _carcass(
        self, inp: IntakeInput, dressing_predictor: RatioPredictor
    ) -> tuple[tuple[Decimal, Decimal, Decimal], dict[str, str] | None]:
        """Karkas low/mid/high ve canli modda randiman araligi."""
        if inp.mode == "carcass":
            if inp.carcass_weight_kg is None:
                raise ValueError("carcass modunda carcass_weight_kg zorunlu")
            carcass = qty3(inp.carcass_weight_kg)
            return (carcass, carcass, carcass), None
        if inp.mode != "live":
            raise ValueError(f"bilinmeyen mod: {inp.mode!r}")
        if inp.live_weight_kg is None:
            raise ValueError("live modunda live_weight_kg zorunlu")
        history = [(float(live), np.array([float(carcass / live)])) for live, carcass in inp.dressing_history]
        r = dressing_predictor.predict(float(inp.live_weight_kg), inp.observations, history)
        # Karkas, yanitta gosterilen (yuvarlanmis) randimanla hesaplanir: ekrandaki sayilar birbirini tutar.
        dressing = tuple(ratio4(_dec(v[0])) for v in (r.low, r.mid, r.high))
        return tuple(qty3(inp.live_weight_kg * d) for d in dressing), _range(dressing)

    def predict(self, inp: IntakeInput) -> dict[str, object]:
        if inp.species == "lamb":
            cutting, dressing_predictor, info = self.cutting, self.dressing, IntakeCuttingRidge.info
            history = [
                (float(carcass), np.array([float(parts[p] / carcass) for p in INTAKE_PARTS]))
                for carcass, parts in inp.cutting_history
            ]
        elif inp.species == "beef":
            kind = inp.carcass_kind or "bone_in"
            cutting, dressing_predictor = self.beef_cutting[kind], self.beef_dressing
            info = cutting.model.info
            history = _beef_history(kind, inp.cutting_history)
        else:
            raise ValueError(f"bilinmeyen tur: {inp.species!r}")

        (carcass_low, carcass_mid, carcass_high), dressing = self._carcass(inp, dressing_predictor)
        r = cutting.predict(float(carcass_mid), inp.observations, history)
        # Modelin hedefi olmayan parca (kemiksizde kemik_fire) sozlesmede sifir olarak yer alir.
        all_parts = SPECIES_PARTS[inp.species]
        position = {part: i for i, part in enumerate(cutting.model.targets)}

        # Ortalar toplami tam olarak carcass_mid olur; yuvarlama artigi en buyuk parcaya eklenir.
        # Cok kucuk karkaslarda (>=10 parcanin yarisi 0.001'e yuvarlandiginda) tek parcaya negatif
        # artik binebilir; toplam korunarak en buyuk pozitif parcadan 0.001 kaydirilir.
        mids = distribute(carcass_mid, [_dec(v) for v in r.mid], 3)
        step = Decimal("0.001")
        while any(m < 0 for m in mids):
            neg = next(i for i, m in enumerate(mids) if m < 0)
            pos = max(range(len(mids)), key=lambda i: (mids[i], -i))
            mids[neg] += step
            mids[pos] -= step
        parts = []
        for part in all_parts:
            i = position.get(part)
            if i is None:
                parts.append({"part": part, **_range((qty3(Decimal(0)),) * 3)})
                continue
            low, high = qty3(_dec(r.low[i]) * carcass_low), qty3(_dec(r.high[i]) * carcass_high)
            # Cok kucuk karkaslarda yuvarlama artigi ortayi sinirin disina itebilir.
            parts.append({"part": part, **_range((min(low, mids[i]), mids[i], max(high, mids[i])))})

        warnings = [SYNTHETIC_WARNING]
        if weight_warn := _weight_age_warning(inp):
            warnings.append(weight_warn)

        return {
            "model": {
                "name": info.name,
                "version": info.version,
                "coverage": dstr(INTAKE_COVERAGE),
                "synthetic": True,
            },
            "carcass": {
                **_range((carcass_low, carcass_mid, carcass_high)),
                "source": "given" if inp.mode == "carcass" else "predicted",
            },
            "dressing_ratio": dressing,
            "parts": parts,
            "unknown_fields": [f for f in OBSERVATION_FIELDS if inp.observations.get(f) is None],
            "supplier_history_used": {"cutting": len(history), "dressing": len(inp.dressing_history)},
            "warnings": warnings,
        }
