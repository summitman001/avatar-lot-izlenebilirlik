"""Gorev 1: dis hizmetle uretim maliyeti (EKP).

Yuvarlama kurali (Go ve Android ile ayni):
    her maliyet satiri (her hammadde satiri ve hizmet satiri) ayri ayri 2 ondalik ROUND_HALF_UP
    material_cost = yuvarlanmis hammadde satirlarinin toplami
    service_cost  = round2(faturalanan_adet * hizmet_birim_fiyati)
    total_cost    = material_cost + service_cost   (satir toplamlari total_cost'a birebir esit)
    ekp_unit      = round4(total_cost / teslim_alinan_adet)
    ekp_display   = round2(total_cost / teslim_alinan_adet)   (ekp_unit'ten ikinci kez yuvarlama YOK)
Degerleme her zaman ekp_unit (4 ondalik) veya total_cost uzerinden yapilir;
ekp_display ile carpmak yanlistir (bkz. rounding_proof).

Faz III giderleri (her gider satiri ayri round2):
    producer_expense_total = uretici giderleri toplami (baharat, bagirsak, ambalaj, etiket, iscilik)
    total_cost = herstellkosten_total = material_cost + service_cost + producer_expense_total
    overhead_total = genel giderler toplami; stok degerine girmez
    selbstkosten_total = herstellkosten_total + overhead_total (unit 4, display 2 ondalik, tek yuvarlama)
Lot birim maliyeti ekp_unit (= herstellkosten_unit) olarak kalir.

Verim: teslim alinan adet urunun unit_weight_kg degeriyle kg'a cevrilir
(output_kg = adet * unit_weight_kg); lot miktarlari kg'dir.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from .decimal_utils import D, dstr, money, pct2, qty3, ratio4, unit4

CATEGORIES = ("meat", "spice", "casing", "other")
PRODUCER_CATEGORIES = ("spice", "casing", "packaging", "label", "labor", "other_producer")
OVERHEAD_CATEGORIES = (
    "transport_out", "transport_in", "receiving_qc", "storage_cooling", "order_processing",
    "invoicing_accounting", "sales", "general_admin", "other_overhead",
)
INVOICED_QTY_MISMATCH = "INVOICED_QTY_MISMATCH"


@dataclass(frozen=True)
class Lot:
    name: str
    category: str
    quantity: Decimal  # kg
    unit_cost: Decimal  # EUR/kg


@dataclass(frozen=True)
class Expense:
    category: str
    description: str
    amount: Decimal  # EUR


@dataclass(frozen=True)
class ProductionResult:
    material_cost: Decimal
    service_cost: Decimal
    total_cost: Decimal
    ekp_unit: Decimal
    ekp_display: Decimal
    delivered_qty: Decimal
    invoiced_qty: Decimal
    unit_weight_kg: Decimal | None
    output_kg: Decimal | None
    ekp_per_kg: Decimal | None
    input_kg_total: Decimal
    yield_input_pct: Decimal | None
    yield_meat_ratio: Decimal | None
    lot_lines: list[tuple[str, Decimal]]
    sale_price: Decimal | None
    revenue: Decimal | None
    gross_profit_unit: Decimal | None
    gross_profit_total: Decimal | None
    margin_pct: Decimal | None
    warnings: list[str]
    producer_lines: list[tuple[Expense, Decimal]]
    producer_expense_total: Decimal
    overhead_lines: list[tuple[Expense, Decimal]]
    overhead_total: Decimal
    overhead_unit: Decimal
    overhead_display: Decimal
    selbstkosten_total: Decimal
    selbstkosten_unit: Decimal
    selbstkosten_display: Decimal
    actual_output_weight_kg: Decimal | None
    drying_loss_kg: Decimal | None
    net_profit_unit: Decimal | None
    net_profit_total: Decimal | None
    net_margin_pct: Decimal | None

    def to_json(self) -> dict[str, Any]:
        def s(x: Decimal | None) -> str | None:
            return None if x is None else dstr(x)

        return {
            "lot_lines": [{"name": n, "amount": dstr(a)} for n, a in self.lot_lines],
            "material_cost": s(self.material_cost),
            "service_cost": s(self.service_cost),
            "total_cost": s(self.total_cost),
            "delivered_qty": s(self.delivered_qty),
            "invoiced_qty": s(self.invoiced_qty),
            "ekp_unit": s(self.ekp_unit),
            "ekp_display": s(self.ekp_display),
            "unit_weight_kg": s(self.unit_weight_kg),
            "output_kg": s(self.output_kg),
            "ekp_per_kg": s(self.ekp_per_kg),
            "input_kg_total": s(self.input_kg_total),
            "yield_input_pct": s(self.yield_input_pct),
            "yield_meat_ratio": s(self.yield_meat_ratio),
            "sale_price": s(self.sale_price),
            "revenue": s(self.revenue),
            "gross_profit_unit": s(self.gross_profit_unit),
            "gross_profit_total": s(self.gross_profit_total),
            "margin_pct": s(self.margin_pct),
            "warnings": list(self.warnings),
            "producer_expense_lines": _expense_json(self.producer_lines),
            "producer_expense_total": s(self.producer_expense_total),
            "herstellkosten_total": s(self.total_cost),
            "herstellkosten_unit": s(self.ekp_unit),
            "herstellkosten_display": s(self.ekp_display),
            "overhead_lines": _expense_json(self.overhead_lines),
            "overhead_total": s(self.overhead_total),
            "overhead_unit": s(self.overhead_unit),
            "overhead_display": s(self.overhead_display),
            "selbstkosten_total": s(self.selbstkosten_total),
            "selbstkosten_unit": s(self.selbstkosten_unit),
            "selbstkosten_display": s(self.selbstkosten_display),
            "actual_output_weight_kg": s(self.actual_output_weight_kg),
            "drying_loss_kg": s(self.drying_loss_kg),
            "net_profit_unit": s(self.net_profit_unit),
            "net_profit_total": s(self.net_profit_total),
            "net_margin_pct": s(self.net_margin_pct),
        }


def _expense_json(lines: list[tuple[Expense, Decimal]]) -> list[dict[str, str]]:
    return [{"category": e.category, "description": e.description, "amount": dstr(a)} for e, a in lines]


def _expense_lines(expenses: list[Expense], categories: tuple[str, ...]) -> list[tuple[Expense, Decimal]]:
    for e in expenses:
        if e.category not in categories:
            raise ValueError(f"gecersiz gider kategorisi: {e.category}")
        if e.amount < 0:
            raise ValueError("gider tutari negatif olamaz")
    return [(e, money(e.amount)) for e in expenses]


def calculate_production_cost(
    lots: list[Lot],
    delivered_qty: Decimal,
    service_unit_price: Decimal,
    invoiced_qty: Decimal | None = None,
    sale_price: Decimal | None = None,
    unit_weight_kg: Decimal | None = None,
    producer_expenses: list[Expense] | None = None,
    overhead_expenses: list[Expense] | None = None,
    actual_output_weight_kg: Decimal | None = None,
) -> ProductionResult:
    if delivered_qty <= 0:
        raise ValueError("teslim alinan adet sifirdan buyuk olmali")
    if service_unit_price < 0:
        raise ValueError("hizmet birim fiyati negatif olamaz")
    if unit_weight_kg is not None and unit_weight_kg <= 0:
        raise ValueError("unit_weight_kg sifirdan buyuk olmali")
    if actual_output_weight_kg is not None and actual_output_weight_kg <= 0:
        raise ValueError("actual_output_weight_kg sifirdan buyuk olmali")
    for lot in lots:
        if lot.category not in CATEGORIES:
            raise ValueError(f"gecersiz kategori: {lot.category}")
        if lot.quantity < 0 or lot.unit_cost < 0:
            raise ValueError("miktar ve birim maliyet negatif olamaz")
    if invoiced_qty is None:
        invoiced_qty = delivered_qty
    if invoiced_qty < 0:
        raise ValueError("faturalanan adet negatif olamaz")

    # Her satir ayri ayri yuvarlanir; toplamlar yuvarlanmis satirlarin toplamidir
    lot_lines = [(lot.name, money(lot.quantity * lot.unit_cost)) for lot in lots]
    material_cost = sum((a for _, a in lot_lines), Decimal(0))
    service_cost = money(invoiced_qty * service_unit_price)
    producer_lines = _expense_lines(producer_expenses or [], PRODUCER_CATEGORIES)
    overhead_lines = _expense_lines(overhead_expenses or [], OVERHEAD_CATEGORIES)
    producer_total = sum((a for _, a in producer_lines), Decimal("0.00"))
    overhead_total = sum((a for _, a in overhead_lines), Decimal("0.00"))
    total_cost = material_cost + service_cost + producer_total  # = Herstellkosten
    selbst_total = total_cost + overhead_total
    ekp_exact = total_cost / delivered_qty

    warnings: list[str] = []
    if invoiced_qty != delivered_qty:
        warnings.append(INVOICED_QTY_MISMATCH)

    input_kg = sum((lot.quantity for lot in lots), Decimal(0))
    meat_kg = sum((lot.quantity for lot in lots if lot.category == "meat"), Decimal(0))
    # Tartilan agirlik verilmisse o, yoksa adet x birim agirlik
    if actual_output_weight_kg is not None:
        output_kg = actual_output_weight_kg
    else:
        output_kg = delivered_qty * unit_weight_kg if unit_weight_kg is not None else None
    yield_input = yield_meat = ekp_per_kg = None
    if output_kg is not None:
        ekp_per_kg = unit4(total_cost / output_kg)
        if input_kg > 0:
            yield_input = pct2(output_kg / input_kg * 100)
        if meat_kg > 0:
            yield_meat = ratio4(output_kg / meat_kg)

    revenue = profit_unit = profit_total = margin = None
    net_unit = net_total = net_margin = None
    if sale_price is not None:
        if sale_price < 0:
            raise ValueError("satis fiyati negatif olamaz")
        revenue = money(sale_price * delivered_qty)
        profit_unit = unit4(sale_price - ekp_exact)
        profit_total = revenue - total_cost
        margin = pct2(profit_total / revenue * 100) if revenue > 0 else None
        net_unit = unit4(sale_price - selbst_total / delivered_qty)
        net_total = revenue - selbst_total
        net_margin = pct2(net_total / revenue * 100) if revenue > 0 else None

    return ProductionResult(
        material_cost=material_cost,
        service_cost=service_cost,
        total_cost=total_cost,
        ekp_unit=unit4(ekp_exact),
        ekp_display=money(ekp_exact),
        delivered_qty=delivered_qty,
        invoiced_qty=invoiced_qty,
        unit_weight_kg=unit_weight_kg,
        output_kg=None if output_kg is None else qty3(output_kg),
        ekp_per_kg=ekp_per_kg,
        input_kg_total=qty3(input_kg),
        yield_input_pct=yield_input,
        yield_meat_ratio=yield_meat,
        lot_lines=lot_lines,
        sale_price=sale_price,
        revenue=revenue,
        gross_profit_unit=profit_unit,
        gross_profit_total=profit_total,
        margin_pct=margin,
        warnings=warnings,
        producer_lines=producer_lines,
        producer_expense_total=producer_total,
        overhead_lines=overhead_lines,
        overhead_total=overhead_total,
        overhead_unit=unit4(overhead_total / delivered_qty),
        overhead_display=money(overhead_total / delivered_qty),
        selbstkosten_total=selbst_total,
        selbstkosten_unit=unit4(selbst_total / delivered_qty),
        selbstkosten_display=money(selbst_total / delivered_qty),
        actual_output_weight_kg=None if actual_output_weight_kg is None else qty3(actual_output_weight_kg),
        drying_loss_kg=None if output_kg is None else qty3(input_kg - output_kg),
        net_profit_unit=net_unit,
        net_profit_total=net_total,
        net_margin_pct=net_margin,
    )


def rounding_proof(result: ProductionResult) -> dict[str, str]:
    """ekp_display * adet ile total_cost'un neden esit olmadigini gosterir."""
    naive = money(result.ekp_display * result.delivered_qty)
    return {
        "ekp_display_times_qty": dstr(naive),
        "total_cost": dstr(result.total_cost),
        "difference": dstr(naive - result.total_cost),
    }


def parse_input(inp: dict[str, Any]) -> dict[str, Any]:
    """Golden `input` sozlugunu calculate_production_cost argumanlarina cevirir."""
    return {
        "lots": [
            Lot(name=r["name"], category=r["category"], quantity=D(r["quantity"]), unit_cost=D(r["unit_cost"]))
            for r in inp["lots"]
        ],
        "delivered_qty": D(inp["delivered_qty"]),
        "service_unit_price": D(inp["service_unit_price"]),
        "invoiced_qty": D(inp["invoiced_qty"]) if inp.get("invoiced_qty") is not None else None,
        "sale_price": D(inp["sale_price"]) if inp.get("sale_price") is not None else None,
        "unit_weight_kg": D(inp["unit_weight_kg"]) if inp.get("unit_weight_kg") is not None else None,
        "producer_expenses": [_parse_expense(e) for e in inp.get("producer_expenses") or []],
        "overhead_expenses": [_parse_expense(e) for e in inp.get("overhead_expenses") or []],
        "actual_output_weight_kg": (
            D(inp["actual_output_weight_kg"]) if inp.get("actual_output_weight_kg") is not None else None
        ),
    }


def _parse_expense(e: dict[str, Any]) -> Expense:
    return Expense(category=e["category"], description=e["description"], amount=D(e["amount"]))


def calculate(inp: dict[str, Any]) -> dict[str, Any]:
    """Golden `input` sozlugunden `expected` sozlugunu uretir."""
    return calculate_production_cost(**parse_input(inp)).to_json()
