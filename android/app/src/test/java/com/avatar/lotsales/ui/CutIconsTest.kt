package com.avatar.lotsales.ui

import com.avatar.lotsales.R
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CutIconsTest {
    @Test
    fun everyCutTypeHasItsOwnIcon() {
        val expected = mapOf(
            "but" to R.drawable.ic_cut_but, "kol" to R.drawable.ic_cut_kol, "sirt" to R.drawable.ic_cut_sirt,
            "kaburga" to R.drawable.ic_cut_kaburga, "gerdan" to R.drawable.ic_cut_gerdan, "kiyma" to R.drawable.ic_cut_kiyma,
            "fire" to R.drawable.ic_cut_fire, "sucuk" to R.drawable.ic_cut_sucuk, "other" to R.drawable.ic_cut_other,
        )
        assertEquals(expected, expected.keys.associateWith { cutIconRes(it) })
        assertEquals(expected.size, expected.values.toSet().size)
    }

    @Test
    fun unknownOrMissingCutTypeHasNoIcon() {
        assertNull(cutIconRes(null))
        assertNull(cutIconRes(""))
        assertNull(cutIconRes("BUT"))
        assertNull(cutIconRes("pirzola"))
    }
}
