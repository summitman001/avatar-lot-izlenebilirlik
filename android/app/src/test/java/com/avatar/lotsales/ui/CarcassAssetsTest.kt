package com.avatar.lotsales.ui

import com.avatar.lotsales.data.net.AppJson
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** Kasap semasi web ve Android'de ayni dosyadir (gorev dosyasi 4.7): kopyalar birebir esit, bolgeler sozlesmedeki bes deger. */
class CarcassAssetsTest {
    // Test gorevi app/ klasorunde calisir.
    private val android = File("src/main/assets/carcass/lamb.json")
    private val web = File("../../web/src/assets/carcass/lamb.json")

    @Test
    fun webAndAndroidCopiesAreIdentical() {
        assertArrayEquals(web.readBytes(), android.readBytes())
    }

    @Test
    fun regionIdsMatchContract() {
        val schema = AppJson.parseToJsonElement(android.readText()).jsonObject
        assertEquals("lamb", schema.getValue("species").jsonPrimitive.content)
        val ids = schema.getValue("regions").jsonArray.map { it.jsonObject.getValue("id").jsonPrimitive.content }
        assertEquals(listOf("gerdan", "kol", "sirt", "kaburga", "but"), ids)
    }
}
