import { aiRepliesEnabled, chatFromUpdates, groupByConversation, leadNotice, linkCode, type LeadMessageRow } from './lead-telegram.core';

const row = (o: Partial<LeadMessageRow>): LeadMessageRow => ({
  id: '1', conversationId: 'c1', type: 'text', body: 'Hola', createdAt: new Date('2026-12-30T10:00:00Z'),
  phoneE164: '+971500000001', name: null, ...o,
});

describe('aiRepliesEnabled', () => {
  it('solo «false» apaga la IA', () => {
    expect(aiRepliesEnabled({} as NodeJS.ProcessEnv)).toBe(true);
    expect(aiRepliesEnabled({ WHATSAPP_AI_REPLIES_ENABLED: 'true' } as never)).toBe(true);
    expect(aiRepliesEnabled({ WHATSAPP_AI_REPLIES_ENABLED: ' False ' } as never)).toBe(false);
  });
});

describe('chatFromUpdates', () => {
  const code = linkCode('token-de-prueba');
  const start = (text: string, type = 'private', id = 7) => ({ update_id: 1, message: { text, chat: { id, type } } });
  it('conecta solo el chat privado con el código correcto', () => {
    expect(chatFromUpdates([start(`/start ${code}`)], code)).toBe(7);
    expect(chatFromUpdates([start('/start'), start('/start otro'), start(`/start ${code}`, 'group')], code)).toBeNull();
    expect(linkCode('otro-token')).not.toBe(code);
  });
});

describe('leadNotice', () => {
  it('junta las líneas de una persona, en orden, y separa a las demás', () => {
    const groups = groupByConversation([
      row({ id: '2', body: 'Dubai Marina', createdAt: new Date('2026-12-30T10:01:00Z') }),
      row({ id: '1' }),
      row({ id: '3', conversationId: 'c2' }),
    ]);
    expect(groups.map((g) => g.map((m) => m.id))).toEqual([['1', '2'], ['3']]);
    const text = leadNotice(groups[0]!);
    expect(text).toContain('Hola\nDubai Marina');
    expect(text).toContain('https://wa.me/971500000001');
    expect(text).toContain('14:01 (Dubái)');
  });
  it('dice qué llegó cuando no hay texto', () => {
    expect(leadNotice([row({ type: 'image', body: null, name: 'Ana' })])).toContain('Ana · +971500000001\n\n[foto]');
    expect(leadNotice([row({ body: '' })])).toContain('mensaje sin texto');
  });
});
