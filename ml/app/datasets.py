"""Veri yukleme ve bolme: servis ve egitim kodu ayni fonksiyonlari kullanir."""
from __future__ import annotations

import os
from pathlib import Path

import numpy as np
import pandas as pd

ML_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = Path(os.environ.get("ML_DATA_DIR", ML_ROOT / "data" / "out"))
PRODUCTION_CSV = "production_orders.csv"
CUTTING_CSV = "cutting_records.csv"
INTAKE_CUTTING_CSV = "intake_cutting.csv"
DRESSING_CSV = "dressing.csv"
INTAKE_CUTTING_BEEF_CSV = "intake_cutting_beef.csv"
DRESSING_BEEF_CSV = "dressing_beef.csv"

TEST_FRACTION = 0.2
CUTTING_SPLIT_SEED = 42
CUTTING_PARTS = ["but", "kol", "sirt", "kaburga", "gerdan", "kiyma", "fire"]

# Dana parca anahtarlari; sira /predict/intake sozlesmesinde sabittir. kemik_fire yalniz kemikli karkasta cikar.
BEEF_MEAT_PARTS = ["bonfile", "antrikot", "roastbeef", "but", "dos", "kaburga", "onkol", "boyun", "kiymalik"]
BEEF_BONE_PART = "kemik_fire"
BEEF_PARTS = [*BEEF_MEAT_PARTS, BEEF_BONE_PART]


def ensure_data(data_dir: Path | None = None) -> Path:
    """CSV'ler yoksa sabit seed ile uretir (sentetik veri, bkz. docs/ml-data.md)."""
    data_dir = data_dir or DATA_DIR
    if not (data_dir / PRODUCTION_CSV).exists():
        from data import generate_production

        generate_production.main(["--out", str(data_dir)])
    if not (data_dir / CUTTING_CSV).exists():
        from data import generate_cutting

        generate_cutting.main(["--out", str(data_dir)])
    return data_dir


def load_production(data_dir: Path | None = None) -> pd.DataFrame:
    # Tum sutunlar string: Decimal'e cevirme modelin isidir (float'a dusme riski yok)
    df = pd.read_csv(ensure_data(data_dir) / PRODUCTION_CSV, dtype=str)
    return df.sort_values(["order_date", "order_id"], kind="stable").reset_index(drop=True)


def load_cutting(data_dir: Path | None = None) -> pd.DataFrame:
    return pd.read_csv(ensure_data(data_dir) / CUTTING_CSV, dtype=str)


def ensure_intake_data(data_dir: Path | None = None) -> Path:
    """Hayvan girisi CSV'leri; yalniz egitim ve degerlendirme kullanir, servis acilisinda cagrilmaz."""
    data_dir = data_dir or DATA_DIR
    if not all((data_dir / name).exists() for name in (INTAKE_CUTTING_CSV, DRESSING_CSV)):
        from data import generate_intake

        generate_intake.main(["--out", str(data_dir)])
    return data_dir


def load_intake_cutting(data_dir: Path | None = None) -> pd.DataFrame:
    return pd.read_csv(ensure_intake_data(data_dir) / INTAKE_CUTTING_CSV, dtype=str)


def load_dressing(data_dir: Path | None = None) -> pd.DataFrame:
    return pd.read_csv(ensure_intake_data(data_dir) / DRESSING_CSV, dtype=str)


def ensure_intake_beef_data(data_dir: Path | None = None) -> Path:
    """Dana hayvan girisi CSV'leri; yalniz egitim ve degerlendirme kullanir."""
    data_dir = data_dir or DATA_DIR
    if not all((data_dir / name).exists() for name in (INTAKE_CUTTING_BEEF_CSV, DRESSING_BEEF_CSV)):
        from data import generate_intake_beef

        generate_intake_beef.main(["--out", str(data_dir)])
    return data_dir


def load_intake_cutting_beef(data_dir: Path | None = None) -> pd.DataFrame:
    return pd.read_csv(ensure_intake_beef_data(data_dir) / INTAKE_CUTTING_BEEF_CSV, dtype=str)


def load_dressing_beef(data_dir: Path | None = None) -> pd.DataFrame:
    return pd.read_csv(ensure_intake_beef_data(data_dir) / DRESSING_BEEF_CSV, dtype=str)


def split_time_ordered(df: pd.DataFrame, test_fraction: float = TEST_FRACTION) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Zaman siralı bolme: en eski %80 egitim, en yeni %20 test."""
    ordered = df.sort_values(["order_date", "order_id"], kind="stable").reset_index(drop=True)
    n_test = max(1, round(len(ordered) * test_fraction))
    cut = len(ordered) - n_test
    return ordered.iloc[:cut].reset_index(drop=True), ordered.iloc[cut:].reset_index(drop=True)


def split_random(
    df: pd.DataFrame, test_fraction: float = TEST_FRACTION, seed: int = CUTTING_SPLIT_SEED
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Rastgele %80/20 bolme (sabit seed)."""
    rng = np.random.default_rng(seed)
    idx = rng.permutation(len(df))
    n_test = max(1, round(len(df) * test_fraction))
    test_idx, train_idx = np.sort(idx[:n_test]), np.sort(idx[n_test:])
    return df.iloc[train_idx].reset_index(drop=True), df.iloc[test_idx].reset_index(drop=True)
