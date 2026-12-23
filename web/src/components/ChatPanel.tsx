// Sağ alttaki asistan düğmesi ve penceresi (docs/chatbot.md). Sohbet yalnızca bu sekmede durur: sayfa değişince korunur, yenilenince silinir.
import { ActionIcon, Text, Textarea, Tooltip, UnstyledButton } from '@mantine/core'
import { IconArrowUp, IconMessageCircle, IconPlus, IconX } from '@tabler/icons-react'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { apiPost, type ApiError, type ChatMessage } from '../lib/api'

export default function ChatPanel() {
  const [open, setOpen] = useState<boolean>() // false: açılıp kapatıldı, odak düğmeye döner
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const log = useRef<HTMLDivElement>(null)
  // messages yalnızca yanıtlanmış mesajları tutar; hata olursa yazılan metin kutuya geri döner.
  const send = useMutation<{ reply: string }, ApiError, ChatMessage[]>({
    mutationFn: (sent) => apiPost('/chat', { messages: sent }),
    onSuccess: ({ reply }, sent) => setMessages([...sent, { role: 'assistant', content: reply }]),
    onError: (_, sent) => setDraft((d) => d || sent[sent.length - 1].content),
  })
  const shown = send.isPending ? send.variables : messages

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [open, shown.length, send.isPending, send.error])

  if (!open) {
    return (
      <Tooltip label="Asistan" position="left">
        <UnstyledButton className="chat-btn no-print" aria-label="Asistan" aria-haspopup="dialog" autoFocus={open === false} onClick={() => setOpen(true)}>
          <IconMessageCircle size={26} stroke={1.8} />
        </UnstyledButton>
      </Tooltip>
    )
  }

  const submit = () => {
    const content = draft.trim()
    if (!content || send.isPending) return
    setDraft('')
    send.mutate([...messages, { role: 'user', content }])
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
        <Text id="chat-title" component="h2" fw={700}>Asistan</Text>
        {messages.length > 0 && (
          <Tooltip label="Yeni sohbet">
            <ActionIcon color="gray" ml="auto" aria-label="Yeni sohbet" disabled={send.isPending} onClick={() => { setMessages([]); send.reset() }}>
              <IconPlus size={18} />
            </ActionIcon>
          </Tooltip>
        )}
        <ActionIcon color="gray" ml={messages.length ? 0 : 'auto'} aria-label="Asistanı kapat" onClick={() => setOpen(false)}>
          <IconX size={18} />
        </ActionIcon>
      </header>

      <div ref={log} className="chat-log" role="log" aria-label="Sohbet" tabIndex={0}>
        {shown.length === 0 && !send.error && <p className="chat-empty">Nasıl yardımcı olabilirim?</p>}
        {shown.map((m, i) => (
          // Kimlik dosyası düz yazı ister; yine de kalın işareti koyan modellerin ** işaretleri gösterilmez.
          <p key={i} className="chat-msg" data-role={m.role}>{m.role === 'user' ? m.content : m.content.replace(/\*\*/g, '')}</p>
        ))}
        {send.isPending && <p className="chat-msg chat-typing" data-role="assistant" aria-label="Yanıt yazılıyor"><i /><i /><i /></p>}
        {send.error && (
          <p className="chat-error" role="alert">
            {send.error.message}{send.error.status === 409 && <>. <Link to="/ayarlar">Ayarlar</Link></>}
          </p>
        )}
      </div>

      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Textarea
          flex={1} autoFocus autosize minRows={1} maxRows={5} maxLength={4000} radius="lg" size="md"
          aria-label="Mesaj" placeholder="Mesaj yazın" enterKeyHint="send"
          value={draft} onChange={(e) => setDraft(e.currentTarget.value)} onKeyDown={onKeyDown}
        />
        <ActionIcon type="submit" variant="filled" size={42} aria-label="Gönder" loading={send.isPending} disabled={!draft.trim()}>
          <IconArrowUp size={20} />
        </ActionIcon>
      </form>
    </dialog>
  )
}
