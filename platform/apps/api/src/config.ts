import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1),
  DATABASE_SSL: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  /** Keys the HMAC that hides IP addresses and phone numbers in rate_events. */
  APP_SECRET: z.string().min(32, 'APP_SECRET must be at least 32 characters'),
  /** Comma-separated website origins allowed to call the API from a browser. */
  WEB_ORIGINS: z.string().default('http://localhost:3000').transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
  /** Reverse proxies in front of the API. Render adds one. Used to find the caller's address. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  /** PayU, for plan payments. Off until both the key and the salt are set. Anything but `live` uses PayU's test system. */
  PAYU_KEY: z.string().trim().default(''),
  PAYU_SALT: z.string().trim().default(''),
  PAYU_MODE: z.string().default('').transform((v): 'live' | 'test' => (v.trim().toLowerCase() === 'live' ? 'live' : 'test')),
  /** The name on the PayU account, shown to buyers when it is not TableBloom. */
  PAYU_MERCHANT_NAME: z.string().trim().max(80).default(''),
  /** Only for automated tests: a stand-in for PayU. */
  PAYU_STANDIN_URL: z.string().default(''),
  /** Reads menu photos and PDFs for Restaurant Launchpad. Off until the key is set; CSV import always works. */
  ANTHROPIC_API_KEY: z.string().trim().default(''),
  MENU_AI_MODEL: z.string().trim().default('').transform((v) => v || 'claude-opus-5-6'),
  /** Files one restaurant can have read in a day. */
  MENU_AI_FILES_PER_DAY: z.coerce.number().int().min(0).max(1000).default(20),
  /** The most TableBloom spends on reading menus in a calendar month, for all restaurants together, in US dollars. */
  MENU_AI_MONTHLY_USD: z.coerce.number().min(0).max(10_000).default(20),
  /** Only for automated tests: a stand-in for the Claude API. */
  ANTHROPIC_STANDIN_URL: z.string().default(''),
  /** WhatsApp alert for demo requests. Off until the token, phone ID and receiving number are all set. */
  WHATSAPP_TOKEN: z.string().trim().default(''),
  WHATSAPP_PHONE_ID: z.string().trim().default(''),
  /** Private: the number that receives alerts. Ten digits are taken as an Indian number. */
  DEMO_ALERT_TO: z.string().default('').transform((v) => v.replace(/\D+/g, '')).transform((d) => (d.length === 10 ? `91${d}` : d)),
  WHATSAPP_TEMPLATE: z.string().trim().default('').transform((v) => v || 'demo_request'),
  /** Lets restaurants send a bill to a guest in one click. Off while empty: Meta may charge TableBloom for each message. */
  WHATSAPP_BILL_TEMPLATE: z.string().trim().default(''),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().trim().default('').transform((v) => v || 'en'),
});
export type Config = z.output<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    // Names and reasons only: values may be secrets.
    throw new Error('Invalid configuration: ' + parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }
  return parsed.data;
}
