import { expect, it } from 'vitest';
import { addDays, formatQuantity, formatRupees, todayInIndia } from './format';

it('formats money the Indian way from paise', () => {
  expect(formatRupees(12500000)).toBe('₹1,25,000');
  expect(formatRupees(13550)).toBe('₹135.50');
  expect(formatRupees(0)).toBe('₹0');
});

it('formats dates and quantities', () => {
  expect(todayInIndia(new Date('2026-12-31T20:00:00Z'))).toBe('2027-01-01');
  expect(addDays('2026-12-31', 2)).toBe('2027-01-02');
  expect(formatQuantity(20, 'litre')).toBe('20 litres');
  expect(formatQuantity(1, 'piece')).toBe('1 piece');
});
