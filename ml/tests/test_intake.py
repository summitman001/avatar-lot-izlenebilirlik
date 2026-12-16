"""/predict/intake testleri (docs/hayvan-girisi-gorev-dosyasi.md Bolum 4.5, 6.1 ve 6.2)."""
from decimal import Decimal

import numpy as np
import pytest
from fastapi.testclient import TestClient
from hypothesis import given, settings
from hypothesis import strategies as st

from app import intake
from app.main import app
from app.models.intake_ridge import OBSERVATION_VALUES
from train import intake_learning

PARTS = ["but", "kol", "sirt", "kaburga", "gerdan", "kiyma", "fire"]
WARNING = "Model sentetik veriyle eğitildi; aralıklar gerçek kesimlerle daralacak."

# Bolum 4.5'teki ornek istek (belgeden birebir).
SAMPLE_REQUEST = {
    "species": "lamb",
    "mode": "live",
    "live_weight_kg": "50.000",
    "carcass_weight_kg": None,
    "sex": "male",
    "age_class": "young",
    "fat_class": None,
    "supplier_cutting_history": [
        {
            "carcass_kg": "25.000",
            "parts": {"but": "7.500", "kol": "4.500", "sirt": "2.500", "kaburga": "3.000",
                      "gerdan": "2.000", "kiyma": "2.500", "fire": "3.000"},
        }
    ],
    "supplier_dressing_history": [{"live_kg": "50.000", "carcass_kg": "24.100"}],
}

def carcass_request(kg: str, **extra) -> dict:
    return {"species": "lamb", "mode": "carcass", "carcass_weight_kg": kg, **extra}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def predictor():
    return intake.IntakePredictor.load()


def places(s: str) -> int:
    return len(s.split(".")[1]) if "." in s else 0


def assert_contract(body: dict) -> None:
    """Bolum 4.5 garantileri: sira, tip, ondalik sayisi, low <= mid <= high, ortalar toplami."""
    assert list(body) == ["model", "carcass", "dressing_ratio", "parts", "unknown_fields",
                          "supplier_history_used", "warnings"]
    assert [p["part"] for p in body["parts"]] == PARTS
    ranges = [body["carcass"], *body["parts"]]
    for r in ranges:
        assert all(isinstance(r[k], str) and places(r[k]) == 3 for k in ("low", "mid", "high"))
        assert Decimal(r["low"]) <= Decimal(r["mid"]) <= Decimal(r["high"])
        assert Decimal(r["low"]) >= 0
    if body["dressing_ratio"] is not None:
        d = body["dressing_ratio"]
        assert all(places(d[k]) == 4 for k in ("low", "mid", "high"))
        assert Decimal(d["low"]) <= Decimal(d["mid"]) <= Decimal(d["high"])
    assert sum(Decimal(p["mid"]) for p in body["parts"]) == Decimal(body["carcass"]["mid"])


def test_sample_request(client):
    r = client.post("/predict/intake", json=SAMPLE_REQUEST)
    assert r.status_code == 200
    body = r.json()
    assert_contract(body)
    assert body["model"] == {"name": "intake_ridge", "version": "1.0.0", "coverage": "0.80", "synthetic": True}
    assert body["carcass"]["source"] == "predicted"
    assert body["unknown_fields"] == ["fat_class"]
    assert body["supplier_history_used"] == {"cutting": 1, "dressing": 1}
    assert body["warnings"] == [WARNING]
    # Karkas, gosterilen randimanla tutarli olmali.
    for k in ("low", "mid", "high"):
        assert Decimal(body["carcass"][k]) == Decimal("50") * Decimal(body["dressing_ratio"][k])
    assert Decimal("22") < Decimal(body["carcass"]["mid"]) < Decimal("26")


def test_carcass_mode(client):
    r = client.post("/predict/intake", json=carcass_request("25.000", age_class="young"))
    assert r.status_code == 200
    body = r.json()
    assert_contract(body)
    assert body["carcass"] == {"low": "25.000", "mid": "25.000", "high": "25.000", "source": "given"}
    assert body["dressing_ratio"] is None
    assert body["unknown_fields"] == ["sex", "fat_class"]
    assert body["supplier_history_used"] == {"cutting": 0, "dressing": 0}
    assert Decimal("7") < Decimal(body["parts"][0]["mid"]) < Decimal("8.5")


def test_carcass_mode_ignores_live_weight(client):
    with_live = client.post("/predict/intake", json=carcass_request("25.000", live_weight_kg="60.000"))
    without = client.post("/predict/intake", json=carcass_request("25.000"))
    assert with_live.status_code == 200
    assert with_live.json() == without.json()


def test_unknown_fields_order_and_all_known(client):
    all_null = client.post("/predict/intake", json=carcass_request("20.000")).json()
    assert all_null["unknown_fields"] == ["sex", "age_class", "fat_class"]
    known = client.post(
        "/predict/intake",
        json=carcass_request("20.000", sex="female", age_class="adult", fat_class="lean"),
    ).json()
    assert known["unknown_fields"] == []


def test_history_counts_are_echoed(client):
    req = {
        **SAMPLE_REQUEST,
        "supplier_cutting_history": SAMPLE_REQUEST["supplier_cutting_history"] * 3,
        "supplier_dressing_history": [],
    }
    body = client.post("/predict/intake", json=req).json()
    assert body["supplier_history_used"] == {"cutting": 3, "dressing": 0}


def test_history_lists_may_be_omitted(client):
    req = {"species": "lamb", "mode": "live", "live_weight_kg": "50.000"}
    r = client.post("/predict/intake", json=req)
    assert r.status_code == 200
    assert r.json()["supplier_history_used"] == {"cutting": 0, "dressing": 0}


@pytest.mark.parametrize(
    "change",
    [
        {"species": "goat"},
        {"carcass_kind": "bone_in"},  # yalniz dana
        {"mode": "frozen"},
        {"live_weight_kg": None},  # canli modda zorunlu
        {"carcass_weight_kg": "24.000"},  # canli modda gonderilmez
        {"live_weight_kg": "0"},
        {"live_weight_kg": "3000.001"},
        {"live_weight_kg": "50.0001"},  # en cok 3 ondalik
        {"sex": "unknown"},
        {"age_class": "lamb"},
        {"fat_class": "very_fat"},
        {"supplier_dressing_history": [{"live_kg": "50.000"}]},
        {"supplier_cutting_history": [{"carcass_kg": "25.000", "parts": {"but": "7.500"}}]},
        {"supplier_dressing_history": [{"live_kg": "50.000", "carcass_kg": "24.000"}] * 51},
    ],
)
def test_invalid_live_requests_return_422(client, change):
    r = client.post("/predict/intake", json={**SAMPLE_REQUEST, **change})
    assert r.status_code == 422


@pytest.mark.parametrize("change", [{"carcass_weight_kg": None}, {"carcass_weight_kg": "2000.001"}])
def test_invalid_carcass_requests_return_422(client, change):
    r = client.post("/predict/intake", json={**carcass_request("25.000"), **change})
    assert r.status_code == 422


def test_max_history_is_accepted(client):
    req = {**SAMPLE_REQUEST, "supplier_dressing_history": [{"live_kg": "50.000", "carcass_kg": "24.000"}] * 50}
    assert client.post("/predict/intake", json=req).status_code == 200


def test_cutting_endpoint_unchanged(client):
    r = client.post("/predict/cutting", json={"carcass_kg": "25"})
    assert r.status_code == 200
    assert set(r.json()) == {"model_name", "model_version", "baseline", "breed_used", "fallback", "carcass_kg",
                             "sellable_kg", "expected_fire_kg", "expected_fire_ratio", "parts"}


kg3 = st.decimals(min_value=Decimal("0.001"), max_value=Decimal("1000"), places=3,
                  allow_nan=False, allow_infinity=False)
observations = st.fixed_dictionaries(
    {name: st.sampled_from([None, *values]) for name, values in OBSERVATION_VALUES.items()})
part_kg = st.decimals(min_value=0, max_value=50, places=3, allow_nan=False, allow_infinity=False)
# Bozuk gecmis kayitlari da (parca toplami karkastan farkli, karkas > canli) garantileri bozmamali.
cutting_history = st.lists(st.tuples(kg3, st.fixed_dictionaries({p: part_kg for p in PARTS})), max_size=12)
dressing_history = st.lists(st.tuples(kg3, kg3), max_size=12)


@settings(max_examples=100, deadline=None)
@given(mode=st.sampled_from(["live", "carcass"]), kg=kg3, obs=observations, cutting=cutting_history,
       dressing=dressing_history)
def test_guarantees_hold_for_any_input(predictor, mode, kg, obs, cutting, dressing):
    body = predictor.predict(intake.IntakeInput(
        mode=mode, live_weight_kg=kg if mode == "live" else None, carcass_weight_kg=kg if mode == "carcass" else None,
        observations=obs, cutting_history=cutting, dressing_history=dressing))
    assert_contract(body)
    if mode == "carcass":
        assert body["carcass"]["mid"] == format(kg, "f")


def test_egitim_araligi_disindaki_agirlikta_oranlar_sinirda_kalir(client):
    body = client.post("/predict/intake", json=carcass_request("1000.000", sex="male")).json()
    assert_contract(body)
    for p in body["parts"]:
        assert 50 < Decimal(p["mid"]) < 400  # sinirlama olmasa kiyma orani negatif cikiyordu


KNOWN = {"sex": "male", "age_class": "yearling", "fat_class": "lean"}


@pytest.mark.parametrize("field", list(KNOWN))
@pytest.mark.parametrize("mode", ["carcass", "live"])
def test_bilinmeyen_alan_araligi_bilinen_araligi_kapsar(client, field, mode):
    weight = {"carcass_weight_kg": "25.000"} if mode == "carcass" else {"live_weight_kg": "52.000"}
    base = {"species": "lamb", "mode": mode, **weight}
    unknown = client.post("/predict/intake", json={**base, **KNOWN, field: None}).json()
    widths = {p["part"]: Decimal(p["high"]) - Decimal(p["low"]) for p in unknown["parts"]}
    for value in OBSERVATION_VALUES[field]:
        known = client.post("/predict/intake", json={**base, **KNOWN, field: value}).json()
        for u, k in zip([unknown["carcass"], *unknown["parts"]], [known["carcass"], *known["parts"]]):
            # Canli modda parca orani tahmini karkas ortasina da baglidir; 5 g'a kadar kayma olabilir.
            slack = Decimal("0.005") if mode == "live" else Decimal(0)
            assert Decimal(u["low"]) <= Decimal(k["low"]) + slack
            assert Decimal(u["high"]) >= Decimal(k["high"]) - slack
        assert all(widths[p["part"]] >= Decimal(p["high"]) - Decimal(p["low"]) - 2 * slack for p in known["parts"])


class FakeModel:
    """Elle hesaplanabilir model: oran yalnizca yagliliga baglidir."""

    weight_column = "kg"
    targets = ("a", "b")
    frequencies = {
        "sex": {"male": 0.5, "female": 0.5},
        "age_class": {"young": 0.7, "yearling": 0.2, "adult": 0.1},
        "fat_class": {"lean": 0.3, "medium": 0.5, "fat": 0.2},
    }

    def predict_ratios(self, df):
        a = df["fat_class"].map({"lean": 0.50, "medium": 0.60, "fat": 0.70}).to_numpy()
        return np.column_stack([a, 1 - a])


def fake_predictor():
    return intake.RatioPredictor(FakeModel(), {"a": 0.04, "b": 0.02}, sums_to_one=True)


def test_bilmiyorum_hesabi_elle():
    r = fake_predictor().predict(20.0, {"sex": "male"}, [])
    assert r.mid == pytest.approx([0.59, 0.41])  # 0.3*0.5 + 0.5*0.6 + 0.2*0.7
    assert r.low == pytest.approx([0.50 - 0.04, 0.30 - 0.02])
    assert r.high == pytest.approx([0.70 + 0.04, 0.50 + 0.02])


def test_ogrenme_hesabi_elle():
    known = {"sex": "male", "age_class": "young", "fat_class": "medium"}
    # Gecmis "Bilmiyorum" ortasina (0.59) gore +0.05 sapiyor; n=5 icin duzeltme 0.05 * 5/10.
    r = fake_predictor().predict(20.0, known, [(20.0, np.array([0.64, 0.36]))] * 5)
    assert r.mid == pytest.approx([0.625, 0.375])
    assert r.high - r.low == pytest.approx([0.08, 0.04])


@pytest.mark.parametrize(
    "spread, expected",
    [
        (0.0, [0.02, 0.01]),  # alt sinir 0.5*q
        (0.03, [0.03, 0.02]),  # a: tedarikcinin kendi hatasi; b: ust sinir q
        (0.20, [0.04, 0.02]),  # gecmis ne kadar daginik olursa olsun aralik genislemez
    ],
)
def test_on_kayittan_sonra_aralik_yari_genisligi(spread, expected):
    history = [(20.0, np.array([0.59 + s * spread, 0.41 - s * spread])) for s in (1, -1) * 5]
    _, half_width = fake_predictor()._learn(history)
    assert half_width == pytest.approx(expected)


@pytest.mark.parametrize("task", ["cutting", "dressing"])
def test_tedarikci_gecmisi_s1_tahminini_iyilestirir(predictor, task):
    ratio_predictor = getattr(predictor, task)
    animals = intake_learning.holdout("S1")
    before = intake_learning.measure(ratio_predictor, animals, 0)
    after = intake_learning.measure(ratio_predictor, animals, 20)
    assert (after.width <= before.width + 1e-12).all()
    assert after.bias.sum() < before.bias.sum()


def test_model_yuklenmemisse_503(client):
    saved, app.state.intake = app.state.intake, None
    try:
        assert client.post("/predict/intake", json=SAMPLE_REQUEST).status_code == 503
    finally:
        app.state.intake = saved
