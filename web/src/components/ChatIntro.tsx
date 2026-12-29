// Asistan ilk açıldığında gelen iki ekranlık bilgilendirme. Çizimler CSS ile bir kez oynar ve son halinde durur (app.css "intro-").
import {
  IconAlertTriangle, IconChecklist, IconFileInvoice, IconHistory, IconMessageCircle, IconPackage, IconPhone, IconSearch, IconShieldLock, IconUserOff, IconUsers,
} from '@tabler/icons-react'
import StepGuide, { type Step } from './StepGuide'
import { useI18n } from '../lib/i18n'

const STEPS: Step[] = [
  {
    title: 'Kişisel verilerinizi okumaz',
    lines: [
      { icon: IconUserOff, text: 'Sohbette müşteri ve tedarikçi bilgilerini göremez, siz de yazmayın. Fatura Okuma’ya yüklediğiniz belge ise okunması için dış servise gider.' },
      { icon: IconPackage, text: 'Sorunuza göre stok, lot, maliyet ve kâr kayıtlarına bakar. Bunlar ve yazdıklarınız dış bir servise gider.' },
    ],
    art: (
      <div className="intro-art intro-guard" aria-hidden>
        <div className="intro-records">
          {[IconUsers, IconPhone, IconFileInvoice].map((Icon, i) => <span key={i}><Icon size={16} /><i /></span>)}
        </div>
        <span className="intro-shield"><IconShieldLock size={28} stroke={1.6} /></span>
        <span className="intro-flow"><i /><i /><i /><i /><i /></span>
        <span className="intro-bot"><IconMessageCircle size={26} stroke={1.8} /></span>
      </div>
    ),
  },
  {
    title: 'Sorun ya da isteyin',
    lines: [
      { icon: IconSearch, text: 'Stoğu, bir lotun geçmişini, günün işlerini veya bir işin nasıl yapıldığını sorun.' },
      { icon: IconChecklist, text: 'Fire, bloke ve karantina kaydını hazırlar. Siz Onayla’ya basmadan hiçbir şey kaydedilmez.' },
      { icon: IconAlertTriangle, text: 'Yanılabilir. Önemli işlerde paneldeki bilgiye güvenin.' },
      { icon: IconHistory, text: 'Konuşmalar bu tarayıcıda saklanır. Üstteki saat simgesinden devam edebilirsiniz.' },
    ],
    art: (
      <div className="intro-art intro-demo" aria-hidden>
        <p className="chat-msg" data-role="user">2 kg fire gir, bozulmuş</p>
        <p className="chat-msg chat-typing" data-role="assistant"><i /><i /><i /></p>
        <p className="chat-msg" data-role="assistant"><span>Fire kaydı</span><span>KZ-014, 2 kg, bozulma</span><span>Onayla</span></p>
      </div>
    ),
  },
]

export default function ChatIntro({ onDone }: { onDone: () => void }) {
  const { t } = useI18n()
  const localizedSteps: Step[] = [
    {
      ...STEPS[0],
      art: STEPS[0].art,
    },
    {
      ...STEPS[1],
      art: (
        <div className="intro-art intro-demo" aria-hidden>
          <p className="chat-msg" data-role="user">{t('2 kg fire gir, bozulmuş')}</p>
          <p className="chat-msg chat-typing" data-role="assistant"><i /><i /><i /></p>
          <p className="chat-msg" data-role="assistant"><span>{t('Fire kaydı')}</span><span>{t('KZ-014, 2 kg, bozulma')}</span><span>{t('Onayla')}</span></p>
        </div>
      ),
    },
  ]
  return <StepGuide steps={localizedSteps} onDone={onDone} />
}
