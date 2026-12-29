// Asistanın hazırladığı işlem kartı. Asistan kayıt yapamaz; kaydı, kullanıcı Onayla'ya basınca bu bileşen yapar (docs/chatbot.md).
import { Button, Group, Text } from '@mantine/core'
import { IconCheck } from '@tabler/icons-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { apiPatch, apiPost, type ApiError, type ChatAction as Action } from '../lib/api'
import { qty } from '../lib/format'
import { useI18n } from '../lib/i18n'

export type ActionState = 'done' | 'cancelled'

// Onaya iki kez basılsa da fire ve transfer kaydı aynı id sayesinde tek olur.
const KINDS: Record<Action['type'], { title: string; save: (a: Action) => Promise<unknown> }> = {
  waste: {
    title: 'Fire kaydı',
    save: (a) => apiPost(`/lots/${a.lot_id}/waste`, { id: a.id, warehouse_id: a.warehouse_id, qty: a.qty, reason: a.reason }),
  },
  block: { title: 'Lotu blokla', save: (a) => apiPost(`/lots/${a.lot_id}/block`, { reason: a.reason }) },
  quarantine: {
    title: 'Karantinaya al',
    save: (a) => apiPost('/stock-transfers', {
      id: a.id, from_warehouse_id: a.warehouse_id, to_warehouse_id: a.to_warehouse_id, note: a.reason, lines: [{ lot_id: a.lot_id, qty: a.qty }],
    }),
  },
  ack_alert: { title: 'Uyarıyı okundu yap', save: (a) => apiPatch(`/anomaly-alerts/${a.alert_id}`, { acknowledged: true }) },
}

const amount = (a: Action) => a.qty && qty(a.qty, a.uom)

// Sonraki soruda modele kartın ne olduğunu anlatan kısa not.
export const actionNote = (a: Action, state?: ActionState) =>
  `[Kart notu: ${[KINDS[a.type].title, a.lot_no ?? a.alert_type, a.type !== 'block' && amount(a)].filter(Boolean).join(', ')}: ${
    state === 'done' ? 'kullanıcı onayladı, kaydedildi' : state ? 'vazgeçildi, kaydedilmedi' : 'henüz onaylanmadı, kaydedilmedi'}]`

export default function ChatAction({ action, state, onState }: { action: Action; state?: ActionState; onState: (s: ActionState) => void }) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const card = useRef<HTMLDivElement>(null)
  const { title, save } = KINDS[action.type]
  const label = t(title)
  const confirm = useMutation<unknown, ApiError>({
    meta: { quiet: true },
    mutationFn: () => save(action),
    onSuccess: () => { onState('done'); qc.invalidateQueries() }, // açık sayfa hangisi olursa olsun yeni kaydı göstersin
  })
  const keepFocus = () => card.current?.focus() // basılan düğme kapanınca odak boşa düşmesin
  const rows = [
    ['Uyarı', action.alert_type], ['Kayıt', action.alert_ref], ['Lot', action.lot_no], ['Ürün', action.item_name],
    [action.type === 'block' ? 'Eldeki miktar' : 'Miktar', amount(action)], ['Depo', action.warehouse_name], ['Sebep', action.reason],
  ].filter(([, v]) => v)

  return (
    <div ref={card} className="chat-card" role="group" aria-label={label} tabIndex={-1} data-state={state}>
      <Text fw={700} size="sm">{label}</Text>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{t(k as string)}</dt><dd>{v}</dd></div>)}</dl>
      {confirm.error && !state && <p className="chat-error" role="alert">{confirm.error.message}</p>}
      {state ? (
        <p className="chat-card-state">{state === 'done' ? <><IconCheck size={16} aria-hidden />{t('Kaydedildi')}</> : t('Vazgeçildi')}</p>
      ) : (
        <Group justify="flex-end" gap="xs">
          <Button size="xs" disabled={confirm.isPending} onClick={() => { keepFocus(); onState('cancelled') }}>{t('Vazgeç')}</Button>
          <Button size="xs" variant="filled" loading={confirm.isPending} onClick={() => { keepFocus(); confirm.mutate() }}>{t('Onayla')}</Button>
        </Group>
      )}
    </div>
  )
}
