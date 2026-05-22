import 'server-only';

/**
 * Global chat — module-level ring buffer. UI polls /api/chat for new messages.
 *
 * Production path: persistent storage + WebSocket push via a Durable Object.
 * Same shape, just swap the backing store.
 */

export interface ChatMessage {
  id: string;
  playerId: string;
  username: string;
  body: string;
  sentAt: number;
}

const RING_SIZE = 120;
const MAX_BODY_LENGTH = 400;
const RATE_LIMIT_MS = 1000;

const globalForChat = globalThis as unknown as {
  __chat?: { messages: ChatMessage[]; lastSentByPlayer: Map<string, number> };
};

function store() {
  if (globalForChat.__chat === undefined) {
    globalForChat.__chat = { messages: [], lastSentByPlayer: new Map() };
  }
  return globalForChat.__chat;
}

function nextId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface SendChatInput {
  playerId: string;
  username: string;
  body: string;
}

export function sendChat(input: SendChatInput): ChatMessage {
  const s = store();
  const now = Date.now();
  const last = s.lastSentByPlayer.get(input.playerId) ?? 0;
  if (now - last < RATE_LIMIT_MS) {
    throw new Error('Mesajları çok hızlı gönderiyorsun.');
  }
  const body = input.body.trim().slice(0, MAX_BODY_LENGTH);
  if (body.length === 0) {
    throw new Error('Mesaj boş olamaz.');
  }
  if (input.username.length < 2 || input.username.length > 24) {
    throw new Error('Geçersiz kullanıcı adı.');
  }
  const msg: ChatMessage = {
    id: nextId(),
    playerId: input.playerId,
    username: input.username,
    body,
    sentAt: now,
  };
  s.messages.unshift(msg);
  if (s.messages.length > RING_SIZE) s.messages.length = RING_SIZE;
  s.lastSentByPlayer.set(input.playerId, now);
  return msg;
}

export interface RecentChatOptions {
  limit?: number;
  since?: number;
}

export function recentMessages(opts: RecentChatOptions = {}): ChatMessage[] {
  const limit = opts.limit ?? 80;
  const since = opts.since ?? 0;
  const out: ChatMessage[] = [];
  for (const msg of store().messages) {
    if (msg.sentAt <= since) break;
    out.push(msg);
    if (out.length >= limit) break;
  }
  return out.reverse(); // chronological order for the UI
}
