package com.avatar.lotsales.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.avatar.lotsales.R
import com.avatar.lotsales.data.LotView
import com.avatar.lotsales.data.fefoOrder
import java.math.BigDecimal
import java.time.LocalDate

/** Stok haritasında bir kesimin rengi. */
enum class CutState { NONE, OK, CRITICAL, BLOCKED }

/** Bir kesim tipindeki stok: satılabilir kg, birim ağırlıksız adet toplamı, renk durumu ve lotları (FEFO sırasında). */
data class CutStock(
    val kg: BigDecimal,
    val state: CutState,
    val lots: List<LotView>,
    val unweighedCount: BigDecimal = BigDecimal.ZERO,
)

/**
 * Stok haritası hesabı (görev dosyası 8.2), her kesim tipi için satışa uygun lotlardan ([LotView.forSale]) ve
 * fire stoğundan (waste + cut_type=fire):
 *  - satılabilir lotlardan biri kritik SKT'de (geçmiş dahil) → CRITICAL (turuncu)
 *  - satılabilir lot var → OK (mavi)
 *  - yalnız bloke/geri çağrılmış lot var → BLOCKED (kırmızı)
 *  - lot yok → NONE (gri, "Stok yok")
 * Sonuçta [Cut]'taki her tip bulunur; bilinmeyen veya boş cut_type'lı lotlar sayılmaz.
 */
fun aggregateByCut(lots: List<LotView>, today: LocalDate): Map<String, CutStock> {
    val byCut = lots
        .filter { it.forSale || (it.itemType == "waste" && it.cutType == "fire" && it.available.signum() > 0) }
        .groupBy { it.cutType }
    return Cut.entries.associate { cut ->
        val group = byCut[cut.key].orEmpty().sortedWith(fefoOrder)
        val sellable = group.filter { it.sellable }
        val state = when {
            sellable.any { expiryOf(it.lot.expiryDate, today).level <= ExpiryLevel.CRITICAL } -> CutState.CRITICAL
            sellable.isNotEmpty() -> CutState.OK
            group.isNotEmpty() -> CutState.BLOCKED
            else -> CutState.NONE
        }
        val kg = sellable.sumOf { it.kg() }
        val unweighed = sellable.filter { it.baseUom != "kg" && it.unitWeightKg == null }.sumOf { it.available }
        cut.key to CutStock(kg, state, group, unweighed)
    }
}

private fun LotView.kg(): BigDecimal = if (baseUom == "kg") available else unitWeightKg?.let { available * it } ?: BigDecimal.ZERO

@Composable
private fun CutState.colors(): Pair<Color, Color> = MaterialTheme.colorScheme.run {
    when (this@colors) {
        CutState.OK -> primary to onPrimary
        CutState.CRITICAL -> tertiary to onTertiary
        CutState.BLOCKED -> error to onError
        CutState.NONE -> surfaceVariant to onSurfaceVariant
    }
}

@Composable
private fun CutStock.valueText(): String = when {
    state == CutState.NONE -> stringResource(R.string.map_no_stock)
    state == CutState.BLOCKED -> stringResource(R.string.status_blocked)
    kg.signum() > 0 && unweighedCount.signum() > 0 -> "${trKg(kg)} + ${trQty(unweighedCount, "adet")}"
    kg.signum() > 0 -> trKg(kg)
    unweighedCount.signum() > 0 -> trQty(unweighedCount, "adet")
    else -> trKg(kg)
}

/**
 * Kasap şeması üzerinde stok: bölge rengi satılabilirlik/SKT durumunu, üstündeki yazı satılabilir kg'ı verir.
 * Bölgeye veya alttaki çipe dokununca o kesimin lotları listelenir. Kıyma, sucuk ve fire şemada bölge değildir,
 * yalnız çip olarak görünür.
 */
@Composable
fun StockMapScreen(vm: LotsViewModel = hiltViewModel()) {
    val lots by vm.stockMapLots.collectAsStateWithLifecycle()
    val today = remember { LocalDate.now() }
    val stock = remember(lots, today) { aggregateByCut(lots, today) }
    val schema = rememberLambSchema()
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    val styles = Cut.entries.associate { cut ->
        val s = stock.getValue(cut.key)
        val (fill, content) = s.state.colors()
        cut.key to RegionStyle(fill, content, s.valueText())
    }
    val description = stringResource(R.string.map_description) + ": " +
        schema.regions.joinToString(", ") { "${it.label} ${styles[it.id]?.value.orEmpty()}" }
    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        SectionCard {
            CarcassDiagram(
                schema,
                style = { id -> styles[id] ?: RegionStyle(Color.Transparent, Color.Transparent, null) },
                description = description,
                selected = selected,
                onSelect = { selected = it },
            )
            Legend()
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Cut.entries.filter { it != Cut.OTHER || stock.getValue(it.key).lots.isNotEmpty() }.forEach { cut ->
                CutChip(cut, stock.getValue(cut.key), selected == cut.key) { selected = cut.key }
            }
        }
        val cut = Cut.of(selected)
        if (cut == null) {
            Text(stringResource(R.string.map_hint), style = MaterialTheme.typography.bodyMedium, color = StatusColors.neutral)
        } else {
            CutLots(cut, stock.getValue(cut.key), today)
        }
    }
}

@Composable
private fun Legend() {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        listOf(
            CutState.OK to R.string.map_legend_ok,
            CutState.CRITICAL to R.string.kpi_critical,
            CutState.BLOCKED to R.string.map_legend_blocked,
            CutState.NONE to R.string.map_no_stock,
        ).forEach { (state, label) ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(Modifier.size(12.dp).background(state.colors().first, RoundedCornerShape(3.dp)))
                Text(stringResource(label), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun CutChip(cut: Cut, stock: CutStock, selected: Boolean, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val (stateColor, _) = stock.state.colors()
    Surface(
        selected = selected,
        onClick = onClick,
        shape = CircleShape,
        color = if (selected) c.primaryContainer else c.surfaceContainerLowest,
        border = BorderStroke(if (selected) 2.dp else 1.dp, if (selected) c.primary else c.outlineVariant),
    ) {
        Row(
            Modifier.heightIn(min = 40.dp).padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(painterResource(cut.icon), null, Modifier.size(18.dp), tint = if (stock.state == CutState.NONE) StatusColors.neutral else stateColor)
            Text(
                "${stringResource(cut.label)} · ${stock.valueText()}",
                style = MaterialTheme.typography.labelLarge,
                color = c.onSurface,
            )
        }
    }
}

/** Seçili kesimin lotları: ad, lot no, kalan miktar ve durum rozeti (lot listesiyle aynı kural). */
@Composable
private fun CutLots(cut: Cut, stock: CutStock, today: LocalDate) {
    val c = MaterialTheme.colorScheme
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(painterResource(cut.icon), null, Modifier.size(20.dp), tint = c.primary)
            Text(
                "${stringResource(cut.label)} · ${stock.valueText()}",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
        }
        if (stock.lots.isEmpty()) {
            Text(stringResource(R.string.map_cut_empty), style = MaterialTheme.typography.bodyMedium, color = StatusColors.neutral)
        }
        stock.lots.forEach { lot ->
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = c.surfaceContainerLowest,
                border = BorderStroke(1.dp, if (lot.sellable) StatusColors.cardBorder else StatusColors.dangerBorder),
            ) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(lot.itemName, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(lot.lot.lotNo, style = MaterialTheme.typography.labelMedium, color = c.primary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(trQty(lot.available, lot.baseUom), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                        StatusPill(lot, expiryOf(lot.lot.expiryDate, today))
                    }
                }
            }
        }
    }
}
