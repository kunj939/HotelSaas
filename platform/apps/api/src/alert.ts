import type { DemoRequest } from '@tablebloom/shared';
import type { Config } from './config';

/** WhatsApp template values must be a single line. */
const line = (v: string | number) => String(v).replace(/\s+/g, ' ').trim();

/**
 * Tells the team about a demo request on WhatsApp, through Meta's Cloud API. Returns false when it is not set up.
 * The template's seven values are described in docs/DEPLOYMENT.md. Errors carry Meta's codes only, never the lead or the token.
 */
export async function alertDemo(cfg: Config, lead: DemoRequest): Promise<boolean> {
  const { WHATSAPP_TOKEN: token, WHATSAPP_PHONE_ID: phoneId, DEMO_ALERT_TO: to } = cfg;
  if (!token || !phoneId || !to) return false;
  const values = [lead.restaurantName, lead.ownerName, lead.mobile, lead.city, lead.restaurantType, lead.outlets, lead.preferredTime];
  const res = await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(phoneId)}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'template',
      template: { name: cfg.WHATSAPP_TEMPLATE, language: { code: cfg.WHATSAPP_TEMPLATE_LANGUAGE }, components: [{ type: 'body', parameters: values.map((v) => ({ type: 'text', text: line(v) })) }] },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null) as { error?: { code?: number } } | null;
    throw new Error(`WhatsApp refused the demo alert: HTTP ${res.status}, code ${body?.error?.code ?? 'unknown'}`);
  }
  return true;
}
