// Parçalama ekranının canlı önizleme hesapları. Yalnızca kullanıcı yazarken gösterilir; kaydedince
// geçerli olan sunucunun CuttingResult'ıdır. Kayan nokta hatası olmasın diye tamsayı birimlerle
// hesaplanır: ağırlık gram, tutar sent, birim maliyet 1/10000 €.

const grams = (kg: number) => Math.round(kg * 1000)
const cost4 = (c: number) => Math.round(c * 10000)
// b > 0; yarım yukarı (ROUND_HALF_UP, sıfırdan uzağa)
const halfUpDiv = (a: number, b: number) => Math.sign(a) * Math.floor((2 * Math.abs(a) + b) / (2 * b))

export const toCents = (eur: string | number) => Math.round(Number(eur) * 100)

/** round2(kg × birim maliyet), sent cinsinden (sözleşme: manual dağıtım satır tutarı) */
export const lineCents = (kg: number, unitCost: number) => halfUpDiv(grams(kg) * cost4(unitCost), 100_000)

/** Parçanın tutarı kalan farkı da taşıyacak şekilde yeni birim maliyet (€/kg, 4 ondalık) */
export function absorbDiff(kg: number, unitCost: number, diffCents: number): number {
  return halfUpDiv((lineCents(kg, unitCost) + diffCents) * 100_000, grams(kg)) / 10_000
}

/** Kalkülasyon farkı sunucunun parçalara kendiliğinden dağıttığı sınırda mı (alışın binde 2'si, domain/cutting.go) */
export const isSmallDiff = (diffCents: number, totalCents: number) => Math.abs(diffCents) <= totalCents * 0.002

/** Otomatik fire = toplam giriş − diğer parçalar (kg, 3 ondalık; eksi ise parçalar girişi aşıyor) */
export const autoFireKg = (inputKg: number, partsKg: number[]) =>
  (grams(inputKg) - partsKg.reduce((s, k) => s + grams(k), 0)) / 1000

export const sumKg = (kgs: number[]) => kgs.reduce((s, k) => s + grams(k), 0) / 1000
