import { z } from 'zod';

export const RESTAURANT_TYPES = [
  'Fine dining', 'Quick service', 'Cafe', 'Cloud kitchen', 'Bakery', 'Food court', 'Sweet shop', 'Food truck',
  'Restaurant chain', 'Other',
] as const;
export const DEMO_SLOTS = ['Morning (10 am to 12 pm)', 'Afternoon (12 to 4 pm)', 'Evening (4 to 7 pm)'] as const;

/** Accepts 98765 43210, +91 98765-43210 and 098765 43210; returns the 10 digits. */
export function normaliseMobile(input: string): string {
  const d = input.replace(/\D+/g, '');
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d;
}

export const required = (label: string, max: number) =>
  z.string().trim().min(2, `Enter ${label}`).max(max, `Keep ${label} under ${max} characters`);

export const mobileField = z.string().max(30).transform(normaliseMobile)
  .refine((v) => /^[6-9]\d{9}$/.test(v), 'Enter a 10-digit Indian mobile number');

export const demoRequestSchema = z.object({
  restaurantName: required('your restaurant name', 120),
  ownerName: required('your name', 80),
  mobile: mobileField,
  city: required('your city', 80),
  restaurantType: z.enum(RESTAURANT_TYPES, 'Choose a restaurant type'),
  outlets: z.coerce.number('Enter the number of outlets').int('Enter a whole number').min(1, 'Enter at least 1 outlet').max(5000, 'Enter a number up to 5000'),
  preferredTime: z.enum(DEMO_SLOTS, 'Choose a time'),
  consent: z.literal(true, 'Please agree so we can call you about the demo'),
  /** Hidden field. People leave it empty; form bots tend to fill it. */
  website: z.string().max(200).optional().default(''),
});
export type DemoRequest = z.output<typeof demoRequestSchema>;
export const CONSENT_VERSION = '2026-12';
