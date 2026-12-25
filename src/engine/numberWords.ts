/*
 * Number words in the four call languages, including English number words written in Indic scripts,
 * because speech is code-mixed. Keys are in the normalised form produced by `normalize`.
 */

const INVISIBLE = /\u00AD|\u200B|\u200C|\u200D|\u2060|\uFEFF/g;
const NUKTA = /\u093C|\u0C3C/g;
const CHANDRABINDU = /\u0901/g;
const DIGIT_ZEROS = [0x0966, 0x0be6, 0x0c66];
const INDIC_DIGIT = /[\u0966-\u096F\u0BE6-\u0BEF\u0C66-\u0C6F]/g;

const toAsciiDigit = (digit: string) => {
  const code = digit.charCodeAt(0);
  return String(code - DIGIT_ZEROS.find((zero) => code >= zero && code <= zero + 9)!);
};

/** Comparable form of a piece of text. Combining vowel signs and viramas are kept. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(INVISIBLE, '')
    .replace(NUKTA, '')
    .replace(CHANDRABINDU, '\u0902')
    .normalize('NFC')
    .toLowerCase()
    .replace(INDIC_DIGIT, toAsciiDigit)
    .replace(/(?<=\d),(?=\d{2,3}(?!\d))/g, '');
}

export type NumberWord =
  | { kind: 'value'; value: number }
  | { kind: 'scale'; value: number }
  /** साढ़े, सवा, पौने: changes the number that follows. */
  | { kind: 'before'; add: number }
  /** அரை, "half": adds to the number before. */
  | { kind: 'half' }
  | { kind: 'point' }
  | { kind: 'ordinal'; value: number }
  /** Says a quantity or number that this code will not work out. */
  | { kind: 'opaque' };

export const WORDS = new Map<string, NumberWord>();

const set = (word: string, meaning: NumberWord) => WORDS.set(normalize(word), meaning);
const value = (word: string, n: number) => set(word, { kind: 'value', value: n });
const list = (text: string) => text.trim().split(/\s+/);

/** Entries are in counting order from `first`; spellings of one number are joined by "|". */
const count = (text: string, first = 0, step = 1) =>
  list(text).forEach((spellings, index) =>
    spellings.split('|').forEach((word) => value(word, first + index * step)),
  );

// English
count(`zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen
  fifteen sixteen seventeen eighteen nineteen`);
count('twenty thirty forty|fourty fifty sixty seventy eighty ninety', 20, 10);

// Hindi, 0 to 99
count(`शून्य|ज़ीरो एक दो तीन चार पांच|पाच छह|छः|छे|छै सात आठ नौ दस ग्यारह बारह तेरह चौदह
  पंद्रह|पन्द्रह सोलह सत्रह अठारह|अट्ठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस|पचीस छब्बीस
  सत्ताईस|सताईस अट्ठाईस|अठ्ठाईस|अठाईस उनतीस|उन्तीस तीस इकतीस|इकत्तीस बत्तीस तैंतीस|तेतीस
  चौंतीस|चौतीस पैंतीस छत्तीस सैंतीस अड़तीस|अठतीस उनतालीस|उनचालीस चालीस इकतालीस बयालीस
  तैंतालीस|तेतालीस चवालीस|चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन
  तिरपन|त्रेपन चौवन|चौअन पचपन छप्पन सत्तावन अट्ठावन|अठावन|अठ्ठावन उनसठ साठ इकसठ बासठ
  तिरसठ|त्रेसठ चौंसठ|चौसठ पैंसठ छियासठ सड़सठ|सरसठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर
  चौहत्तर पचहत्तर|पिचहत्तर छिहत्तर सतहत्तर अठहत्तर उनासी|उन्यासी अस्सी इक्यासी बयासी तिरासी
  चौरासी पचासी छियासी सत्तासी अट्ठासी|अठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे
  छियानवे सत्तानवे अट्ठानवे|अठानवे निन्यानवे`);
value('डेढ़', 1.5);
value('ढाई', 2.5);
set('आधा', { kind: 'half' });
set('साढ़े', { kind: 'before', add: 0.5 });
set('सवा', { kind: 'before', add: 0.25 });
set('पौने', { kind: 'before', add: -0.25 });

// Tamil
count(`பூஜ்யம்|பூஜ்ஜியம்|சைபர் ஒன்று|ஒண்ணு|ஒரு இரண்டு|ரெண்டு மூன்று|மூணு நான்கு|நாலு
  ஐந்து|அஞ்சு ஆறு ஏழு எட்டு ஒன்பது பத்து பதினொன்று|பதினொண்ணு பன்னிரண்டு|பனிரெண்டு|பன்னெண்டு
  பதிமூன்று|பதிமூணு பதினான்கு|பதினாலு பதினைந்து|பதினஞ்சு பதினாறு பதினேழு பதினெட்டு
  பத்தொன்பது`);
count('இருபது முப்பது நாற்பது ஐம்பது|அம்பது அறுபது எழுபது எண்பது', 20, 10);
const TAMIL_UNITS: [string, number][] = [
  ['தொன்று', 1],
  ['தொண்ணு', 1],
  ['திரண்டு', 2],
  ['திரெண்டு', 2],
  ['துமூன்று', 3],
  ['திமூன்று', 3],
  ['துமூணு', 3],
  ['திமூணு', 3],
  ['துநான்கு', 4],
  ['திநான்கு', 4],
  ['துநாலு', 4],
  ['தினாலு', 4],
  ['தைந்து', 5],
  ['தஞ்சு', 5],
  ['தாறு', 6],
  ['தேழு', 7],
  ['தெட்டு', 8],
  ['தொன்பது', 9],
];
list('இருபத் முப்பத் நாற்பத் ஐம்பத் அம்பத் அறுபத் எழுபத் எண்பத்').forEach((stem, index) => {
  const ten = [20, 30, 40, 50, 50, 60, 70, 80][index]!;
  for (const whole of ['து', 'தி']) value(stem + whole, ten);
  for (const [ending, unit] of TAMIL_UNITS) value(stem + ending, ten + unit);
});
for (const whole of ['தொண்ணூறு', 'தொண்ணூற்று', 'தொண்ணூற்றி']) value(whole, 90);
list('றொன்று றிரண்டு றுமூன்று றுநான்கு றைந்து றாறு றேழு றெட்டு றொன்பது').forEach((ending, i) =>
  value('தொண்ணூற்' + ending, 91 + i),
);
count(
  `நூறு|நூற்று|நூற்றி இருநூறு|இருநூற்று|இருநூற்றி முன்னூறு|முந்நூறு|முன்னூற்று|முன்னூற்றி
  நானூறு|நானூற்று|நானூற்றி ஐநூறு|ஐநூற்று|ஐநூற்றி அறுநூறு|அறுநூற்று|அறுநூற்றி
  எழுநூறு|எழுநூற்று|எழுநூற்றி எண்ணூறு|எண்ணூற்று|எண்ணூற்றி தொள்ளாயிரம்|தொள்ளாயிரத்து`,
  100,
  100,
);
// "and a half" is often fused on: ஐம்பத்தெட்டரை is 58.5.
for (const [word, meaning] of [...WORDS]) {
  if (meaning.kind === 'value' && /[\u0B80-\u0BFF].*\u0BC1$/.test(word)) {
    value(word.slice(0, -1) + 'ரை', meaning.value + 0.5);
  }
}
set('அரை', { kind: 'half' });

// Telugu
count(`సున్నా ఒకటి|ఒక రెండు మూడు నాలుగు ఐదు|అయిదు ఆరు ఏడు ఎనిమిది తొమ్మిది పది పదకొండు పన్నెండు
  పదమూడు పద్నాలుగు|పధ్నాలుగు|పధ్నాల్గు పదిహేను|పదిహేన్ పదహారు పదిహేడు పద్దెనిమిది|పద్ధెనిమిది
  పంతొమ్మిది`);
count('ఇరవై|ఇరవయ్యి ముప్పై|ముప్ఫై నలభై యాభై|ఏభై|యాబై అరవై డెబ్బై|డెబ్భై ఎనభై|ఎనబై తొంభై', 20, 10);
for (const [word, meaning] of [...WORDS]) {
  if (meaning.kind === 'value' && /^[\u0C00-\u0C7F]+$/.test(word)) {
    value(word + 'న్నర', meaning.value + 0.5);
  }
}
value('నూట', 100);
value('నూటా', 100);
set('అర', { kind: 'half' });

// English number words in Indic scripts
count(
  `वन टू थ्री फोर फाइव|फ़ाइव सिक्स सेवन|सेवेन एट नाइन टेन इलेवन ट्वेल्व थर्टीन फोर्टीन फिफ्टीन
  सिक्सटीन सेवनटीन एटीन नाइनटीन`,
  1,
);
count('ट्वेंटी थर्टी फोर्टी फिफ्टी सिक्सटी सेवंटी|सेवेंटी एटी नाइंटी', 20, 10);
count(
  `ஒன் டூ த்ரீ ஃபோர் ஃபைவ்|பைவ் சிக்ஸ் செவன் எய்ட் நைன் டென் லெவன் ட்வெல்வ் தர்ட்டீன்
  ஃபோர்ட்டீன் ஃபிஃப்டீன்`,
  1,
);
count('ட்வெண்டி|ட்வென்டி தர்ட்டி ஃபார்ட்டி ஃபிஃப்டி சிக்ஸ்டி செவன்டி எய்ட்டி நைன்டி', 20, 10);
count('వన్ టూ త్రీ ఫోర్ ఫైవ్ సిక్స్ సెవెన్ ఎయిట్ నైన్ టెన్ లెవెన్ ట్వెల్వ్ థర్టీన్ ఫోర్టీన్ ఫిఫ్టీన్', 1);
count('ట్వంటీ థర్టీ ఫార్టీ ఫిఫ్టీ సిక్స్టీ సెవెంటీ ఎయిటీ నైంటీ', 20, 10);

const scales: [string, number][] = [
  ['hundred सौ हंड्रेड ஹண்ட்ரட் ஹன்ட்ரட் వంద వందల వందలు హండ్రెడ్', 100],
  ['thousand हज़ार थाउज़ेंड थाउजेंड ஆயிரம் ஆயிரத்து ஆயிரத்தி தௌசண்ட் వెయ్యి వేయి వేల వేలు థౌజండ్', 1000],
  ['lakh lakhs lac लाख லட்சம் లక్ష లక్షలు', 100_000],
  ['crore crores करोड़ கோடி కోటి కోట్లు', 10_000_000],
];
for (const [words, scale] of scales) {
  for (const word of list(words)) set(word, { kind: 'scale', value: scale });
}
for (const word of list('point पॉइंट प्वाइंट दशमलव புள்ளி பாயிண்ட் பாயின்ட் పాయింట్ దశాంశం')) {
  set(word, { kind: 'point' });
}
list(`first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth
  fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth`).forEach((word, i) =>
  set(word, { kind: 'ordinal', value: i + 1 }),
);
set('thirtieth', { kind: 'ordinal', value: 30 });
for (const word of list(`double triple twice thrice dozen dozens couple quarter percent million
  billion hundreds thousands दर्जन क्विंटल quintal हफ्ता हफ्ते सप्ताह महीना महीने week weeks
  fortnight month months வாரம் மாதம் టన్ను వారం వారాలు నెల డజను டஜன் முக்கால் கால்வாசி పావు
  प्रतिशत சதவீதம் శాతం डबल ட்ரிபிள்`)) {
  set(word, { kind: 'opaque' });
}

/* Case endings that can be glued to a Tamil or Telugu number: அறுபதுக்கு, యాభైకి. */
const SUFFIXES = list('க்கு க்கே க்கா க்குத் ா ே ோ னு ன்னு கி కి కు కే కా కి‌ ే ా ో లకు లకి కైతే').map(normalize);
const INDIC_END = /[\u0BC1\u0C41\u0C3F]$/;

/** Stems that mark a number even inside a word this table does not know. */
const HIDDEN = list(
  'हज़ार लाख करोड़ ஆயிர நூற ரெண்ட இருப முப்ப நாற்ப ஐம்ப அம்ப அறுப எழுப எண்ப தொண்ண பத்த லட்ச ' +
    'ఇరవ ముప్ప నలభ యాభ అరవై డెబ్బ ఎనభ తొంభ వంద వెయ్య లక్ష',
).map(normalize);

export function lookup(token: string): NumberWord | null {
  const exact = WORDS.get(token);
  if (exact) return exact;
  for (const suffix of SUFFIXES) {
    if (!token.endsWith(suffix) || token.length <= suffix.length) continue;
    const stem = token.slice(0, -suffix.length);
    const meaning =
      WORDS.get(stem) ??
      // The final u drops before a vowel sign: அறுபது + ா.
      (/^[\u0BBE-\u0BCC\u0C3E-\u0C4C]/.test(suffix)
        ? (WORDS.get(stem + '\u0BC1') ?? WORDS.get(stem + '\u0C41'))
        : undefined);
    if (meaning) return meaning;
  }
  if (HIDDEN.some((stem) => token.includes(stem))) return { kind: 'opaque' };
  // A known Tamil or Telugu number with an ending that is not understood.
  for (const [word, meaning] of WORDS) {
    if (word.length >= 3 && INDIC_END.test(word) && token.startsWith(word)) {
      return meaning.kind === 'value' ? { kind: 'opaque' } : null;
    }
  }
  return null;
}
