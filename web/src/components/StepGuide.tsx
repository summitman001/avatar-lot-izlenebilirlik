// Adım adım anlatım: üstte bir kez oynayan çizim, altında kısa açıklamalar. Asistanın karşılaması ve sayfa rehberleri kullanır.
import { ActionIcon, Button, Text, Tooltip } from '@mantine/core'
import { IconPlayerPause, IconPlayerPlay, IconRotateClockwise, type TablerIcon } from '@tabler/icons-react'
import { useId, useState, type ReactNode } from 'react'
import { useI18n } from '../lib/i18n'

export interface Step {
  title: string
  art: ReactNode
  lines: ({ icon: TablerIcon; text: string } | [term: string, text: string])[]
}

export default function StepGuide({ steps, onDone }: { steps: Step[]; onDone: () => void }) {
  const { t } = useI18n()
  const [step, setStep] = useState(0)
  const [replay, setReplay] = useState(0)
  const [paused, setPaused] = useState(false)
  const textId = useId()
  const { title, lines, art } = steps[step]
  const last = step === steps.length - 1
  const goTo = (next: number) => {
    setStep(next)
    setReplay(0)
    setPaused(false)
  }
  return (
    // key: ekran değişince çizim baştan oynar, odak yeni düğmeye geçer ve ekran okuyucu metni okur.
    <div key={step} className="step-guide">
      <div key={replay} className="step-guide-art" data-paused={paused || undefined}>{art}</div>
      <div id={textId}>
        <Text component="h3" size="lg" fw={700}>{t(title)}</Text>
        <ul>
          {lines.map((line) => ('icon' in line
            ? <li key={line.text}><line.icon size={20} stroke={1.6} aria-hidden />{t(line.text)}</li>
            : <li key={line[0]}><span><b>{t(line[0])}:</b> {t(line[1])}</span></li>))}
        </ul>
      </div>
      <footer>
        <span className="intro-dots" role="img" aria-label={t('Adım {n} / {total}', { n: step + 1, total: steps.length })}>
          {steps.map((_, i) => <i key={i} data-active={i === step || undefined} />)}
        </span>
        <Tooltip label={t(paused ? 'Oynat' : 'Duraklat')}>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="md"
            radius="xl"
            aria-label={t(paused ? 'Canlandırmayı oynat' : 'Canlandırmayı duraklat')}
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? <IconPlayerPlay size={18} stroke={1.8} /> : <IconPlayerPause size={18} stroke={1.8} />}
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t('Tekrar oynat')}>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="md"
            radius="xl"
            aria-label={t('Canlandırmayı tekrar oynat')}
            onClick={() => { setPaused(false); setReplay((n) => n + 1) }}
          >
            <IconRotateClockwise size={18} stroke={1.8} />
          </ActionIcon>
        </Tooltip>
        {step > 0 && <Button onClick={() => goTo(step - 1)}>{t('Geri')}</Button>}
        <Button variant="filled" autoFocus data-autofocus aria-describedby={textId} onClick={() => (last ? onDone() : goTo(step + 1))}>
          {t(last ? 'Anladım' : 'Devam')}
        </Button>
      </footer>
    </div>
  )
}
