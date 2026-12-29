// Sağ alttaki asistan düğmesi ve penceresi (docs/chatbot.md). Konuşmalar yalnızca bu tarayıcıda saklanır; sunucuda kayıt yoktur.
import { ActionIcon, Button, Text, Textarea, Tooltip, UnstyledButton } from '@mantine/core'
import { useLocalStorage } from '@mantine/hooks'
import { IconArrowUp, IconHistory, IconMessageCircle, IconPlus, IconTrash, IconX } from '@tabler/icons-react'
import { useMutation } from '@tanstack/react-query'
import { Fragment, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { apiPost, type ApiError, type ChatAction as Action, type ChatAnswer, type ChatLink, type ChatMessage } from '../lib/api'
import { useI18n } from '../lib/i18n'
import { uuidv7 } from '../lib/uuid7'
import ChatAction, { actionNote, type ActionState } from './ChatAction'
import ChatIntro from './ChatIntro'

interface Entry extends ChatMessage { links?: ChatLink[]; action?: Action; state?: ActionState }
interface Chat { id: string; at: number; messages: Entry[] }
const MAX_CHATS = 30 // tarayıcı deposu sınırlı; en eski konuşma düşer

// Sunucuya yalnızca rol ve metin gider; kartın sonucu, kartı izleyen soruya not olarak eklenir.
const forModel = (all: Entry[]): ChatMessage[] => all.map(({ role, content }, i) => {
  const { action, state } = all[i - 1] ?? {}
  return { role, content: action ? `${actionNote(action, state)}\n${content}` : content }
})

export default function ChatPanel() {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState<boolean>() // false: açılıp kapatıldı, odak düğmeye döner
  const [introSeen, setIntroSeen] = useLocalStorage({ key: 'lot-chat-intro-3', defaultValue: false, getInitialValueInEffect: false })
  const [chats, setChats] = useLocalStorage<Chat[]>({ key: 'lot-chats', defaultValue: [], getInitialValueInEffect: false }) // en yeni başta
  const [chatId, setChatId] = useState(uuidv7)
  const [history, setHistory] = useState(false)
  const [draft, setDraft] = useState('')
  const { pathname, search } = useLocation()
  const log = useRef<HTMLDivElement>(null)
  const historyButton = useRef<HTMLButtonElement>(null)
  const messages = chats.find((c) => c.id === chatId)?.messages ?? []
  // messages yalnızca yanıtlanmış mesajları tutar; hata olursa yazılan metin kutuya geri döner.
  const send = useMutation<ChatAnswer, ApiError, Entry>({
    meta: { quiet: true }, // sohbetin kendi "yazıyor" göstergesi var
    mutationFn: (question) => apiPost('/chat', { messages: forModel([...messages, question]), page: pathname + search }),
    onSuccess: ({ reply, links, action }, question) => setChats((all) => {
      // Yeni kart gelince bekleyen eski kart kapanır: düzeltilen işlem iki kez kaydedilmesin.
      const before = (all.find((c) => c.id === chatId)?.messages ?? [])
        .map((m) => (action && m.action && !m.state ? { ...m, state: 'cancelled' as const } : m))
      return [
        { id: chatId, at: Date.now(), messages: [...before, question, { role: 'assistant' as const, content: reply, links, action }] },
        ...all.filter((c) => c.id !== chatId),
      ].slice(0, MAX_CHATS)
    }),
    onError: (_, question) => setDraft((d) => d || question.content),
  })
  const shown = send.isPending ? [...messages, send.variables] : messages

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [open, history, chatId, shown.length, send.isPending, send.error])

  if (!open) {
    return (
      <Tooltip label={t('Asistan')} position="left">
        <UnstyledButton className="chat-btn no-print" aria-label={t('Asistan')} aria-haspopup="dialog" autoFocus={open === false} onClick={() => setOpen(true)}>
          <IconMessageCircle size={26} stroke={1.8} />
        </UnstyledButton>
      </Tooltip>
    )
  }

  const openChat = (id: string) => { setChatId(id); setHistory(false); send.reset() }
  const removeChat = (id: string) => {
    setChats((all) => all.filter((c) => c.id !== id))
    if (id === chatId) setChatId(uuidv7())
    historyButton.current?.focus() // silinen satırdaki odak boşa düşmesin
  }
  const setState = (action: Action, state: ActionState) => setChats((all) => all.map((c) => (
    { ...c, messages: c.messages.map((m) => (m.action?.id === action.id ? { ...m, state } : m)) })))
  // Dar ekranda pencere sayfayı örter; açılan sayfa görünsün.
  const onLink = () => { if (window.matchMedia('(max-width: 48em)').matches) setOpen(false) }
  const submit = () => {
    const content = draft.trim()
    if (!content || send.isPending) return
    setDraft('')
    send.mutate({ role: 'user', content })
  }
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey) return
    e.preventDefault()
    // Harf birleştiren klavyelerde (IME) Enter seçimi onaylar, göndermez; 229 eski Safari içindir.
    if (!e.nativeEvent.isComposing && e.keyCode !== 229) submit()
  }

  return (
    <dialog open className="chat-panel no-print" aria-labelledby="chat-title" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false) }}>
      <header className="chat-head">
        <Text id="chat-title" component="h2" fw={700} mr="auto">{t(history ? 'Geçmiş konuşmalar' : 'Asistan')}</Text>
        {introSeen && (history || messages.length > 0) && (
          <Tooltip label={t('Yeni sohbet')}>
            <ActionIcon color="gray" aria-label={t('Yeni sohbet')} disabled={send.isPending} onClick={() => openChat(uuidv7())}>
              <IconPlus size={18} />
            </ActionIcon>
          </Tooltip>
        )}
        {introSeen && (
          <Tooltip label={t('Geçmiş konuşmalar')}>
            <ActionIcon
              ref={historyButton} color="gray" variant={history ? 'light' : undefined} aria-label={t('Geçmiş konuşmalar')} aria-pressed={history}
              disabled={send.isPending} onClick={() => setHistory(!history)}
            >
              <IconHistory size={18} />
            </ActionIcon>
          </Tooltip>
        )}
        <ActionIcon color="gray" aria-label={t('Asistanı kapat')} onClick={() => setOpen(false)}>
          <IconX size={18} />
        </ActionIcon>
      </header>

      {!introSeen ? <ChatIntro onDone={() => setIntroSeen(true)} /> : history ? (
        <ul className="chat-list">
          {chats.length === 0 && <li className="chat-empty">{t('Henüz konuşma yok.')}</li>}
          {chats.map((c) => (
            <li key={c.id}>
              <UnstyledButton className="chat-list-item" aria-current={c.id === chatId || undefined} onClick={() => openChat(c.id)}>
                <span>{c.messages[0].content}</span>
                <time dateTime={new Date(c.at).toISOString()}>
                  {new Date(c.at).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </time>
              </UnstyledButton>
              <ActionIcon color="gray" aria-label={`${t('Konuşmayı sil')}: ${c.messages[0].content.slice(0, 60)}`} onClick={() => removeChat(c.id)}>
                <IconTrash size={16} />
              </ActionIcon>
            </li>
          ))}
        </ul>
      ) : (<>
      <div ref={log} className="chat-log" role="log" aria-label={t('Sohbet')} tabIndex={0}>
        {shown.length === 0 && !send.error && <p className="chat-empty">{t('Nasıl yardımcı olabilirim?')}</p>}
        {shown.map((m, i) => (
          // Kimlik dosyası düz yazı ister; yine de kalın işareti koyan modellerin ** işaretleri gösterilmez.
          <Fragment key={i}>
            <p className="chat-msg" data-role={m.role}>{m.role === 'user' ? m.content : m.content.replace(/\*\*/g, '')}</p>
            {m.action && <ChatAction key={m.action.id} action={m.action} state={m.state} onState={(s) => setState(m.action!, s)} />}
            {m.links && (
              <div className="chat-links">
                {m.links.map((l) => <Button key={l.path} component={Link} to={l.path} variant="light" size="compact-sm" onClick={onLink}>{l.label}</Button>)}
              </div>
            )}
          </Fragment>
        ))}
        {send.isPending && <p className="chat-msg chat-typing" data-role="assistant" aria-label={t('Yanıt yazılıyor')}><i /><i /><i /></p>}
        {send.error && (
          <p className="chat-error" role="alert">
            {send.error.message}{send.error.status === 409 && <>. <Link to="/ayarlar">{t('Ayarlar')}</Link></>}
          </p>
        )}
      </div>

      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Textarea
          flex={1} autoFocus autosize minRows={1} maxRows={5} maxLength={4000} radius="lg" size="md"
          aria-label={t('Mesaj')} placeholder={t('Mesaj yazın')} enterKeyHint="send"
          value={draft} onChange={(e) => setDraft(e.currentTarget.value)} onKeyDown={onKeyDown}
        />
        <ActionIcon type="submit" variant="filled" size={42} aria-label={t('Gönder')} loading={send.isPending} disabled={!draft.trim()}>
          <IconArrowUp size={20} />
        </ActionIcon>
      </form>
      </>)}
    </dialog>
  )
}
