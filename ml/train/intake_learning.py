"""Tedarikci gecmisinin etkisi: aralik genisligi, kapsama ve ortanin yanliligi.

Egitimde kullanilmayan hayvanlarla olculur: ayni uretec, baska tohum. Testler ve rapor ayni
fonksiyonu kullanir.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

import numpy as np
import pandas as pd

from app.intake import OBSERVATION_FIELDS, IntakeInput, IntakePredictor, RatioPredictor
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


def measure_modes(predictor: IntakePredictor, n_test: int = 1000) -> list[tuple[str, str, float, float]]:
    """(mod, gozlemler, ortalama parca araligi genisligi kg, parca kapsamasi); gecmissiz, tum tedarikciler."""
    animals = generate_intake.generate(HOLDOUT_SEED, n_test)
    results = []
    for mode in ("carcass", "live"):
        for label, fields in (("biliniyor", OBSERVATION_FIELDS), ("bilmiyorum", ())):
            widths, covered = [], []
            for a in animals:
                body = predictor.predict(
                    IntakeInput(
                        mode=mode,
                        live_weight_kg=Decimal(a["live_kg"]) if mode == "live" else None,
                        carcass_weight_kg=Decimal(a["carcass_kg"]) if mode == "carcass" else None,
                        observations={name: a[name] for name in fields},
                    )
                )
                for p in body["parts"]:
                    low, high, truth = float(p["low"]), float(p["high"]), float(a[f"{p['part']}_kg"])
                    widths.append(high - low)
                    covered.append(low <= truth <= high)
            results.append((mode, label, float(np.mean(widths)), float(np.mean(covered))))
    return results


def main() -> None:
    """Rapor bolum 9'daki tablolar: python -m train.intake_learning"""
    predictor = IntakePredictor.load()
    for supplier in ("S1", "S2"):
        animals = holdout(supplier)
        for task in ("cutting", "dressing"):
            ratio_predictor = getattr(predictor, task)
            for n in (0, 5, 10, 20):
                r = measure(ratio_predictor, animals, n, repeats=40, n_test=50)
                print(f"{supplier} {task} n={n}: ortalama genislik={r.width.mean():.4f} kapsama={r.coverage.mean():.3f}")
                for name, w, c, b in zip(ratio_predictor.model.targets, r.width, r.coverage, r.bias):
                    print(f"    {name}: genislik={w:.4f} kapsama={c:.2f} yanlilik={b:.4f}")
    for mode, label, width, coverage in measure_modes(predictor):
        print(f"{mode} / gozlemler {label}: ortalama genislik={width:.2f} kg kapsama={coverage:.3f}")


if __name__ == "__main__":
    main()
