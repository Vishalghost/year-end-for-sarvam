/*
 * What simulated suppliers say. Variant N of a situation means the same in every language, so
 * the English caption is built by taking the same variant from the English set.
 */
import type { Language } from '../shared/types';

type Line = (body: string) => string;

export interface SupplierPhrases {
  regular: string;
  onlyRegular(name: string): string;
  item(name: string, price: string): string;
  noStock(name: string): string;
  delivery(date: string): string;
  charge(amount: string): string;
  free: string;
  credit(days: number): string;
  cash: string;
  greet: Line[];
  chat: Line[];
  rates: Line[];
  accept: Line[];
  lower: Line[];
  hold: Line[];
  final: Line[];
  yesFree: Line[];
  noFree: Line[];
  yesCredit: Line[];
  noCredit: Line[];
  agree: Line[];
  object: Line[];
  wait: Line[];
  thanks: Line[];
  bye: Line[];
  noted: Line[];
}

export const PHRASES: Record<Language, SupplierPhrases> = {
  'en-IN': {
    regular: 'regular',
    onlyRegular: (name) => `${name} (only regular quality)`,
    item: (name, price) => `${name} is ${price}`,
    noStock: (name) => `we do not have ${name}`,
    delivery: (date) => `we can deliver on ${date}`,
    charge: (amount) => `delivery charge is ${amount}`,
    free: 'delivery is free',
    credit: (days) => `we give ${days} days credit`,
    cash: 'cash only, no credit',
    greet: [(b) => `Yes, tell me. ${b}.`, (b) => `Sure, sure. ${b}.`],
    chat: [(b) => `Good to hear from you! ${b}`, (b) => `Happy to help your shop. ${b}`],
    rates: [(b) => `${b}.`, (b) => `See, ${b}.`],
    accept: [(b) => `Okay, done. ${b}.`, (b) => `Fine, agreed. ${b}.`],
    lower: [(b) => `I can come down a little. ${b}.`, (b) => `For you, ${b}.`],
    hold: [(b) => `Hard to reduce just now. ${b}.`, (b) => `No, margin is very thin. ${b}.`],
    final: [(b) => `Cannot go lower. ${b}, that is final.`, (b) => `Last rate: ${b}.`],
    yesFree: [(b) => `Okay, ${b}.`, (b) => `Fine, for this order ${b}.`],
    noFree: [(b) => `Sorry, ${b}.`, (b) => `No, ${b}.`],
    yesCredit: [(b) => `Okay, ${b}.`, (b) => `Fine, ${b}.`],
    noCredit: [(b) => `Cannot do that. ${b}.`, (b) => `No, sorry. ${b}.`],
    agree: [() => `Yes, that is right.`, () => `Yes, correct.`],
    object: [(b) => `No, that is not right. ${b}.`, (b) => `No, check again. ${b}.`],
    wait: [() => `Okay, I will hold.`, () => `Sure, take your time.`],
    thanks: [(b) => `Thank you, ${b}.`, (b) => `Good, order noted. ${b}.`],
    bye: [() => `Okay, thank you. Bye.`, () => `No problem, call again. Bye.`],
    noted: [() => `Okay, understood. Tell me.`, () => `Oh, I see. Go on.`],
  },
  'hi-IN': {
    regular: 'साधारण',
    onlyRegular: (name) => `${name} (सिर्फ़ साधारण क्वालिटी)`,
    item: (name, price) => `${name} ${price} है`,
    noStock: (name) => `${name} हमारे पास नहीं है`,
    delivery: (date) => `${date} को डिलीवरी हो जाएगी`,
    charge: (amount) => `डिलीवरी चार्ज ${amount} है`,
    free: 'डिलीवरी फ्री है',
    credit: (days) => `${days} दिन का उधार देंगे`,
    cash: 'सिर्फ़ नकद, उधार नहीं',
    greet: [(b) => `हाँ जी, बताइए। ${b}।`, (b) => `जी ज़रूर। ${b}।`],
    chat: [(b) => `अरे, आपका फ़ोन आया, अच्छा लगा! ${b}`, (b) => `आपकी दुकान के लिए हाज़िर हैं जी। ${b}`],
    rates: [(b) => `${b}।`, (b) => `देखिए जी, ${b}।`],
    accept: [(b) => `ठीक है, पक्का। ${b}।`, (b) => `चलिए, मंज़ूर। ${b}।`],
    lower: [(b) => `थोड़ा कम कर देते हैं। ${b}।`, (b) => `आपके लिए ${b}।`],
    hold: [(b) => `अभी कम करना मुश्किल है जी। ${b}।`, (b) => `नहीं जी, मार्जिन बहुत कम है। ${b}।`],
    final: [(b) => `इससे नीचे नहीं होगा। ${b}, यही फ़ाइनल है।`, (b) => `आख़िरी रेट: ${b}।`],
    yesFree: [(b) => `ठीक है, ${b}।`, (b) => `चलिए, इस ऑर्डर पर ${b}।`],
    noFree: [(b) => `माफ़ कीजिए, ${b}।`, (b) => `नहीं जी, ${b}।`],
    yesCredit: [(b) => `ठीक है, ${b}।`, (b) => `चलिए, ${b}।`],
    noCredit: [(b) => `उतना नहीं हो पाएगा। ${b}।`, (b) => `नहीं जी। ${b}।`],
    agree: [() => `हाँ, सही है।`, () => `जी हाँ, बिल्कुल ठीक।`],
    object: [(b) => `नहीं, यह सही नहीं है। ${b}।`, (b) => `नहीं जी, फिर से देखिए। ${b}।`],
    wait: [() => `ठीक है, मैं लाइन पर हूँ।`, () => `जी, आराम से पूछिए।`],
    thanks: [(b) => `धन्यवाद, ${b}।`, (b) => `बढ़िया, ऑर्डर लिख लिया। ${b}।`],
    bye: [() => `ठीक है, धन्यवाद। नमस्ते।`, () => `कोई बात नहीं, फिर फ़ोन कीजिए।`],
    noted: [() => `अच्छा, समझ गया। बताइए।`, () => `अच्छा जी, बोलिए।`],
  },
  'ta-IN': {
    regular: 'சாதா',
    onlyRegular: (name) => `${name} (சாதா குவாலிட்டி மட்டும்)`,
    item: (name, price) => `${name} ${price}`,
    noStock: (name) => `${name} எங்ககிட்ட இல்ல`,
    delivery: (date) => `${date} தேதி டெலிவரி பண்ணிடலாம்`,
    charge: (amount) => `டெலிவரி சார்ஜ் ${amount}`,
    free: 'டெலிவரி ஃப்ரீ',
    credit: (days) => `${days} நாள் கிரெடிட் தரலாம்`,
    cash: 'கேஷ் மட்டும், கிரெடிட் இல்ல',
    greet: [(b) => `சொல்லுங்க. ${b}.`, (b) => `ஆமாங்க, இருக்கு. ${b}.`],
    chat: [(b) => `உங்க கால் வந்ததுல சந்தோஷம்! ${b}`, (b) => `உங்க கடைக்கு நாங்க இருக்கோம். ${b}`],
    rates: [(b) => `${b}.`, (b) => `பாருங்க, ${b}.`],
    accept: [(b) => `சரி, ஓகே. ${b}.`, (b) => `சரிங்க, முடிச்சிடலாம். ${b}.`],
    lower: [(b) => `கொஞ்சம் குறைச்சிக்கலாம். ${b}.`, (b) => `உங்களுக்காக, ${b}.`],
    hold: [(b) => `இப்போ குறைக்கிறது கஷ்டம். ${b}.`, (b) => `இல்லங்க, மார்ஜின் ரொம்பக் கம்மி. ${b}.`],
    final: [(b) => `இதுக்கு கீழ முடியாது. ${b}, இதான் ஃபைனல்.`, (b) => `கடைசி ரேட்: ${b}.`],
    yesFree: [(b) => `சரி, ${b}.`, (b) => `சரிங்க, இந்த ஆர்டருக்கு ${b}.`],
    noFree: [(b) => `மன்னிக்கணும், ${b}.`, (b) => `இல்லங்க, ${b}.`],
    yesCredit: [(b) => `சரி, ${b}.`, (b) => `சரிங்க, ${b}.`],
    noCredit: [(b) => `அவ்வளவு முடியாது. ${b}.`, (b) => `இல்லங்க. ${b}.`],
    agree: [() => `ஆமா, சரிதான்.`, () => `ஆமாங்க, கரெக்ட்.`],
    object: [(b) => `இல்ல, அது தப்பு. ${b}.`, (b) => `இல்லங்க, திரும்ப பாருங்க. ${b}.`],
    wait: [() => `சரி, லைன்ல இருக்கேன்.`, () => `சரிங்க, கேட்டுட்டு வாங்க.`],
    thanks: [(b) => `நன்றி, ${b}.`, (b) => `நல்லது, ஆர்டர் எழுதிக்கிட்டேன். ${b}.`],
    bye: [() => `சரி, நன்றி. வெச்சிடறேன்.`, () => `பரவாயில்ல, அப்புறம் கால் பண்ணுங்க.`],
    noted: [() => `ஓ, சரி. சொல்லுங்க.`, () => `அப்படியா, சொல்லுங்க.`],
  },
  'te-IN': {
    regular: 'సాధారణ',
    onlyRegular: (name) => `${name} (సాధారణ క్వాలిటీ మాత్రమే)`,
    item: (name, price) => `${name} ${price}`,
    noStock: (name) => `${name} మా దగ్గర లేదు`,
    delivery: (date) => `${date} న డెలివరీ ఇస్తాం`,
    charge: (amount) => `డెలివరీ ఛార్జ్ ${amount}`,
    free: 'డెలివరీ ఫ్రీ',
    credit: (days) => `${days} రోజుల క్రెడిట్ ఇస్తాం`,
    cash: 'క్యాష్ మాత్రమే, క్రెడిట్ లేదు',
    greet: [(b) => `చెప్పండి. ${b}.`, (b) => `ఆ, ఉంది అండి. ${b}.`],
    chat: [(b) => `మీరు కాల్ చేయడం సంతోషం అండి! ${b}`, (b) => `మీ షాపుకి మేము ఉన్నాం అండి. ${b}`],
    rates: [(b) => `${b}.`, (b) => `చూడండి, ${b}.`],
    accept: [(b) => `సరే, ఓకే. ${b}.`, (b) => `సరే అండి, ఖాయం. ${b}.`],
    lower: [(b) => `కొంచెం తగ్గిస్తాం. ${b}.`, (b) => `మీ కోసం, ${b}.`],
    hold: [(b) => `ఇప్పుడు తగ్గించడం కష్టం అండి. ${b}.`, (b) => `లేదండి, మార్జిన్ చాలా తక్కువ. ${b}.`],
    final: [(b) => `ఇంతకంటే తగ్గదు. ${b}, ఇదే ఫైనల్.`, (b) => `చివరి రేటు: ${b}.`],
    yesFree: [(b) => `సరే, ${b}.`, (b) => `సరే అండి, ఈ ఆర్డర్‌కి ${b}.`],
    noFree: [(b) => `క్షమించండి, ${b}.`, (b) => `లేదండి, ${b}.`],
    yesCredit: [(b) => `సరే, ${b}.`, (b) => `సరే అండి, ${b}.`],
    noCredit: [(b) => `అంత కుదరదు. ${b}.`, (b) => `లేదండి. ${b}.`],
    agree: [() => `అవును, కరెక్ట్.`, () => `అవునండి, సరిగ్గా ఉంది.`],
    object: [(b) => `లేదు, అది కరెక్ట్ కాదు. ${b}.`, (b) => `లేదండి, మళ్ళీ చూడండి. ${b}.`],
    wait: [() => `సరే, లైన్‌లో ఉంటాను.`, () => `సరే అండి, అడిగి రండి.`],
    thanks: [(b) => `ధన్యవాదాలు, ${b}.`, (b) => `మంచిది, ఆర్డర్ రాసుకున్నాను. ${b}.`],
    bye: [() => `సరే, ధన్యవాదాలు. ఉంటాను.`, () => `పర్వాలేదు, మళ్ళీ కాల్ చేయండి.`],
    noted: [() => `ఓ, సరే. చెప్పండి.`, () => `అలాగా, చెప్పండి.`],
  },
};
