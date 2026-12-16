"""/predict/intake dana testleri (docs/main-kontrol-raporu-ve-faz4-gorev-dosyasi.md Bolum 3.3)."""
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from hypothesis import given, settings
from hypothesis import strategies as st

from app import intake
from app.main import app
from app.models.intake_ridge import OBSERVATION_VALUES

MEAT = ["bonfile", "antrikot", "roastbeef", "but", "dos", "kaburga", "onkol", "boyun", "kiymalik"]
PARTS = [*MEAT, "kemik_fire"]
KINDS = ["bone_in", "boneless"]


def carcass_request(kg: str, kind: str | None = "bone_in", **extra) -> dict:
    return {"species": "beef", "carcass_kind": kind, "mode": "carcass", "carcass_weight_kg": kg, **extra}


def history_record(carcass: str, bonfile_shift: str = "0", bone: bool = True) -> dict:
    """Excel oranlarinda bir kesim; bonfile_shift kadar kg kiymaliktan bonfileye kayar."""
    total = Decimal(carcass)
    meat = total * 5 / 6 if bone else total
    share = {"bonfile": "0.05", "antrikot": "0.10", "roastbeef": "0.10", "but": "0.15", "dos": "0.15",
             "kaburga": "0.10", "onkol": "0.10", "boyun": "0.15", "kiymalik": "0.10"}
    parts = {p: (meat * Decimal(s)).quantize(Decimal("0.001")) for p, s in share.items()}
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
    assert Decimal("150") < Decimal(bone["mid"]) < Decimal("250")
    assert Decimal(bone["low"]) < Decimal(bone["high"])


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
