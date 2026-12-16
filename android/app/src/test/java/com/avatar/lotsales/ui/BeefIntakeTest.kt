package com.avatar.lotsales.ui

import com.avatar.lotsales.R
import com.avatar.lotsales.data.net.AppJson
import com.avatar.lotsales.data.net.ForecastInputsDto
import com.avatar.lotsales.data.net.IntakeDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Dana fisleri: DTO alanlari, tur etiketi ve on parca anahtarinin ekrandaki karsiligi. */
class BeefIntakeTest {
    private val parts = listOf(
        "bonfile", "antrikot", "roastbeef", "but", "dos", "kaburga", "onkol", "boyun", "kiymalik", "kemik_fire",
    )

    private fun intake(extra: String) = AppJson.decodeFromString(
        IntakeDto.serializer(),
        """{"id":"1","intake_no":"HG-2026-001","mode":"carcass","status":"received","supplier_id":"s",
           "supplier_name":"Yayla","weighed_at":"2026-12-16T09:00:00Z","price_basis":"total","unit_price":"0",
           "total_price":"0","total_cost":"0","created_at":"x","updated_at":"x",$extra}""",
    )

    @Test
    fun parsesCarcassKindAndManualLotNo() {
        val beef = intake(""""species":"beef","carcass_kind":"bone_in","manual_lot_no":"FAT-DANA-2026-01"""")
        assertEquals("bone_in", beef.carcassKind)
        assertEquals("FAT-DANA-2026-01", beef.manualLotNo)
    }

    @Test
    fun newFieldsAreOptional() {
        val lamb = intake(""""species":"lamb"""")
        assertNull(lamb.carcassKind)
        assertNull(lamb.manualLotNo)
    }

    @Test
    fun speciesLabelFollowsCarcassKind() {
        assertNull(speciesLabel("lamb", null))
        assertEquals(R.string.species_beef, speciesLabel("beef", null))
        assertEquals(R.string.species_beef_bone_in, speciesLabel("beef", "bone_in"))
        assertEquals(R.string.species_beef_boneless, speciesLabel("beef", "boneless"))
    }

    @Test
    fun everyContractPartHasALabel() {
        parts.forEach { assertNotNull(it, beefPartLabel(it)) }
        assertNull(beefPartLabel("gerdan"))
    }

    @Test
    fun onlyFireAndBoneAreWaste() {
        assertTrue(isWastePart("fire"))
        assertEquals(listOf("kemik_fire"), parts.filter(::isWastePart))
        assertFalse(isWastePart("kiyma"))
    }

    @Test
    fun diagramRegionsAreContractParts() {
        val schema = AppJson.decodeFromString(CarcassSchema.serializer(), File("src/main/assets/carcass/beef.json").readText())
        assertEquals(parts.toSet() - setOf("kiymalik", "kemik_fire"), schema.regions.map { it.id }.toSet())
    }

    @Test
    fun parsesForecastInputsCarcassKind() {
        val base = """"mode":"carcass","species":"beef","weight_basis":"carcass_given","supplier_id":"s","supplier_name":"Yayla""""
        val boneIn = AppJson.decodeFromString(ForecastInputsDto.serializer(), """{$base,"carcass_kind":"bone_in"}""")
        val omitted = AppJson.decodeFromString(ForecastInputsDto.serializer(), """{$base}""")
        assertEquals("bone_in", boneIn.carcassKind)
        assertNull(omitted.carcassKind)
    }
}
