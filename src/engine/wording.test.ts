import { describe, expect, it } from 'vitest';
import type { Language, Move, Offer } from '../shared/types';
import { checkWording, toPublicRequest } from './index';
import { item, request } from './testHelpers';

const one = toPublicRequest(request());
const two = toPublicRequest(request([item('dal'), item('rice', { quantity: 25 })]));

const counter = (paise: number, betterOfferExists = false): Move => ({
  type: 'counter',
  prices: [{ itemId: 'dal', pricePaise: paise }],
  betterOfferExists,
});
const both: Move = {
  type: 'counter',
  prices: [
    { itemId: 'dal', pricePaise: 5850 },
    { itemId: 'rice', pricePaise: 4200 },
  ],
  betterOfferExists: false,
};

const check = (text: string, move: Move, language: Language = 'en-IN', buy = one) =>
  checkWording(text, move, buy, language);

describe('a counter price', () => {
  it.each<[Language, string]>([
    ['en-IN', 'Could you do ₹58.50 a kilo?'],
    ['en-IN', 'Can you do fifty eight point five rupees per kg for 50 kg?'],
    ['en-IN', 'How about 58 rupees 50 paise?'],
    ['en-IN', 'Make it fifty-eight and a half.'],
    ['hi-IN', 'साढ़े अट्ठावन रुपये किलो कर दो।'],
    ['hi-IN', '५८.५० रुपये में दे दीजिए'],
    ['hi-IN', 'अट्ठावन रुपये पचास पैसे'],
    ['ta-IN', 'ஐம்பத்தெட்டரை ரூபாய்க்கு தர முடியுமா?'],
    ['ta-IN', 'ஐம்பத்தி எட்டு ரூபாய் ஐம்பது பைசா'],
    ['te-IN', 'యాభై ఎనిమిదిన్నర రూపాయలకు ఇస్తారా?'],
    ['te-IN', 'కిలో 58.50 రూపాయలు'],
  ])('is read in %s: %s', (language, text) => {
    expect(check(text, counter(5850), language)).toBe(true);
  });

  it.each<[Language, string]>([
    ['en-IN', 'Could you do 59?'],
    ['en-IN', 'Could you do 58.50, or even 60?'],
    ['en-IN', 'Could you do a better rate?'],
    ['en-IN', 'Could you do sixty two?'],
    ['en-IN', 'A dozen at 58.50?'],
    ['en-IN', '58.50 for 40 kg'],
    ['hi-IN', 'बासठ रुपये'],
    ['ta-IN', 'அறுபத்திரண்டு ரூபாய்'],
    ['te-IN', 'అరవై రెండు రూపాయలు'],
    ['en-IN', ''],
    ['en-IN', `58.50 ${'please '.repeat(100)}`],
  ])('is refused in %s: %s', (language, text) => {
    expect(check(text, counter(5850), language)).toBe(false);
  });

  it.each<[Language, string]>([
    ['en-IN', 'Another shop offered less, can you do 58.50?'],
    ['en-IN', 'I have a cheaper quote. 58.50?'],
    ['hi-IN', 'दूसरी दुकान सस्ता दे रही है, 58.50 कर दो'],
    ['ta-IN', 'வேற கடையில குறைவா கிடைக்குது, 58.50'],
    ['te-IN', 'వేరే చోట తక్కువకే దొరుకుతోంది, 58.50'],
  ])('claims another offer only when true (%s)', (language, text) => {
    expect(check(text, counter(5850), language)).toBe(false);
    expect(check(text, counter(5850, true), language)).toBe(true);
  });

  it.each<[Language, string]>([
    ['en-IN', 'twenty thirty forty fifty sixty seventy eighty ninety'],
    ['hi-IN', 'बीस तीस चालीस पचास साठ सत्तर अस्सी नब्बे'],
    ['ta-IN', 'இருபது முப்பது நாற்பது ஐம்பது அறுபது எழுபது எண்பது தொண்ணூறு'],
    ['te-IN', 'ఇరవై ముప్పై నలభై యాభై అరవై డెబ్బై ఎనభై తొంభై'],
  ])('knows every ten in %s', (language, words) => {
    words.split(' ').forEach((word, index) => {
      expect(check(`${word} ₹`, counter((20 + 10 * index) * 100), language)).toBe(true);
    });
  });

  it.each<[Language, string, number]>([
    ['en-IN', 'one hundred and twenty five rupees', 12500],
    ['en-IN', '₹1,250 per kg', 125000],
    ['hi-IN', 'डेढ़ सौ रुपये', 15000],
    ['hi-IN', 'साढ़े तीन सौ रुपये', 35000],
    ['hi-IN', 'पौने दो सौ रुपये', 17500],
    ['ta-IN', 'நூற்று ஐம்பது ரூபாய்', 15000],
    ['ta-IN', 'அறுபதுக்கு தர முடியுமா', 6000],
    ['te-IN', 'నూట ఇరవై రూపాయలు', 12000],
    ['te-IN', 'రెండు వందల యాభైకి ఇస్తారా', 25000],
  ])('reads compounds in %s: %s', (language, text, paise) => {
    expect(check(text, counter(paise), language)).toBe(true);
    expect(check(text, counter(paise + 100), language)).toBe(false);
  });

  it('keeps each price with its item', () => {
    expect(check('Toor dal 58.50 and rice 42, can you?', both, 'en-IN', two)).toBe(true);
    expect(check('58.50 for toor dal and 42 for rice.', both, 'en-IN', two)).toBe(true);
    expect(check('तूर दाल साढ़े अट्ठावन और चावल बयालीस', both, 'hi-IN', two)).toBe(true);
    expect(check('துவரம் பருப்புக்கு 58.50, அரிசிக்கு 42', both, 'ta-IN', two)).toBe(true);
    expect(check('Toor dal 42 and rice 58.50', both, 'en-IN', two)).toBe(false);
    expect(check('42 for toor dal and 58.50 for rice', both, 'en-IN', two)).toBe(false);
    expect(check('For toor dal and rice, 58.50 and 42', both, 'en-IN', two)).toBe(false);
    expect(check('58.50 and 42', both, 'en-IN', two)).toBe(false);
  });

  it('names the item whenever the request has several', () => {
    expect(check('Can you do 58.50?', counter(5850), 'en-IN', two)).toBe(false);
    expect(check('For toor dal, can you do Rs.58.50?', counter(5850), 'en-IN', two)).toBe(true);
    expect(check('For rice, can you do 58.50?', counter(5850), 'en-IN', two)).toBe(false);
  });

  it('allows everyday words that look like numbers', () => {
    expect(check('One moment. Could you do 58.50?', counter(5850))).toBe(true);
    expect(check('एक मिनट, 58.50 कर दो', counter(5850), 'hi-IN')).toBe(true);
  });
});

describe('moves without prices', () => {
  const ask: Move = { type: 'ask', term: 'price', itemIds: ['dal'] };

  it('allows quantities and the date but no money', () => {
    expect(check('What is your price for 50 kg of toor dal?', ask)).toBe(true);
    expect(check('Can you deliver by 28 December?', ask)).toBe(true);
    expect(check('Can you deliver by the 28th?', ask)).toBe(true);
    expect(check('Can you deliver by 29 December?', ask)).toBe(false);
    expect(check('तूर दाल कितने रुपये किलो?', ask, 'hi-IN')).toBe(true);
    expect(check('Is it 58 rupees?', ask)).toBe(false);
    expect(check('Is it 50 rupees?', ask)).toBe(false);
    expect(check('Can you deliver by Friday?', ask)).toBe(false);
  });

  it.each<[Language, string]>([
    ['en-IN', 'Hello, I am an AI assistant calling for a kirana shop.'],
    ['hi-IN', 'नमस्ते, मैं एक AI सहायक हूँ, एक किराना दुकान की तरफ़ से।'],
    ['ta-IN', 'வணக்கம், நான் ஒரு AI உதவியாளர்.'],
    ['te-IN', 'నమస్కారం, నేను ఒక AI సహాయకుడిని.'],
  ])('allows a greeting in %s', (language, text) => {
    expect(check(text, { type: 'greet' }, language)).toBe(true);
  });

  it('allows no number at all when declining to share the limit', () => {
    const decline: Move = { type: 'decline-to-share-limit' };
    expect(check('I am not able to share that.', decline)).toBe(true);
    expect(check('I cannot share it, but it is for 50 kg.', decline)).toBe(false);
    expect(check('वह साठ है, बता नहीं सकता', decline, 'hi-IN')).toBe(false);
  });

  it('requires the days asked for', () => {
    const credit: Move = { type: 'ask-credit', days: 15 };
    expect(check('Could we have 15 days of credit?', credit)).toBe(true);
    expect(check('Could we have 30 days of credit?', credit)).toBe(false);
    expect(check('Could we have some credit?', credit)).toBe(false);
  });
});

describe('a read-back', () => {
  const offer: Offer = {
    items: [
      {
        itemId: 'dal',
        available: true,
        pricePaise: 5850,
        qualityOffered: null,
        qualityMatches: null,
      },
    ],
    deliveryChargePaise: 10000,
    deliveryDate: '2026-12-27',
    creditDays: 15,
  };
  const move: Move = { type: 'read-back', offer };
  const good =
    'So toor dal at 58.50 rupees a kg, delivery charge 100 rupees, by 27 December, 15 days credit. Correct?';

  it('passes with every term and fails with any missing or moved', () => {
    expect(check(good, move)).toBe(true);
    expect(check(good.replace('100 rupees', 'free'), move)).toBe(false);
    expect(check(good.replace(', 15 days credit', ''), move)).toBe(false);
    expect(check(good.replace('by 27 December, ', ''), move)).toBe(false);
    expect(check(good.replace('27', '28'), move)).toBe(false);
    expect(check(good.replace('58.50', '100').replace('100 rupees,', '58.50 rupees,'), move)).toBe(
      false,
    );
  });

  it('does not add a date or credit that was not agreed', () => {
    const bare: Move = {
      type: 'read-back',
      offer: { ...offer, deliveryDate: null, creditDays: 0 },
    };
    const text = 'Toor dal 58.50, delivery charge 100 rupees.';
    expect(check(text, bare)).toBe(true);
    expect(check(`${text} By 28 December.`, bare)).toBe(false);
    expect(check(`${text} On credit.`, bare)).toBe(false);
  });

  it('allows the right total only', () => {
    expect(check(`${good} Total 3025 rupees.`, move)).toBe(true);
    expect(check(`${good} Total 3000 rupees.`, move)).toBe(false);
  });

  it('wants free delivery said when there is no charge', () => {
    const free: Move = { type: 'read-back', offer: { ...offer, deliveryChargePaise: 0 } };
    const text = 'Toor dal 58.50, free delivery on 27 December, 15 days credit?';
    expect(check(text, free)).toBe(true);
    expect(check(text.replace('free ', ''), free)).toBe(false);
  });
});
