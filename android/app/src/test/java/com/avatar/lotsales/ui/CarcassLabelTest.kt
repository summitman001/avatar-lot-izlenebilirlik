package com.avatar.lotsales.ui

import org.junit.Assert.assertEquals
import org.junit.Test

/** Şema yazısının sığacağı genişlik: dış kutu değil, yazı satırlarındaki gerçek en (kavisli bölge). */
class CarcassLabelTest {
    // Merkezi (100, 100), yarıçapı 50 olan daire; dış kutusu 100 birim genişlik.
    private val circle = { x: Float, y: Float -> (x - 100) * (x - 100) + (y - 100) * (y - 100) <= 2500 }

    @Test
    fun centeredLabelUsesNarrowestRowNotBoundingBox() {
        // ±15 satırlarında yarım kiriş ≈ 47,7 → tam birim adımlarla 47; dış kutunun 100'ü değil.
        assertEquals(94f, labelSpan(circle, 100f, 100f, 50f, 150f), 0f)
    }

    @Test
    fun offCenterLabelIsLimitedByNearerEdge() {
        // Merkez sola kaymış: sol kenara 27 birim → simetrik genişlik 54.
        assertEquals(54f, labelSpan(circle, 80f, 100f, 50f, 150f), 0f)
    }
}
