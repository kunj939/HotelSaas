import { afterEach, expect, it, vi } from 'vitest';
import { patient, RequestError } from '../src/lib/client';
import { planNotice } from '../src/lib/planNotice';

const at = (iso: string, subscriptionStatus: string, currentPeriodEnd = '2026-12-31') => planNotice({ subscriptionStatus, currentPeriodEnd }, new Date(iso));
it('tells an owner how much of the trial is left, by the date in India', () => {
  expect(at('2026-12-24T10:00:00Z', 'trial')).toEqual({ text: 'Your free trial ends on 31 December, 7 days left.', action: 'Choose a plan', urgent: false });
  expect(at('2026-12-29T19:00:00Z', 'trial')).toMatchObject({ text: 'Your free trial ends on 31 December, 1 day left.', urgent: true });
  expect(at('2026-12-31T10:00:00Z', 'trial')?.text).toBe('Your free trial ends today.');
  expect(at('2026-12-31T18:30:00Z', 'trial')?.text).toBe('Your free trial ended on 31 December.');
});
it('speaks about a paid plan only in its last week, and never about a cancelled one', () => {
  expect(at('2026-12-23T10:00:00Z', 'active')).toBeNull();
  expect(at('2026-12-24T10:00:00Z', 'active')).toMatchObject({ text: 'Your plan ends on 31 December, 7 days left.', action: 'Renew' });
  expect(at('2027-01-05T10:00:00Z', 'cancelled')).toBeNull();
  expect(planNotice({})).toBeNull();
});

afterEach(() => { vi.useRealTimers(); });
it('waits for a sleeping server, but shows a real refusal at once', async () => {
  vi.useFakeTimers();
  const waking = vi.fn().mockRejectedValueOnce(new RequestError('', 502)).mockRejectedValueOnce(new RequestError('', 503)).mockResolvedValue('in');
  const got = patient(waking); await vi.advanceTimersByTimeAsync(10_000);
  expect(await got).toBe('in'); expect(waking).toHaveBeenCalledTimes(3);
  const refused = vi.fn().mockRejectedValue(new RequestError('Incorrect email or password.', 401));
  await expect(patient(refused)).rejects.toThrow('Incorrect'); expect(refused).toHaveBeenCalledTimes(1);
  const down = vi.fn().mockRejectedValue(new RequestError('down', 502)), end = expect(patient(down)).rejects.toThrow('down');
  await vi.advanceTimersByTimeAsync(120_000); await end;
});
