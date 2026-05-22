'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/typography';
import { useProfile } from '@/lib/profile';
import { cn } from '@crazycase/ui/lib/cn';

interface ChatMessage {
  id: string;
  playerId: string;
  username: string;
  body: string;
  sentAt: number;
}

const STORAGE_OPEN = 'crazycase.chat.open.v1';
const POLL_INTERVAL_MS = 1800;

export function ChatToggleButton({ onClick, unread }: { onClick: () => void; unread: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative flex h-10 w-10 items-center justify-center rounded-[--radius-md] text-[color:var(--color-label-secondary)] transition hover:bg-[color:var(--color-surface-tertiary)] hover:text-[color:var(--color-label-primary)]"
      aria-label="Sohbet"
      title="Sohbet"
    >
      <MessageCircle className="h-5 w-5" aria-hidden />
      {unread > 0 && (
        <span
          className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[color:var(--color-system-red)] px-1 text-[10px] font-semibold text-white"
          aria-label={`${unread} okunmamış`}
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </button>
  );
}

export function ChatSidebar() {
  const initialise = useProfile((s) => s.initialise);
  const playerId = useProfile((s) => s.playerId);
  const username = useProfile((s) => s.username);

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const lastSeen = useRef(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    initialise();
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem(STORAGE_OPEN);
      if (stored === '1') setOpen(true);
    }
  }, [initialise]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STORAGE_OPEN, open ? '1' : '0');
    if (open) {
      setUnread(0);
      if (messages.length > 0) lastSeen.current = messages[messages.length - 1]!.sentAt;
    }
  }, [open, messages]);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const response = await fetch('/api/chat?limit=80');
        if (!response.ok) return;
        const data = (await response.json()) as { messages: ChatMessage[] };
        if (cancelled) return;
        setMessages(data.messages);
        const newest = data.messages.length > 0 ? data.messages[data.messages.length - 1]!.sentAt : 0;
        if (!open) {
          // Count messages since last seen
          const newCount = data.messages.filter((m) => m.sentAt > lastSeen.current).length;
          setUnread(newCount);
        } else {
          lastSeen.current = newest;
        }
      } catch {
        // ignore
      }
    };
    void tick();
    const id = setInterval(tick, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [open]);

  useEffect(() => {
    if (open && scrollRef.current !== null) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight });
    }
  }, [messages, open]);

  const send = useCallback(async () => {
    if (busy) return;
    const body = draft.trim();
    if (body.length === 0) return;
    setError(null);
    setBusy(true);
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ playerId, username, body }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? 'Gönderilemedi.');
      } else {
        setDraft('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gönderilemedi.');
    } finally {
      setBusy(false);
    }
  }, [busy, draft, playerId, username]);

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-[color:var(--color-accent)] text-white shadow-[var(--shadow-lg)] transition hover:scale-105"
          aria-label="Sohbeti aç"
        >
          <MessageCircle className="h-5 w-5" aria-hidden />
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[color:var(--color-system-red)] px-1 text-[11px] font-semibold">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </button>
      )}

      <aside
        className={cn(
          'fixed bottom-0 right-0 top-16 z-40 flex w-full max-w-[360px] flex-col border-l border-[color:var(--color-separator)] bg-[color:var(--color-surface-elevated)] backdrop-blur-xl backdrop-saturate-150 transition-transform duration-300',
          open ? 'translate-x-0' : 'translate-x-full',
        )}
        aria-hidden={!open}
      >
        <header className="flex items-center justify-between border-b border-[color:var(--color-separator)] px-4 py-3">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-[color:var(--color-accent)]" aria-hidden />
            <Text variant="callout" as="span" className="font-semibold">
              Sohbet
            </Text>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-[--radius-sm] p-1 text-[color:var(--color-label-tertiary)] transition hover:bg-[color:var(--color-surface-tertiary)] hover:text-[color:var(--color-label-primary)]"
            aria-label="Sohbeti kapat"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>

        <div ref={scrollRef} className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {messages.length === 0 ? (
            <div className="flex h-full items-center justify-center px-6 text-center">
              <Text variant="footnote">İlk mesajı sen yaz — sohbet henüz boş.</Text>
            </div>
          ) : (
            messages.map((msg) => (
              <Message key={msg.id} message={msg} isMe={msg.playerId === playerId} />
            ))
          )}
        </div>

        <footer className="border-t border-[color:var(--color-separator)] p-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={username !== '' ? `${username} olarak yaz…` : 'Mesaj yaz…'}
              maxLength={400}
              className="min-w-0 flex-1 rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] px-3 py-2 text-[13px] outline-none focus:border-[color:var(--color-accent)]"
            />
            <Button
              type="submit"
              size="sm"
              loading={busy}
              disabled={draft.trim().length === 0}
              aria-label="Gönder"
            >
              <Send className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </form>
          {error !== null && (
            <Text variant="caption" className="mt-1 text-[color:var(--color-system-red)]">
              {error}
            </Text>
          )}
        </footer>
      </aside>
    </>
  );
}

function Message({ message, isMe }: { message: ChatMessage; isMe: boolean }) {
  return (
    <div className={cn('flex items-start gap-2 rounded-[--radius-sm] px-2 py-1.5', isMe && 'bg-[color:var(--color-accent)]/5')}>
      <Avatar seed={message.playerId} name={message.username} size={24} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span
            className={cn(
              'truncate text-[12px] font-semibold',
              isMe ? 'text-[color:var(--color-accent)]' : 'text-[color:var(--color-label-primary)]',
            )}
          >
            {message.username}
          </span>
          <span className="shrink-0 text-[10px] tabular-nums text-[color:var(--color-label-tertiary)]">
            {timeShort(message.sentAt)}
          </span>
        </div>
        <Text variant="footnote" className="break-words leading-snug text-[color:var(--color-label-primary)]">
          {message.body}
        </Text>
      </div>
    </div>
  );
}

function timeShort(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}
