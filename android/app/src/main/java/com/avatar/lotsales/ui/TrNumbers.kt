package com.avatar.lotsales.ui

import java.math.BigDecimal
import java.math.RoundingMode
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale

private val TR: Locale = Locale.forLanguageTag("tr")

/** Türkçe sayı: ondalık virgül, binlik nokta ("1.234,50"). Yuvarlama HALF_UP. */
fun trDecimal(value: BigDecimal, decimals: Int): String = String.format(TR, "%,.${decimals}f", value)

private fun trFormat(pattern: String, value: BigDecimal): String =
    DecimalFormat(pattern, DecimalFormatSymbols.getInstance(TR)).apply { roundingMode = RoundingMode.HALF_UP }.format(value)

/** "12,5 kg", "22 kg" (en çok 1 ondalık). */
fun trKg(value: BigDecimal): String = trFormat("#,##0.#", value) + " kg"

/** Lot miktarı birimiyle: "7,5 kg", "85 adet" (en çok 3 ondalık). */
fun trQty(value: BigDecimal, uom: String): String = "${trFormat("#,##0.###", value)} $uom"

/** "7,3–8,2 kg" */
fun trKgRange(low: BigDecimal, high: BigDecimal): String = "${trDecimal(low, 1)}–${trDecimal(high, 1)} kg"

fun trEuro(value: BigDecimal): String = "${trDecimal(value, 2)} €"

/** "-%4,10" veya "%10,09" (web format.ts ile ayni). */
fun trPct(value: BigDecimal, decimals: Int = 2): String =
    if (value.signum() < 0) "-%${trDecimal(value.abs(), decimals)}" else "%${trDecimal(value, decimals)}"
