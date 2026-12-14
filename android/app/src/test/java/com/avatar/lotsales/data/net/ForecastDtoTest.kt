package com.avatar.lotsales.data.net

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.math.BigDecimal

/**
 * Tahmin DTO'lari sozlesmeye (gorev dosyasi 4.4) birebir: bilinmeyen alan kabul etmeyen Json ile hem belgedeki
 * ornek hem de debug FakeApi dosyalari ayristirilir. Sozlesmeye alan eklenir/cikarilirsa bu test kirilir.
 */
class ForecastDtoTest {
    private val strict = Json { ignoreUnknownKeys = false }

    @Test
    fun parsesContractExample() {
        val json = javaClass.classLoader!!.getResource("forecast_example.json")!!.readText()
        val f = strict.decodeFromString(ForecastDto.serializer(), json)
        assertEquals("carcass_given", f.inputs.weightBasis)
        assertEquals("25.000", f.inputs.carcassWeightColdKg)
        assertEquals(listOf("sex", "fat_class"), f.unknownFields)
        assertEquals(0, f.supplierHistory.cutting)
        assertEquals("given", f.carcass.source)
        assertNull(f.dressingRatio)
        val but = f.parts.single()
        assertEquals("but" to "but", but.part to but.region)
        assertEquals(listOf("7.285", "7.750", "8.215"), listOf(but.kgLow, but.kgMid, but.kgHigh))
        assertEquals("287.50", f.totals.totalCost)
        assertEquals("11.5000", f.totals.effectiveCostPerKg.mid)
        assertEquals("10.09", f.totals.marginPctMid)
        assertEquals(ForecastModelDto("intake_stub", "0.1.0", "0.80", true), f.model)
        assertEquals(1, f.warnings.size)
    }

    @Test
    fun fakeApiFixturesMatchContract() {
        val dir = File("src/debug/assets/fakeapi") // test gorevi app/ klasorunde calisir
        val intakes = strict.decodeFromString(IntakeListDto.serializer(), File(dir, "animal-intakes.json").readText()).items
        assertEquals(4, intakes.size)
        val forecasts = strict.parseToJsonElement(File(dir, "intake-forecasts.json").readText()).jsonObject
        assertEquals(intakes.map { it.id }.toSet(), forecasts.keys)
        intakes.forEach { intake ->
            val body = forecasts.getValue(intake.id)
            if (intake.status == "cancelled") {
                strict.decodeFromJsonElement(ApiErrorDto.serializer(), body)
                return@forEach
            }
            val f = strict.decodeFromJsonElement(ForecastDto.serializer(), body)
            assertEquals(listOf("but", "kol", "sirt", "kaburga", "gerdan", "kiyma", "fire"), f.parts.map { it.part })
            assertEquals(BigDecimal(f.carcass.mid), f.parts.sumOf { BigDecimal(it.kgMid) })
            assertTrue(f.parts.all { BigDecimal(it.kgLow) <= BigDecimal(it.kgMid) && BigDecimal(it.kgMid) <= BigDecimal(it.kgHigh) })
            assertEquals(BigDecimal(intake.totalCost), f.parts.sumOf { BigDecimal(it.allocatedCost) })
        }
    }
}
