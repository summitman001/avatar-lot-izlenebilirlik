import { Link } from 'react-router-dom'

/** Her sekmede lot numarası bu bağlantıyla lot detay sayfasına açılır. */
export function LotLink({ lotId, lotNo }: { lotId?: string | null; lotNo: string }) {
  const to = lotId ? `/lotlar/${lotId}` : `/lotlar/no/${encodeURIComponent(lotNo)}`
  // Tıklanabilir tablo satırının içindeyken satırın kendi bağlantısı çalışmasın.
  return <Link to={to} onClick={(e) => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>{lotNo}</Link>
}
