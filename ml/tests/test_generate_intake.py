"""Hayvan girisi sentetik verisi (docs/hayvan-girisi-gorev-dosyasi.md Bolum 6.1 adim 2)."""
from decimal import Decimal
from pathlib import Path

import pandas as pd
import pytest

from app import datasets
from data import generate_intake as gen

KEYS = ["animal_id", "supplier_id", "sex", "age_class", "fat_class"]


def _norm(path: Path) -> bytes:
    return path.read_bytes().replace(b"\r\n", b"\n")


@pytest.fixture(scope="module")
def paths(tmp_path_factory):
    return gen.main(["--out", str(tmp_path_factory.mktemp("intake"))])


@pytest.fixture(scope="module")
def cutting(paths):
    return pd.read_csv(paths[0], dtype=str)


@pytest.fixture(scope="module")
def dressing(paths):
    return pd.read_csv(paths[1], dtype=str)


@pytest.fixture(scope="module")
def ratios(cutting):
    carcass = cutting.carcass_kg.astype(float)
    return pd.DataFrame({p: cutting[f"{p}_kg"].astype(float) / carcass for p in gen.PARTS}).join(cutting[KEYS])


def test_commitlenen_csvler_uretecle_ayni(paths):
    for path in paths:
        assert _norm(path) == _norm(Path(gen.DEFAULT_OUT) / path.name)


def test_iki_dosya_ayni_hayvanlari_anlatir(cutting, dressing):
    assert len(cutting) == len(dressing) == 400
    assert cutting.animal_id.is_unique
    pd.testing.assert_frame_equal(cutting[KEYS + ["carcass_kg"]], dressing[KEYS + ["carcass_kg"]])


def test_etki_satirlarinin_toplami_sifir():
    assert sum(gen.BASE_RATIO.values()) == pytest.approx(1.0)
    for effect in gen.PART_EFFECT.values():
        for row in effect.values():
            assert sum(row.values()) == pytest.approx(0.0)


def test_parcalar_toplami_karkasa_birebir_esit(cutting):
    for r in cutting.to_dict("records"):
        assert sum(Decimal(r[f"{p}_kg"]) for p in gen.PARTS) == Decimal(r["carcass_kg"])


def test_siniflar_ve_frekanslar(cutting):
    for column, expected in {
        "supplier_id": gen.SUPPLIERS,
        "sex": gen.SEXES,
        "age_class": gen.AGE_CLASSES,
        "fat_class": gen.FAT_CLASSES,
    }.items():
        freq = cutting[column].value_counts(normalize=True)
        assert set(freq.index) == set(expected)
        for value, p in expected.items():
            assert freq[value] == pytest.approx(p, abs=0.08)


def test_canli_agirlik_sinirlari(dressing):
    for age, (_, _, low, high) in gen.LIVE_WEIGHT.items():
        live = dressing.loc[dressing.age_class == age, "live_kg"].map(Decimal)
        assert live.between(Decimal(str(low)), Decimal(str(high))).all()


def test_randiman_etkileri(dressing):
    y = dressing.carcass_kg.astype(float) / dressing.live_kg.astype(float)
    assert 0.46 <= y.mean() <= 0.50
    by_fat = y.groupby(dressing.fat_class).mean()
    assert by_fat["lean"] < by_fat["medium"] < by_fat["fat"]
    by_supplier = y.groupby(dressing.supplier_id).mean()
    assert by_supplier["S1"] > by_supplier["S3"]


def test_parca_orani_etkileri(ratios):
    for p, base in gen.BASE_RATIO.items():
        assert ratios[p].mean() == pytest.approx(base, abs=0.005)
    by_fat = ratios.groupby("fat_class")[gen.PARTS].mean()
    assert by_fat.loc["lean", "but"] > by_fat.loc["fat", "but"]
    assert by_fat.loc["lean", "fire"] < by_fat.loc["fat", "fire"]
    by_sex = ratios.groupby("sex")[gen.PARTS].mean()
    assert by_sex.loc["male", "but"] > by_sex.loc["female", "but"]
    by_supplier = ratios.groupby("supplier_id")[gen.PARTS].mean()
    assert by_supplier.loc["S1", "kiyma"] < by_supplier.loc["S3", "kiyma"]


def test_yukleyici_eksik_dosyalari_uretir(tmp_path, cutting, dressing):
    pd.testing.assert_frame_equal(datasets.load_intake_cutting(tmp_path), cutting)
    pd.testing.assert_frame_equal(datasets.load_dressing(tmp_path), dressing)
