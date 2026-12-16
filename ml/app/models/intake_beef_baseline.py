"""Dana icin egitimsiz temel tahmin: Excel "Tum Tosun" kalkulasyonundaki oranlar, sabit araliklarla.

Ogrenen modellerle ayni arayuzu uygular (targets, weight_column, frequencies, predict_ratios,
target_matrix); gozlemlere ve agirliga tepki vermez, tedarikci gecmisinden ogrenme calisir.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from ..datasets import BEEF_BONE_PART, BEEF_MEAT_PARTS, BEEF_PARTS
from .base import ModelInfo

# Kemiksiz karkasta parca oranlari (toplam 1).
MEAT_SHARE = {
    "bonfile": 0.05, "antrikot": 0.10, "roastbeef": 0.10, "but": 0.15, "dos": 0.15,
    "kaburga": 0.10, "onkol": 0.10, "boyun": 0.15, "kiymalik": 0.10,
}
# Kemikli karkasta kemik + fire payi: 1.200 kg kemikli, 1.000 kg et.
BONE_SHARE = 1 / 6
DRESSING_RATIO = 0.55

FREQUENCIES = {
    "sex": {"male": 0.5, "female": 0.5},
    "age_class": {"young": 0.2, "yearling": 0.5, "adult": 0.3},
    "fat_class": {"lean": 0.3, "medium": 0.5, "fat": 0.2},
}


class ConstantRatios:
    def __init__(self, weight_column: str, ratios: dict[str, float], source_column) -> None:
        self.weight_column = weight_column
        self.targets = tuple(ratios)
        self.frequencies = FREQUENCIES
        self._ratios = np.array(list(ratios.values()))
        self._source_column = source_column

    def predict_ratios(self, df: pd.DataFrame) -> np.ndarray:
        return np.tile(self._ratios, (len(df), 1))

    def target_matrix(self, df: pd.DataFrame) -> np.ndarray:
        return self._source_column(df, self.targets)


def _part_ratios(df: pd.DataFrame, targets: tuple[str, ...]) -> np.ndarray:
    kg = np.column_stack([pd.to_numeric(df[f"{p}_kg"]).to_numpy(dtype=float) for p in targets])
    return kg / kg.sum(axis=1, keepdims=True)


def _dressing(df: pd.DataFrame, targets: tuple[str, ...]) -> np.ndarray:
    live = pd.to_numeric(df["live_kg"]).to_numpy(dtype=float)
    return (pd.to_numeric(df["carcass_kg"]).to_numpy(dtype=float) / live).reshape(-1, 1)


INFO = ModelInfo("intake_cutting_beef", "intake_beef_baseline", "1.0.0", True)


def bone_in():
    ratios = {p: MEAT_SHARE[p] * (1 - BONE_SHARE) for p in BEEF_MEAT_PARTS} | {BEEF_BONE_PART: BONE_SHARE}
    model = ConstantRatios("carcass_kg", {p: ratios[p] for p in BEEF_PARTS}, _part_ratios)
    return model, {p: max(0.01, 0.20 * r) for p, r in ratios.items()}


def boneless():
    model = ConstantRatios("carcass_kg", {p: MEAT_SHARE[p] for p in BEEF_MEAT_PARTS}, _part_ratios)
    return model, {p: max(0.01, 0.20 * r) for p, r in MEAT_SHARE.items()}


def dressing():
    return ConstantRatios("live_kg", {"dressing_ratio": DRESSING_RATIO}, _dressing), {"dressing_ratio": 0.05}
