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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import com.avatar.lotsales.data.net.AppJson
import kotlinx.serialization.Serializable

/** assets/carcass/lamb.json: web'deki kopyayla birebir ayni (gorev dosyasi 4.7, CarcassAssetsTest). */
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
fun rememberLambSchema(): CarcassSchema {
    val context = LocalContext.current
    return remember {
        context.assets.open("carcass/lamb.json").bufferedReader().use { AppJson.decodeFromString(CarcassSchema.serializer(), it.readText()) }
    }
}

/** Bir bolgenin gorunumu: dolgu, ustundeki yazi rengi, ad ve (varsa) deger satiri. */
data class RegionStyle(val fill: Color, val content: Color, val value: String?)

private class ParsedRegion(val region: CarcassRegion, val path: Path) {
    /** Yazinin sigacagi alan (sema birimi): bolgenin %88'i. */
    val bounds = path.getBounds()
    val labelWidth = bounds.width * 0.88f
    val labelHeight = bounds.height * 0.88f

    // Dokunma testi: android.graphics.Region, semanin kendi birimlerinde (viewBox).
    private val hit = android.graphics.Region().also { r ->
        val p = path.asAndroidPath()
        val b = RectF().also { p.computeBounds(it, true) }
        r.setPath(p, android.graphics.Region(b.left.toInt(), b.top.toInt(), b.right.toInt() + 1, b.bottom.toInt() + 1))
    }

    fun contains(x: Float, y: Float) = hit.contains(x.toInt(), y.toInt())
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
        // Yazilar piksel uzayinda: dar ekran ve buyuk sistem yazisi tercihinde bolge disina tasmasin.
        val titlePx = (22f * s).coerceIn(9.dp.toPx(), 13.dp.toPx())
        regions.forEach { r ->
            val st = style(r.region.id)
            val maxWidth = (r.labelWidth * s).toInt().coerceAtLeast(1)
            val maxHeight = (r.labelHeight * s).coerceAtLeast(1f)
            var tSize = titlePx
            var title = measurer.measure(
                r.region.label,
                TextStyle(color = st.content, fontSize = tSize.toSp(), fontWeight = FontWeight.Bold, textAlign = TextAlign.Center),
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
                constraints = Constraints(maxWidth = maxWidth),
            )
            var vSize = (tSize * 0.84f).coerceAtLeast(8.dp.toPx())
            var value = st.value?.let {
                measurer.measure(
                    it,
                    TextStyle(color = st.content, fontSize = vSize.toSp(), textAlign = TextAlign.Center),
                    maxLines = 1,
                    softWrap = false,
                    overflow = TextOverflow.Ellipsis,
                    constraints = Constraints(maxWidth = maxWidth),
                )
            }
            val totalH = title.size.height + (value?.size?.height ?: 0)
            if (totalH > maxHeight && totalH > 0) {
                val ratio = (maxHeight / totalH).coerceIn(0.65f, 1f)
                tSize *= ratio
                vSize *= ratio
                title = measurer.measure(
                    r.region.label,
                    TextStyle(color = st.content, fontSize = tSize.toSp(), fontWeight = FontWeight.Bold, textAlign = TextAlign.Center),
                    maxLines = 1,
                    softWrap = false,
                    overflow = TextOverflow.Ellipsis,
                    constraints = Constraints(maxWidth = maxWidth),
                )
                value = st.value?.let {
                    measurer.measure(
                        it,
                        TextStyle(color = st.content, fontSize = vSize.toSp(), textAlign = TextAlign.Center),
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                        constraints = Constraints(maxWidth = maxWidth),
                    )
                }
            }
            val cx = r.region.labelAt[0] * s
            val finalH = title.size.height + (value?.size?.height ?: 0)
            val minTop = r.bounds.top * s
            val maxTop = (r.bounds.bottom * s - finalH).coerceAtLeast(minTop)
            val top = (r.region.labelAt[1] * s - finalH / 2f).coerceIn(minTop, maxTop)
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
