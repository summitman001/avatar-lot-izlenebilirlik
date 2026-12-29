// Genel Bakış: veri çekmez; menüdeki sayfaların kart ızgarasıdır (liste App.tsx'teki PAGES).
import { IconArrowUpRight, type TablerIcon } from '@tabler/icons-react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../components/Page'
import { useI18n } from '../lib/i18n'

// İş akışı sırası: bir işlemden sonra gidilen sayfa yanındaki karttır (dış üretimden satışa: hemen altı).
// Burada olmayan yeni sayfa en başta görünür.
const FLOW = [
  '/urunler', '/fatura-okuma', '/alislar', '/dis-uretim',
  '/hayvan-girisi', '/parcalama', '/yeniden-isleme', '/satis-sevkiyat',
  '/lotlar', '/stok-hareketleri', '/izlenebilirlik', '/geri-cagirma',
  '/tahminler', '/uyarilar', '/raporlar', '/ayarlar',
]

export default function Dashboard({ pages }: {
  pages: { path: string; label: string; icon: TablerIcon }[]
}) {
  const { t } = useI18n()
  const ordered = [...pages].sort((a, b) => FLOW.indexOf(a.path) - FLOW.indexOf(b.path))
  return (
    <>
      <PageHeader title="Genel Bakış" />
      <nav className="home-wrap" aria-label={t('Sayfalar')}>
        <div className="home-grid">
          {ordered.map(({ path, label, icon: Icon }) => (
            <Link key={path} to={path} className="home-tile">
              <Icon className="home-icon" stroke={1} aria-hidden />
              <span className="home-name">{t(label)}</span>
              <IconArrowUpRight className="home-arrow" size={20} stroke={1.7} aria-hidden />
            </Link>
          ))}
        </div>
      </nav>
    </>
  )
}
