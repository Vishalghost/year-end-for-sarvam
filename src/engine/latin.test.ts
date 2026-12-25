import { describe, expect, it } from 'vitest';
import type { Language, Move } from '../shared/types';
import { checkWording, toPublicRequest } from './index';
import { item, request } from './testHelpers';

const counter: Move = {
  type: 'counter',
  prices: [{ itemId: 'dal', pricePaise: 5400 }],
  betterOfferExists: false,
};
const check = (text: string, language: Language, quality: string | null = null) =>
  checkWording(text, counter, toPublicRequest(request([item('dal', { quality })])), language);

describe('Latin letters in an Indic sentence', () => {
  it('refuses a number word that would not be read', () => {
    expect(check('तूर दाल pachpan रुपये, 54 में?', 'hi-IN')).toBe(false);
    expect(check('Toor dal pachpan rupaye, 54 mein?', 'hi-IN')).toBe(false);
    expect(check('துவரம் பருப்பு arubadhu, 54 ரூபாய்?', 'ta-IN')).toBe(false);
  });

  it('allows units, item names and the wanted brand', () => {
    expect(check('Toor dal 54 रुपये kg में दे सकते हैं?', 'hi-IN')).toBe(true);
    expect(check('Tata Sampann तूर दाल 54 रुपये किलो?', 'hi-IN', 'Tata Sampann')).toBe(true);
  });
});
