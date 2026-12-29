import type { PlanCode } from '@tablebloom/shared';

export interface OutletPlan { plan?: PlanCode | null; subscriptionStatus?: string | null; currentPeriodEnd?: string | null }
const SOON = 7;

/** What an owner is told about their plan. Null when there is nothing to do. Days are counted in India, as the team's own list does. */
export function planNotice(p: OutletPlan, now = new Date()): { text: string; action: string; urgent: boolean } | null {
  if (!p.currentPeriodEnd || (p.subscriptionStatus !== 'trial' && p.subscriptionStatus !== 'active')) return null;
  const end = Date.parse(p.currentPeriodEnd), days = Math.round((end - Date.parse(now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }))) / 86_400_000);
  const trial = p.subscriptionStatus === 'trial';
  if (!trial && days > SOON) return null;
  const name = trial ? 'Your free trial' : 'Your plan', date = new Date(end).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return {
    text: days < 0 ? `${name} ended on ${date}.` : days === 0 ? `${name} ends today.` : `${name} ends on ${date}, ${days} ${days === 1 ? 'day' : 'days'} left.`,
    action: trial ? 'Choose a plan' : 'Renew', urgent: days <= 2,
  };
}
