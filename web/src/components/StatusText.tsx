// Durum yazısı (Lotlar ekranı dili): normal durumlar zeminsiz, renkli kalın yazıdır; dolu kırmızı rozet
// yalnızca kritik ihlallerde (bloke, geri çağrıldı, tutar uyuşmazlığı, bloke lot satışı, eksi stok, kritik uyarı).
// Renk adları theme.ts paletinden: brand = normal yazı rengi, gray = soluk, green/gold/red kendi yazı tonunda.
import { Badge, Text } from '@mantine/core'
import { forwardRef, type ReactNode } from 'react'
import { tNode, useI18n } from '../lib/i18n'

// forwardRef: Tooltip içinde kullanılabilsin.
export const StatusText = forwardRef<HTMLDivElement, {
  color?: string
  critical?: boolean
  size?: 'xs' | 'sm'
  children: ReactNode
}>(function StatusText({ color = 'gray', critical, size, children }, ref) {
  useI18n()
  const content = tNode(children)
  if (critical) return <Badge ref={ref} color="red" variant="filled" size={size}>{content}</Badge>
  const c = color === 'gray' ? 'dimmed' : color === 'brand' ? undefined : color
  return <Text ref={ref} span size={size ? 'xs' : 'sm'} fw={600} c={c} style={{ whiteSpace: 'nowrap' }}>{content}</Text>
})
