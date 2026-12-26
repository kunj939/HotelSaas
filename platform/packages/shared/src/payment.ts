import { z } from 'zod';
import { mobileField, required } from './demo';
import { getPlan, PLAN_CODES, type PlanCode } from './plans';

/** What a buyer pays today, for one outlet. */
export const planPrice = (plan: PlanCode, months: 1 | 12): number => (months === 12 ? getPlan(plan).annualPaise : getPlan(plan).monthlyPaise);

/** The buyer and the plan. Enough to start a PayU payment. */
export const buyerSchema = z.object({
  plan: z.enum(PLAN_CODES, 'Choose a plan'),
  months: z.union([z.literal(1), z.literal(12)], 'Choose monthly or yearly'),
  restaurantName: required('your restaurant name', 120),
  ownerName: required('your name', 80),
  mobile: mobileField,
  email: z.string().trim().toLowerCase().max(50, 'Use an email of at most 50 characters').pipe(z.email('Enter a valid email')),
  city: required('your city', 80),
  /** Hidden field. People leave it empty; form bots tend to fill it. */
  website: z.string().max(200).optional().default(''),
});
/** A UPI payment made directly to TableBloom, with its bank reference. */
export const planPaymentSchema = buyerSchema.extend({
  utr: z.string().max(60).transform((v) => v.replace(/\s+/g, '').toUpperCase())
    .refine((v) => /^[A-Z0-9]{6,30}$/.test(v), 'Enter the UPI reference number from your payment receipt'),
});
export interface Upi { id: string; name: string }
/** Which payment methods are open. `merchant` is the account name PayU shows, when it is not TableBloom. */
export interface PaymentInfo { payu: { merchant: string } | null; upi: Upi | null }

/** Opens any UPI app with the amount filled in. Also the content of the QR code. */
export const upiLink = (upi: Upi, paise: number, note: string): string =>
  `upi://pay?pa=${encodeURIComponent(upi.id)}&pn=${encodeURIComponent(upi.name)}&am=${(paise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
