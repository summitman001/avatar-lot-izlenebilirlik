// İstemci tarafı CSV: Türkçe/Almanca Excel'in doğrudan açması için ";" ayraç, ondalık virgül ve UTF-8 BOM.
export type CsvCell = string | number | null | undefined

// Metin hücresi tırnaklanır; =, +, -, @ ile başlayan metin Excel'de formül olarak çalışmasın diye başına ' eklenir.
export function csvText(v: CsvCell): string {
  if (v == null || v === '') return ''
  const s = String(v)
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`
}

// API ondalıkları "1234.50" biçiminde gelir; binlik ayırıcı eklenmez ki Excel sayı olarak okusun.
export const csvNumber = (v: CsvCell): string => (v == null || v === '' ? '' : String(v).replace('.', ','))

export const toCsv = (rows: string[][]): string => '﻿' + rows.map((r) => r.join(';')).join('\r\n') + '\r\n'

export function downloadCsv(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  a.click()
  URL.revokeObjectURL(url)
}
