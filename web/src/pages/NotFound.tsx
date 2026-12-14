import { Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { PageHeader } from '../components/Page'

export default function NotFound() {
  return (
    <>
      <PageHeader title="Sayfa bulunamadı" />
      <Text c="dimmed">Bu adreste bir sayfa yok. Soldaki menüden ya da <Link to="/">Dashboard</Link>'dan devam edin.</Text>
    </>
  )
}
