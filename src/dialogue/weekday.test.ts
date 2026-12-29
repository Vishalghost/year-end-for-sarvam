import { describe, expect, it } from 'vitest';
import { parseOwnerRequest } from './owner';
import { dayNotes } from './prompts';
import { checkedDate } from './weekday';

const TODAY = '2026-12-29'; // a Tuesday

describe('the owner’s delivery date', () => {
  it.each([
    ['by Friday', '2026-12-25', '2027-01-01'],
    ['by Friday', '2027-01-01', '2027-01-01'],
    ['by Friday', null, '2027-01-01'],
    ['by Thursday', '2026-12-31', '2026-12-31'],
    ['by Tuesday', '2026-12-22', '2027-01-05'],
    ['next Friday', '2027-01-08', '2027-01-08'],
    ['शुक्रवार तक', '2026-12-25', '2027-01-01'],
    ['வெள்ளிக்கிழமைக்குள்ள', '2026-12-25', '2027-01-01'],
    ['శుక్రవారం లోపు', '2026-12-25', '2027-01-01'],
    ['by the 25th', '2026-12-25', null],
    ['by 5 January', '2027-01-05', '2027-01-05'],
    ['Friday or Saturday', '2027-01-02', '2027-01-02'],
    ['50 kg rice', null, null],
  ])('"%s" with %s from the model gives %s', (heard, date, expected) => {
    expect(checkedDate(date, heard, TODAY)).toBe(expected);
  });

  it('is applied to the draft', () => {
    const json = '{"items":[],"deliveryDate":"2026-12-25","creditDays":null}';
    expect(parseOwnerRequest(json, 'by Friday', TODAY)?.deliverBy).toBe('2027-01-01');
  });

  it('tells the model the date of each coming weekday', () => {
    expect(dayNotes(TODAY)).toContain('Friday 2027-01-01');
    expect(dayNotes(TODAY)).toContain('Tuesday 2027-01-05');
  });
});
