"""Hayvan girisi modelleri (docs/hayvan-girisi-gorev-dosyasi.md Bolum 6.1 adim 3).

- intake_ridge: karkas kg + gozlemler -> yedi parcanin ORANI (tek, cok ciktili Ridge)
- dressing_ridge: canli kg + gozlemler -> randiman (karkas / canli)

Tedarikci bilerek girdi degildir: tedarikci farki, istekte gelen gecmisten ogrenilir.
Modeller yalnizca bilinen gozlemlerle calisir; "Bilmiyorum" alanlari cagiran taraf tum
degerleri deneyerek cozer, bunun icin egitim verisindeki marjinal frekanslar modelde saklanir.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ..datasets import CUTTING_PARTS
from .base import DRESSING, INTAKE_CUTTING, ModelInfo
from .features import _one_hot

OBSERVATION_VALUES: dict[str, tuple[str, ...]] = {
    "sex": ("male", "female"),
    "age_class": ("young", "yearling", "adult"),
    "fat_class": ("lean", "medium", "fat"),
}


def _floats(df: pd.DataFrame, column: str) -> np.ndarray:
    return pd.to_numeric(df[column]).to_numpy(dtype=float)


class _IntakeRidge:
    """Ortak iskelet; alt sinif agirlik sutununu, hedef adlarini ve hedefleri verir."""

    info: ModelInfo
    weight_column: str
    targets: tuple[str, ...]

    def __init__(self) -> None:
        self.pipeline: Pipeline | None = None
        self.frequencies: dict[str, dict[str, float]] = {}
        self.weight_range: tuple[float, float] = (0.0, 0.0)

    def target_matrix(self, df: pd.DataFrame) -> np.ndarray:
        raise NotImplementedError

    def _features(self, df: pd.DataFrame) -> np.ndarray:
        # Egitimde gorulmeyen agirlikta dogrusal model anlamsiz (negatif) oran verebilir; en yakin sinir kullanilir.
        columns = [np.clip(_floats(df, self.weight_column), *self.weight_range)]
        for name, values in OBSERVATION_VALUES.items():
            if not df[name].isin(values).all():
                # Bos one-hot sessizce yanlis tahmin uretirdi.
                raise ValueError(f"{name} icin bilinmeyen deger")
            columns.append(_one_hot(df, name, list(values)))
        return np.column_stack(columns)

    def fit(self, df: pd.DataFrame) -> "_IntakeRidge":
        self.frequencies = {
            name: {v: float((df[name] == v).mean()) for v in values} for name, values in OBSERVATION_VALUES.items()
        }
        weights = _floats(df, self.weight_column)
        self.weight_range = (float(weights.min()), float(weights.max()))
        self.pipeline = Pipeline([("scaler", StandardScaler()), ("ridge", Ridge(alpha=1.0))])
        self.pipeline.fit(self._features(df), self.target_matrix(df))
        return self

    def predict_ratios(self, df: pd.DataFrame) -> np.ndarray:
        """Satir basina bir hayvan, sutun basina bir hedef (`targets` sirasiyla)."""
        if self.pipeline is None:
            raise RuntimeError("model egitilmedi")
        return self.pipeline.predict(self._features(df)).reshape(len(df), len(self.targets))


class IntakeCuttingRidge(_IntakeRidge):
    info = ModelInfo(INTAKE_CUTTING, "intake_ridge", "1.0.0", False)
    weight_column = "carcass_kg"
    targets = tuple(CUTTING_PARTS)

    def target_matrix(self, df: pd.DataFrame) -> np.ndarray:
        carcass = _floats(df, "carcass_kg")
        return np.column_stack([_floats(df, f"{p}_kg") / carcass for p in self.targets])


class DressingRidge(_IntakeRidge):
    info = ModelInfo(DRESSING, "dressing_ridge", "1.0.0", False)
    weight_column = "live_kg"
    targets = ("dressing_ratio",)

    def target_matrix(self, df: pd.DataFrame) -> np.ndarray:
        return (_floats(df, "carcass_kg") / _floats(df, "live_kg")).reshape(-1, 1)
