import { Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { PageHeader } from '../components/Page'
import { useI18n } from '../lib/i18n'

export default function NotFound() {
  const { t } = useI18n()
  return (
    <>
      <PageHeader title="Sayfa bulunamadı" />
      <Text c="dimmed">{t('Bu adreste bir sayfa yok. Soldaki menüden ya da')} <Link to="/">{t('Dashboard')}</Link>{t("'dan devam edin.")}</Text>
    </>
  )
}
