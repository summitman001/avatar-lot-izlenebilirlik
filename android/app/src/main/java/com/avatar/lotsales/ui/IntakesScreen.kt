package com.avatar.lotsales.ui

import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import com.avatar.lotsales.R
import com.avatar.lotsales.data.net.ApiErrorDto
import com.avatar.lotsales.data.net.AppJson
import com.avatar.lotsales.data.net.ForecastDto
import com.avatar.lotsales.data.net.ForecastInputsDto
import com.avatar.lotsales.data.net.ForecastPartDto
import com.avatar.lotsales.data.net.IntakeDto
import com.avatar.lotsales.data.net.PlannerApi
import com.avatar.lotsales.data.net.RangeDto
import com.avatar.lotsales.sync.ConnectivityObserver
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import retrofit2.HttpException
import java.math.BigDecimal
import java.math.RoundingMode
import java.util.Locale
import javax.inject.Inject

/** İnternetten okunan ekranın durumu (hayvan girişi fişleri ve tahmin cihazda saklanmaz). */
sealed interface Remote<out T> {
    data object Loading : Remote<Nothing>

    data object Offline : Remote<Nothing>

    /** 503: tahmin servisi (ML) kapalı. */
    data object Unavailable : Remote<Nothing>

    /** Sunucunun Türkçe hata mesajı; ağ hatasında null. */
    data class Failed(val message: String?) : Remote<Nothing>

    data class Ready<T>(val data: T) : Remote<T>
}

/** Çevrimiçiyken [fetch] çalışır; bağlantı gidince Offline olur, bağlantı gelince veya [retry] artınca yeniden çeker. */
@OptIn(ExperimentalCoroutinesApi::class)
internal fun <T> remote(online: Flow<Boolean>, retry: Flow<Int>, fetch: suspend () -> T): Flow<Remote<T>> =
    combine(online, retry) { o, _ -> o }.flatMapLatest { o ->
        if (!o) {
            flowOf(Remote.Offline)
        } else {
            flow<Remote<T>> {
                emit(Remote.Loading)
                emit(
                    try {
                        Remote.Ready(fetch())
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        e.toRemote()
                    },
                )
            }
        }
    }

private fun Exception.toRemote(): Remote<Nothing> = when {
    this is HttpException && code() == 503 -> Remote.Unavailable
    this is HttpException -> Remote.Failed(
        response()?.errorBody()?.string()?.let { body ->
            runCatching { AppJson.decodeFromString(ApiErrorDto.serializer(), body).error.message }.getOrNull()
        },
    )
    else -> Remote.Failed(null)
}

@HiltViewModel
class IntakesViewModel @Inject constructor(api: PlannerApi, connectivity: ConnectivityObserver) : ViewModel() {
    private val retries = MutableStateFlow(0)
    val state = remote(connectivity.online, retries) { api.list().items }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), Remote.Loading)

    fun retry() {
        retries.value++
    }
}

@HiltViewModel
class IntakeForecastViewModel @Inject constructor(
    savedState: SavedStateHandle,
    api: PlannerApi,
    connectivity: ConnectivityObserver,
) : ViewModel() {
    private val id = savedState.toRoute<IntakeForecastRoute>().id
    private val retries = MutableStateFlow(0)
    val state = remote(connectivity.online, retries) { api.forecast(id) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), Remote.Loading)

    fun retry() {
        retries.value++
    }
}

@Composable
private fun <T> RemoteContent(state: Remote<T>, onRetry: () -> Unit, content: @Composable (T) -> Unit) {
    when (state) {
        Remote.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        Remote.Offline -> EmptyState(R.drawable.ic_cloud_off, stringResource(R.string.remote_offline))
        Remote.Unavailable -> Problem(stringResource(R.string.forecast_unavailable), onRetry)
        is Remote.Failed -> Problem(state.message ?: stringResource(R.string.remote_failed), onRetry)
        is Remote.Ready -> content(state.data)
    }
}

@Composable
private fun Problem(text: String, onRetry: () -> Unit) {
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        EmptyState(R.drawable.ic_warning, text)
        OutlinedButton(onClick = onRetry) { Text(stringResource(R.string.retry)) }
    }
}

// ---------------------------------------------------------------------------
// Fiş listesi
// ---------------------------------------------------------------------------

/** Hayvan girişi fişleri (yalnız görüntüleme; fiş web'den açılır). Fişe dokununca parçalama tahmini açılır. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun IntakesScreen(onOpen: (String) -> Unit, vm: IntakesViewModel = hiltViewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    RemoteContent(state, vm::retry) { intakes ->
        PullToRefreshBox(isRefreshing = false, onRefresh = vm::retry, modifier = Modifier.fillMaxSize()) {
            if (intakes.isEmpty()) {
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    EmptyState(R.drawable.ic_weight, stringResource(R.string.intakes_empty))
                    OutlinedButton(onClick = vm::retry) { Text(stringResource(R.string.refresh)) }
                }
            } else {
                LazyColumn(
                    Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(intakes, key = { it.id }) { IntakeRow(it) { onOpen(it.id) } }
                }
            }
        }
    }
}

@Composable
private fun IntakeRow(intake: IntakeDto, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Surface(onClick = onClick, shape = RoundedCornerShape(16.dp), color = c.surfaceContainerLowest, border = BorderStroke(1.dp, StatusColors.cardBorder)) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(Modifier.size(40.dp).background(c.primaryContainer, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                Icon(painterResource(R.drawable.ic_weight), null, Modifier.size(20.dp), tint = c.primary)
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(intake.intakeNo, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                    ModeBadge(intake.mode)
                }
                val species = speciesLabel(intake.species, intake.carcassKind)?.let { stringResource(it) }
                Text(listOfNotNull(species, intake.supplierName).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = StatusColors.neutral, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(intakeWeight(intake), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                IntakeStatusPill(intake.status)
            }
        }
    }
}

/** Fişte gösterilecek tür etiketi; kuzuda etiket yoktur. */
@StringRes
internal fun speciesLabel(species: String, carcassKind: String?): Int? = when {
    species != "beef" -> null
    carcassKind == "bone_in" -> R.string.species_beef_bone_in
    carcassKind == "boneless" -> R.string.species_beef_boneless
    else -> R.string.species_beef
}

/** Dana parça anahtarının adı; tanınmayan anahtarda null. */
@StringRes
internal fun beefPartLabel(part: String): Int? = when (part) {
    "bonfile" -> R.string.beef_part_bonfile
    "antrikot" -> R.string.beef_part_antrikot
    "roastbeef" -> R.string.beef_part_roastbeef
    "but" -> R.string.cut_but
    "dos" -> R.string.beef_part_dos
    "kaburga" -> R.string.cut_kaburga
    "onkol" -> R.string.beef_part_onkol
    "boyun" -> R.string.beef_part_boyun
    "kiymalik" -> R.string.beef_part_kiymalik
    "kemik_fire" -> R.string.beef_part_kemik_fire
    else -> null
}

/** Satılmayan parça: kuzuda fire, danada kemik + fire. */
internal fun isWastePart(part: String): Boolean = part == "fire" || part == "kemik_fire"

@Composable
private fun intakeWeight(intake: IntakeDto): String = if (intake.mode == "live") {
    stringResource(R.string.intake_weight_live, trKg(BigDecimal(intake.liveWeightKg ?: "0")))
} else {
    stringResource(R.string.intake_weight_carcass, trKg(BigDecimal(intake.carcassWeightKg ?: "0")))
}

@Composable
private fun ModeBadge(mode: String) {
    Badge(stringResource(if (mode == "live") R.string.intake_mode_live else R.string.intake_mode_carcass))
}

@Composable
private fun Badge(label: String) {
    val c = MaterialTheme.colorScheme
    Text(
        label,
        style = MaterialTheme.typography.labelSmall,
        fontWeight = FontWeight.Bold,
        color = c.onSecondaryContainer,
        modifier = Modifier.background(c.secondaryContainer, RoundedCornerShape(10.dp)).padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

@Composable
private fun IntakeStatusPill(status: String) {
    val c = MaterialTheme.colorScheme
    val (label, bg, fg) = when (status) {
        "received" -> Triple(R.string.intake_status_received, c.primaryContainer, c.primary)
        "slaughtered" -> Triple(R.string.intake_status_slaughtered, StatusColors.successContainer, StatusColors.success)
        "cancelled" -> Triple(R.string.intake_status_cancelled, c.errorContainer, c.onErrorContainer)
        else -> Triple(R.string.intake_status_draft, c.surfaceContainer, StatusColors.neutral)
    }
    Text(
        stringResource(label),
        style = MaterialTheme.typography.labelSmall,
        fontWeight = FontWeight.Bold,
        color = fg,
        modifier = Modifier.background(bg, RoundedCornerShape(10.dp)).padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

// ---------------------------------------------------------------------------
// Parçalama tahmini
// ---------------------------------------------------------------------------

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun IntakeForecastScreen(vm: IntakeForecastViewModel = hiltViewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    RemoteContent(state, vm::retry) {
        PullToRefreshBox(isRefreshing = false, onRefresh = vm::retry, modifier = Modifier.fillMaxSize()) {
            ForecastContent(it)
        }
    }
}

/** Üstte maliyet, ciro ve kâr aralığı; sonra rozetler, kasap şeması (bölgede kg aralığı) ve parça listesi. */
@Composable
private fun ForecastContent(f: ForecastDto) {
    val schema = rememberCarcassSchema(f.inputs.species)
    val c = MaterialTheme.colorScheme
    val live = f.inputs.weightBasis == "live"
    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        SectionCard {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(f.inputs.supplierName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                speciesLabel(f.inputs.species, f.inputs.carcassKind)?.let { Badge(stringResource(it)) }
                ModeBadge(f.inputs.mode)
            }
            Text(weightLine(f.inputs), style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant)
            if (live) {
                val carcass = trKgRange(BigDecimal(f.carcass.low), BigDecimal(f.carcass.high))
                val dressing = f.dressingRatio?.let { "%${pct(it.low)}–${pct(it.high)}" } ?: "—"
                Text(
                    stringResource(R.string.forecast_carcass_estimate, carcass, dressing),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = c.primary,
                )
            }
        }
        Totals(f, live)
        Badges(f)
        SectionCard {
            SectionLabel(stringResource(R.string.forecast_parts_title))
            CarcassDiagram(schema, style = forecastRegionStyle(f.parts), description = forecastDescription(schema, f.parts))
        }
        SectionCard {
            f.parts.forEachIndexed { i, part ->
                if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(StatusColors.cardBorder))
                PartRow(part, f.inputs.species)
            }
        }
        (f.warnings + stringResource(R.string.forecast_model, f.model.name, f.model.version, "%" + pct(f.model.coverage))).forEach {
            Text(it, style = MaterialTheme.typography.bodySmall, color = StatusColors.neutral)
        }
    }
}

/** Oran (0.4600) → yüzde tam sayı ("46"). */
private fun pct(ratio: String): String = BigDecimal(ratio).movePointRight(2).setScale(0, RoundingMode.HALF_UP).toPlainString()

@Composable
private fun weightLine(i: ForecastInputsDto): String {
    val state = when (i.carcassState) {
        "hot" -> stringResource(R.string.carcass_hot)
        "cold" -> stringResource(R.string.carcass_cold)
        else -> null
    }
    val carcass = i.carcassWeightKg?.let { stringResource(R.string.intake_weight_carcass, trKg(BigDecimal(it))) }
    val liveKg = i.liveWeightKg?.let { stringResource(R.string.intake_weight_live, trKg(BigDecimal(it))) }
    return listOfNotNull(liveKg, carcass, state).joinToString(" · ")
}

@Composable
private fun Totals(f: ForecastDto, live: Boolean) {
    val t = f.totals
    val cost = t.effectiveCostPerKg
    val costPerKg = if (live) {
        "${trDecimal(BigDecimal(cost.low), 2)}–${trDecimal(BigDecimal(cost.high), 2)} €/kg"
    } else {
        "${trDecimal(BigDecimal(cost.mid), 4)} €/kg"
    }
    val worstBestFormat = stringResource(R.string.forecast_worst_best)
    val worstBest = { r: RangeDto -> worstBestFormat.format(trEuro(BigDecimal(r.low)), trEuro(BigDecimal(r.high))) }
    val profitMid = BigDecimal(t.profit.mid)
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            TotalTile(stringResource(R.string.forecast_total_cost), trEuro(BigDecimal(t.totalCost)), null, Modifier.weight(1f))
            TotalTile(stringResource(R.string.forecast_cost_per_kg), costPerKg, null, Modifier.weight(1f))
        }
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            TotalTile(stringResource(R.string.forecast_revenue), trEuro(BigDecimal(t.revenue.mid)), worstBest(t.revenue), Modifier.weight(1f))
            TotalTile(
                stringResource(R.string.forecast_profit),
                trEuro(profitMid),
                worstBest(t.profit),
                Modifier.weight(1f),
                if (profitMid.signum() < 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
            )
        }
        val marginMid = BigDecimal(t.marginPctMid)
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            TotalTile(
                stringResource(R.string.forecast_margin),
                trPct(marginMid, 2),
                null,
                Modifier.weight(1f),
                if (marginMid.signum() < 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
            )
            Spacer(Modifier.weight(1f))
        }
    }
}

@Composable
private fun TotalTile(label: String, value: String, sub: String?, modifier: Modifier, valueColor: Color = MaterialTheme.colorScheme.onSurface) {
    Column(
        modifier
            .fillMaxHeight()
            .background(MaterialTheme.colorScheme.surfaceContainerLowest, RoundedCornerShape(18.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(label, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold, color = valueColor)
        sub?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = StatusColors.neutral) }
    }
}

@Composable
private fun Badges(f: ForecastDto) {
    val unknown = f.unknownFields.mapNotNull {
        when (it) {
            "sex" -> stringResource(R.string.field_sex)
            "age_class" -> stringResource(R.string.field_age_class)
            "fat_class" -> stringResource(R.string.field_fat_class)
            else -> null
        }
    }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (f.model.synthetic) Chip(stringResource(R.string.forecast_badge_synthetic), StatusColors.warning, R.drawable.ic_warning)
        Chip(stringResource(R.string.forecast_badge_history, f.supplierHistory.cutting), StatusColors.neutral, R.drawable.ic_list)
        if (unknown.isNotEmpty()) {
            Chip(stringResource(R.string.forecast_badge_unknown, joinTr(unknown, stringResource(R.string.and))), StatusColors.neutral, R.drawable.ic_search)
        }
    }
}

/** ["Cinsiyet", "Yaş sınıfı", "Yağlılık"] → "Cinsiyet, yaş sınıfı ve yağlılık". */
private fun joinTr(names: List<String>, and: String): String {
    val tr = Locale.forLanguageTag("tr")
    val words = names.mapIndexed { i, n -> if (i == 0) n else n.lowercase(tr) }
    return if (words.size == 1) words[0] else words.dropLast(1).joinToString(", ") + " $and " + words.last()
}

/** Bölge rengi parçanın orta kg'ına göre marka renginin açık–koyu tonu; yazı "7,3–8,2 kg". */
@Composable
private fun forecastRegionStyle(parts: List<ForecastPartDto>): (String) -> RegionStyle {
    val c = MaterialTheme.colorScheme
    val byRegion = parts.filter { it.region != null }.associateBy { it.region!! }
    val max = byRegion.values.maxOfOrNull { BigDecimal(it.kgMid) }?.takeIf { it.signum() > 0 } ?: BigDecimal.ONE
    return { id ->
        byRegion[id]?.let { p ->
            val t = 0.3f + 0.7f * BigDecimal(p.kgMid).divide(max, 4, RoundingMode.HALF_UP).toFloat()
            val fill = lerp(c.primaryContainer, c.primary, t)
            RegionStyle(fill, readableOn(fill, c.onSurface), trKgRange(BigDecimal(p.kgLow), BigDecimal(p.kgHigh)))
        } ?: RegionStyle(c.surfaceVariant, c.onSurfaceVariant, null)
    }
}

@Composable
private fun forecastDescription(schema: CarcassSchema, parts: List<ForecastPartDto>): String {
    val byRegion = parts.filter { it.region != null }.associateBy { it.region!! }
    return stringResource(R.string.forecast_parts_title) + ": " + schema.regions.joinToString(", ") { r ->
        "${r.label} " + (byRegion[r.id]?.let { trKgRange(BigDecimal(it.kgLow), BigDecimal(it.kgHigh)) } ?: "—")
    }
}

@Composable
private fun PartRow(p: ForecastPartDto, species: String) {
    val c = MaterialTheme.colorScheme
    val cut = Cut.of(if (p.part == "kemik_fire") "fire" else p.part)
    val label = (if (species == "beef") beefPartLabel(p.part) else null) ?: cut?.label
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        PartIcon(cut?.icon ?: R.drawable.ic_cut_other)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                p.itemName ?: label?.let { stringResource(it) } ?: p.part,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                if (isWastePart(p.part)) {
                    stringResource(R.string.forecast_part_fire_sub)
                } else {
                    stringResource(R.string.forecast_part_prices, trDecimal(BigDecimal(p.salePrice), 2), trDecimal(BigDecimal(p.costPerKg), 2))
                },
                style = MaterialTheme.typography.bodySmall,
                color = StatusColors.neutral,
            )
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("${trDecimal(BigDecimal(p.kgMid), 2)} kg", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
            Text(trKgRange(BigDecimal(p.kgLow), BigDecimal(p.kgHigh)), style = MaterialTheme.typography.labelMedium, color = c.primary)
        }
    }
}

@Composable
private fun PartIcon(@DrawableRes icon: Int) {
    Box(Modifier.size(36.dp).background(MaterialTheme.colorScheme.primaryContainer, RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
        Icon(painterResource(icon), null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
    }
}
