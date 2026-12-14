"""Hayvan girisi modelleri ve aralik kantilleri (docs/hayvan-girisi-gorev-dosyasi.md Bolum 6.1 adim 3-4)."""
import json
from decimal import Decimal

import numpy as np
import pytest

from app import datasets, intake, model_store
from app.conformal import finite_sample_quantile
from app.models.intake_ridge import OBSERVATION_VALUES, DressingRidge, IntakeCuttingRidge
from train.intake_cv import cross_validate

MODELS = [(IntakeCuttingRidge, datasets.load_intake_cutting), (DressingRidge, datasets.load_dressing)]


@pytest.fixture(scope="module", params=MODELS, ids=lambda p: p[0].info.name)
def case(request):
    model_cls, load = request.param
    df = load()
    return model_cls, df, cross_validate(model_cls, df)


def test_kantil_sonlu_ornek_duzeltmeli():
    errors = np.arange(1, 11)[::-1]  # n=10: ceil(11*0.8) = 9. deger
    assert finite_sample_quantile(errors, Decimal("0.80")) == 9
    assert finite_sample_quantile(np.arange(1, 15), Decimal("0.80")) == 12  # 15*0.8 tam 12
    with pytest.raises(ValueError):
        finite_sample_quantile(np.array([1.0, 2.0, 3.0]), Decimal("0.80"))


def test_gozlem_alanlari_sozlesmeyle_ayni():
    assert tuple(OBSERVATION_VALUES) == intake.OBSERVATION_FIELDS
    assert IntakeCuttingRidge.targets == intake.INTAKE_PARTS


def test_cv_kapsamasi_hedefte(case):
    _, _, cv = case
    for name, coverage in cv.coverage.items():
        assert 0.75 <= coverage <= 0.85, name


def test_model_ortalama_orandan_iyi(case):
    _, _, cv = case
    assert sum(cv.mae.values()) < sum(cv.baseline_mae.values())


def test_commitlenen_model_ve_kantiller_egitimle_ayni(case):
    model_cls, df, cv = case
    info = model_cls.info
    saved = model_store.load(info.task, info.name)
    fresh = model_cls().fit(df)
    assert np.allclose(saved.predict_ratios(df), fresh.predict_ratios(df), atol=1e-9)
    assert saved.frequencies == fresh.frequencies

    meta = model_store.load_metadata()[f"{info.task}__{info.name}"]
    assert (meta["version"], meta["n_train"], meta["path"]) == ("1.0.0", 400, f"{info.task}__{info.name}.joblib")
    assert meta["residual_quantiles"] == pytest.approx(cv.residual_quantiles, abs=1e-6)


def test_marjinal_frekanslar_toplami_bir(case):
    model_cls, df, _ = case
    for name, freq in model_cls().fit(df).frequencies.items():
        assert tuple(freq) == OBSERVATION_VALUES[name]
        assert sum(freq.values()) == pytest.approx(1.0)


def test_parca_oranlari_toplami_bir():
    df = datasets.load_intake_cutting()
    ratios = IntakeCuttingRidge().fit(df).predict_ratios(df)
    assert ratios.shape == (400, 7)
    assert np.allclose(ratios.sum(axis=1), 1.0)


def test_bilinmeyen_gozlem_reddedilir(case):
    model_cls, df, _ = case
    model = model_cls().fit(df)
    with pytest.raises(ValueError):
        model.predict_ratios(df.head(1).assign(sex=None))


def test_tedarikci_model_girdisi_degil(case):
    model_cls, df, _ = case
    model = model_cls().fit(df)
    assert np.array_equal(model.predict_ratios(df), model.predict_ratios(df.drop(columns="supplier_id")))


def test_metadata_guncellemesi_diger_kayitlari_korur(tmp_path, monkeypatch):
    monkeypatch.setattr(model_store, "MODELS_DIR", tmp_path)
    model_store.update_metadata({"a": {"version": "1"}, "b": {"version": "1"}})
    path = model_store.update_metadata({"b": {"version": "2"}})
    assert json.loads(path.read_text(encoding="utf-8")) == {"a": {"version": "1"}, "b": {"version": "2"}}


def test_egitim_araligi_disindaki_agirlik_en_yakin_sinira_cekilir(case):
    model_cls, df, _ = case
    model = model_cls().fit(df)
    low, high = model.weight_range
    row = df.head(1)
    for outside, edge in ((low / 10, low), (high * 20, high)):
        a, b = (model.predict_ratios(row.assign(**{model.weight_column: w})) for w in (outside, edge))
        assert np.array_equal(a, b)
