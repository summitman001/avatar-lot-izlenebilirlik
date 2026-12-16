package com.avatar.lotsales.ui

import android.graphics.RectF
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import com.avatar.lotsales.data.net.AppJson
import kotlinx.serialization.Serializable

/** assets/carcass/{lamb,beef}.json: web'deki kopyalarla birebir ayni (CarcassAssetsTest). */
@Serializable
data class CarcassSchema(
    val species: String,
    val viewBox: List<Float>,
    val outline: String,
    val regions: List<CarcassRegion>,
    val decor: List<CarcassDecor> = emptyList(),
)

@Serializable
data class CarcassRegion(val id: String, val label: String, val d: String, val labelAt: List<Float>)

@Serializable
data class CarcassDecor(val d: String)

@Composable
fun rememberLambSchema(): CarcassSchema = rememberCarcassSchema("lamb")

/** Turun kasap semasi; dana disindaki her tur kuzu semasiyla cizilir. */
@Composable
fun rememberCarcassSchema(species: String): CarcassSchema {
    val context = LocalContext.current
    val name = if (species == "beef") "beef" else "lamb"
    return remember(name) {
        context.assets.open("carcass/$name.json").bufferedReader().use { AppJson.decodeFromString(CarcassSchema.serializer(), it.readText()) }
    }
}

/** Bir bolgenin gorunumu: dolgu, ustundeki yazi rengi, ad ve (varsa) deger satiri. */
data class RegionStyle(val fill: Color, val content: Color, val value: String?)

private class ParsedRegion(val region: CarcassRegion, val path: Path) {
    val bounds = path.getBounds()

    // Dokunma testi: android.graphics.Region, semanin kendi birimlerinde (viewBox).
    private val hit = android.graphics.Region().also { r ->
        val p = path.asAndroidPath()
        val b = RectF().also { p.computeBounds(it, true) }
        r.setPath(p, android.graphics.Region(b.left.toInt(), b.top.toInt(), b.right.toInt() + 1, b.bottom.toInt() + 1))
    }

    fun contains(x: Float, y: Float) = hit.contains(x.toInt(), y.toInt())

    /** Yazinin sigacagi alan (sema birimi). Genislik dis kutudan degil, yazinin durdugu satirlardaki gercek enden. */
    val labelWidth = labelSpan(::contains, region.labelAt[0], region.labelAt[1], bounds.left, bounds.right) * 0.9f
    val labelHeight = bounds.height * 0.88f
}

/**
 * [cx] merkezli yazi icin kullanilabilir genislik: [cy] ve +-[halfHeight] satirlarinda bolgenin icinde kalan,
 * merkeze simetrik en dar aralik. Kavisli kenarli bolgede (gerdan) dis kutu genisligi yaziyi tasirir.
 */
internal fun labelSpan(
    contains: (Float, Float) -> Boolean, cx: Float, cy: Float, minX: Float, maxX: Float, halfHeight: Float = 15f,
): Float = listOf(cy - halfHeight, cy, cy + halfHeight).minOf { y ->
    var l = cx
    while (l - 1 >= minX && contains(l - 1, y)) l -= 1
    var r = cx
    while (r + 1 <= maxX && contains(r + 1, y)) r += 1
    2 * minOf(cx - l, r - cx)
}

private fun pathOf(d: String) = PathParser().parsePathString(d).toPath()

/**
 * Kasap semasi: susler notr, govde acik gri, bolgeler [style] renginde; bolge ustunde ad ve deger. [onSelect]
 * verilirse bolgeye dokunmak onu secer. Ekran okuyucu icin semanin ozeti [description] ile verilir; dokunarak
 * secim gorsel bir kisayoldur, ayni secim ekrandaki ciplerden de yapilir.
 */
@Composable
fun CarcassDiagram(
    schema: CarcassSchema,
    style: (String) -> RegionStyle,
    description: String,
    modifier: Modifier = Modifier,
    selected: String? = null,
    onSelect: ((String) -> Unit)? = null,
) {
    val regions = remember(schema) { schema.regions.map { ParsedRegion(it, pathOf(it.d)) } }
    val outline = remember(schema) { pathOf(schema.outline) }
    val decor = remember(schema) { schema.decor.map { pathOf(it.d) } }
    val measurer = rememberTextMeasurer()
    val c = MaterialTheme.colorScheme
    val (vbW, vbH) = schema.viewBox[2] to schema.viewBox[3]
    val currentOnSelect by rememberUpdatedState(onSelect)
    Canvas(
        modifier
            .fillMaxWidth()
            .aspectRatio(vbW / vbH)
            .semantics { contentDescription = description }
            .then(
                if (onSelect == null) Modifier
                else Modifier.pointerInput(regions, vbW) {
                    detectTapGestures { o ->
                        val s = size.width / vbW
                        regions.firstOrNull { it.contains(o.x / s, o.y / s) }?.let { currentOnSelect?.invoke(it.region.id) }
                    }
                },
            ),
    ) {
        val s = size.width / vbW
        scale(s, pivot = Offset.Zero) {
            decor.forEach { drawPath(it, c.outlineVariant) }
            drawPath(outline, c.surfaceContainerHigh)
            regions.forEach { drawPath(it.path, style(it.region.id).fill) }
            regions.forEach { drawPath(it.path, c.surfaceContainerLowest, style = Stroke(width = 3f, join = StrokeJoin.Round)) }
            regions.firstOrNull { it.region.id == selected }?.let {
                drawPath(it.path, c.onSurface, style = Stroke(width = 6f, join = StrokeJoin.Round))
            }
        }
        // Yazilar piksel uzayinda: once bolgeye sigacak kadar kuculur (en cok %40); deger yine sigmazsa kesilmez,
        // iki satira kayar. Dar ekran ve buyuk sistem yazisi tercihinde de okunur kalir.
        val titlePx = (22f * s).coerceIn(9.dp.toPx(), 13.dp.toPx())
        regions.forEach { r ->
            val st = style(r.region.id)
            val maxW = (r.labelWidth * s).coerceAtLeast(1f)
            val maxH = (r.labelHeight * s).coerceAtLeast(1f)
            fun titleAt(px: Float) = measurer.measure(
                r.region.label,
                TextStyle(color = st.content, fontSize = px.toSp(), fontWeight = FontWeight.Bold),
                softWrap = false,
            )
            fun valueAt(px: Float, wrapWidth: Int? = null) = st.value?.let {
                measurer.measure(
                    it,
                    TextStyle(color = st.content, fontSize = px.toSp(), textAlign = TextAlign.Center),
                    softWrap = wrapWidth != null,
                    maxLines = if (wrapWidth != null) 2 else 1,
                    constraints = if (wrapWidth != null) Constraints(maxWidth = wrapWidth) else Constraints(),
                )
            }
            val t0 = titleAt(titlePx)
            val v0 = valueAt(titlePx * 0.84f)
            val k = minOf(
                1f,
                maxW / t0.size.width,
                v0?.let { maxW / it.size.width } ?: 1f,
                maxH / (t0.size.height + (v0?.size?.height ?: 0)),
            ).coerceAtLeast(0.6f)
            val title = titleAt(titlePx * k)
            val value = valueAt(titlePx * 0.84f * k, wrapWidth = maxW.toInt().coerceAtLeast(1))
            val cx = r.region.labelAt[0] * s
            val h = title.size.height + (value?.size?.height ?: 0)
            val minTop = r.bounds.top * s
            val maxTop = (r.bounds.bottom * s - h).coerceAtLeast(minTop)
            val top = (r.region.labelAt[1] * s - h / 2f).coerceIn(minTop, maxTop)
            drawText(title, topLeft = Offset(cx - title.size.width / 2f, top))
            value?.let { drawText(it, topLeft = Offset(cx - it.size.width / 2f, top + title.size.height)) }
        }
    }
}

/** Dolgu üstünde beyaz ile [dark] arasından kontrastı yüksek olan yazı rengi. */
fun readableOn(fill: Color, dark: Color): Color {
    val l = fill.luminance()
    return if (1.05f / (l + 0.05f) >= (l + 0.05f) / (dark.luminance() + 0.05f)) Color.White else dark
}
