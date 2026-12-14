package com.avatar.lotsales.ui

import com.avatar.lotsales.data.LotView
import com.avatar.lotsales.data.db.LotEntity
import org.junit.Assert.assertEquals
import org.junit.Test
import java.math.BigDecimal
import java.time.LocalDate

/** Stok haritasi renk kurali (gorev dosyasi 8.2): stok yok / satista / kritik SKT / yalniz bloke. */
class StockMapTest {
    private val today = LocalDate.parse("2026-12-14")

    private fun lot(
        id: String,
        cut: String?,
        qty: String,
        expiry: String? = "2027-01-30",
        blocked: Boolean = false,
        uom: String = "kg",
        unitWeight: String? = null,
        itemType: String = "cut_part",
    ) = LotView(
        lot = LotEntity(id, "LOT-$id", "item-$id", if (blocked) "blocked" else "active", expiry, BigDecimal("10.0000"), BigDecimal(qty), 1),
        itemName = "Urun $id",
        baseUom = uom,
        itemType = itemType,
        available = BigDecimal(qty),
        blocked = blocked,
        blockedReason = null,
        cutType = cut,
        unitWeightKg = unitWeight?.let(::BigDecimal),
    )

    private val map = aggregateByCut(
        listOf(
            lot("but-ok", "but", "7.500"),
            lot("but-blocked", "but", "4.000", blocked = true), // bloke lot kg'a girmez, rengi degistirmez
            lot("kiyma-ok", "kiyma", "2.000"),
            lot("kiyma-critical", "kiyma", "1.500", expiry = "2026-12-17"), // 3 gun
            lot("sirt-blocked", "sirt", "3.000", blocked = true),
            lot("gerdan-empty", "gerdan", "0.000"), // bakiyesi yok: satisa uygun degil
            lot("kol-raw", "kol", "5.000", itemType = "raw"), // cihazdan satilamaz
            lot("sucuk", "sucuk", "10.000", uom = "adet", unitWeight = "1.000"),
            lot("sucuk-unweighed", "sucuk", "10.000", uom = "adet", unitWeight = null),
            lot("fire-waste", "fire", "3.000", itemType = "waste"),
            lot("no-cut", null, "9.000"),
        ),
        today,
    )

    @Test
    fun everyCutTypeIsPresent() {
        assertEquals(Cut.entries.map { it.key }.toSet(), map.keys)
    }

    @Test
    fun noStock() {
        listOf("gerdan", "kol", "kaburga", "other").forEach {
            assertEquals(it, CutState.NONE, map.getValue(it).state)
            assertEquals(it, 0, map.getValue(it).kg.signum())
        }
    }

    @Test
    fun sellableStock() {
        val but = map.getValue("but")
        assertEquals(CutState.OK, but.state)
        assertEquals(BigDecimal("7.500"), but.kg)
        assertEquals(setOf("but-ok", "but-blocked"), but.lots.map { it.lot.id }.toSet()) // bloke lot listede gorunur
    }

    @Test
    fun criticalExpiryWins() {
        val kiyma = map.getValue("kiyma")
        assertEquals(CutState.CRITICAL, kiyma.state)
        assertEquals(BigDecimal("3.500"), kiyma.kg)
        assertEquals("kiyma-critical", kiyma.lots.first().lot.id) // FEFO
    }

    @Test
    fun onlyBlockedLots() {
        val sirt = map.getValue("sirt")
        assertEquals(CutState.BLOCKED, sirt.state)
        assertEquals(0, sirt.kg.signum())
        assertEquals(1, sirt.lots.size)
    }

    @Test
    fun countedItemsUseUnitWeightAndTrackUnweighed() {
        val sucuk = map.getValue("sucuk")
        assertEquals(0, BigDecimal("10.000").compareTo(sucuk.kg))
        assertEquals(0, BigDecimal("10.000").compareTo(sucuk.unweighedCount))
        assertEquals(CutState.OK, sucuk.state)
    }

    @Test
    fun wasteFireIsIncludedWhileRawCutIsExcluded() {
        val fire = map.getValue("fire")
        assertEquals(CutState.OK, fire.state)
        assertEquals(0, BigDecimal("3.000").compareTo(fire.kg))
        assertEquals(1, fire.lots.size)
        assertEquals(CutState.NONE, map.getValue("kol").state)
    }
}
