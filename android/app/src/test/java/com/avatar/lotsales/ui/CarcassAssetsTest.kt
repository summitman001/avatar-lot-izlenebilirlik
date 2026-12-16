package com.avatar.lotsales.ui

import com.avatar.lotsales.data.net.AppJson
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** Kasap semalari web ve Android'de ayni dosyadir: kopyalar birebir esit, bolgeler sozlesmedeki degerler. */
class CarcassAssetsTest {
    // Test gorevi app/ klasorunde calisir.
    private fun android(species: String) = File("src/main/assets/carcass/$species.json")
    private fun web(species: String) = File("../../web/src/assets/carcass/$species.json")

    private fun assertSchema(species: String, regions: List<String>) {
        val schema = AppJson.parseToJsonElement(android(species).readText()).jsonObject
        assertEquals(species, schema.getValue("species").jsonPrimitive.content)
        val ids = schema.getValue("regions").jsonArray.map { it.jsonObject.getValue("id").jsonPrimitive.content }
        assertEquals(regions, ids)
    }

    @Test
    fun webAndAndroidCopiesAreIdentical() {
        assertArrayEquals(web("lamb").readBytes(), android("lamb").readBytes())
    }

    @Test
    fun regionIdsMatchContract() {
        assertSchema("lamb", listOf("gerdan", "kol", "sirt", "kaburga", "but"))
    }

    @Test
    fun beefWebAndAndroidCopiesAreIdentical() {
        assertArrayEquals(web("beef").readBytes(), android("beef").readBytes())
    }

    @Test
    fun beefRegionIdsMatchContract() {
        assertSchema("beef", listOf("boyun", "onkol", "antrikot", "roastbeef", "bonfile", "kaburga", "dos", "but"))
    }
}
