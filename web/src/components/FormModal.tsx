// Form pencerelerinin ortak parçaları. Yerleşim sınıfları (modal-grid, modal-col, modal-side) app.css'te.
import { Group, SimpleGrid, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { tNode, useI18n } from '../lib/i18n'

// Boşken kırmızı "- Zorunlu", dolunca yeşil tik.
export function RequiredLabel({ label, filled }: { label: ReactNode; filled: boolean }) {
  const { t } = useI18n()
  return (
    <span className="req-label">
      <span>{tNode(label)}</span>
      <span className="req-status" data-filled={filled || undefined}>
        <span className="req-tag" aria-hidden={filled}>- {t('Zorunlu')}</span>
        <span className="req-check" aria-hidden={!filled}>
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
            <circle className="req-check-ring" cx="8" cy="8" r="6.8" />
            <path className="req-check-path" d="M4.6 8.2L7 10.6L11.5 5.6" />
          </svg>
        </span>
      </span>
    </span>
  )
}

// Zorunlu Mantine alanının ortak özellikleri: <TextInput {...required('Ad', !!name.trim())} />
export const required = (label: string, filled: boolean) => ({
  label: <RequiredLabel label={label} filled={filled} />, required: true, withAsterisk: false,
})

// Yan yana alanlar; dar ekranda alt alta.
export function FieldRow({ children }: { children: ReactNode }) {
  return <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">{children}</SimpleGrid>
}

// Alt çubuk: solda özet, sağda düğmeler.
export function ModalFoot({ summary, children }: { summary?: ReactNode; children: ReactNode }) {
  return (
    <div className="modal-foot">
      {summary && <Text size="sm" fw={600}>{summary}</Text>}
      <Group gap="xs" ml="auto">{children}</Group>
    </div>
  )
}
