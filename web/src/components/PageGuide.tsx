// Sayfa başlığının solundaki "i" düğmesi: açık sayfanın adım adım rehberi (guides.tsx). Rehberi olmayan sayfada görünmez.
import { ActionIcon, Modal, Tooltip } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { IconInfoCircle } from '@tabler/icons-react'
import { matchPath, useLocation } from 'react-router-dom'
import { GUIDES } from './guides'
import StepGuide from './StepGuide'

const LABEL = 'Bu sayfa nasıl kullanılır?'

export default function PageGuide() {
  const { pathname } = useLocation()
  const [opened, { open, close }] = useDisclosure()
  const guide = GUIDES.find((g) => matchPath(g.path, pathname))
  if (!guide) return null
  return (
    <>
      <Tooltip label={LABEL}>
        <ActionIcon className="no-print" color="gray" size={32} radius="xl" aria-label={LABEL} aria-haspopup="dialog" onClick={open}>
          <IconInfoCircle size={24} stroke={1.7} />
        </ActionIcon>
      </Tooltip>
      <Modal opened={opened} onClose={close} title={guide.name} size={460} centered>
        <StepGuide steps={guide.steps} onDone={close} />
      </Modal>
    </>
  )
}
