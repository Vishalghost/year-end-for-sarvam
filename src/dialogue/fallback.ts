/*
 * Fixed sentences for every move. Spoken whenever the model's wording fails the check, so each
 * one is complete on its own. No mention of other offers unless the move says there is a better one.
 */
import type { Language, Move, Offer, PublicRequest, Term } from '../shared/types';
import { joinWords, money, perUnit, quantity, spokenDate, unitPrice } from './format';

type Item = PublicRequest['items'][number];
type EndReason = Extract<Move, { type: 'end' }>['reason'];

interface Pack {
  greet(list: string, date: string): string;
  ask: Record<Term, (names: string, per: string, date: string) => string>;
  wanted(list: string): string;
  clarify: Record<Term, (names: string, per: string, date: string) => string>;
  counterItem(name: string, price: string): string;
  counter(list: string): string;
  betterOffer: string;
  freeDelivery: string;
  credit(days: number): string;
  payOnDelivery: string;
  declineLimit: string;
  explainWho: string;
  readBack(parts: string): string;
  item(qty: string, name: string, price: string | null): string;
  free: string;
  charge(amount: string): string;
  deliveryOn(date: string): string;
  creditTerm(days: number): string;
  cashTerm: string;
  hold: string;
  confirm(parts: string): string;
  end: Record<EndReason, string>;
}

const PACKS: Record<Language, Pack> = {
  'en-IN': {
    greet: (list, date) =>
      `Hello, I am Bhav, an AI assistant calling for a kirana shop. We need ${list} by ${date}, what is your rate?`,
    ask: {
      price: (names, per) => `What is your rate for ${names}, ${per}?`,
      quality: (names) => `Which quality or brand of ${names} do you have?`,
      'delivery-date': (_n, _p, date) => `When can you deliver? We need it by ${date}.`,
      'delivery-charge': () => `How much is the delivery charge?`,
      'credit-days': () => `How many days of credit can you give?`,
    },
    wanted: (list) => `We are looking for ${list}.`,
    clarify: {
      price: (names, per) =>
        `Sorry, I did not get that clearly. What is the rate ${per} for ${names}?`,
      quality: (names) => `Sorry, could you tell me the quality of ${names} again?`,
      'delivery-date': (_n, _p, date) =>
        `Sorry, we need it by ${date}. Which date can you deliver?`,
      'delivery-charge': () => `Sorry, what exactly is the delivery charge?`,
      'credit-days': () => `Sorry, how many days of credit exactly?`,
    },
    counterItem: (name, price) => `${name} at ${price}`,
    counter: (list) => `Could you do ${list}?`,
    betterOffer: 'We have a lower total quote right now.',
    freeDelivery: 'Could you give us free delivery?',
    credit: (days) => `Could you give us ${days} ${days === 1 ? 'day' : 'days'} of credit?`,
    payOnDelivery: 'Is it fine if we pay on delivery?',
    declineLimit: 'Sorry, I cannot share our budget. Please tell me your best rate.',
    explainWho: 'I am Bhav, an AI assistant. I am calling for a kirana shop to get your rates.',
    readBack: (parts) => `Let me read that back: ${parts}. Is that right?`,
    item: (qty, name, price) => `${qty} of ${name}${price ? ` at ${price}` : ''}`,
    free: 'free delivery',
    charge: (amount) => `delivery charge ${amount}`,
    deliveryOn: (date) => `delivery on ${date}`,
    creditTerm: (days) => `${days} ${days === 1 ? 'day' : 'days'} credit`,
    cashTerm: 'payment on delivery',
    hold: 'Thank you. Please hold on while I check with the shop owner.',
    confirm: (parts) => `The owner has approved, so the order is confirmed: ${parts}. Thank you!`,
    end: {
      'no-deal': 'We could not agree on a deal this time. Thank you for your time.',
      'not-available': 'No problem, since it is not available we will stop here. Thank you.',
      'supplier-left': 'It looks like you have to go, so I will end the call. Thank you.',
      'too-long': 'I have taken a lot of your time, so let us stop here. Thank you.',
      'not-chosen': 'We will not be placing the order this time. Thank you for your time.',
    },
  },
  'hi-IN': {
    greet: (list, date) =>
      `नमस्ते, यह भाव है, किराना दुकान की तरफ़ से AI असिस्टेंट। हमें ${date} तक ${list} चाहिए, क्या रेट लगेगा?`,
    ask: {
      price: (names, per) => `${names} का रेट क्या है, ${per} बताइए?`,
      quality: (names) => `${names} की कौन सी क्वालिटी या ब्रांड है आपके पास?`,
      'delivery-date': (_n, _p, date) => `डिलीवरी कब कर देंगे? हमें ${date} तक चाहिए।`,
      'delivery-charge': () => `डिलीवरी चार्ज कितना लगेगा?`,
      'credit-days': () => `उधार कितने दिन का देंगे?`,
    },
    wanted: (list) => `हमें ${list} चाहिए।`,
    clarify: {
      price: (names, per) => `माफ़ कीजिए, साफ़ समझ नहीं आया। ${names} का रेट ${per} कितना है?`,
      quality: (names) => `माफ़ कीजिए, ${names} की क्वालिटी फिर से बताइए?`,
      'delivery-date': (_n, _p, date) => `माफ़ कीजिए, हमें ${date} तक चाहिए। आप किस तारीख़ को देंगे?`,
      'delivery-charge': () => `माफ़ कीजिए, डिलीवरी चार्ज ठीक कितना है?`,
      'credit-days': () => `माफ़ कीजिए, उधार ठीक कितने दिन का?`,
    },
    counterItem: (name, price) => `${name} ${price}`,
    counter: (list) => `क्या ${list} में हो जाएगा?`,
    betterOffer: 'अभी हमारे पास इससे कम टोटल का भाव है।',
    freeDelivery: 'क्या डिलीवरी फ्री कर सकते हैं?',
    credit: (days) => `क्या ${days} दिन का उधार दे सकते हैं?`,
    payOnDelivery: 'पेमेंट डिलीवरी पर करें तो चलेगा?',
    declineLimit: 'माफ़ कीजिए, बजट तो नहीं बता सकते। आप अपना बेस्ट रेट बताइए।',
    explainWho: 'मैं भाव, AI असिस्टेंट हूँ। किराना दुकान के लिए आपका रेट पूछने को कॉल किया है।',
    readBack: (parts) => `कन्फ़र्म कर लीजिए: ${parts}। सही है?`,
    item: (qty, name, price) => `${qty} ${name}${price ? `, रेट ${price}` : ''}`,
    free: 'डिलीवरी फ्री',
    charge: (amount) => `डिलीवरी चार्ज ${amount}`,
    deliveryOn: (date) => `डिलीवरी ${date} को`,
    creditTerm: (days) => `${days} दिन का उधार`,
    cashTerm: 'पेमेंट डिलीवरी पर',
    hold: 'धन्यवाद। ज़रा लाइन पर रहिए, दुकान के मालिक से पूछ लेते हैं।',
    confirm: (parts) => `मालिक ने हाँ कर दी है, ऑर्डर पक्का: ${parts}। धन्यवाद।`,
    end: {
      'no-deal': 'इस बार सौदा नहीं बन पाया। आपके टाइम के लिए धन्यवाद।',
      'not-available': 'कोई बात नहीं, सामान नहीं है तो यहीं रखते हैं। धन्यवाद।',
      'supplier-left': 'लगता है आप बिज़ी हैं, कॉल यहीं रखते हैं। धन्यवाद।',
      'too-long': 'आपका काफ़ी टाइम ले लिया, अब कॉल रखते हैं। धन्यवाद।',
      'not-chosen': 'इस बार ऑर्डर नहीं दे पाएँगे। आपके टाइम के लिए धन्यवाद।',
    },
  },
  'ta-IN': {
    greet: (list, date) =>
      `வணக்கம், நான் பாவ், மளிகைக் கடை சார்பா பேசுற AI அசிஸ்டன்ட். எங்களுக்கு ${date} தேதிக்குள்ள ${list} வேணும், என்ன ரேட்?`,
    ask: {
      price: (names, per) => `${names} ${per} என்ன ரேட்?`,
      quality: (names) => `${names} என்ன குவாலிட்டி, என்ன பிராண்ட் இருக்கு?`,
      'delivery-date': (_n, _p, date) => `எப்போ டெலிவரி பண்ணுவீங்க? எங்களுக்கு ${date} தேதிக்குள்ள வேணும்.`,
      'delivery-charge': () => `டெலிவரி சார்ஜ் எவ்வளவு?`,
      'credit-days': () => `எத்தனை நாள் கிரெடிட் தருவீங்க?`,
    },
    wanted: (list) => `எங்களுக்கு ${list} வேணும்.`,
    clarify: {
      price: (names, per) => `மன்னிக்கணும், சரியா புரியல. ${names} ${per} எவ்வளவு ரேட்?`,
      quality: (names) => `மன்னிக்கணும், ${names} குவாலிட்டி திரும்ப சொல்லுங்க?`,
      'delivery-date': (_n, _p, date) =>
        `மன்னிக்கணும், எங்களுக்கு ${date} தேதிக்குள்ள வேணும். எந்த தேதியில டெலிவரி?`,
      'delivery-charge': () => `மன்னிக்கணும், டெலிவரி சார்ஜ் சரியா எவ்வளவு?`,
      'credit-days': () => `மன்னிக்கணும், சரியா எத்தனை நாள் கிரெடிட்?`,
    },
    counterItem: (name, price) => `${name} ${price}க்கு`,
    counter: (list) => `${list} தர முடியுமா?`,
    betterOffer: 'இப்போ எங்ககிட்ட இதைவிடக் குறைவான மொத்த விலை இருக்கு.',
    freeDelivery: 'டெலிவரி ஃப்ரீயா பண்ண முடியுமா?',
    credit: (days) => `${days} நாள் கிரெடிட் தர முடியுமா?`,
    payOnDelivery: 'டெலிவரி அப்போ பணம் கொடுத்தா பரவாயில்லையா?',
    declineLimit: 'மன்னிக்கணும், எங்க பட்ஜெட்டை சொல்ல முடியாது. உங்க பெஸ்ட் ரேட் சொல்லுங்க.',
    explainWho: 'நான் பாவ், AI அசிஸ்டன்ட். மளிகைக் கடைக்காக உங்க ரேட் கேக்க கால் பண்றேன்.',
    readBack: (parts) => `கன்ஃபர்ம் பண்ணிக்கலாம்: ${parts}. சரியா?`,
    item: (qty, name, price) => `${qty} ${name}${price ? `, ${price}` : ''}`,
    free: 'டெலிவரி ஃப்ரீ',
    charge: (amount) => `டெலிவரி சார்ஜ் ${amount}`,
    deliveryOn: (date) => `${date} தேதி டெலிவரி`,
    creditTerm: (days) => `${days} நாள் கிரெடிட்`,
    cashTerm: 'டெலிவரி அப்போ பணம்',
    hold: 'நன்றி. கொஞ்சம் லைன்ல இருங்க, கடை ஓனர்கிட்ட கேட்டுட்டு சொல்றேன்.',
    confirm: (parts) => `ஓனர் ஓகே சொல்லிட்டாங்க, ஆர்டர் கன்ஃபர்ம்: ${parts}. நன்றி.`,
    end: {
      'no-deal': 'இந்த தடவை டீல் செட் ஆகல. உங்க நேரத்துக்கு நன்றி.',
      'not-available': 'பரவாயில்ல, சரக்கு இல்லன்னா இத்தோட முடிச்சிக்கலாம். நன்றி.',
      'supplier-left': 'நீங்க பிஸியா இருக்கீங்க போல, காலை இத்தோட முடிக்கிறேன். நன்றி.',
      'too-long': 'உங்க நேரத்தை ரொம்ப எடுத்துட்டேன், இப்போ வெச்சிடறேன். நன்றி.',
      'not-chosen': 'இந்த தடவை ஆர்டர் கொடுக்கல. உங்க நேரத்துக்கு நன்றி.',
    },
  },
  'te-IN': {
    greet: (list, date) =>
      `నమస్కారం, నేను భావ్, కిరాణా షాపు తరఫున మాట్లాడుతున్న AI అసిస్టెంట్‌ని. మాకు ${date} లోపు ${list} కావాలి, రేటు ఎంత?`,
    ask: {
      price: (names, per) => `${names} ${per} ఎంత రేటు?`,
      quality: (names) => `${names} ఏ క్వాలిటీ, ఏ బ్రాండ్ ఉంది?`,
      'delivery-date': (_n, _p, date) => `డెలివరీ ఎప్పుడు ఇస్తారు? మాకు ${date} లోపు కావాలి.`,
      'delivery-charge': () => `డెలివరీ ఛార్జ్ ఎంత?`,
      'credit-days': () => `ఎన్ని రోజులు క్రెడిట్ ఇస్తారు?`,
    },
    wanted: (list) => `మాకు ${list} కావాలి.`,
    clarify: {
      price: (names, per) => `క్షమించండి, సరిగ్గా అర్థం కాలేదు. ${names} ${per} ఎంత రేటు?`,
      quality: (names) => `క్షమించండి, ${names} క్వాలిటీ మళ్ళీ చెప్తారా?`,
      'delivery-date': (_n, _p, date) => `క్షమించండి, మాకు ${date} లోపు కావాలి. ఏ తేదీన ఇస్తారు?`,
      'delivery-charge': () => `క్షమించండి, డెలివరీ ఛార్జ్ ఖచ్చితంగా ఎంత?`,
      'credit-days': () => `క్షమించండి, ఖచ్చితంగా ఎన్ని రోజుల క్రెడిట్?`,
    },
    counterItem: (name, price) =>
      `${name} ${price.replace(/రూపాయలు$/, 'రూపాయలకు').replace(/రూపాయి$/, 'రూపాయికి')}`,
    counter: (list) => `${list} ఇవ్వగలరా?`,
    betterOffer: 'ప్రస్తుతం మా దగ్గర ఇంతకంటే తక్కువ మొత్తం ధర ఉంది.',
    freeDelivery: 'డెలివరీ ఫ్రీగా చేయగలరా?',
    credit: (days) => `${days} రోజుల క్రెడిట్ ఇవ్వగలరా?`,
    payOnDelivery: 'డెలివరీ అప్పుడు డబ్బులు ఇస్తే పర్వాలేదా?',
    declineLimit: 'క్షమించండి, మా బడ్జెట్ చెప్పలేను. మీ బెస్ట్ రేటు చెప్పండి.',
    explainWho: 'నేను భావ్, AI అసిస్టెంట్‌ని. కిరాణా షాపు కోసం మీ రేటు అడగడానికి కాల్ చేశాను.',
    readBack: (parts) => `కన్ఫర్మ్ చేసుకుందాం: ${parts}. సరేనా?`,
    item: (qty, name, price) => `${qty} ${name}${price ? `, ${price}` : ''}`,
    free: 'డెలివరీ ఫ్రీ',
    charge: (amount) => `డెలివరీ ఛార్జ్ ${amount}`,
    deliveryOn: (date) => `${date} న డెలివరీ`,
    creditTerm: (days) => `${days} రోజుల క్రెడిట్`,
    cashTerm: 'డెలివరీ అప్పుడు పేమెంట్',
    hold: 'ధన్యవాదాలు. కాస్త లైన్‌లో ఉండండి, షాపు ఓనర్‌ని అడిగి చెప్తాను.',
    confirm: (parts) => `ఓనర్ ఓకే చెప్పారు, ఆర్డర్ కన్ఫర్మ్: ${parts}. ధన్యవాదాలు.`,
    end: {
      'no-deal': 'ఈసారి డీల్ కుదరలేదు. మీ టైమ్‌కి ధన్యవాదాలు.',
      'not-available': 'పర్వాలేదు, సరుకు లేకపోతే ఇక్కడితో ఆపేద్దాం. ధన్యవాదాలు.',
      'supplier-left': 'మీరు బిజీగా ఉన్నట్టున్నారు, కాల్ ఇక్కడితో ముగిస్తున్నాను. ధన్యవాదాలు.',
      'too-long': 'మీ టైమ్ చాలా తీసుకున్నాను, ఇక ఉంటాను. ధన్యవాదాలు.',
      'not-chosen': 'ఈసారి ఆర్డర్ ఇవ్వడం లేదు. మీ టైమ్‌కి ధన్యవాదాలు.',
    },
  },
};

/** The items a move is about. An empty or unrecognised list means all of them. */
function pick(request: PublicRequest, itemIds: string[]): Item[] {
  const chosen = request.items.filter((item) => itemIds.includes(item.id));
  return chosen.length > 0 ? chosen : request.items;
}

function withQuality(name: string, quality: string | null): string {
  return quality ? `${name} (${quality})` : name;
}

function offerParts(offer: Offer, request: PublicRequest, language: Language): string {
  const pack = PACKS[language];
  const parts: string[] = [];
  for (const item of request.items) {
    const offered = offer.items.find((entry) => entry.itemId === item.id);
    // A left-out item is not named: it may have been left out for its price, not for lack of stock.
    if (offered?.available !== true) continue;
    const name = item.localName[language];
    const price =
      offered.pricePaise === null ? null : unitPrice(offered.pricePaise, item.unit, language);
    parts.push(
      pack.item(
        quantity(item.quantity, item.unit, language),
        withQuality(name, offered.qualityOffered),
        price,
      ),
    );
  }
  const { deliveryChargePaise: charge, deliveryDate, creditDays } = offer;
  if (charge !== null) {
    parts.push(charge === 0 ? pack.free : pack.charge(money(charge, language)));
  }
  if (deliveryDate !== null) parts.push(pack.deliveryOn(spokenDate(deliveryDate, language)));
  if (creditDays !== null) {
    parts.push(creditDays === 0 ? pack.cashTerm : pack.creditTerm(creditDays));
  }
  return parts.join(', ');
}

export function fallbackText(move: Move, request: PublicRequest, language: Language): string {
  const pack = PACKS[language];
  const date = spokenDate(request.deliverBy, language);
  const names = (items: Item[]) =>
    joinWords(
      items.map((item) => item.localName[language]),
      language,
    );

  switch (move.type) {
    case 'greet': {
      const list = request.items.map(
        (item) =>
          `${quantity(item.quantity, item.unit, language)}${language === 'en-IN' ? ' of' : ''} ${withQuality(item.localName[language], item.quality)}`,
      );
      return pack.greet(joinWords(list, language), date);
    }
    case 'ask':
    case 'clarify': {
      const items = pick(request, move.itemIds);
      const per = perUnit(
        items.map((item) => item.unit),
        language,
      );
      if (move.type === 'clarify') return pack.clarify[move.term](names(items), per, date);
      const question = pack.ask[move.term](names(items), per, date);
      const wanted = items.filter((item) => item.quality);
      if (move.term !== 'quality' || wanted.length === 0) return question;
      const list = wanted.map((item) => withQuality(item.localName[language], item.quality));
      return `${question} ${pack.wanted(joinWords(list, language))}`;
    }
    case 'counter': {
      const list: string[] = [];
      for (const { itemId, pricePaise } of move.prices) {
        const item = request.items.find((entry) => entry.id === itemId);
        if (!item) continue;
        list.push(
          pack.counterItem(item.localName[language], unitPrice(pricePaise, item.unit, language)),
        );
      }
      const ask = pack.counter(joinWords(list, language));
      return move.betterOfferExists ? `${pack.betterOffer} ${ask}` : ask;
    }
    case 'ask-free-delivery':
      return pack.freeDelivery;
    case 'ask-credit':
      return move.days === 0 ? pack.payOnDelivery : pack.credit(move.days);
    case 'decline-to-share-limit':
      return pack.declineLimit;
    case 'explain-who':
      return pack.explainWho;
    case 'read-back':
      return pack.readBack(offerParts(move.offer, request, language));
    case 'hold-for-owner':
      return pack.hold;
    case 'confirm-order':
      return pack.confirm(offerParts(move.offer, request, language));
    case 'end':
      return pack.end[move.reason];
  }
}
