"""Sentetik hayvan girisi verisi: python -m data.generate_intake [--out DIR]

400 kuzu; tedarikci, cinsiyet, yas sinifi, yaglilik, canli agirlik, randiman ve parca oranlari.
Dagilimlar ve etkiler docs/hayvan-girisi-gorev-dosyasi.md Bolum 6.1 adim 2'den birebir alinir.
BU VERI SENTETIKTIR; etki buyuklukleri olcum degil varsayimdir.

Iki cikti ayni hayvanlari anlatir (animal_id ortaktir):
- dressing.csv: canli agirlik ve karkas (randiman modeli)
- intake_cutting.csv: karkas ve parca kg degerleri (parca orani modeli)
Parca kg degerleri 3 ondalik; parcalar + fire = karkas (birebir).
"""
from __future__ import annotations

import argparse
import csv
from decimal import Decimal
from pathlib import Path

import numpy as np

from oracle.decimal_utils import dstr
from oracle.rounding import distribute

SEED = 20261209
N_ANIMALS = 400
PARTS = ["but", "kol", "sirt", "kaburga", "gerdan", "kiyma", "fire"]

SUPPLIERS = {"S1": 0.2, "S2": 0.2, "S3": 0.2, "S4": 0.2, "S5": 0.2}
SEXES = {"male": 0.5, "female": 0.5}
AGE_CLASSES = {"young": 0.7, "yearling": 0.2, "adult": 0.1}
FAT_CLASSES = {"lean": 0.3, "medium": 0.5, "fat": 0.2}

# yas sinifi -> (ortalama, standart sapma, alt sinir, ust sinir)
LIVE_WEIGHT = {
    "young": (45.0, 6.0, 30.0, 60.0),
    "yearling": (55.0, 7.0, 40.0, 75.0),
    "adult": (65.0, 8.0, 45.0, 90.0),
}

BASE_DRESSING = 0.48
DRESSING_EFFECT = {
    "fat_class": {"lean": -0.02, "medium": 0.0, "fat": 0.02},
    "age_class": {"young": 0.0, "yearling": 0.01, "adult": 0.015},
    "sex": {"male": 0.005, "female": -0.005},
    "supplier_id": {"S1": 0.01, "S2": 0.0, "S3": -0.01, "S4": 0.005, "S5": -0.005},
}
DRESSING_SIGMA = 0.015

BASE_RATIO = {"but": 0.31, "kol": 0.17, "sirt": 0.105, "kaburga": 0.12, "gerdan": 0.085, "kiyma": 0.10, "fire": 0.11}
# Yazilmayan parca icin etki 0'dir; her satirin toplami 0'dir.
PART_EFFECT = {
    "fat_class": {
        "lean": {"but": 0.010, "kol": 0.010, "kiyma": -0.010, "fire": -0.010},
        "medium": {},
        "fat": {"but": -0.010, "kol": -0.010, "kiyma": 0.010, "fire": 0.010},
    },
    "age_class": {
        "young": {},
        "yearling": {"but": -0.003, "kaburga": 0.003},
        "adult": {"but": -0.005, "kaburga": 0.005},
    },
    "sex": {
        "male": {"but": 0.005, "kaburga": -0.005},
        "female": {"but": -0.005, "kaburga": 0.005},
    },
    "supplier_id": {
        "S1": {"but": 0.005, "kiyma": -0.005},
        "S2": {},
        "S3": {"but": -0.005, "kiyma": 0.005},
        "S4": {"but": 0.003, "kiyma": -0.003},
        "S5": {"but": -0.003, "kiyma": 0.003},
    },
}
PART_SIGMA = 0.004
MIN_RATIO = 0.01

KEY_COLUMNS = ["animal_id", "supplier_id", "sex", "age_class", "fat_class"]
CUTTING_COLUMNS = KEY_COLUMNS + ["carcass_kg"] + [f"{p}_kg" for p in PARTS]
DRESSING_COLUMNS = KEY_COLUMNS + ["live_kg", "carcass_kg"]

CUTTING_CSV = "intake_cutting.csv"
DRESSING_CSV = "dressing.csv"


def _choice(rng: np.random.Generator, probabilities: dict[str, float]) -> str:
    return str(rng.choice(list(probabilities), p=list(probabilities.values())))


def _kg1(value: float) -> Decimal:
    return Decimal(repr(round(value, 1)))


def generate(seed: int = SEED, n_animals: int = N_ANIMALS) -> list[dict[str, str]]:
    """Hayvan basina tek satir; iki CSV'nin sutunlarinin birlesimi.

    Baska bir tohum, egitimde kullanilmayan ayrilmis test hayvanlari uretir.
    """
    rng = np.random.default_rng(seed)
    rows = []
    for i in range(n_animals):
        traits = {
            "supplier_id": _choice(rng, SUPPLIERS),
            "sex": _choice(rng, SEXES),
            "age_class": _choice(rng, AGE_CLASSES),
            "fat_class": _choice(rng, FAT_CLASSES),
        }

        mean, sd, low, high = LIVE_WEIGHT[traits["age_class"]]
        live = _kg1(float(np.clip(rng.normal(mean, sd), low, high)))
        dressing = (
            BASE_DRESSING
            + sum(effect[traits[name]] for name, effect in DRESSING_EFFECT.items())
            + rng.normal(0, DRESSING_SIGMA)
        )
        carcass = _kg1(float(live) * dressing)

        ratios = []
        for p in PARTS:
            r = (
                BASE_RATIO[p]
                + sum(effect[traits[name]].get(p, 0.0) for name, effect in PART_EFFECT.items())
                + rng.normal(0, PART_SIGMA)
            )
            ratios.append(max(r, MIN_RATIO))
        total = sum(ratios)
        kgs = distribute(carcass, [Decimal(repr(round(r / total, 6))) for r in ratios], 3)

        row = {"animal_id": f"HG-{i + 1:04d}", **traits, "live_kg": dstr(live), "carcass_kg": dstr(carcass)}
        row.update({f"{p}_kg": dstr(k) for p, k in zip(PARTS, kgs)})
        rows.append(row)
    return rows


def write_csv(rows: list[dict[str, str]], columns: list[str], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=columns, lineterminator="\n", extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


DEFAULT_OUT = Path(__file__).resolve().parent / "out"


def main(argv: list[str] | None = None) -> tuple[Path, Path]:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args(argv)
    rows = generate()
    cutting, dressing = args.out / CUTTING_CSV, args.out / DRESSING_CSV
    write_csv(rows, CUTTING_COLUMNS, cutting)
    write_csv(rows, DRESSING_COLUMNS, dressing)
    print(f"yazildi: {cutting}")
    print(f"yazildi: {dressing}")
    return cutting, dressing


if __name__ == "__main__":
    main()
