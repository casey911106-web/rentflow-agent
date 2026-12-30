import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { TelegramAdapter } from '../content/telegram.adapter';
import { chatFromUpdates, groupByConversation, leadNotice, linkCode } from './lead-telegram.core';

const SETTING_KEY = 'leads.telegram';
/** Un aviso que falla se reintenta cada minuto mientras el mensaje tenga menos de esto. */
const RETRY_HOURS = 72;

/**
 * Manda a Carlos por Telegram cada mensaje de un lead (reglas en lead-telegram.core.ts).
 *
 * Se lee de la base y no del webhook: si Telegram falla, la API se reinicia o el chat aún no está
 * conectado, el mensaje sigue pendiente. La marca de enviado es `WhatsAppMessage.metadata.leadTelegramAt`.
 * El chat no va en el repo (es público): se guarda en AppSetting al abrir el enlace de conexión.
 */
@Injectable()
export class LeadTelegramScheduler {
  private readonly logger = new Logger(LeadTelegramScheduler.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly telegram: TelegramAdapter,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: 'lead-telegram-sweep' })
  async sweep(): Promise<void> {
    if (this.running || !this.telegram.isConfigured()) return;
    this.running = true;
    try {
      const chatId = (await this.savedChat()) ?? (await this.tryLink());
      if (chatId !== null) await this.sendPending(chatId);
    } catch (err) {
      this.logger.error(`Lead Telegram sweep failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private async savedChat(): Promise<number | null> {
    const row = await this.prisma.appSetting.findFirst({ where: { key: SETTING_KEY } });
    return (row?.value as { chatId?: number } | undefined)?.chatId ?? null;
  }

  private async tryLink(): Promise<number | null> {
    const chatId = chatFromUpdates(await this.telegram.getUpdates(), linkCode(process.env.TELEGRAM_BOT_TOKEN ?? ''));
    if (chatId === null) return null;
    const company = await this.prisma.company.findFirst({ where: { deletedAt: null }, select: { id: true } });
    if (!company) return null;
    await this.prisma.appSetting.upsert({
      where: { companyId_key: { companyId: company.id, key: SETTING_KEY } },
      create: { companyId: company.id, key: SETTING_KEY, value: { chatId } },
      update: { value: { chatId } },
    });
    this.logger.log('Lead Telegram chat linked');
    await this.telegram.sendMessage({ chatId, text: '✅ Conectado. Aquí te llegará cada persona que escriba al WhatsApp de Cauceo.' });
    return chatId;
  }

  private async sendPending(chatId: number): Promise<void> {
    const rows = await this.prisma.whatsAppMessage.findMany({
      where: {
        direction: 'inbound',
        createdAt: { gte: new Date(Date.now() - RETRY_HOURS * 60 * 60 * 1000) },
        // Socios, dueños y el operador no crean lead: sus mensajes no son leads.
        conversation: { lead: { isNot: null } },
      },
      orderBy: { createdAt: 'asc' },
      include: { conversation: { include: { lead: { select: { fullName: true } } } } },
    });
    const pending = rows
      .filter((r) => !(r.metadata as { leadTelegramAt?: string } | null)?.leadTelegramAt)
      .map((r) => ({
        id: r.id,
        conversationId: r.conversationId,
        type: r.type,
        body: r.body,
        createdAt: r.createdAt,
        phoneE164: r.conversation.leadPhoneE164,
        name: r.conversation.lead?.fullName ?? null,
      }));
    for (const group of groupByConversation(pending)) {
      try {
        await this.telegram.sendMessage({ chatId, text: leadNotice(group), disableWebPagePreview: true });
      } catch (err) {
        this.logger.error(`Lead Telegram notice failed (will retry): ${(err as Error).message}`);
        continue;
      }
      await this.prisma.whatsAppMessage.updateMany({
        where: { id: { in: group.map((m) => m.id) } },
        data: { metadata: { leadTelegramAt: new Date().toISOString() } },
      });
    }
  }
}
