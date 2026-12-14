"""Tedarikci gecmisinin etkisi: aralik genisligi, kapsama ve ortanin yanliligi.

Egitimde kullanilmayan hayvanlarla olculur: ayni uretec, baska tohum. Testler ve rapor ayni
fonksiyonu kullanir.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from app.intake import OBSERVATION_FIELDS, RatioPredictor
from data import generate_intake

HOLDOUT_SEED = 20261210
HOLDOUT_ANIMALS = 4000


@dataclass(frozen=True)
class LearningResult:
    width: np.ndarray  # hedef basina ortalama aralik genisligi (oran)
    coverage: np.ndarray
    bias: np.ndarray  # |ortalama tahmin - ortalama gercek|


def holdout(supplier: str) -> pd.DataFrame:
    df = pd.DataFrame(generate_intake.generate(HOLDOUT_SEED, HOLDOUT_ANIMALS))
    return df[df.supplier_id == supplier].reset_index(drop=True)


def measure(
    predictor: RatioPredictor, animals: pd.DataFrame, n_history: int, repeats: int = 20, n_test: int = 30
) -> LearningResult:
    """Her tekrarda gecmis ve test hayvanlari ayri secilir; test hayvanlarinin gozlemleri bilinir."""
    rng = np.random.default_rng(0)
    actual = predictor.model.target_matrix(animals)
    weights = animals[predictor.model.weight_column].astype(float).to_numpy()
    lows, mids, highs, truths = [], [], [], []
    for _ in range(repeats):
        order = rng.permutation(len(animals))
        history = [(weights[i], actual[i]) for i in order[:n_history]]
        for i in order[n_history : n_history + n_test]:
            observations = {name: animals.at[i, name] for name in OBSERVATION_FIELDS}
            r = predictor.predict(weights[i], observations, history)
            lows.append(r.low), mids.append(r.mid), highs.append(r.high), truths.append(actual[i])
    low, mid, high, truth = map(np.array, (lows, mids, highs, truths))
    return LearningResult(
        width=(high - low).mean(axis=0),
        coverage=((low <= truth) & (truth <= high)).mean(axis=0),
        bias=np.abs(mid.mean(axis=0) - truth.mean(axis=0)),
    )
