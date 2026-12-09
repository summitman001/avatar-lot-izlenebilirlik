"""/predict/intake sozlesme testleri (docs/hayvan-girisi-gorev-dosyasi.md Bolum 4.5).

Su an stub davranisi dogrulanir; gercek model gelince sayiya bagli testler degisir, sekil testleri kalir.
"""
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from hypothesis import given, settings
from hypothesis import strategies as st

from app import intake
from app.main import app

PARTS = ["but", "kol", "sirt", "kaburga", "gerdan", "kiyma", "fire"]
WARNING = "Model sentetik veriyle eğitildi; aralıklar gerçek kesimlerle daralacak."

# Bolum 4.5'teki ornek istek ve stub'in bu istege verdigi yanit (belgeden birebir).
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

SAMPLE_RESPONSE = {
    "model": {"name": "intake_stub", "version": "0.1.0", "coverage": "0.80", "synthetic": True},
    "carcass": {"low": "23.000", "mid": "24.000", "high": "25.000", "source": "predicted"},
    "dressing_ratio": {"low": "0.4600", "mid": "0.4800", "high": "0.5000"},
    "parts": [
        {"part": "but", "low": "6.702", "mid": "7.440", "high": "8.215"},
        {"part": "kol", "low": "3.675", "mid": "4.080", "high": "4.505"},
        {"part": "sirt", "low": "2.270", "mid": "2.520", "high": "2.783"},
        {"part": "kaburga", "low": "2.594", "mid": "2.880", "high": "3.180"},
        {"part": "gerdan", "low": "1.838", "mid": "2.040", "high": "2.253"},
        {"part": "kiyma", "low": "2.162", "mid": "2.400", "high": "2.650"},
        {"part": "fire", "low": "2.378", "mid": "2.640", "high": "2.915"},
    ],
    "unknown_fields": ["fat_class"],
    "supplier_history_used": {"cutting": 1, "dressing": 1},
    "warnings": [WARNING],
}


def carcass_request(kg: str, **extra) -> dict:
    return {"species": "lamb", "mode": "carcass", "carcass_weight_kg": kg, **extra}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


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


def test_sample_request_matches_contract_example(client):
    r = client.post("/predict/intake", json=SAMPLE_REQUEST)
    assert r.status_code == 200
    assert r.json() == SAMPLE_RESPONSE
    assert_contract(r.json())


def test_carcass_mode_matches_forecast_example(client):
    # Bolum 4.4 ornegi: 25 kg kesilmis karkas, yalniz yas sinifi bilinir.
    r = client.post("/predict/intake", json=carcass_request("25.000", age_class="young"))
    assert r.status_code == 200
    body = r.json()
    assert_contract(body)
    assert body["carcass"] == {"low": "25.000", "mid": "25.000", "high": "25.000", "source": "given"}
    assert body["dressing_ratio"] is None
    assert body["parts"][0] == {"part": "but", "low": "7.285", "mid": "7.750", "high": "8.215"}
    assert body["unknown_fields"] == ["sex", "fat_class"]
    assert body["supplier_history_used"] == {"cutting": 0, "dressing": 0}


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
        {"species": "beef"},
        {"mode": "frozen"},
        {"live_weight_kg": None},  # canli modda zorunlu
        {"carcass_weight_kg": "24.000"},  # canli modda gonderilmez
        {"live_weight_kg": "0"},
        {"live_weight_kg": "1500.001"},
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


@pytest.mark.parametrize("change", [{"carcass_weight_kg": None}, {"carcass_weight_kg": "1000.001"}])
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


def test_base_ratio_sums_to_one():
    assert list(intake.BASE_RATIO) == PARTS
    assert sum(intake.BASE_RATIO.values()) == Decimal("1")


kg3 = st.decimals(min_value=Decimal("0.001"), max_value=Decimal("1000"), places=3,
                  allow_nan=False, allow_infinity=False)


@settings(max_examples=300, deadline=None)
@given(kg=kg3)
def test_carcass_mode_guarantees_hold_for_any_weight(kg):
    body = intake.predict_stub(intake.IntakeInput(mode="carcass", live_weight_kg=None, carcass_weight_kg=kg))
    assert_contract(body)
    assert body["carcass"]["mid"] == format(kg, "f")


@settings(max_examples=300, deadline=None)
@given(kg=kg3)
def test_live_mode_guarantees_hold_for_any_weight(kg):
    body = intake.predict_stub(intake.IntakeInput(mode="live", live_weight_kg=kg, carcass_weight_kg=None))
    assert_contract(body)
