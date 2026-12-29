import { ActionIcon, Alert, Badge, Button, Group, Modal, NumberInput, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { IconPlus } from '@tabler/icons-react'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { ApiError, apiPost, type DownstreamDistribution } from '../lib/api'
import { qty } from '../lib/format'
import { uuidv7 } from '../lib/uuid7'
import { FieldRow, ModalFoot, required } from './FormModal'
import { useI18n } from '../lib/i18n'

// İkinci kademe dağıtım (Görev 3): YALNIZCA kaydedilmişse kesin olarak gösterilir. Kayıt yoksa
// "Bilinmiyor"; kayıtlı kısım alıcı ve miktarla listelenir, kalan için sunucunun notu gösterilir.
export function DownstreamCell({ known, note, entries, onAdd }: {
  known: boolean
  note?: string
  entries: DownstreamDistribution[]
  onAdd?: () => void
}) {
  const { t } = useI18n()
  return (
    <Group gap={6} wrap="nowrap" align="flex-start">
      {known ? (
        <Stack gap={2}>
          {entries.map((d) => (
            <Text key={d.id} size="xs">
              {d.recipient_name}: {qty(d.qty)} <Text span c="dimmed" size="xs">({d.distributed_at})</Text>
            </Text>
          ))}
          {note && <Text size="xs" c="gold">{note}</Text>}
        </Stack>
      ) : (
        <Tooltip label={note}>
          <Badge color="gray" variant="outline">{t('Bilinmiyor')}</Badge>
        </Tooltip>
      )}
      {onAdd && (
        <Tooltip label={t('İkinci kademe dağıtım kaydet')}>
          <ActionIcon size="sm" aria-label={t('İkinci kademe dağıtım kaydet')} onClick={onAdd}>
            <IconPlus size={14} />
          </ActionIcon>
        </Tooltip>
      )}
    </Group>
  )
}

export interface DownstreamTarget {
  customerId: string
  customerName: string
  lotId: string
  lotNo: string
}

export function DownstreamModal({ target, onClose, onSaved }: {
  target: DownstreamTarget
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useI18n()
  const [recipient, setRecipient] = useState('')
  const [phone, setPhone] = useState('')
  const [qty, setQty] = useState<number | ''>('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [id] = useState(uuidv7) // idempotency anahtarı
  const save = useMutation({
    mutationFn: () => apiPost<DownstreamDistribution>('/downstream-distributions', {
      id, customer_id: target.customerId, lot_id: target.lotId, recipient_name: recipient,
      recipient_phone: phone || undefined, qty: String(qty), distributed_at: date,
    }),
    onSuccess: onSaved,
  })
  return (
    <Modal opened onClose={onClose} title={t('İkinci kademe dağıtım: {customer} · {lot}', { customer: target.customerName, lot: target.lotNo })} size={640}>
      <Stack gap="sm">
        {save.error && <Alert color="red">{save.error instanceof ApiError ? save.error.message : t('Kaydedilemedi')}</Alert>}
        <Text size="xs" c="dimmed">{t('Müşterinin bu lottan kendi alıcısına dağıttığı miktar. Toplam, müşteriye giden net miktarı aşamaz.')}</Text>
        <FieldRow>
          <TextInput {...required(t('Alıcı'), !!recipient)} value={recipient} onChange={(e) => setRecipient(e.currentTarget.value)} />
          <TextInput label={t('Telefon (isteğe bağlı)')} value={phone} onChange={(e) => setPhone(e.currentTarget.value)} />
          <NumberInput {...required(t('Miktar'), qty !== '' && qty > 0)} min={0} decimalScale={3} hideControls value={qty} onChange={(v) => setQty(typeof v === 'number' ? v : '')} />
          <TextInput {...required(t('Dağıtım tarihi'), !!date)} type="date" value={date} onChange={(e) => setDate(e.currentTarget.value)} />
        </FieldRow>
        <ModalFoot>
          <Button onClick={onClose}>{t('Vazgeç')}</Button>
          <Button variant="filled" loading={save.isPending} disabled={!recipient || qty === '' || qty <= 0 || !date} onClick={() => save.mutate()}>{t('Kaydet')}</Button>
        </ModalFoot>
      </Stack>
    </Modal>
  )
}
