package com.avatar.lotsales.ui

import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import com.avatar.lotsales.R

/** item.cut_type degerleri (gorev dosyasi 4.1). Sira: once kasap semasindaki bolgeler (soldan saga), sonra digerleri. */
enum class Cut(val key: String, @DrawableRes val icon: Int, @StringRes val label: Int) {
    GERDAN("gerdan", R.drawable.ic_cut_gerdan, R.string.cut_gerdan),
    KOL("kol", R.drawable.ic_cut_kol, R.string.cut_kol),
    SIRT("sirt", R.drawable.ic_cut_sirt, R.string.cut_sirt),
    KABURGA("kaburga", R.drawable.ic_cut_kaburga, R.string.cut_kaburga),
    BUT("but", R.drawable.ic_cut_but, R.string.cut_but),
    KIYMA("kiyma", R.drawable.ic_cut_kiyma, R.string.cut_kiyma),
    SUCUK("sucuk", R.drawable.ic_cut_sucuk, R.string.cut_sucuk),
    FIRE("fire", R.drawable.ic_cut_fire, R.string.cut_fire),
    OTHER("other", R.drawable.ic_cut_other, R.string.cut_other),
    ;

    companion object {
        fun of(key: String?): Cut? = entries.firstOrNull { it.key == key }
    }
}

/** Kesim tipinin simgesi; bilinmeyen veya null tipte null (lot satirinda bas harfler gosterilir). */
fun cutIconRes(cutType: String?): Int? = Cut.of(cutType)?.icon
