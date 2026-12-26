"""Faz III parcalama: PDF ve Excel rakamlari, elle yazilmis beklenen degerlerle."""
from __future__ import annotations

import pytest

from oracle import cli, cutting_allocation


def _case(case_id: str) -> dict:
    return next(c for c in cli.cutting_cases() if c["case_id"] == case_id)


def test_pdf_deger_dagitimi():
    e = _case("PDF-CUT-001")["expected"]
    assert [p["allocated_cost"] for p in e["parts"]] == [
        "78.25", "57.23", "46.01", "21.88", "30.30", "19.33", "0.00",
    ]
    assert [p["unit_cost"] for p in e["parts"]] == [
        "12.6210", "16.8324", "11.2220", "8.4154", "11.2222", "9.1179", "0.0000",
    ]
    assert e["total_allocated"] == "253.00"
    assert e["closable"] is True and e["warnings"] == []


def test_pdf_parti_metrikleri():
    e = _case("PDF-CUT-001")["expected"]
    assert e["sellable_kg"] == "21.120"
    assert e["total_sale_value"] == "360.76"
    assert e["gross_profit"] == "107.76"
    assert e["markup_pct"] == "42.59"
    assert e["margin_pct"] == "29.87"
    assert e["yield_pct"] == "96.00"
    assert e["fire_kg"] == "0.880" and e["fire_pct"] == "4.00"
    assert e["allocation_diff"] is None


def test_satis_fiyati_yalniz_kari_degistirir():
    base, e = _case("KZ-2026-004-VAL")["expected"], _case("KZ-2026-008-VAL")["expected"]
    assert e["parts"] == base["parts"] and e["by_product_value"] == base["by_product_value"] == "6.00"
    assert (base["total_sale_value"], base["gross_profit"]) == ("308.50", "21.00")
    # 7 x 13.80 + 67.50 + 45 + 36 + 20 + 22 + 1 x 7.00
    assert (e["total_sale_value"], e["gross_profit"]) == ("294.10", "6.60")


def test_pdf_agirliga_gore():
    e = _case("PDF-CUT-002")["expected"]
    assert e["effective_sellable_unit_cost"] == "11.9792"
    assert e["total_allocated"] == "253.00"


def test_excel_kemiksiz():
    e = _case("XLS-CUT-001")["expected"]
    assert e["total_input_cost"] == e["total_allocated"] == "8500.00"
    assert e["allocation_diff"] == "0.00"
    assert e["effective_sellable_unit_cost"] == "8.5000"
    assert e["yield_pct"] == "100.00"
    assert e["closable"] is True


def test_excel_kemikli():
    e = _case("XLS-CUT-002")["expected"]
    assert e["total_input_cost"] == e["total_allocated"] == "8580.00"
    assert e["parts"][0]["allocated_cost"] == "980.00"
    assert e["parts"][0]["unit_cost"] == "19.6000"
    assert e["effective_sellable_unit_cost"] == "8.5800"
    assert e["yield_pct"] == "83.33"
    assert e["fire_kg"] == "200.000"
    assert e["closable"] is True


def test_gercek_kemiksiz_tablo():
    e = _case("XLS-CUT-003")["expected"]
    assert e["total_input_cost"] == e["total_allocated"] == "31719.39"
    assert e["allocation_diff"] == "-1.40"  # tablodaki Differenz: -1.4012
    assert e["effective_sellable_unit_cost"] == "8.1769"  # Sehne fire: 31719.39 / 3879.16
    assert e["closable"] is True and e["warnings"] == []
    # Fark dagitilinca hicbir parcanin birim maliyeti tablodaki fiyattan 0.1 sentten fazla sapmaz.
    for p, given in zip(e["parts"], _case("XLS-CUT-003")["input"]["parts"]):
        assert abs(float(p["unit_cost"]) - float(given.get("manual_unit_cost") or 0)) <= 0.001


def test_gercek_kemikli_tablo():
    e = _case("XLS-CUT-004")["expected"]
    assert e["total_input_cost"] == e["total_allocated"] == "41534.70"
    assert e["allocation_diff"] == "34.46"  # tablodaki fark: 34.464
    assert e["fire_kg"] == "703.140" and e["yield_pct"] == "86.56"
    assert e["closable"] is True and e["warnings"] == []


@pytest.mark.parametrize(("bonfile", "diff"), [("18.0000", "80.00"), ("20.0000", "-20.00"), (None, "980.00")])
def test_manuel_toplam_tutmazsa_kapanamaz(bonfile, diff):
    inp = _case("XLS-CUT-002")["input"]
    parts = [dict(p) for p in inp["parts"]]
    parts[0]["manual_unit_cost"] = bonfile
    e = cutting_allocation.allocate({**inp, "parts": parts})
    assert e["allocation_diff"] == diff
    assert e["warnings"] == ["ALLOCATION_TOTAL_MISMATCH"]
    assert e["closable"] is False


def test_negatif_manuel_fiyat_reddedilir():
    inp = _case("XLS-CUT-001")["input"]
    parts = [dict(p) for p in inp["parts"]]
    parts[0]["manual_unit_cost"] = "-1.0000"
    with pytest.raises(ValueError):
        cutting_allocation.allocate({**inp, "parts": parts})
