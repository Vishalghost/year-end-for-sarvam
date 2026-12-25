import { describe, expect, it } from 'vitest';
import { applyDraft, emptyItem, paiseToRupees, rupeesToPaise, validateForm } from './form';

const today = '2026-12-25';
const good = () => ({
  items: [{ ...emptyItem(), name: ' Toor dal ', quantity: '50', maxPrice: '135.50' }],
  deliverBy: '2026-12-27',
  creditDays: '7',
});

describe('rupees and paise', () => {
  it('converts without floating point error', () => {
    expect(rupeesToPaise('135')).toBe(13500);
    expect(rupeesToPaise('1,250.5')).toBe(125050);
    expect(rupeesToPaise('0.29')).toBe(29);
    expect(paiseToRupees(13500)).toBe('135');
    expect(paiseToRupees(13550)).toBe('135.50');
  });

  it('rejects what is not a positive amount', () => {
    for (const text of ['', '0', '-4', '1.234', '12a', '₹12', '1e3'])
      expect(rupeesToPaise(text)).toBeNull();
  });
});

describe('form validation', () => {
  it('builds a request in paise', () => {
    expect(validateForm(good(), today)).toEqual({
      errors: {},
      request: {
        ownerLanguage: 'en-IN',
        items: [
          { name: 'Toor dal', quantity: 50, unit: 'kg', quality: null, maxPricePaise: 13550 },
        ],
        deliverBy: '2026-12-27',
        creditDaysWanted: 7,
      },
    });
  });

  it('puts each problem against its field', () => {
    const item = { ...emptyItem(), unit: 'piece' as const, quantity: '2.5' };
    const { request, errors } = validateForm(
      { items: [item], deliverBy: '2026-12-24', creditDays: '1.5' },
      today,
    );
    expect(request).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(
      [
        'creditDays',
        'deliverBy',
        `${item.key}.maxPrice`,
        `${item.key}.name`,
        `${item.key}.quantity`,
      ].sort(),
    );
  });

  it('keeps what a spoken draft did not mention', () => {
    const form = applyDraft(good(), {
      items: [{ name: null, quantity: 20, unit: null, quality: null, maxPricePaise: null }],
      deliverBy: null,
      creditDaysWanted: null,
    });
    expect(form.items[0]).toMatchObject({ quantity: '20', maxPrice: '135.50' });
    expect(form.deliverBy).toBe('2026-12-27');
  });
});
