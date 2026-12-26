"""Sentetik dana hayvan girisi verisi: python -m data.generate_intake_beef [--out DIR]

400 dana; tedarikci, cinsiyet, yas sinifi, yaglilik, canli agirlik, randiman ve parca oranlari.
Temel parca oranlari isletmenin gercek parcalama hesabindan gelir (25.11.2026: 3887,18 kg kemiksiz ve
5233 kg kemikli kesim, toplam 8246,42 kg et; docs/ml-report.md 10.1). Hayvanlar arasi dagilimlar ve
cinsiyet/yas/yag/tedarikci etkileri varsayimdir, olcum degildir.
BU VERI SENTETIKTIR.

Parca kg degerleri KEMIKLI kesimi anlatir (kemik_fire dahil, parcalar toplami = karkas birebir).
Kemiksiz model ayni satirlardan, et parcalarinin kendi toplamina oranla egitilir.
"""
from __future__ import annotations

import argparse
from decimal import Decimal
from pathlib import Path

import numpy as np

from oracle.decimal_utils import dstr
from oracle.rounding import distribute

from .generate_intake import DEFAULT_OUT, KEY_COLUMNS, _choice, _kg1, write_csv

SEED = 20261216
N_ANIMALS = 400
MEAT_PARTS = ["bonfile", "antrikot", "roastbeef", "but", "dos", "kaburga", "onkol", "boyun", "kiymalik"]
BONE_PART = "kemik_fire"
PARTS = [*MEAT_PARTS, BONE_PART]

SUPPLIERS = {"S1": 0.2, "S2": 0.2, "S3": 0.2, "S4": 0.2, "S5": 0.2}
SEXES = {"male": 0.6, "female": 0.4}
AGE_CLASSES = {"young": 0.2, "yearling": 0.5, "adult": 0.3}
FAT_CLASSES = {"lean": 0.3, "medium": 0.5, "fat": 0.2}

# yas sinifi -> (ortalama, standart sapma, alt sinir, ust sinir), canli kg
LIVE_WEIGHT = {
    "young": (340.0, 50.0, 250.0, 450.0),
    "yearling": (600.0, 90.0, 400.0, 800.0),
    "adult": (860.0, 140.0, 600.0, 1200.0),
}

BASE_DRESSING = 0.55
DRESSING_EFFECT = {
    "fat_class": {"lean": -0.02, "medium": 0.0, "fat": 0.02},
    "age_class": {"young": -0.015, "yearling": 0.0, "adult": 0.015},
    "sex": {"male": 0.008, "female": -0.008},
    "supplier_id": {"S1": 0.012, "S2": 0.0, "S3": -0.012, "S4": 0.006, "S5": -0.006},
}
DRESSING_SIGMA = 0.017

# Etin parcalara dagilimi (toplam 1): iki gercek kesimin et agirliklari toplanarak bulundu.
# Yazilmayan parca icin etki 0; her etki satirinin toplami 0.
BASE_MEAT_SHARE = {
    "bonfile": 0.0164,    # Filet
    "antrikot": 0.0349,   # Antrikot (Ribeye)
    "roastbeef": 0.0366,  # Roastbeef, Falsches Roastbeef
    "but": 0.2164,        # Oberschale, Unterschale, Semerrolle, Kugel, Hüfte
    "dos": 0.1985,        # Brust, Lappen
    "kaburga": 0.0538,    # Hochrippe
    "onkol": 0.0972,      # Schaufelstück, Dickerbug, Falsches Filet
    "boyun": 0.0792,      # Hals
    "kiymalik": 0.2670,   # Trimming, Wadenfleisch, Fett
}
# Iki gercek kesimin ayri ayri paylari (ete orani). Aralarindaki fark tahmin araligina eklenir.
REAL_MEAT_SHARES = {
    "boneless": {"bonfile": 0.0146, "antrikot": 0.0298, "roastbeef": 0.0340, "but": 0.2242, "dos": 0.1679,
                 "kaburga": 0.0570, "onkol": 0.1154, "boyun": 0.0923, "kiymalik": 0.2648},
    "bone_in": {"bonfile": 0.0181, "antrikot": 0.0394, "roastbeef": 0.0390, "but": 0.2095, "dos": 0.2257,
                "kaburga": 0.0510, "onkol": 0.0810, "boyun": 0.0675, "kiymalik": 0.2689},
}
MEAT_EFFECT = {
    "fat_class": {
        "lean": {"but": 0.012, "onkol": 0.004, "antrikot": 0.003, "dos": -0.007, "kiymalik": -0.012},
        "medium": {},
        "fat": {"but": -0.012, "onkol": -0.004, "antrikot": -0.003, "dos": 0.007, "kiymalik": 0.012},
    },
    "age_class": {
        "young": {"but": 0.008, "boyun": -0.005, "dos": -0.003},
        "yearling": {},
        "adult": {"but": -0.008, "boyun": 0.005, "dos": 0.003},
    },
    "sex": {
        "male": {"boyun": 0.005, "onkol": 0.004, "but": -0.004, "dos": -0.005},
        "female": {"boyun": -0.005, "onkol": -0.004, "but": 0.004, "dos": 0.005},
    },
    "supplier_id": {
        "S1": {"but": 0.008, "kiymalik": -0.008},
        "S2": {},
        "S3": {"but": -0.008, "kiymalik": 0.008},
        "S4": {"but": 0.004, "kiymalik": -0.004},
        "S5": {"but": -0.004, "kiymalik": 0.004},
    },
}
MEAT_SIGMA = {
    "bonfile": 0.0012,
    "antrikot": 0.0022,
    "roastbeef": 0.0020,
    "but": 0.0045,
    "dos": 0.0028,
    "kaburga": 0.0028,
    "onkol": 0.0035,
    "boyun": 0.0028,
    "kiymalik": 0.0040,
}
MIN_SHARE = 0.005

BASE_BONE = 0.1654  # kemikli kesim: 703,14 kg kemik/kayip + 162,60 kg "mit Knochen" / 5233 kg
BONE_EFFECT = {
    "fat_class": {"lean": -0.008, "medium": 0.0, "fat": 0.014},
    "age_class": {"young": 0.015, "yearling": 0.0, "adult": -0.008},
    "sex": {"male": -0.004, "female": 0.004},
    "supplier_id": {"S1": -0.008, "S2": 0.0, "S3": 0.008, "S4": -0.004, "S5": 0.004},
}
BONE_SIGMA = 0.008

CUTTING_COLUMNS = KEY_COLUMNS + ["carcass_kg"] + [f"{p}_kg" for p in PARTS]
DRESSING_COLUMNS = KEY_COLUMNS + ["live_kg", "carcass_kg"]

CUTTING_CSV = "intake_cutting_beef.csv"
DRESSING_CSV = "dressing_beef.csv"


def generate(seed: int = SEED, n_animals: int = N_ANIMALS) -> list[dict[str, str]]:
    """Hayvan basina tek satir; iki CSV'nin sutunlarinin birlesimi."""
    rng = np.random.default_rng(seed)
    rows = []
    for i in range(n_animals):
        traits = {
            "supplier_id": _choice(rng, SUPPLIERS),
            "sex": _choice(rng, SEXES),
            "age_class": _choice(rng, AGE_CLASSES),
            "fat_class": _choice(rng, FAT_CLASSES),
        }

        def effect(table: dict) -> float:
            return sum(row[traits[name]] for name, row in table.items())

        mean, sd, low, high = LIVE_WEIGHT[traits["age_class"]]
        live = _kg1(float(np.clip(rng.normal(mean, sd), low, high)))
        carcass = _kg1(float(live) * (BASE_DRESSING + effect(DRESSING_EFFECT) + rng.normal(0, DRESSING_SIGMA)))

        shares = [
            max(
                BASE_MEAT_SHARE[p]
                + sum(row[traits[name]].get(p, 0.0) for name, row in MEAT_EFFECT.items())
                + rng.normal(0, MEAT_SIGMA[p]),
                MIN_SHARE,
            )
            for p in MEAT_PARTS
        ]
        bone = max(BASE_BONE + effect(BONE_EFFECT) + rng.normal(0, BONE_SIGMA), MIN_SHARE)
        total = sum(shares)
        ratios = [s / total * (1 - bone) for s in shares] + [bone]
        kgs = distribute(carcass, [Decimal(repr(round(r, 6))) for r in ratios], 3)

        row = {"animal_id": f"DN-{i + 1:04d}", **traits, "live_kg": dstr(live), "carcass_kg": dstr(carcass)}
        row.update({f"{p}_kg": dstr(k) for p, k in zip(PARTS, kgs)})
        rows.append(row)
    return rows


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
