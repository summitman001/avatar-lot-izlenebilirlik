"""ML tahmin servisi. Lot izlenebilirligi ve geri cagirma ML'e DAYANMAZ; ML sadece tahmindir.

Tum sayisal alanlar Decimal string'dir.
"""
from __future__ import annotations

import base64
from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field, model_validator

from oracle.decimal_utils import dstr, qty3, ratio4

from . import anomaly
from . import intake
from . import ocr as ocr_module
from . import pages
from .config import OCR, THRESHOLDS
from .models.base import CUTTING, PRODUCTION
from .service import ModelService, frame


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.service = ModelService().bootstrap()
    app.state.intake = intake.IntakePredictor.load()
    yield


app = FastAPI(title="ML Tahmin Servisi", version="0.1.0", lifespan=lifespan)


def _service(request: Request) -> ModelService:
    service = getattr(request.app.state, "service", None)
    if service is None or not service.ready:
        raise HTTPException(status_code=503, detail="modeller yuklenmedi")
    return service


class ProductionRequest(BaseModel):
    et_kg: Decimal = Field(gt=0, le=100000, max_digits=12, decimal_places=3)
    supplier_id: str | None = None
    producer_id: str | None = None
    unit_weight_kg: Decimal = Field(default=Decimal("1.000"), gt=0, le=100, max_digits=8, decimal_places=3)
    order_date: date | None = None  # baseline kullanmaz; ay turunden Ridge/GBM icin kullanilir
    # Asagidakiler backend sozlesmesinde ZORUNLU DEGIL (bkz. docs/assumptions.md madde 11-12);
    # verilmezse Ridge/GBM egitim ortalamalarini kullanir, baseline etkilenmez.
    lot_age_days: int | None = Field(default=None, ge=0, le=365)
    spice_kg: Decimal | None = Field(default=None, gt=0, le=1000, max_digits=10, decimal_places=3)
    casing_kg: Decimal | None = Field(default=None, gt=0, le=1000, max_digits=10, decimal_places=3)


class ProductionResponse(BaseModel):
    model_name: str
    model_version: str
    baseline: bool
    supplier_used: str
    fallback: bool
    et_kg: str
    unit_weight_kg: str
    predicted_yield_ratio: str
    predicted_output_kg: str
    predicted_delivered_qty: str  # adet = cikti kg / unit_weight_kg


class CuttingRequest(BaseModel):
    carcass_kg: Decimal = Field(gt=0, le=200, max_digits=9, decimal_places=3)
    breed: str | None = None
    sex: str | None = None


class CuttingPartOut(BaseModel):
    part: str
    kg: str
    ratio: str


class CuttingResponse(BaseModel):
    model_name: str
    model_version: str
    baseline: bool
    breed_used: str
    fallback: bool
    carcass_kg: str
    sellable_kg: str
    expected_fire_kg: str
    expected_fire_ratio: str
    parts: list[CuttingPartOut]


@app.get("/health")
def health(request: Request) -> dict[str, object]:
    service = getattr(request.app.state, "service", None)
    return {"status": "ok", "models_loaded": bool(service and service.ready)}


@app.get("/models")
def models(request: Request) -> dict[str, object]:
    return {"models": _service(request).describe()}


@app.post("/predict/production", response_model=ProductionResponse)
def predict_production(req: ProductionRequest, request: Request) -> ProductionResponse:
    loaded = _service(request).active(PRODUCTION)
    pred = loaded.model.predict(
        frame(
            et_kg=dstr(req.et_kg),
            supplier_id=req.supplier_id,
            producer_id=req.producer_id,
            unit_weight_kg=dstr(req.unit_weight_kg),
            order_date=req.order_date,
            month=req.order_date.month if req.order_date else None,
            lot_age_days=req.lot_age_days,
            spice_kg=dstr(req.spice_kg) if req.spice_kg is not None else None,
            casing_kg=dstr(req.casing_kg) if req.casing_kg is not None else None,
        )
    )[0]
    return ProductionResponse(
        model_name=loaded.info.name,
        model_version=loaded.info.version,
        baseline=loaded.info.baseline,
        supplier_used=pred.notes.get("supplier_used", "ALL"),
        fallback=bool(pred.notes.get("fallback", False)),
        et_kg=dstr(req.et_kg),
        unit_weight_kg=dstr(req.unit_weight_kg),
        predicted_yield_ratio=dstr(pred.yield_ratio),
        predicted_output_kg=dstr(qty3(pred.delivered_qty * req.unit_weight_kg)),
        predicted_delivered_qty=dstr(pred.delivered_qty),
    )


@app.post("/predict/cutting", response_model=CuttingResponse)
def predict_cutting(req: CuttingRequest, request: Request) -> CuttingResponse:
    loaded = _service(request).active(CUTTING)
    pred = loaded.model.predict(frame(carcass_kg=dstr(req.carcass_kg), breed=req.breed, sex=req.sex))[0]
    carcass = qty3(req.carcass_kg)
    sellable = sum(pred.parts_kg.values(), Decimal(0))
    return CuttingResponse(
        model_name=loaded.info.name,
        model_version=loaded.info.version,
        baseline=loaded.info.baseline,
        breed_used=pred.notes.get("breed_used", "ALL"),
        fallback=bool(pred.notes.get("fallback", False)),
        carcass_kg=dstr(carcass),
        sellable_kg=dstr(sellable),
        expected_fire_kg=dstr(pred.fire_kg),
        expected_fire_ratio=dstr(pred.notes.get("expected_fire_ratio", ratio4(pred.fire_kg / carcass))),
        parts=[CuttingPartOut(part=p, kg=dstr(kg), ratio=dstr(ratio4(kg / carcass))) for p, kg in pred.parts_kg.items()],
    )


# ---------------------------------------------------------------------------
# Hayvan girisi parcalama tahmini (sozlesme: docs/hayvan-girisi-gorev-dosyasi.md Bolum 4.5).
# Durumsuzdur: tedarikci gecmisi istekte gelir. Karkas degerleri soguk esdegeridir.
# Modelleri ModelService'ten ayridir (intake.IntakePredictor) ve /models listesinde yer almaz.
# ---------------------------------------------------------------------------

PositiveKg = Annotated[Decimal, Field(gt=0, max_digits=10, decimal_places=3)]
PartKg = Annotated[Decimal, Field(ge=0, max_digits=10, decimal_places=3)]


class IntakeCuttingHistory(BaseModel):
    carcass_kg: PositiveKg
    parts: dict[str, PartKg]  # anahtarlar ture gore IntakeRequest'te dogrulanir


class IntakeDressingHistory(BaseModel):
    live_kg: PositiveKg
    carcass_kg: PositiveKg


class IntakeRequest(BaseModel):
    species: Literal["lamb", "beef"]
    carcass_kind: Literal["bone_in", "boneless"] | None = None  # yalniz dana; bos ise bone_in
    mode: Literal["live", "carcass"]
    live_weight_kg: Decimal | None = Field(default=None, gt=0, le=3000, max_digits=10, decimal_places=3)
    carcass_weight_kg: Decimal | None = Field(default=None, gt=0, le=2000, max_digits=10, decimal_places=3)
    sex: Literal["male", "female"] | None = None
    age_class: Literal["young", "yearling", "adult"] | None = None
    fat_class: Literal["lean", "medium", "fat"] | None = None
    supplier_cutting_history: list[IntakeCuttingHistory] = Field(default_factory=list, max_length=intake.MAX_HISTORY)
    supplier_dressing_history: list[IntakeDressingHistory] = Field(default_factory=list, max_length=intake.MAX_HISTORY)

    @model_validator(mode="after")
    def _species_fields(self) -> "IntakeRequest":
        if self.species == "lamb" and self.carcass_kind is not None:
            raise ValueError("carcass_kind yalniz beef icin gonderilir")
        expected = intake.SPECIES_PARTS[self.species]
        for record in self.supplier_cutting_history:
            missing = [p for p in expected if p not in record.parts]
            if missing:
                raise ValueError(f"supplier_cutting_history.parts eksik anahtar: {', '.join(missing)}")
        return self

    @model_validator(mode="after")
    def _mode_weights(self) -> "IntakeRequest":
        if self.mode == "carcass":
            # Sozlesme: kesilmis modda live_weight_kg yok sayilir.
            if self.carcass_weight_kg is None:
                raise ValueError("carcass modunda carcass_weight_kg zorunlu")
        else:
            if self.live_weight_kg is None:
                raise ValueError("live modunda live_weight_kg zorunlu")
            if self.carcass_weight_kg is not None:
                raise ValueError("live modunda carcass_weight_kg gonderilmez")
        return self


class IntakeModelOut(BaseModel):
    name: str
    version: str
    coverage: str
    synthetic: bool


class IntakeRangeOut(BaseModel):
    low: str
    mid: str
    high: str


class IntakeCarcassOut(IntakeRangeOut):
    source: Literal["given", "predicted"]


class IntakePartOut(BaseModel):
    part: str
    low: str
    mid: str
    high: str


class IntakeHistoryUsedOut(BaseModel):
    cutting: int
    dressing: int


class IntakeResponse(BaseModel):
    model: IntakeModelOut
    carcass: IntakeCarcassOut
    dressing_ratio: IntakeRangeOut | None
    parts: list[IntakePartOut]
    unknown_fields: list[str]
    supplier_history_used: IntakeHistoryUsedOut
    warnings: list[str]


@app.post("/predict/intake", response_model=IntakeResponse)
def predict_intake(req: IntakeRequest, request: Request) -> IntakeResponse:
    predictor = getattr(request.app.state, "intake", None)
    if predictor is None:
        raise HTTPException(status_code=503, detail="modeller yuklenmedi")
    result = predictor.predict(
        intake.IntakeInput(
            mode=req.mode,
            live_weight_kg=req.live_weight_kg,
            carcass_weight_kg=req.carcass_weight_kg,
            observations={f: getattr(req, f) for f in intake.OBSERVATION_FIELDS},
            cutting_history=[(h.carcass_kg, h.parts) for h in req.supplier_cutting_history],
            dressing_history=[(h.live_kg, h.carcass_kg) for h in req.supplier_dressing_history],
            species=req.species,
            carcass_kind=req.carcass_kind,
        )
    )
    return IntakeResponse.model_validate(result)


class AnomalyRequest(BaseModel):
    """Her alan opsiyoneldir: hangi alanlar verilirse yalnizca o kurallar calisir (best-effort).

    Sozlesme ve ornekler: docs/anomaly-integration.md.
    """

    reference_id: str | None = None

    # VERIM_DUSUK (production)
    actual_yield_ratio: Decimal | None = None
    et_kg: Decimal | None = Field(default=None, gt=0)
    supplier_id: str | None = None
    producer_id: str | None = None

    # FIRE_YUKSEK (cutting)
    actual_fire_kg: Decimal | None = Field(default=None, ge=0)
    carcass_kg: Decimal | None = Field(default=None, gt=0)
    breed: str | None = None
    sex: str | None = None

    # MALIYET_ARTISI
    current_unit_cost: Decimal | None = Field(default=None, gt=0)
    recent_unit_costs: list[Decimal] | None = None

    # EKP_SAPMA
    predicted_ekp_unit: Decimal | None = Field(default=None, gt=0)
    actual_ekp_unit: Decimal | None = Field(default=None, gt=0)

    # KUTLE_DENGESI
    input_weight_kg: Decimal | None = Field(default=None, gt=0)
    output_weights_kg: list[Decimal] | None = None


class AnomalyFindingOut(BaseModel):
    code: str
    severity: str
    message: str
    evidence: dict[str, str]


class AnomalyResponse(BaseModel):
    reference_id: str | None
    findings: list[AnomalyFindingOut]


def _residual_std(service: ModelService, task: str, field: str) -> float:
    cv = service.active(task).metrics.get("cv") or {}
    return float(cv.get(field, 0.0) or 0.0)


@app.post("/detect/anomaly", response_model=AnomalyResponse)
def detect_anomaly(req: AnomalyRequest, request: Request) -> AnomalyResponse:
    service = _service(request)
    findings: list[anomaly.AnomalyFinding] = []

    if req.actual_yield_ratio is not None and req.et_kg is not None:
        loaded = service.active(PRODUCTION)
        pred = loaded.model.predict(
            frame(et_kg=dstr(req.et_kg), supplier_id=req.supplier_id, producer_id=req.producer_id)
        )[0]
        sigma = _residual_std(service, PRODUCTION, "residual_std_yield_ratio")
        finding = anomaly.check_verim_dusuk(req.actual_yield_ratio, pred.yield_ratio, sigma, THRESHOLDS.yield_sigma)
        if finding:
            findings.append(finding)

    if req.actual_fire_kg is not None and req.carcass_kg is not None:
        loaded = service.active(CUTTING)
        pred = loaded.model.predict(frame(carcass_kg=dstr(req.carcass_kg), breed=req.breed, sex=req.sex))[0]
        actual_fire_ratio = ratio4(req.actual_fire_kg / req.carcass_kg)
        predicted_fire_ratio = pred.notes.get("expected_fire_ratio", ratio4(pred.fire_kg / req.carcass_kg))
        sigma = _residual_std(service, CUTTING, "residual_std_fire_ratio")
        finding = anomaly.check_fire_yuksek(actual_fire_ratio, predicted_fire_ratio, sigma, THRESHOLDS.fire_sigma)
        if finding:
            findings.append(finding)

    if req.current_unit_cost is not None and req.recent_unit_costs:
        finding = anomaly.check_maliyet_artisi(req.current_unit_cost, req.recent_unit_costs, THRESHOLDS.cost_increase_pct)
        if finding:
            findings.append(finding)

    if req.predicted_ekp_unit is not None and req.actual_ekp_unit is not None:
        finding = anomaly.check_ekp_sapma(req.actual_ekp_unit, req.predicted_ekp_unit, THRESHOLDS.ekp_deviation_pct)
        if finding:
            findings.append(finding)

    if req.input_weight_kg is not None and req.output_weights_kg is not None:
        finding = anomaly.check_kutle_dengesi(req.input_weight_kg, req.output_weights_kg)
        if finding:
            findings.append(finding)

    return AnomalyResponse(reference_id=req.reference_id, findings=[AnomalyFindingOut(**f.to_json()) for f in findings])


# ---------------------------------------------------------------------------
# Fatura/irsaliye OCR (bkz. docs/invoice-ocr.md). Model yuklenmesine (ModelService) DAYANMAZ:
# ML modelleri kapali/yuklenmemis olsa da (health degraded) bu uc nokta calisir.
# ---------------------------------------------------------------------------


class OcrFieldOut(BaseModel):
    value: str | None
    confidence: float
    source_text: str
    warnings: list[str]


class OcrLineOut(BaseModel):
    product_name: OcrFieldOut
    quantity: OcrFieldOut
    unit: OcrFieldOut
    unit_price: OcrFieldOut
    line_total: OcrFieldOut
    lot_no: OcrFieldOut
    expiry_date: OcrFieldOut
    warnings: list[str]


class InvoiceExtractionResponse(BaseModel):
    supplier_name: OcrFieldOut
    document_no: OcrFieldOut
    document_date: OcrFieldOut
    currency: OcrFieldOut
    lines: list[OcrLineOut]
    overall_confidence: float
    raw_text: str
    warnings: list[str]


def _field_out(f: ocr_module.FieldResult) -> OcrFieldOut:
    return OcrFieldOut(value=f.value, confidence=f.confidence, source_text=f.source_text, warnings=f.warnings)


def _line_out(l: ocr_module.LineResult) -> OcrLineOut:
    return OcrLineOut(
        product_name=_field_out(l.product_name), quantity=_field_out(l.quantity), unit=_field_out(l.unit),
        unit_price=_field_out(l.unit_price), line_total=_field_out(l.line_total),
        lot_no=_field_out(l.lot_no), expiry_date=_field_out(l.expiry_date), warnings=l.warnings,
    )


class DocumentPagesResponse(BaseModel):
    pages: list[str]  # base64 JPEG


@app.post("/render/document", response_model=DocumentPagesResponse)
def render_document(file: UploadFile = File(...)) -> DocumentPagesResponse:
    content = file.file.read()
    if len(content) > OCR.max_file_size_bytes:
        raise HTTPException(status_code=413, detail="dosya boyutu siniri asildi")
    try:
        return DocumentPagesResponse(pages=[base64.b64encode(p).decode() for p in pages.render_pages(content)])
    except pages.UnreadableDocumentError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e


@app.post("/extract/invoice", response_model=InvoiceExtractionResponse)
async def extract_invoice(file: UploadFile = File(...)) -> InvoiceExtractionResponse:
    content = await file.read()
    if len(content) > OCR.max_file_size_bytes:
        raise HTTPException(status_code=413, detail="dosya boyutu siniri asildi")
    result = ocr_module.extract_invoice(content, file.content_type or "", file.filename or "")
    return InvoiceExtractionResponse(
        supplier_name=_field_out(result.supplier_name),
        document_no=_field_out(result.document_no),
        document_date=_field_out(result.document_date),
        currency=_field_out(result.currency),
        lines=[_line_out(l) for l in result.lines],
        overall_confidence=result.overall_confidence,
        raw_text=result.raw_text,
        warnings=result.warnings,
    )
