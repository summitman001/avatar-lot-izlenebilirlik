"""/predict/intake dana testleri (docs/main-kontrol-raporu-ve-faz4-gorev-dosyasi.md Bolum 3.3)."""
from decimal import Decimal
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from hypothesis import given, settings
from hypothesis import strategies as st

from app import datasets, intake, model_store
from app.main import app
from app.models.intake_beef_ridge import DressingBeefRidge, IntakeCuttingBeefBonelessRidge, IntakeCuttingBeefRidge
from app.models.intake_ridge import OBSERVATION_VALUES
from data import generate_intake_beef as gen
from train import intake_learning
from train.intake_cv import cross_validate
from train.train_intake import real_cut_spread

MEAT = ["bonfile", "antrikot", "roastbeef", "but", "dos", "kaburga", "onkol", "boyun", "kiymalik"]
PARTS = [*MEAT, "kemik_fire"]
KINDS = ["bone_in", "boneless"]


def carcass_request(kg: str, kind: str | None = "bone_in", **extra) -> dict:
    return {"species": "beef", "carcass_kind": kind, "mode": "carcass", "carcass_weight_kg": kg, **extra}


def history_record(carcass: str, bonfile_shift: str = "0", bone: bool = True) -> dict:
    """Anatomik oranlarda bir kesim; bonfile_shift kadar kg kiymaliktan bonfileye kayar."""
    total = Decimal(carcass)
    meat = total * (Decimal("1") - Decimal(str(gen.BASE_BONE))) if bone else total
    parts = {p: (meat * Decimal(str(s))).quantize(Decimal("0.001")) for p, s in gen.BASE_MEAT_SHARE.items()}
    parts["bonfile"] += Decimal(bonfile_shift)
    parts["kiymalik"] -= Decimal(bonfile_shift)
    parts["kemik_fire"] = total - sum(parts.values()) if bone else Decimal("0.000")
    return {"carcass_kg": carcass, "parts": {p: str(v) for p, v in parts.items()}}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def predictor():
    return intake.IntakePredictor.load()


def predict(client, request: dict) -> dict:
    r = client.post("/predict/intake", json=request)
    assert r.status_code == 200, r.text
    return r.json()


def by_part(body: dict) -> dict[str, dict]:
    return {p["part"]: p for p in body["parts"]}


def assert_contract(body: dict) -> None:
    assert list(body) == ["model", "carcass", "dressing_ratio", "parts", "unknown_fields",
                          "supplier_history_used", "warnings"]
    assert [p["part"] for p in body["parts"]] == PARTS
    for r in [body["carcass"], *body["parts"]]:
        assert all(isinstance(r[k], str) and len(r[k].split(".")[1]) == 3 for k in ("low", "mid", "high"))
        assert 0 <= Decimal(r["low"]) <= Decimal(r["mid"]) <= Decimal(r["high"])
    assert sum(Decimal(p["mid"]) for p in body["parts"]) == Decimal(body["carcass"]["mid"])


@pytest.mark.parametrize("kind", KINDS)
def test_contract(client, kind):
    body = predict(client, carcass_request("600.000", kind))
    assert_contract(body)
    assert body["carcass"] == {"low": "600.000", "mid": "600.000", "high": "600.000", "source": "given"}
    assert body["dressing_ratio"] is None
    assert body["unknown_fields"] == ["sex", "age_class", "fat_class"]
    assert body["model"]["synthetic"] is True and body["model"]["coverage"] == "0.80"


def test_bone_in_has_bone_share(client):
    bone = by_part(predict(client, carcass_request("1200.000")))["kemik_fire"]
    assert Decimal("180") < Decimal(bone["mid"]) < Decimal("220")  # gercek kesimde %16,5
    assert Decimal(bone["low"]) < Decimal(bone["high"])


def test_estimate_matches_the_real_cutting_sheet(client):
    body = predict(
        client,
        carcass_request("226.000", "bone_in", sex="male", age_class="adult", fat_class="medium"),
    )
    assert_contract(body)
    parts = {p["part"]: Decimal(p["mid"]) for p in body["parts"]}
    total = Decimal("226.000")
    # 5233 kg'lik gercek kemikli kesimin grup paylari; iki kesimin ortalamasi alindigi icin 5 puana kadar sapar.
    real = {"bonfile": "0.0151", "antrikot": "0.0329", "roastbeef": "0.0325", "but": "0.1749", "dos": "0.1883",
            "kaburga": "0.0425", "onkol": "0.0676", "boyun": "0.0563", "kiymalik": "0.2244", "kemik_fire": "0.1654"}
    for part, share in real.items():
        assert abs(parts[part] / total - Decimal(share)) <= Decimal("0.05"), part
    assert sum(parts.values()) == total


@pytest.mark.parametrize("kind", KINDS)
def test_range_covers_both_real_cuts_and_narrows_with_history(client, kind):
    request = carcass_request("400.000", kind)
    meat = Decimal("400") * (Decimal("1") - Decimal(str(gen.BASE_BONE)) if kind == "bone_in" else 1)
    before = by_part(predict(client, request))
    for shares in gen.REAL_MEAT_SHARES.values():
        for part, share in shares.items():
            assert Decimal(before[part]["low"]) <= meat * Decimal(str(share)) <= Decimal(before[part]["high"]), part

    def width(parts: dict) -> Decimal:
        return sum(Decimal(parts[p]["high"]) - Decimal(parts[p]["low"]) for p in MEAT)

    history = [history_record("400.000", bone=kind == "bone_in")]
    five = by_part(predict(client, {**request, "supplier_cutting_history": history * 5}))
    ten = by_part(predict(client, {**request, "supplier_cutting_history": history * 10}))
    assert width(before) > width(five) > width(ten)


def test_age_weight_soft_warning(client):
    low_body = predict(
        client,
        carcass_request("226.000", "bone_in", sex="male", age_class="adult", fat_class="medium"),
    )
    assert len(low_body["warnings"]) == 2
    assert "tipik aralığın" in low_body["warnings"][1]
    assert "Tosun (24+ ay)" in low_body["warnings"][1]

    female_body = predict(
        client,
        carcass_request("226.000", "bone_in", sex="female", age_class="adult", fat_class="medium"),
    )
    assert len(female_body["warnings"]) == 2
    assert "İnek (24+ ay)" in female_body["warnings"][1]
    assert "Tosun" not in female_body["warnings"][1]

    adult_ok = predict(
        client,
        carcass_request("380.000", "bone_in", sex="male", age_class="adult", fat_class="medium"),
    )
    assert adult_ok["warnings"] == [intake.SYNTHETIC_WARNING]

    yearling_ok = predict(
        client,
        carcass_request("226.000", "bone_in", sex="male", age_class="yearling", fat_class="medium"),
    )
    assert yearling_ok["warnings"] == [intake.SYNTHETIC_WARNING]


def test_boneless_has_no_bone_share(client):
    body = predict(client, carcass_request("1000.000", "boneless"))
    parts = by_part(body)
    assert parts["kemik_fire"] == {"part": "kemik_fire", "low": "0.000", "mid": "0.000", "high": "0.000"}
    assert sum(Decimal(parts[p]["mid"]) for p in MEAT) == Decimal("1000.000")


@pytest.mark.parametrize("omit", [True, False], ids=["alan-yok", "null"])
def test_carcass_kind_defaults_to_bone_in(client, omit):
    request = carcass_request("600.000", None)
    if omit:
        del request["carcass_kind"]
    assert predict(client, request) == predict(client, carcass_request("600.000", "bone_in"))


@pytest.mark.parametrize("kind", KINDS)
def test_live_mode(client, kind):
    body = predict(client, {"species": "beef", "carcass_kind": kind, "mode": "live", "live_weight_kg": "650.000"})
    assert_contract(body)
    assert body["carcass"]["source"] == "predicted"
    d = body["dressing_ratio"]
    assert Decimal("0.40") < Decimal(d["low"]) < Decimal(d["mid"]) < Decimal(d["high"]) < Decimal("0.70")
    for k in ("low", "mid", "high"):
        assert Decimal(body["carcass"][k]) == Decimal("650") * Decimal(d[k])


@pytest.mark.parametrize(
    "request_body",
    [
        carcass_request("2000.000"),
        {"species": "beef", "mode": "live", "live_weight_kg": "3000.000"},
    ],
    ids=["karkas", "canli"],
)
def test_upper_weight_limits_are_accepted(client, request_body):
    assert_contract(predict(client, request_body))


@pytest.mark.parametrize(
    "request_body",
    [
        carcass_request("2000.001"),
        {"species": "beef", "mode": "live", "live_weight_kg": "3000.001"},
        carcass_request("600.000", "half"),
        {"species": "lamb", "carcass_kind": "boneless", "mode": "carcass", "carcass_weight_kg": "25.000"},
        carcass_request("600.000", supplier_cutting_history=[{"carcass_kg": "600.000", "parts": {"but": "90.000"}}]),
        carcass_request("600.000", supplier_cutting_history=[
            {"carcass_kg": "25.000", "parts": dict.fromkeys(
                ["but", "kol", "sirt", "kaburga", "gerdan", "kiyma", "fire"], "3.000")}]),
    ],
    ids=["karkas-siniri", "canli-siniri", "gecersiz-tur", "kuzuda-carcass-kind", "eksik-parca", "kuzu-parcalari"],
)
def test_invalid_requests_return_422(client, request_body):
    assert client.post("/predict/intake", json=request_body).status_code == 422


@pytest.mark.parametrize("kind", KINDS)
def test_supplier_history_moves_the_estimate(client, kind):
    bone = kind == "bone_in"
    request = carcass_request("600.000", kind, sex="male", age_class="yearling", fat_class="medium")
    before = by_part(predict(client, request))["bonfile"]
    history = [history_record("600.000", "12.000", bone=bone)] * 8
    after = predict(client, {**request, "supplier_cutting_history": history})
    assert_contract(after)
    assert after["supplier_history_used"] == {"cutting": 8, "dressing": 0}
    assert Decimal(by_part(after)["bonfile"]["mid"]) > Decimal(before["mid"]) + 3


def test_boneless_history_is_skipped_for_bone_in(client):
    history = [history_record("600.000", bone=False)] * 3 + [history_record("600.000")] * 2
    body = predict(client, carcass_request("600.000", supplier_cutting_history=history))
    assert body["supplier_history_used"]["cutting"] == 2


def test_bone_in_history_is_usable_for_boneless(client):
    history = [history_record("600.000")] * 4
    body = predict(client, carcass_request("500.000", "boneless", supplier_cutting_history=history))
    assert body["supplier_history_used"]["cutting"] == 4


kg3 = st.decimals(min_value=Decimal("0.001"), max_value=Decimal("2000"), places=3,
                  allow_nan=False, allow_infinity=False)
part_kg = st.decimals(min_value=0, max_value=400, places=3, allow_nan=False, allow_infinity=False)
observations = st.fixed_dictionaries(
    {name: st.sampled_from([None, *values]) for name, values in OBSERVATION_VALUES.items()})
cutting_history = st.lists(st.tuples(kg3, st.fixed_dictionaries({p: part_kg for p in PARTS})), max_size=12)


@settings(max_examples=100, deadline=None)
@given(kind=st.sampled_from(KINDS), mode=st.sampled_from(["live", "carcass"]), kg=kg3, obs=observations,
       cutting=cutting_history)
def test_guarantees_hold_for_any_input(predictor, kind, mode, kg, obs, cutting):
    body = predictor.predict(intake.IntakeInput(
        species="beef", carcass_kind=kind, mode=mode, live_weight_kg=kg if mode == "live" else None,
        carcass_weight_kg=kg if mode == "carcass" else None, observations=obs, cutting_history=cutting))
    assert_contract(body)


def test_model_names(client):
    assert predict(client, carcass_request("600.000"))["model"]["name"] == "intake_beef_ridge"
    assert predict(client, carcass_request("500.000", "boneless"))["model"]["name"] == "intake_beef_boneless_ridge"


def test_observations_change_the_estimate(client):
    lean = by_part(predict(client, carcass_request("400.000", fat_class="lean")))
    fat = by_part(predict(client, carcass_request("400.000", fat_class="fat")))
    assert Decimal(lean["but"]["mid"]) > Decimal(fat["but"]["mid"])
    assert Decimal(lean["kemik_fire"]["mid"]) < Decimal(fat["kemik_fire"]["mid"])


def test_committed_csvs_match_generator(tmp_path):
    for path in gen.main(["--out", str(tmp_path)]):
        committed = Path(gen.DEFAULT_OUT) / path.name
        assert path.read_bytes().replace(b"\r\n", b"\n") == committed.read_bytes().replace(b"\r\n", b"\n")


def test_generated_parts_sum_to_carcass():
    rows = gen.generate()
    assert len(rows) == 400
    for r in rows:
        assert sum(Decimal(r[f"{p}_kg"]) for p in PARTS) == Decimal(r["carcass_kg"])
        assert Decimal("250") <= Decimal(r["live_kg"]) <= Decimal("1200")


def test_generator_effect_rows_sum_to_zero():
    assert sum(gen.BASE_MEAT_SHARE.values()) == pytest.approx(1.0)
    for effect in gen.MEAT_EFFECT.values():
        for row in effect.values():
            assert sum(row.values()) == pytest.approx(0.0)


MODELS = [
    (IntakeCuttingBeefRidge, datasets.load_intake_cutting_beef),
    (IntakeCuttingBeefBonelessRidge, datasets.load_intake_cutting_beef),
    (DressingBeefRidge, datasets.load_dressing_beef),
]


@pytest.fixture(scope="module", params=MODELS, ids=lambda p: p[0].info.name)
def trained(request):
    model_cls, load = request.param
    df = load()
    return model_cls, df, cross_validate(model_cls, df)


def test_cv_coverage_is_on_target(trained):
    _, _, cv = trained
    for name, coverage in cv.coverage.items():
        assert 0.75 <= coverage <= 0.85, name


def test_model_beats_the_mean_ratio(trained):
    _, _, cv = trained
    assert sum(cv.mae.values()) < sum(cv.baseline_mae.values())


def test_committed_model_and_quantiles_match_training(trained):
    model_cls, df, cv = trained
    info = model_cls.info
    saved = model_store.load(info.task, info.name)
    fresh = model_cls().fit(df)
    assert np.allclose(saved.predict_ratios(df), fresh.predict_ratios(df), atol=1e-9)
    assert saved.frequencies == fresh.frequencies
    meta = model_store.load_metadata()[f"{info.task}__{info.name}"]
    assert (meta["version"], meta["n_train"], meta["path"]) == (info.version, 400, f"{info.task}__{info.name}.joblib")
    assert meta["residual_quantiles"] == pytest.approx(cv.residual_quantiles, abs=1e-6)
    assert meta.get("real_cut_spread", {}) == real_cut_spread(model_cls)


@pytest.mark.parametrize("task", ["bone_in", "boneless", "dressing"])
def test_supplier_history_reduces_bias_on_holdout(predictor, task):
    ratio_predictor = predictor.beef_dressing if task == "dressing" else predictor.beef_cutting[task]
    animals = pd.DataFrame(gen.generate(20261217, 4000))
    animals = animals[animals.supplier_id == "S1"].reset_index(drop=True)
    before = intake_learning.measure(ratio_predictor, animals, 0)
    after = intake_learning.measure(ratio_predictor, animals, 20)
    assert (after.width <= before.width + 1e-12).all()
    assert after.bias.sum() < before.bias.sum()
