import { Button, Checkbox, Group, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core'
import { IconCheck, IconMail, IconPhoneCall, IconPlus, IconSend, IconTrash, IconX } from '@tabler/icons-react'
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react'
import type { Recall } from '../lib/api'
import { qty } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { ModalFoot } from './FormModal'

export interface AutoNotifyResult {
  emailCount: number
  voiceCount: number
  recipientCount: number
}

interface RecallAutoNotifyModalProps {
  opened: boolean
  recall: Recall
  onClose: () => void
  onSent: (result: AutoNotifyResult) => void
}

interface RecipientRow {
  id: string
  name: string
  email: string
  phone: string
  lotSummary: string
  selected: boolean
  manual?: boolean
}

function buildInitialRecipients(recall: Recall): RecipientRow[] {
  const map = new Map<string, {
    id: string
    name: string
    email: string
    phone: string
    lots: Set<string>
    riskSum: number
  }>()

  for (const c of recall.customers ?? []) {
    const key = c.customer_id || c.id
    const risk = Number.parseFloat(String(c.remaining_risk_qty ?? '0'))
    const existing = map.get(key)
    if (existing) {
      if (!existing.email && c.customer_email) existing.email = c.customer_email
      if (!existing.phone && c.customer_phone) existing.phone = c.customer_phone
      if (c.lot_no) existing.lots.add(c.lot_no)
      if (Number.isFinite(risk)) existing.riskSum += risk
    } else {
      map.set(key, {
        id: key,
        name: c.customer_name,
        email: c.customer_email ?? '',
        phone: c.customer_phone ?? '',
        lots: new Set(c.lot_no ? [c.lot_no] : []),
        riskSum: Number.isFinite(risk) ? risk : 0,
      })
    }
  }

  return Array.from(map.values()).map((r) => {
    const lotPart = Array.from(r.lots).join(', ')
    const riskPart = r.riskSum > 0 ? qty(String(r.riskSum)) : ''
    return {
      id: r.id,
      name: r.name,
      email: r.email,
      phone: r.phone,
      lotSummary: [lotPart, riskPart].filter(Boolean).join(' · '),
      selected: true,
    }
  })
}

export function RecallAutoNotifyModal({ opened, recall, onClose, onSent }: RecallAutoNotifyModalProps) {
  const { t, lang } = useI18n()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const sendTimerRef = useRef<number | null>(null)
  const manualSeqRef = useRef(0)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const [sendEmail, setSendEmail] = useState(true)
  const [sendVoice, setSendVoice] = useState(true)
  const [recipients, setRecipients] = useState<RecipientRow[]>(() => buildInitialRecipients(recall))
  const [emailSubject, setEmailSubject] = useState('')
  const [emailBody, setEmailBody] = useState('')
  const [voiceScript, setVoiceScript] = useState('')
  const [sending, setSending] = useState(false)

  const affectedLotSummary = useMemo(() => {
    const lots = recall.affected_lots ?? []
    if (lots.length === 0) return recall.root_lot_no
    return lots.map((l) => `${l.lot_no} (${l.item_name})`).join(', ')
  }, [recall.affected_lots, recall.root_lot_no])

  const affectedLotCodes = useMemo(() => {
    const lots = recall.affected_lots ?? []
    if (lots.length === 0) return recall.root_lot_no
    return lots.map((l) => l.lot_no).join(', ')
  }, [recall.affected_lots, recall.root_lot_no])

  useEffect(() => {
    if (!opened) return
    setSendEmail(true)
    setSendVoice(true)
    setSending(false)
    setRecipients(buildInitialRecipients(recall))
    setEmailSubject(
      t('Acil Geri Çağırma Bildirimi: {recallNo} ({lotNo})', {
        recallNo: recall.recall_no,
        lotNo: recall.root_lot_no,
      }),
    )
    setEmailBody(
      t(
        'Sayın Yetkili,\n\n{recallNo} numaralı geri çağırma kapsamında aşağıdaki lotların satışı ve dağıtımı tedbir amaçlı durdurulmuştur:\n- Etkilenen lotlar: {lots}\n- Gerekçe: {reason}\n\nLütfen stoklarınızdaki ilgili ürünleri derhal satıştan kaldırarak karantinaya alınız ve elinizdeki net miktar ile iade bilgisini en kısa sürede bize bildiriniz.\n\nBu bildirimi teslim aldığınızı onaylamanızı rica ederiz.\n\nSaygılarımızla,\nKalite ve İzlenebilirlik Ekibi',
        {
          recallNo: recall.recall_no,
          lots: affectedLotSummary,
          reason: recall.reason,
        },
      ),
    )
    setVoiceScript(
      t(
        'Merhaba, bu {recallNo} numaralı geri çağırma için otomatik bir bilgilendirme aramasıdır. {lots} numaralı lotlar "{reason}" gerekçesiyle satışa kapatılmıştır. Lütfen ürünleri derhal karantinaya alınız. Bilgileri onaylamak için 1\'e, operatöre bağlanmak için 0\'a basınız.',
        {
          recallNo: recall.recall_no,
          lots: affectedLotCodes,
          reason: recall.reason,
        },
      ),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, recall.id, lang, affectedLotSummary, affectedLotCodes])

  // Native <dialog> open/close synchronization & closedby fallback
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const handleClose = () => {
      dialog.returnValue = ''
      onCloseRef.current()
    }

    dialog.addEventListener('close', handleClose)

    let cleanupPointer: (() => void) | undefined
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect()
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
      }
      let pressedOutside = false
      const onDown = (e: PointerEvent) => {
        pressedOutside = outside(e)
      }
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e) && dialog.open) {
          dialog.close()
        }
        pressedOutside = false
      }
      dialog.addEventListener('pointerdown', onDown)
      dialog.addEventListener('pointerup', onUp)
      cleanupPointer = () => {
        dialog.removeEventListener('pointerdown', onDown)
        dialog.removeEventListener('pointerup', onUp)
      }
    }

    return () => {
      dialog.removeEventListener('close', handleClose)
      cleanupPointer?.()
    }
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (opened && !dialog.open) {
      dialog.showModal()
    } else if (!opened && dialog.open) {
      dialog.close()
    }
  }, [opened])

  useEffect(() => {
    return () => {
      if (sendTimerRef.current !== null) {
        window.clearTimeout(sendTimerRef.current)
      }
    }
  }, [])

  const selectedRecipients = recipients.filter((r) => r.selected)
  const validEmailCount = sendEmail
    ? selectedRecipients.filter((r) => r.email.trim().length > 0).length
    : 0
  const validVoiceCount = sendVoice
    ? selectedRecipients.filter((r) => r.phone.trim().length > 0).length
    : 0
  const activeRecipientCount = selectedRecipients.filter((r) =>
    (sendEmail && r.email.trim().length > 0) || (sendVoice && r.phone.trim().length > 0),
  ).length

  const hasChannel = sendEmail || sendVoice
  const emailContentOk = !sendEmail || (emailSubject.trim().length > 0 && emailBody.trim().length > 0)
  const voiceContentOk = !sendVoice || voiceScript.trim().length > 0
  const canSend = hasChannel && activeRecipientCount > 0 && emailContentOk && voiceContentOk && !sending

  const summaryParts: string[] = []
  if (sendEmail) summaryParts.push(t('{count} e-posta', { count: validEmailCount }))
  if (sendVoice) summaryParts.push(t('{count} sesli çağrı', { count: validVoiceCount }))
  const footSummary = summaryParts.length > 0 ? summaryParts.join(' · ') : t('Kanal seçilmedi')

  const updateRecipient = (id: string, patch: Partial<RecipientRow>) => {
    setRecipients((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  const removeManualRecipient = (id: string) => {
    setRecipients((prev) => prev.filter((r) => r.id !== id))
  }

  const addManualRecipient = () => {
    manualSeqRef.current += 1
    setRecipients((prev) => [
      ...prev,
      {
        id: `manual-${manualSeqRef.current}`,
        name: '',
        email: '',
        phone: '',
        lotSummary: t('Elle eklendi'),
        selected: true,
        manual: true,
      },
    ])
  }

  const allSelected = recipients.length > 0 && recipients.every((r) => r.selected)
  const toggleAllRecipients = () => {
    const next = !allSelected
    setRecipients((prev) => prev.map((r) => ({ ...r, selected: next })))
  }

  const handleClose = () => {
    if (sending) return
    const dialog = dialogRef.current
    if (dialog?.open) {
      dialog.close()
    } else {
      onClose()
    }
  }

  const handleSend = () => {
    if (!canSend) return
    const result: AutoNotifyResult = {
      emailCount: validEmailCount,
      voiceCount: validVoiceCount,
      recipientCount: activeRecipientCount,
    }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const delay = reducedMotion ? 0 : 350
    setSending(true)
    sendTimerRef.current = window.setTimeout(() => {
      sendTimerRef.current = null
      setSending(false)
      const dialog = dialogRef.current
      if (dialog?.open) {
        dialog.close()
      } else {
        onClose()
      }
      window.requestAnimationFrame(() => onSent(result))
    }, delay)
  }

  return (
    <dialog
      ref={dialogRef}
      className="auto-notify-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="auto-notify-head">
        <div>
          <h1 id={titleId} className="auto-notify-title">{t('Otomatik İleti Gönder')}</h1>
          <Text size="xs" c="dimmed" mt={2}>
            {recall.recall_no} · {recall.root_lot_no} — {recall.reason}
          </Text>
        </div>
        <button
          type="button"
          className="auto-notify-close"
          aria-label={t('Kapat')}
          onClick={handleClose}
          disabled={sending}
        >
          <IconX size={18} />
        </button>
      </div>

      <div className="auto-notify-body">
        <Stack gap="md">
          {/* Kanal seçimi */}
          <div>
            <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={6} style={{ letterSpacing: '0.04em' }}>
              {t('İletişim Kanalları')}
            </Text>
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              <label className="auto-notify-channel" data-active={sendEmail || undefined}>
                <Checkbox
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.currentTarget.checked)}
                  aria-label={t('E-posta')}
                />
                <span className="auto-notify-channel-icon" aria-hidden="true">
                  <IconMail size={18} />
                </span>
                <span className="auto-notify-channel-text">
                  <span className="auto-notify-channel-title">{t('E-posta')}</span>
                  <span className="auto-notify-channel-sub">
                    {t('{count} e-posta', { count: validEmailCount })}
                  </span>
                </span>
              </label>

              <label className="auto-notify-channel" data-active={sendVoice || undefined}>
                <Checkbox
                  checked={sendVoice}
                  onChange={(e) => setSendVoice(e.currentTarget.checked)}
                  aria-label={t('Sesli Çağrı')}
                />
                <span className="auto-notify-channel-icon" aria-hidden="true">
                  <IconPhoneCall size={18} />
                </span>
                <span className="auto-notify-channel-text">
                  <span className="auto-notify-channel-title">{t('Sesli Çağrı')}</span>
                  <span className="auto-notify-channel-sub">
                    {t('{count} arama', { count: validVoiceCount })}
                  </span>
                </span>
              </label>
            </SimpleGrid>
            {!hasChannel && (
              <Text size="xs" c="red" mt={6} fw={500}>
                {t('En az bir iletişim kanalı seçin.')}
              </Text>
            )}
          </div>

          {/* Alıcı listesi */}
          <div>
            <Group justify="space-between" align="center" mb={6} wrap="wrap" gap="xs">
              <Text size="xs" fw={700} tt="uppercase" c="dimmed" style={{ letterSpacing: '0.04em' }}>
                {t('Alıcılar ({selected}/{total})', { selected: selectedRecipients.length, total: recipients.length })}
              </Text>
              <Group gap="xs">
                {recipients.length > 0 && (
                  <Button size="xs" onClick={toggleAllRecipients}>
                    {allSelected ? t('Temizle') : t('Tümünü seç')}
                  </Button>
                )}
                <Button size="xs" leftSection={<IconPlus size={14} />} onClick={addManualRecipient}>
                  {t('Alıcı ekle')}
                </Button>
              </Group>
            </Group>

            <div className="auto-notify-recipients">
              {recipients.length === 0 ? (
                <Text size="sm" c="dimmed" p="sm">
                  {t('Kayıtlı müşteri bulunamadı. Manuel alıcı ekleyebilirsiniz.')}
                </Text>
              ) : (
                recipients.map((r) => (
                  <div
                    key={r.id}
                    className="auto-notify-recipient"
                    data-selected={r.selected || undefined}
                  >
                    <Checkbox
                      checked={r.selected}
                      onChange={(e) => updateRecipient(r.id, { selected: e.currentTarget.checked })}
                      aria-label={r.name || t('Alıcı')}
                      mt={r.manual ? 6 : 2}
                    />
                    <div className="auto-notify-recipient-main">
                      <Group justify="space-between" gap="xs" mb={6} wrap="nowrap">
                        {r.manual ? (
                          <TextInput
                            size="xs"
                            placeholder={t('Alıcı / Market adı')}
                            value={r.name}
                            onChange={(e) => updateRecipient(r.id, { name: e.currentTarget.value })}
                            style={{ flex: 1 }}
                          />
                        ) : (
                          <Text size="sm" fw={600} truncate>
                            {r.name}
                          </Text>
                        )}
                        <Group gap={6} wrap="nowrap">
                          {r.lotSummary && (
                            <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                              {r.lotSummary}
                            </Text>
                          )}
                          {r.manual && (
                            <button
                              type="button"
                              className="auto-notify-remove"
                              aria-label={t('Alıcıyı kaldır')}
                              onClick={() => removeManualRecipient(r.id)}
                            >
                              <IconTrash size={14} />
                            </button>
                          )}
                        </Group>
                      </Group>

                      {(sendEmail || sendVoice) && (
                        <SimpleGrid cols={{ base: 1, sm: sendEmail && sendVoice ? 2 : 1 }} spacing="xs">
                          {sendEmail && (
                            <TextInput
                              size="xs"
                              type="email"
                              leftSection={<IconMail size={13} />}
                              placeholder={t('E-posta adresi')}
                              aria-label={t('{name} e-posta adresi', { name: r.name || t('Alıcı') })}
                              value={r.email}
                              onChange={(e) => updateRecipient(r.id, { email: e.currentTarget.value })}
                            />
                          )}
                          {sendVoice && (
                            <TextInput
                              size="xs"
                              type="tel"
                              leftSection={<IconPhoneCall size={13} />}
                              placeholder={t('Telefon numarası')}
                              aria-label={t('{name} telefon numarası', { name: r.name || t('Alıcı') })}
                              value={r.phone}
                              onChange={(e) => updateRecipient(r.id, { phone: e.currentTarget.value })}
                            />
                          )}
                        </SimpleGrid>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* E-posta taslağı */}
          {sendEmail && (
            <section className="auto-notify-section" aria-label={t('E-posta Taslağı')}>
              <Group gap={6} mb="xs">
                <IconMail size={16} />
                <Text size="sm" fw={600}>{t('E-posta Taslağı')}</Text>
              </Group>
              <Stack gap="xs">
                <TextInput
                  label={t('E-posta Konusu')}
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.currentTarget.value)}
                  autoFocus
                />
                <Textarea
                  label={t('E-posta İçeriği')}
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.currentTarget.value)}
                  autosize
                  minRows={5}
                  maxRows={9}
                />
              </Stack>
            </section>
          )}

          {/* Sesli çağrı metni */}
          {sendVoice && (
            <section className="auto-notify-section" aria-label={t('Sesli Çağrı Metni')}>
              <Group justify="space-between" gap="xs" mb="xs" wrap="wrap">
                <Group gap={6}>
                  <IconPhoneCall size={16} />
                  <Text size="sm" fw={600}>{t('Sesli Çağrı Metni')}</Text>
                </Group>
                <Text size="xs" c="dimmed">
                  {t('Otomatik Sesli Yanıt (IVR)')} · {t('Cevapsız çağrıda 2 kez tekrar dene')}
                </Text>
              </Group>
              <Textarea
                value={voiceScript}
                onChange={(e) => setVoiceScript(e.currentTarget.value)}
                autosize
                minRows={3}
                maxRows={6}
              />
            </section>
          )}
        </Stack>
      </div>

      <div className="auto-notify-foot">
        <ModalFoot summary={footSummary}>
          <Button onClick={handleClose} disabled={sending}>{t('Vazgeç')}</Button>
          <Button
            variant="filled"
            leftSection={<IconSend size={15} />}
            loading={sending}
            disabled={!canSend}
            onClick={handleSend}
          >
            {t('Gönder')}
          </Button>
        </ModalFoot>
      </div>
    </dialog>
  )
}

interface RecallNotifyToastProps {
  result: AutoNotifyResult | null
  onDismiss: () => void
  returnFocusRef: RefObject<HTMLButtonElement | null>
}

export function RecallNotifyToast({ result, onDismiss, returnFocusRef }: RecallNotifyToastProps) {
  const { t } = useI18n()
  const toastRef = useRef<HTMLDivElement>(null)
  const toastId = useId()
  const [liveText, setLiveText] = useState('')

  const detailText = useMemo(() => {
    if (!result) return ''
    if (result.emailCount > 0 && result.voiceCount > 0) {
      return t('{email} e-posta ve {voice} sesli çağrı kuyruğa alındı.', {
        email: result.emailCount,
        voice: result.voiceCount,
      })
    }
    if (result.emailCount > 0) {
      return t('{count} e-posta gönderim için kuyruğa alındı.', { count: result.emailCount })
    }
    return t('{count} sesli çağrı arama için kuyruğa alındı.', { count: result.voiceCount })
  }, [result, t])

  useEffect(() => {
    const el = toastRef.current
    if (!result || !el) return

    try {
      if ('showPopover' in el && !el.matches(':popover-open')) {
        el.showPopover()
      }
    } catch {
      // ignore popover state errors in older engines
    }

    const announcement = `${t('İletiler gönderildi')}. ${detailText}`
    const doc = document as Document & { ariaNotify?: (msg: string) => void }
    if (typeof doc.ariaNotify === 'function') {
      doc.ariaNotify(announcement)
    } else {
      setLiveText('')
      window.requestAnimationFrame(() => setLiveText(announcement))
    }
  }, [result, detailText, t])

  const handleDismiss = () => {
    const el = toastRef.current
    const focusInside = Boolean(el && el.contains(document.activeElement))
    try {
      if (el && 'hidePopover' in el && el.matches(':popover-open')) {
        el.hidePopover()
      }
    } catch {
      // ignore
    }
    onDismiss()
    if (focusInside) {
      window.requestAnimationFrame(() => returnFocusRef.current?.focus())
    }
  }

  return (
    <>
      <div className="sr-only" aria-live="polite">{liveText}</div>
      <div role="region" aria-label={t('Bildirimler')} className="notify-toast-region">
        {result && (
          <div
            ref={toastRef}
            id={toastId}
            className="notify-toast"
            {...({ popover: 'manual' } as Record<string, string>)}
          >
            <span className="notify-toast-icon" aria-hidden="true">
              <IconCheck size={16} stroke={2.4} />
            </span>
            <div className="notify-toast-copy">
              <div className="notify-toast-title">{t('İletiler gönderildi')}</div>
              <div className="notify-toast-detail">{detailText}</div>
            </div>
            <button
              type="button"
              className="notify-toast-close"
              aria-label={t('Bildirimi kapat')}
              {...({ popovertarget: toastId, popovertargetaction: 'hide' } as Record<string, string>)}
              onClick={handleDismiss}
            >
              <IconX size={16} />
            </button>
          </div>
        )}
      </div>
    </>
  )
}
