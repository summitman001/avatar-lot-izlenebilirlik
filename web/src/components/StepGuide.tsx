// Adım adım anlatım: üstte bir kez oynayan çizim, altında kısa açıklamalar. Asistanın karşılaması ve sayfa rehberleri kullanır.
import { Button, Text } from '@mantine/core'
import { type TablerIcon } from '@tabler/icons-react'
import { useId, useState, type ReactNode } from 'react'

export interface Step {
  title: string
  art: ReactNode
  lines: ({ icon: TablerIcon; text: string } | [term: string, text: string])[]
}

export default function StepGuide({ steps, onDone }: { steps: Step[]; onDone: () => void }) {
  const [step, setStep] = useState(0)
  const textId = useId()
  const { title, lines, art } = steps[step]
  const last = step === steps.length - 1
  return (
    // key: ekran değişince çizim baştan oynar, odak yeni düğmeye geçer ve ekran okuyucu metni okur.
    <div key={step} className="step-guide">
      {art}
      <div id={textId}>
        <Text component="h3" size="lg" fw={700}>{title}</Text>
        <ul>
          {lines.map((line) => ('icon' in line
            ? <li key={line.text}><line.icon size={20} stroke={1.6} aria-hidden />{line.text}</li>
            : <li key={line[0]}><span><b>{line[0]}:</b> {line[1]}</span></li>))}
        </ul>
      </div>
      <footer>
        <span className="intro-dots" role="img" aria-label={`Adım ${step + 1} / ${steps.length}`}>
          {steps.map((_, i) => <i key={i} data-active={i === step || undefined} />)}
        </span>
        {step > 0 && <Button onClick={() => setStep(step - 1)}>Geri</Button>}
        <Button variant="filled" autoFocus data-autofocus aria-describedby={textId} onClick={() => (last ? onDone() : setStep(step + 1))}>
          {last ? 'Anladım' : 'Devam'}
        </Button>
      </footer>
    </div>
  )
}
