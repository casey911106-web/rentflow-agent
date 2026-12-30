import { createHash } from 'crypto';

/**
 * Leads del WhatsApp por Telegram: reglas puras (sin base ni red).
 *
 * Desde 2026-12-30 la línea es de Cauceo: la IA no contesta y cada mensaje que entra le
 * llega a Carlos por el bot (`TELEGRAM_BOT_TOKEN`). El envío vive en lead-telegram.scheduler.ts.
 */

/** Interruptor general de la IA en WhatsApp. Solo `false` la apaga; sin la variable sigue como siempre. */
export function aiRepliesEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.WHATSAPP_AI_REPLIES_ENABLED?.trim().toLowerCase() !== 'false';
}

/**
 * Código del enlace de conexión (`t.me/<bot>?start=<código>`). Sale del token: nadie que lea el
 * repo puede calcularlo, y rotar el token lo cambia.
 */
export function linkCode(botToken: string): string {
  return createHash('sha256').update(`lead-telegram-link:${botToken}`).digest('hex').slice(0, 32);
}

export interface TelegramUpdate {
  update_id: number;
  message?: { text?: string; chat?: { id: number; type?: string } };
}

/** Chat privado que mandó `/start <código>` correcto; `null` si no hay ninguno. */
export function chatFromUpdates(updates: readonly TelegramUpdate[], code: string): number | null {
  for (const u of [...updates].reverse()) {
    const { text, chat } = u.message ?? {};
    if (chat?.type === 'private' && text?.trim() === `/start ${code}`) return chat.id;
  }
  return null;
}

export interface LeadMessageRow {
  id: string;
  conversationId: string;
  type: string;
  body: string | null;
  createdAt: Date;
  phoneE164: string;
  name: string | null;
}

/** Varias líneas seguidas de la misma persona salen en un solo aviso, en orden. */
export function groupByConversation(rows: readonly LeadMessageRow[]): LeadMessageRow[][] {
  const out = new Map<string, LeadMessageRow[]>();
  for (const r of rows) out.set(r.conversationId, [...(out.get(r.conversationId) ?? []), r]);
  return [...out.values()].map((g) => g.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()));
}

const KIND: Record<string, string> = { image: '[foto]', video: '[vídeo]', document: '[documento]' };
const MAX_TEXT = 3000;

const line = (m: LeadMessageRow) => [KIND[m.type], m.body?.trim()].filter(Boolean).join(' ') || '(mensaje sin texto: audio, sticker u otro)';

/** Aviso en texto plano (sin HTML: lo que escribe la persona va tal cual). */
export function leadNotice(group: readonly LeadMessageRow[]): string {
  const last = group[group.length - 1]!;
  const when = last.createdAt.toLocaleString('es-ES', {
    timeZone: 'Asia/Dubai', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  const text = group.map(line).join('\n');
  return [
    '📩 Lead en el WhatsApp de Cauceo',
    `${last.name?.trim() ? `${last.name.trim()} · ` : ''}${last.phoneE164}`,
    '',
    text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text,
    '',
    `Contestar: https://wa.me/${last.phoneE164.replace(/\D/g, '')}`,
    `${when} (Dubái)`,
  ].join('\n');
}
