package com.avatar.lotsales.ui

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Test
import retrofit2.HttpException
import retrofit2.Response
import java.io.IOException
import java.math.BigDecimal

class IntakesRemoteTest {
    private fun httpError(code: Int, jsonBody: String): HttpException =
        HttpException(Response.error<String>(code, jsonBody.toResponseBody("application/json".toMediaType())))

    @Test
    fun offlineEmitsOfflineWithoutCallingFetch() = runTest {
        val online = MutableStateFlow(false)
        val retry = MutableStateFlow(0)
        var calls = 0
        val states = mutableListOf<Remote<String>>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) {
            remote(online, retry) {
                calls++
                "ok"
            }.toList(states)
        }
        runCurrent()
        assertEquals(listOf(Remote.Offline), states)
        assertEquals(0, calls)
    }

    @Test
    fun handlesSuccess503ApiErrorNetworkAndRetry() = runTest {
        val online = MutableStateFlow(true)
        val retry = MutableStateFlow(0)
        var attempt = 0
        val states = mutableListOf<Remote<String>>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) {
            remote(online, retry) {
                when (attempt++) {
                    0 -> throw httpError(503, """{"error":{"code":"unavailable","message":"Servis kapali"}}""")
                    1 -> throw httpError(409, """{"error":{"code":"conflict","message":"Iptal edilmis fisin tahmini yok"}}""")
                    2 -> throw IOException("timeout")
                    else -> "hazir"
                }
            }.toList(states)
        }
        runCurrent()
        retry.value++
        runCurrent()
        retry.value++
        runCurrent()
        retry.value++
        runCurrent()

        assertEquals(
            listOf(
                Remote.Loading,
                Remote.Unavailable,
                Remote.Loading,
                Remote.Failed("Iptal edilmis fisin tahmini yok"),
                Remote.Loading,
                Remote.Failed(null),
                Remote.Loading,
                Remote.Ready("hazir"),
            ),
            states,
        )
    }

    @Test
    fun trPctFormatsPositiveZeroAndNegative() {
        assertEquals("%10,09", trPct(BigDecimal("10.09")))
        assertEquals("%0,00", trPct(BigDecimal.ZERO))
        assertEquals("-%4,10", trPct(BigDecimal("-4.10")))
    }
}
