import { Link } from 'react-router-dom'

/** Her sekmede lot numarası bu bağlantıyla açılır. */
export function LotLink({ lotNo }: { lotId?: string | null; lotNo: string }) {
  // shortcut: /lotlar/:id sayfası (F2) henüz yok, şimdilik Lotlar aramasına gider; sayfa gelince lotId ile oraya bağla.
  const to = `/lotlar?q=${encodeURIComponent(lotNo)}`
  // Tıklanabilir tablo satırının içindeyken satırın kendi bağlantısı çalışmasın.
  return <Link to={to} onClick={(e) => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>{lotNo}</Link>
}
