import {
  Alert, Anchor, Button, Card, Divider, Group, SimpleGrid, Stack, Text,
} from '@mantine/core'
import { Table } from '../components/Table'
import { IconArrowLeft, IconHistory, IconRoute } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LotLink } from '../components/LotLink'
import { LotReason, LotStatusBadge } from '../components/LotStatus'
import { PageHeader } from '../components/Page'
import { StatusText } from '../components/StatusText'
import {
  CARCASS_STATE_LABEL, FAT_CLASS_LABEL, INTAKE_MODE_LABEL,
  INTAKE_STATUS, SEX_LABEL, ageClassLabel, speciesText,
} from '../lib/animalIntake'
import { ApiError, apiGet, type LotDetail as LotDetailData } from '../lib/api'
import { money, qty, unitCost } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { processLabel } from '../lib/messages'
import { MOVEMENT_LABEL } from './StockMovements'
import HerdLoader from '../components/HerdLoader'

const ORIGIN_LABEL: Record<string, string> = {
  purchase: 'Alış',
  cutting_output: 'Parçalama çıktısı',
  production_output: 'Dış üretim çıktısı',
  reprocess_output: 'Yeniden işleme çıktısı',
  animal_intake: 'Hayvan alımı',
}

const ROLE_LABEL: Record<'produced_by' | 'consumed_in', { label: string; color: string }> = {
  produced_by: { label: 'Üretildi', color: 'brand' },
  consumed_in: { label: 'Tüketildi', color: 'gray' },
}

const CUTTING_STATUS_LABEL: Record<string, { label: string; color: string }> = {
  draft: { label: 'Taslak', color: 'gray' },
  closed: { label: 'Kapandı', color: 'brand' },
}

const PRODUCTION_STATUS_LABEL: Record<string, { label: string; color: string }> = {
  draft: { label: 'Taslak', color: 'gray' },
  materials_sent: { label: 'Sevk edildi', color: 'gold' },
  received: { label: 'Teslim alındı', color: 'brand' },
  closed: { label: 'Kapandı', color: 'gray' },
}

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  const { t } = useI18n()
  return (
    <div>
      <Text size="xs" c="dimmed">{t(label)}</Text>
      <Text fw={600} component="div">{value}</Text>
      {sub && <Text size="xs" c="dimmed" mt={2}>{sub}</Text>}
    </div>
  )
}

export default function LotDetail() {
  const { t, locale } = useI18n()
  const { id, lotNo } = useParams<{ id?: string; lotNo?: string }>()
  const endpoint = id ? `/lots/${id}/detail` : lotNo ? `/lots/by-no/${encodeURIComponent(lotNo)}/detail` : null

  const { data, isLoading, error } = useQuery({
    queryKey: ['lot-detail', id ?? lotNo],
    queryFn: () => apiGet<LotDetailData>(endpoint!),
    enabled: Boolean(endpoint),
  })

  if (isLoading) return <HerdLoader />
  if (error) {
    const notFound = error instanceof ApiError && error.status === 404
    return (
      <Stack>
        <Alert color="red" title={notFound ? t('Lot bulunamadı') : t('Lot detayı yüklenemedi')}>
          {notFound ? t('"{ref}" numaralı lot sistemde kayıtlı değil.', { ref: lotNo ?? id ?? '' }) : error.message}
        </Alert>
        <Group>
          <Button variant="subtle" leftSection={<IconArrowLeft size={16} />} component={Link} to="/lotlar">
            {t('Lotlara dön')}
          </Button>
        </Group>
      </Stack>
    )
  }
  if (!data) return null

  const { lot } = data
  const backwardSources = data.trace_backward?.nodes ?? []
  const forwardNodes = data.trace_forward?.nodes ?? []
  const forwardCustomers = data.trace_forward?.summary.customers ?? []

  return (
    <Stack gap="md">
      <PageHeader
        mb="xs"
        eyebrow={<><Anchor component={Link} to="/lotlar" size="sm">{t('Lotlar')}</Anchor> · {lot.item_name} ({lot.item_code})</>}
        title={lot.lot_no}
        badges={(
          <>
            <LotStatusBadge status={lot.status} />
            {lot.purchase?.has_mismatch && <StatusText color="red">Tutar uyuşmazlığı</StatusText>}
          </>
        )}
        actions={(
          <>
            <Button variant="subtle" leftSection={<IconRoute size={16} />} component={Link} to={`/izlenebilirlik?lot_id=${lot.id}`}>
              {t('İzlenebilirlik')}
            </Button>
            <Button variant="subtle" leftSection={<IconHistory size={16} />} component={Link} to={`/stok-hareketleri?lot_id=${lot.id}`}>
              {t('Stok Hareketleri')}
            </Button>
          </>
        )}
      />

      {lot.blocked_reason && (
        <Alert color={lot.status === 'recalled' ? 'red' : 'gold'} variant="light">
          <LotReason reason={lot.blocked_reason} />
        </Alert>
      )}

      <Card withBorder>
        <Text fw={600} mb="sm">{t('Lot Özeti')}</Text>
        <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
          <Stat label="Ürün" value={lot.item_name} sub={lot.item_code} />
          <Stat
            label="Kök (Hayvan / Alış) Lotu"
            value={data.root_lot ? (
              <>
                <LotLink lotId={data.root_lot.id} lotNo={data.root_lot.lot_no} />
                {data.root_lot.id === lot.id && <Text span size="xs" c="dimmed" ml={6}>({t('bu lot')})</Text>}
              </>
            ) : '—'}
            sub={data.root_lot
              ? (data.root_lot.invoice_no
                ? t('{item} · Fatura {invoice}', { item: data.root_lot.item_name, invoice: data.root_lot.invoice_no })
                : data.root_lot.item_name)
              : undefined}
          />
          <Stat label="Eldeki Miktar" value={qty(lot.qty_on_hand ?? '0', lot.uom)} sub={t('İlk: {qty}', { qty: qty(lot.initial_qty, lot.uom) })} />
          <Stat label="Birim Maliyet" value={unitCost(lot.unit_cost)} />
          <Stat label="Tedarikçi" value={lot.supplier_name ?? '—'} />
          <Stat label="Kaynak" value={ORIGIN_LABEL[lot.origin_type] ? t(ORIGIN_LABEL[lot.origin_type]) : lot.origin_type} />
          <Stat label="Giriş / Üretim Tarihi" value={lot.received_or_produced_at} />
          <Stat label="SKT" value={lot.expiry_date ?? '—'} />
        </SimpleGrid>

        {lot.purchase && (
          <>
            <Divider my="md" label={t('Alış Belgesi')} labelPosition="left" />
            <Group gap="lg" wrap="wrap">
              <Text size="sm">
                {t('Fiş:')} <Anchor component={Link} to={`/alislar/${lot.purchase.receipt_id}`}>{lot.purchase.doc_no}</Anchor>
              </Text>
              <Text size="sm" c="dimmed">{t('Fatura:')} {lot.purchase.invoice_no ?? '—'}</Text>
              <Text size="sm" c="dimmed">{t('Birim fiyat:')} {unitCost(lot.purchase.unit_price)}</Text>
              <Text size="sm" c="dimmed">{t('Hesaplanan:')} {money(lot.purchase.line_total)}</Text>
              {lot.purchase.declared_line_total != null && (
                <Text size="sm" c={lot.purchase.has_mismatch ? 'red' : 'dimmed'}>
                  {t('Beyan:')} {money(lot.purchase.declared_line_total)}
                </Text>
              )}
            </Group>
          </>
        )}

        {lot.balances && lot.balances.length > 0 && (
          <>
            <Divider my="md" label={t('Depo Bakiyeleri')} labelPosition="left" />
            <Table withTableBorder>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Depo</Table.Th>
                  <Table.Th ta="right">Eldeki Miktar</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {lot.balances.map((b) => (
                  <Table.Tr key={b.warehouse_id}>
                    <Table.Td>{b.warehouse_code}</Table.Td>
                    <Table.Td ta="right">{qty(b.qty_on_hand, lot.uom)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </>
        )}
      </Card>

      <Card withBorder>
        <Text fw={600} mb="sm">{t('Hayvan Kökeni')}</Text>
        {data.animal_origins.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('Bu lot bir hayvan alım fişine bağlı değil (doğrudan alış veya harici hammadde).')}
          </Text>
        ) : (
          <Stack gap="md">
            {data.animal_origins.map((o, idx) => (
              <div key={`${o.intake_id}-${o.lot_id}`}>
                {idx > 0 && <Divider mb="md" />}
                <Group justify="space-between" align="center" mb="sm" wrap="wrap" gap="xs">
                  <Group gap="sm" wrap="wrap">
                    <Text fw={600}>
                      {t('Fiş:')} <Anchor component={Link} to={`/hayvan-girisi/${o.intake_id}`}>{o.intake_no}</Anchor>
                    </Text>
                    <Text size="sm" c="dimmed">{speciesText(o.species, o.carcass_kind)}</Text>
                    <StatusText>{INTAKE_MODE_LABEL[o.mode]}</StatusText>
                    <StatusText color={INTAKE_STATUS[o.status].color}>{INTAKE_STATUS[o.status].label}</StatusText>
                  </Group>
                </Group>
                <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
                  <Stat label="Tedarikçi" value={o.supplier_name} />
                  <Stat label="Fatura No" value={o.invoice_no ?? '—'} />
                  <Stat label="Tartım Tarihi" value={new Date(o.weighed_at).toLocaleString(locale)} />
                  <Stat
                    label="Karkas Ağırlığı"
                    value={o.carcass_weight_kg
                      ? `${qty(o.carcass_weight_kg, 'kg')}${o.carcass_state ? ` (${t(CARCASS_STATE_LABEL[o.carcass_state])})` : ''}`
                      : '—'}
                  />
                  <Stat label="Toplam Maliyet" value={money(o.total_cost)} />
                  <Stat label="Cinsiyet" value={o.sex ? t(SEX_LABEL[o.sex]) : '—'} />
                  <Stat label="Yaş Sınıfı" value={o.age_class ? ageClassLabel(o.species, o.age_class, o.sex) : '—'} />
                  <Stat label="Yağlılık" value={o.fat_class ? t(FAT_CLASS_LABEL[o.fat_class]) : '—'} />
                  <Stat label="Hayvan Lotu" value={<LotLink lotId={o.lot_id} lotNo={o.lot_no} />} />
                </SimpleGrid>
              </div>
            ))}
          </Stack>
        )}
      </Card>

      {data.sibling_lots.length > 0 && (
        <Card withBorder>
          <Text fw={600} mb="sm">{t('Aynı Hayvanın / Kök Lotun Kardeş Parçaları ({count})', { count: data.sibling_lots.length })}</Text>
          <Table.ScrollContainer minWidth={600} type="native">
            <Table striped highlightOnHover withTableBorder>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Lot No</Table.Th>
                  <Table.Th>Ürün</Table.Th>
                  <Table.Th ta="right">Eldeki Miktar</Table.Th>
                  <Table.Th ta="right">Birim Maliyet</Table.Th>
                  <Table.Th>Durum</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.sibling_lots.map((s) => (
                  <Table.Tr key={s.lot_id}>
                    <Table.Td><LotLink lotId={s.lot_id} lotNo={s.lot_no} /></Table.Td>
                    <Table.Td>
                      <Text size="sm">{s.item_name}</Text>
                      <Text size="xs" c="dimmed">{s.item_code}</Text>
                    </Table.Td>
                    <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                      <Text size="sm">{qty(s.qty_on_hand, s.uom)}</Text>
                      <Text size="xs" c="dimmed">{t('ilk {qty}', { qty: qty(s.initial_qty, s.uom) })}</Text>
                    </Table.Td>
                    <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{unitCost(s.unit_cost)}</Table.Td>
                    <Table.Td><LotStatusBadge status={s.status} /></Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Card>
      )}

      {(data.cutting_orders.length > 0 || data.production_orders.length > 0) && (
        <Card withBorder>
          <Text fw={600} mb="sm">{t('İlişkili Parçalama ve Dış Üretim Emirleri')}</Text>
          <Stack gap="md">
            {data.cutting_orders.length > 0 && (
              <div>
                <Text size="sm" c="dimmed" mb="xs">{t('Parçalama Emirleri')}</Text>
                <Table striped highlightOnHover withTableBorder>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Emir No</Table.Th>
                      <Table.Th>Reçete</Table.Th>
                      <Table.Th>Rol</Table.Th>
                      <Table.Th>Kesim Tarihi</Table.Th>
                      <Table.Th>Durum</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {data.cutting_orders.map((c) => {
                      const role = ROLE_LABEL[c.role]
                      const st = CUTTING_STATUS_LABEL[c.status] ?? { label: c.status, color: 'gray' }
                      return (
                        <Table.Tr key={`${c.id}-${c.role}`}>
                          <Table.Td><Anchor component={Link} to={`/parcalama/${c.id}`}>{c.order_no}</Anchor></Table.Td>
                          <Table.Td>{c.recipe_name}</Table.Td>
                          <Table.Td><StatusText color={role.color}>{role.label}</StatusText></Table.Td>
                          <Table.Td>{new Date(c.cut_at).toLocaleString(locale)}</Table.Td>
                          <Table.Td><StatusText color={st.color}>{st.label}</StatusText></Table.Td>
                        </Table.Tr>
                      )
                    })}
                  </Table.Tbody>
                </Table>
              </div>
            )}

            {data.production_orders.length > 0 && (
              <div>
                <Text size="sm" c="dimmed" mb="xs">{t('Dış Üretim Emirleri')}</Text>
                <Table striped highlightOnHover withTableBorder>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Emir No</Table.Th>
                      <Table.Th>Ürün</Table.Th>
                      <Table.Th>Rol</Table.Th>
                      <Table.Th>Durum</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {data.production_orders.map((p) => {
                      const role = ROLE_LABEL[p.role]
                      const st = PRODUCTION_STATUS_LABEL[p.status] ?? { label: p.status, color: 'gray' }
                      return (
                        <Table.Tr key={`${p.id}-${p.role}`}>
                          <Table.Td><Anchor component={Link} to={`/dis-uretim/${p.id}`}>{p.order_no}</Anchor></Table.Td>
                          <Table.Td>{p.product_name}</Table.Td>
                          <Table.Td><StatusText color={role.color}>{role.label}</StatusText></Table.Td>
                          <Table.Td><StatusText color={st.color}>{st.label}</StatusText></Table.Td>
                        </Table.Tr>
                      )
                    })}
                  </Table.Tbody>
                </Table>
              </div>
            )}
          </Stack>
        </Card>
      )}

      <Card withBorder>
        <Group justify="space-between" mb="sm" wrap="wrap">
          <Text fw={600}>{t('İzlenebilirlik Özeti')}</Text>
          <Button variant="subtle" size="compact-sm" leftSection={<IconRoute size={14} />} component={Link} to={`/izlenebilirlik?lot_id=${lot.id}`}>
            {t('Tam soy ağacını gör')}
          </Button>
        </Group>
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          <div>
            <Text size="sm" fw={500} mb="xs">{t('Geri İzleme (Kaynaklar: {count})', { count: backwardSources.length })}</Text>
            {backwardSources.length === 0 ? (
              <Text size="sm" c="dimmed">{t('Kaynak lot kaydı yok.')}</Text>
            ) : (
              <Table withTableBorder fz="sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Lot</Table.Th>
                    <Table.Th>Ürün</Table.Th>
                    <Table.Th>Tedarikçi</Table.Th>
                    <Table.Th>İşlem</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {backwardSources.map((n) => (
                    <Table.Tr key={n.lot_id}>
                      <Table.Td><LotLink lotId={n.lot_id} lotNo={n.lot_no} /></Table.Td>
                      <Table.Td>{n.item_name}</Table.Td>
                      <Table.Td>{n.supplier_name ?? '—'}</Table.Td>
                      <Table.Td>{processLabel(n.process_type)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            )}
          </div>
          <div>
            <Text size="sm" fw={500} mb="xs">
              {t('İleri İzleme (Lotlar: {lots}, Müşteriler: {customers})', { lots: forwardNodes.length, customers: forwardCustomers.length })}
            </Text>
            {forwardNodes.length === 0 && forwardCustomers.length === 0 ? (
              <Text size="sm" c="dimmed">{t('İleri zincirde lot veya müşteri kaydı yok.')}</Text>
            ) : (
              <Stack gap="sm">
                {forwardNodes.length > 0 && (
                  <Table withTableBorder fz="sm">
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Lot</Table.Th>
                        <Table.Th>Ürün</Table.Th>
                        <Table.Th ta="right">Kalan</Table.Th>
                        <Table.Th>Durum</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {forwardNodes.map((n) => (
                        <Table.Tr key={n.lot_id}>
                          <Table.Td><LotLink lotId={n.lot_id} lotNo={n.lot_no} /></Table.Td>
                          <Table.Td>{n.item_name}</Table.Td>
                          <Table.Td ta="right">{qty(n.qty_on_hand_total, n.uom)}</Table.Td>
                          <Table.Td><LotStatusBadge status={n.status} /></Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                )}
                {forwardCustomers.length > 0 && (
                  <Table withTableBorder fz="sm">
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Müşteri</Table.Th>
                        <Table.Th ta="right">Sevk</Table.Th>
                        <Table.Th ta="right">İade</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {forwardCustomers.map((c) => (
                        <Table.Tr key={c.customer_id}>
                          <Table.Td>{c.customer_name}</Table.Td>
                          <Table.Td ta="right">{qty(c.qty_shipped)}</Table.Td>
                          <Table.Td ta="right">{qty(c.qty_returned)}</Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                )}
              </Stack>
            )}
          </div>
        </SimpleGrid>
      </Card>

      <Card withBorder>
        <Text fw={600} mb="sm">{t('Son Stok Hareketleri ({count})', { count: data.movements.length })}</Text>
        {data.movements.length === 0 ? (
          <Text size="sm" c="dimmed">{t('Stok hareketi yok.')}</Text>
        ) : (
          <Table.ScrollContainer minWidth={600} type="native">
            <Table striped highlightOnHover withTableBorder>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Tarih</Table.Th>
                  <Table.Th>Hareket</Table.Th>
                  <Table.Th ta="right">Miktar</Table.Th>
                  <Table.Th ta="right">Birim Maliyet</Table.Th>
                  <Table.Th>Not</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.movements.map((m) => (
                  <Table.Tr key={m.id}>
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>{new Date(m.created_at).toLocaleString(locale)}</Table.Td>
                    <Table.Td>{MOVEMENT_LABEL[m.movement_type] ? t(MOVEMENT_LABEL[m.movement_type]) : m.movement_type}</Table.Td>
                    <Table.Td ta="right" c={m.qty.startsWith('-') ? 'red' : undefined} style={{ whiteSpace: 'nowrap' }}>
                      {qty(m.qty, lot.uom)}
                    </Table.Td>
                    <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{unitCost(m.unit_cost)}</Table.Td>
                    <Table.Td><Text size="xs" c="dimmed">{m.note ?? '—'}</Text></Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>
    </Stack>
  )
}
