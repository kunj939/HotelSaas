import { expect, it } from 'vitest';
import { forecast } from '../src/forecast';

it('averages the same weekday, ignores today, and gives no figure from one sample', () => {
  // 2026-12-26 is a Saturday.
  const f = forecast('2026-12-26', [{ date: '2026-12-20', bills: 10, sales: 1000 }, { date: '2026-12-13', bills: 20, sales: 3000 }, { date: '2026-12-21', bills: 5, sales: 500 }, { date: '2026-12-26', bills: 99, sales: 9 }],
    [{ date: '2026-12-20', itemId: 'a', quantity: 4 }, { date: '2026-12-13', itemId: 'a', quantity: 2 }, { date: '2026-12-21', itemId: 'a', quantity: 50 }]);
  expect(f[0]).toMatchObject({ date: '2026-12-27', basedOn: 2, bills: 15, sales: 2000 });
  expect(f[0]!.dishes.get('a')).toBe(3);
  expect(f[1]).toMatchObject({ date: '2026-12-28', basedOn: 1, bills: null, sales: null });
  expect(f[6]).toMatchObject({ date: '2027-01-02', basedOn: 0 });
});
