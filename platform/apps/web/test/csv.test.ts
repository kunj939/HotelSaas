import { expect, it } from 'vitest';
import { readCsv } from '../src/components/app/Office';
import { rupees, toPaise } from '../src/lib/client';

it('reads Excel CSV with quotes, commas, a byte-order mark and blank lines', () => {
  expect(readCsv('\uFEFFCategory,Name,Price\r\nMains,"Dal ""Special"", large",230\r\n\r\n')).toEqual([{ category: 'Mains', name: 'Dal "Special", large', price: '230' }]);
});
it('converts rupees to paise exactly and refuses anything unclear', () => {
  expect(['0.1', '19.99', '1200'].map(toPaise)).toEqual([10, 1999, 120000]);
  expect([-3100, 50, 123450000].map(rupees)).toEqual(['-₹31', '₹0.50', '₹12,34,500']);
  expect(['', '-5', '1.999', '1,200', 'abc'].map(toPaise)).toEqual([null, null, null, null, null]);
});
