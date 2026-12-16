package com.avatar.lotsales.data.net

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import retrofit2.http.GET
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Hayvan girisi fisleri ve parcalama tahmini (gorev dosyasi 4.4); yalniz okuma, internet gerekir (Room'a yazilmaz).
 * Decimal'ler SyncApi'deki gibi String tasinir, ekranda BigDecimal'e cevrilir.
 */
interface PlannerApi {
    @GET("animal-intakes")
    suspend fun list(@Query("limit") limit: Int = 50): IntakeListDto

    @GET("animal-intakes/{id}/forecast")
    suspend fun forecast(@Path("id") id: String): ForecastDto
}

@Serializable
data class IntakeListDto(val items: List<IntakeDto>)

/** AnimalIntake nesnesi. mode: live|carcass; status: draft|received|slaughtered|cancelled. */
@Serializable
data class IntakeDto(
    val id: String,
    @SerialName("intake_no") val intakeNo: String,
    val mode: String,
    val status: String,
    val species: String,
    /** Yalniz danada: bone_in | boneless. */
    @SerialName("carcass_kind") val carcassKind: String? = null,
    @SerialName("supplier_id") val supplierId: String,
    @SerialName("supplier_name") val supplierName: String,
    @SerialName("invoice_no") val invoiceNo: String? = null,
    /** Faturadan elle girilen lot numarasi; bossa sunucu uretir. */
    @SerialName("manual_lot_no") val manualLotNo: String? = null,
    @SerialName("weighed_at") val weighedAt: String,
    @SerialName("slaughtered_at") val slaughteredAt: String? = null,
    @SerialName("live_weight_kg") val liveWeightKg: String? = null,
    @SerialName("carcass_weight_kg") val carcassWeightKg: String? = null,
    @SerialName("carcass_state") val carcassState: String? = null,
    @SerialName("price_basis") val priceBasis: String,
    @SerialName("unit_price") val unitPrice: String,
    @SerialName("total_price") val totalPrice: String,
    @SerialName("transport_cost") val transportCost: String? = null,
    @SerialName("slaughter_cost") val slaughterCost: String? = null,
    @SerialName("total_cost") val totalCost: String,
    val sex: String? = null,
    @SerialName("age_class") val ageClass: String? = null,
    @SerialName("fat_class") val fatClass: String? = null,
    @SerialName("lot_id") val lotId: String? = null,
    @SerialName("lot_no") val lotNo: String? = null,
    @SerialName("purchase_receipt_id") val purchaseReceiptId: String? = null,
    @SerialName("purchase_doc_no") val purchaseDocNo: String? = null,
    @SerialName("cutting_order_id") val cuttingOrderId: String? = null,
    @SerialName("cutting_order_no") val cuttingOrderNo: String? = null,
    val note: String? = null,
    @SerialName("created_at") val createdAt: String,
    @SerialName("updated_at") val updatedAt: String,
)

/** AnimalIntakeForecast nesnesi. */
@Serializable
data class ForecastDto(
    @SerialName("intake_id") val intakeId: String,
    @SerialName("computed_at") val computedAt: String,
    val inputs: ForecastInputsDto,
    @SerialName("unknown_fields") val unknownFields: List<String> = emptyList(),
    @SerialName("supplier_history") val supplierHistory: SupplierHistoryDto,
    val carcass: RangeDto,
    @SerialName("dressing_ratio") val dressingRatio: RangeDto? = null,
    val parts: List<ForecastPartDto>,
    val totals: ForecastTotalsDto,
    val model: ForecastModelDto,
    val warnings: List<String> = emptyList(),
)

/** weight_basis: carcass_given | live | carcass_measured. */
@Serializable
data class ForecastInputsDto(
    val mode: String,
    val species: String,
    @SerialName("carcass_kind") val carcassKind: String? = null,
    @SerialName("weight_basis") val weightBasis: String,
    @SerialName("live_weight_kg") val liveWeightKg: String? = null,
    @SerialName("carcass_weight_kg") val carcassWeightKg: String? = null,
    @SerialName("carcass_state") val carcassState: String? = null,
    @SerialName("carcass_weight_cold_kg") val carcassWeightColdKg: String? = null,
    val sex: String? = null,
    @SerialName("age_class") val ageClass: String? = null,
    @SerialName("fat_class") val fatClass: String? = null,
    @SerialName("supplier_id") val supplierId: String,
    @SerialName("supplier_name") val supplierName: String,
)

@Serializable
data class SupplierHistoryDto(val cutting: Int, val dressing: Int)

/** low/mid/high; carcass'ta source = given | predicted | measured. */
@Serializable
data class RangeDto(val low: String, val mid: String, val high: String, val source: String? = null)

/** region kiyma ve fire'da null. */
@Serializable
data class ForecastPartDto(
    val part: String,
    val region: String? = null,
    @SerialName("item_id") val itemId: String? = null,
    @SerialName("item_code") val itemCode: String? = null,
    @SerialName("item_name") val itemName: String? = null,
    @SerialName("kg_low") val kgLow: String,
    @SerialName("kg_mid") val kgMid: String,
    @SerialName("kg_high") val kgHigh: String,
    @SerialName("sale_price") val salePrice: String,
    @SerialName("allocated_cost") val allocatedCost: String,
    @SerialName("cost_per_kg") val costPerKg: String,
)

@Serializable
data class ForecastTotalsDto(
    @SerialName("total_cost") val totalCost: String,
    @SerialName("effective_cost_per_kg") val effectiveCostPerKg: RangeDto,
    val revenue: RangeDto,
    val profit: RangeDto,
    @SerialName("margin_pct_mid") val marginPctMid: String,
)

@Serializable
data class ForecastModelDto(val name: String, val version: String, val coverage: String, val synthetic: Boolean)

/** Sunucu hata govdesi: {"error": {"code": "...", "message": "..."}} */
@Serializable
data class ApiErrorDto(val error: ApiErrorDetail)

@Serializable
data class ApiErrorDetail(val code: String, val message: String)
