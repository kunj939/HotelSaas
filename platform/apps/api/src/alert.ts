// WhatsApp messages sent by TableBloom's own number through Meta's Cloud API: demo alerts and guests' bills.
import { type DemoRequest, formatPaise } from '@tablebloom/shared';
import type { Config } from './config';

/** WhatsApp template values must be a single line. */
const line = (v: string | number) => String(v).replace(/\s+/g, ' ').trim();

/** Sends one approved template. The templates are described in docs/DEPLOYMENT.md. Errors carry Meta's codes only, never the message or the token. */
async function sendTemplate(cfg: Config, name: string, to: string, values: (string | number)[]): Promise<void> {
  const res = await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(cfg.WHATSAPP_PHONE_ID)}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${cfg.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'template',
      template: { name, language: { code: cfg.WHATSAPP_TEMPLATE_LANGUAGE }, components: [{ type: 'body', parameters: values.map((v) => ({ type: 'text', text: line(v) })) }] },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null) as { error?: { code?: number } } | null;
    throw new Error(`WhatsApp refused the message: HTTP ${res.status}, code ${body?.error?.code ?? 'unknown'}`);
  }
}

/** Tells the team about a demo request. Returns false when alerts are not set up. */
export async function alertDemo(cfg: Config, lead: DemoRequest): Promise<boolean> {
  if (!cfg.WHATSAPP_TOKEN || !cfg.WHATSAPP_PHONE_ID || !cfg.DEMO_ALERT_TO) return false;
  await sendTemplate(cfg, cfg.WHATSAPP_TEMPLATE, cfg.DEMO_ALERT_TO, [lead.restaurantName, lead.ownerName, lead.mobile, lead.city, lead.restaurantType, lead.outlets, lead.preferredTime]);
  return true;
}

export const canSendBills = (cfg: Config) => !!(cfg.WHATSAPP_TOKEN && cfg.WHATSAPP_PHONE_ID && cfg.WHATSAPP_BILL_TEMPLATE);
export interface SentBill { restaurant: string; number: string; total: number; gst: number; lines: { name: string; variant: string; quantity: number; unitPaise: number }[] }

/** Meta limits a whole message to 1,024 characters, so a very long bill names its first dishes and counts the rest. */
export function billValues(b: SentBill): string[] {
  let dishes = '';
  for (const [i, l] of b.lines.entries()) {
    const next = `${i ? ', ' : ''}${l.quantity} x ${l.name}${l.variant ? ` (${l.variant})` : ''} ${formatPaise(l.quantity * l.unitPaise)}`;
    if (dishes.length + next.length > 600) { dishes += ` and ${b.lines.length - i} more`; break; }
    dishes += next;
  }
  return [b.restaurant, b.number, dishes, formatPaise(b.total) + (b.gst ? ` including GST ${formatPaise(b.gst)}` : '')];
}
export const sendBill = (cfg: Config, mobile: string, b: SentBill) => sendTemplate(cfg, cfg.WHATSAPP_BILL_TEMPLATE, `91${mobile}`, billValues(b));
