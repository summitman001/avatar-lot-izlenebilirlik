"""Gorev 2: kuzu parcalama ve maliyet dagitimi.

Kurallar:
- agirlik dengesi: balance_diff_kg = giris_kg - sum(tum parcalar, fire ve yan urun dahil)
  |diff| > 0.05 kg ise WEIGHT_IMBALANCE uyarisi ve closable=false
- alis toplami uyusmazligi (hesaplanan != beyan edilen): PURCHASE_TOTAL_MISMATCH. Bu durumda
  cost_basis ve resolution_note ZORUNLUDUR; verilmemisse MISMATCH_RESOLUTION_MISSING ve closable=false
  (dagitim gecici olarak hesaplanan tutar uzerinden gosterilir). Diger esas da `alternative_basis`
  altinda hesaplanip raporlanir.
- fire (is_waste): maliyet tasimaz (0.00), maliyeti satilabilir parcalara yuklenir
- yan urun (is_by_product): kendi satis degeri kadar maliyet tasir (kg * referans fiyat, 2 ondalik),
  bu tutar toplam maliyetten dusulur; kalan havuz ana parcalara dagitilir (net realizable value)
- quantity yontemi: ana parcalara kg oranina, value yontemi: kg * referans fiyat oranina
- dagitim yuvarlamasi: oracle.rounding.distribute (toplam kaynaga birebir esit)
- manual yontemi (kalkulasyon): ana ve yan urun parcasi kg * manual_unit_cost (2 ondalik; girilmemisse 0.00)
  kadar maliyet tasir. allocation_diff = toplam maliyet - girilen kalkulasyon toplami. Fark alis maliyetinin
  binde 2'sini asmiyorsa ana parcalara tutarlariyla orantili dagitilir (gercek kalkulasyon tablolari kucuk bir
  farkla biter); asiyorsa ALLOCATION_TOTAL_MISMATCH ve closable=false
- satis degeri kg * satis fiyatidir (sale_price; bilinmiyorsa referans fiyat). Maliyet dagitimi her zaman
  referans fiyati kullanir
- parti metrikleri: satis degeri, brut kar, alisa gore kar orani, marj, verim, fire ve efektif kg maliyeti
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from .decimal_utils import D, dstr, money, pct2, qty3, unit4
from .rounding import distribute

WEIGHT_TOLERANCE_KG = Decimal("0.05")
WEIGHT_IMBALANCE = "WEIGHT_IMBALANCE"
PURCHASE_TOTAL_MISMATCH = "PURCHASE_TOTAL_MISMATCH"
MISMATCH_RESOLUTION_MISSING = "MISMATCH_RESOLUTION_MISSING"
ALLOCATION_TOTAL_MISMATCH = "ALLOCATION_TOTAL_MISMATCH"
METHODS = ("quantity", "value", "manual")
# shortcut: sabit sinir, isletme baska bir sinir isterse agirlik toleransi gibi ayara tasinir
MANUAL_DIFF_TOLERANCE = Decimal("0.002")
COST_BASES = ("computed", "declared")


@dataclass(frozen=True)
class Part:
    name: str
    kg: Decimal
    reference_price: Decimal  # EUR/kg
    is_waste: bool = False
    is_by_product: bool = False
    manual_unit_cost: Decimal | None = None  # EUR/kg, yalniz manual yonteminde kullanilir
    sale_price: Decimal | None = None  # EUR/kg, yalniz satis degeri ve karda; None => reference_price

    @property
    def role(self) -> str:
        if self.is_waste:
            return "waste"
        if self.is_by_product:
            return "by_product"
        return "main"


def _distribute_costs(total_cost: Decimal, parts: list[Part], method: str) -> tuple[list[Decimal], Decimal, Decimal]:
    """(parca maliyetleri, ana parca havuzu, yan urun degeri toplami)"""
    if method == "manual":
        return _manual_costs(total_cost, parts)
    # Yan urun: kendi satis degeri kadar maliyet tasir
    by_product_cost = {i: money(p.kg * p.reference_price) for i, p in enumerate(parts) if p.role == "by_product"}
    by_product_total = sum(by_product_cost.values(), Decimal(0))
    pool = total_cost - by_product_total
    if pool < 0:
        raise ValueError("yan urun degeri toplam maliyeti asiyor")
    main_idx = [i for i, p in enumerate(parts) if p.role == "main"]
    if not main_idx:
        raise ValueError("en az bir ana parca gerekli")
    if method == "quantity":
        weights = [parts[i].kg for i in main_idx]
    else:
        weights = [parts[i].kg * parts[i].reference_price for i in main_idx]
    main_alloc = dict(zip(main_idx, distribute(pool, weights, 2)))
    costs = []
    for i, p in enumerate(parts):
        if p.role == "main":
            costs.append(main_alloc[i])
        elif p.role == "by_product":
            costs.append(by_product_cost[i])
        else:
            costs.append(Decimal("0.00"))
    return costs, pool, by_product_total


def _manual_lines(parts: list[Part]) -> list[Decimal]:
    """Girilen kalkulasyon tutarlari (kg x birim maliyet), fark dagitilmadan once."""
    return [
        Decimal("0.00") if p.is_waste else money(p.kg * (p.manual_unit_cost or Decimal(0)))
        for p in parts
    ]


def _manual_costs(total_cost: Decimal, parts: list[Part]) -> tuple[list[Decimal], Decimal, Decimal]:
    main_idx = [i for i, p in enumerate(parts) if p.role == "main"]
    if not main_idx:
        raise ValueError("en az bir ana parca gerekli")
    costs = _manual_lines(parts)
    by_product_total = sum((c for p, c in zip(parts, costs) if p.role == "by_product"), Decimal("0.00"))
    pool = total_cost - by_product_total
    main_costs = [costs[i] for i in main_idx]
    diff = pool - sum(main_costs)
    if diff != 0 and abs(diff) <= total_cost * MANUAL_DIFF_TOLERANCE and pool > 0 and sum(main_costs) > 0:
        for i, cost in zip(main_idx, distribute(pool, main_costs, 2)):
            costs[i] = cost
    return costs, pool, by_product_total


def _metrics(input_weight_kg: Decimal, total_cost: Decimal, parts: list[Part], sellable_kg: Decimal) -> dict[str, Any]:
    sale_value = sum(
        (money(p.kg * (p.reference_price if p.sale_price is None else p.sale_price)) for p in parts if not p.is_waste),
        Decimal("0.00"),
    )
    profit = money(sale_value - total_cost)
    fire_kg = qty3(sum((p.kg for p in parts if p.is_waste), Decimal(0)))
    return {
        "total_sale_value": dstr(sale_value),
        "gross_profit": dstr(profit),
        "markup_pct": dstr(pct2(profit / total_cost * 100)) if total_cost > 0 else None,
        "margin_pct": dstr(pct2(profit / sale_value * 100)) if sale_value > 0 else None,
        "yield_pct": dstr(pct2(sellable_kg / input_weight_kg * 100)),
        "fire_kg": dstr(fire_kg),
        "fire_pct": dstr(pct2(fire_kg / input_weight_kg * 100)),
        "effective_sellable_unit_cost": dstr(unit4(total_cost / sellable_kg)) if sellable_kg > 0 else None,
    }


def allocate_cutting(
    input_weight_kg: Decimal,
    parts: list[Part],
    method: str,
    unit_cost_per_kg: Decimal | None = None,
    declared_total_cost: Decimal | None = None,
    cost_basis: str | None = None,
    resolution_note: str | None = None,
    weight_tolerance_kg: Decimal = WEIGHT_TOLERANCE_KG,
) -> dict[str, Any]:
    if method not in METHODS:
        raise ValueError(f"gecersiz yontem: {method}")
    if cost_basis is not None and cost_basis not in COST_BASES:
        raise ValueError(f"gecersiz maliyet esasi: {cost_basis}")
    if input_weight_kg <= 0:
        raise ValueError("giris agirligi sifirdan buyuk olmali")
    if not parts:
        raise ValueError("en az bir parca gerekli")
    for p in parts:
        if p.is_waste and p.is_by_product:
            raise ValueError(f"parca hem fire hem yan urun olamaz: {p.name}")
        if any(v is not None and v < 0 for v in (p.kg, p.reference_price, p.manual_unit_cost, p.sale_price)):
            raise ValueError(f"negatif deger: {p.name}")

    computed_total = money(input_weight_kg * unit_cost_per_kg) if unit_cost_per_kg is not None else None
    declared_total = money(declared_total_cost) if declared_total_cost is not None else None
    totals = {"computed": computed_total, "declared": declared_total}
    if computed_total is None and declared_total is None:
        raise ValueError("unit_cost_per_kg veya declared_total_cost gerekli")

    mismatch = computed_total is not None and declared_total is not None and computed_total != declared_total
    # Esas verilmemisse gecici olarak hesaplanan tutar (yoksa beyan) kullanilir
    basis_used = cost_basis or ("computed" if computed_total is not None else "declared")
    if totals[basis_used] is None:
        raise ValueError(f"{basis_used} esasi icin gerekli girdi eksik")
    total_cost = totals[basis_used]
    note = (resolution_note or "").strip() or None
    unresolved = mismatch and (cost_basis is None or note is None)

    warnings: list[str] = []
    if mismatch:
        warnings.append(PURCHASE_TOTAL_MISMATCH)
    if unresolved:
        warnings.append(MISMATCH_RESOLUTION_MISSING)

    parts_weight = sum((p.kg for p in parts), Decimal(0))
    balance_diff = input_weight_kg - parts_weight
    balanced = abs(balance_diff) <= weight_tolerance_kg
    if not balanced:
        warnings.append(WEIGHT_IMBALANCE)

    costs, pool, by_product_total = _distribute_costs(total_cost, parts, method)
    total_allocated = sum(costs, Decimal("0.00"))
    allocation_diff = None
    if method == "manual":
        allocation_diff = total_cost - sum(_manual_lines(parts))
        if total_allocated != total_cost:
            warnings.append(ALLOCATION_TOTAL_MISMATCH)
    else:
        assert total_allocated == total_cost, "dagitim toplami maliyete esit olmali"
    closable = balanced and not unresolved and total_allocated == total_cost

    out_parts = [
        {
            "name": p.name,
            "role": p.role,
            "kg": dstr(qty3(p.kg)),
            "yield_pct": dstr(pct2(p.kg / input_weight_kg * 100)),
            "allocated_cost": dstr(cost),
            "unit_cost": dstr(unit4(cost / p.kg)) if p.kg > 0 else "0.0000",
        }
        for p, cost in zip(parts, costs)
    ]

    alternative = None
    if mismatch:
        other = "declared" if basis_used == "computed" else "computed"
        alt_costs, _, _ = _distribute_costs(totals[other], parts, method)
        alternative = {
            "cost_basis": other,
            "total_input_cost": dstr(totals[other]),
            "parts": [{"name": p.name, "allocated_cost": dstr(c)} for p, c in zip(parts, alt_costs)],
            "total_allocated": dstr(sum(alt_costs, Decimal(0))),
        }

    sellable_kg = sum((p.kg for p in parts if p.role == "main"), Decimal(0))
    return {
        "method": method,
        "cost_basis": cost_basis,
        "cost_basis_used": basis_used,
        "resolution_note": note,
        "input_weight_kg": dstr(qty3(input_weight_kg)),
        "computed_total_cost": None if computed_total is None else dstr(computed_total),
        "declared_total_cost": None if declared_total is None else dstr(declared_total),
        "total_input_cost": dstr(total_cost),
        "parts_weight_kg": dstr(qty3(parts_weight)),
        "balance_diff_kg": dstr(qty3(balance_diff)),
        "closable": closable,
        "sellable_kg": dstr(qty3(sellable_kg)),
        "by_product_value": dstr(by_product_total.quantize(Decimal("0.01"))),
        "allocation_pool": dstr(pool),
        "parts": out_parts,
        "total_allocated": dstr(total_allocated),
        "alternative_basis": alternative,
        "warnings": warnings,
        **_metrics(input_weight_kg, total_cost, parts, sellable_kg),
        "allocation_diff": None if allocation_diff is None else dstr(money(allocation_diff)),
    }


def allocate(inp: dict[str, Any]) -> dict[str, Any]:
    """Golden `input` sozlugunden `expected` sozlugunu uretir."""
    parts = [
        Part(
            name=raw["name"],
            kg=D(raw["kg"]),
            reference_price=D(raw["reference_price"]),
            is_waste=bool(raw.get("is_waste", False)),
            is_by_product=bool(raw.get("is_by_product", False)),
            manual_unit_cost=D(raw["manual_unit_cost"]) if raw.get("manual_unit_cost") is not None else None,
            sale_price=D(raw["sale_price"]) if raw.get("sale_price") is not None else None,
        )
        for raw in inp["parts"]
    ]
    return allocate_cutting(
        input_weight_kg=D(inp["input_weight_kg"]),
        parts=parts,
        method=inp["method"],
        unit_cost_per_kg=D(inp["unit_cost_per_kg"]) if inp.get("unit_cost_per_kg") is not None else None,
        declared_total_cost=D(inp["declared_total_cost"]) if inp.get("declared_total_cost") is not None else None,
        cost_basis=inp.get("cost_basis"),
        resolution_note=inp.get("resolution_note"),
    )
