/* The words and numbers of the saved example. Every supplier in it is made up. */
import type { Language } from '../../shared/types';

/** Original words, then English. */
export type Line = [from: 'bhav' | 'supplier', text: string, english: string];

export interface Terms {
  /** Paise per unit: toor dal, then sunflower oil. null means they do not have it. */
  prices: [number, number | null];
  delivery: number;
  /** Days from today. */
  day: number;
  credit: number;
  qualityMatches?: boolean;
}

export interface Step {
  at: number;
  call: number;
  line?: Line;
  terms?: Terms;
  status?: 'talking' | 'offer-ready';
}

export const STEPS: Step[] = [
  {
    at: 500,
    call: 0,
    status: 'talking',
    line: [
      'bhav',
      'नमस्ते, मैं भाव हूँ, एक AI सहायक, और एक किराना दुकान की तरफ़ से बोल रहा हूँ। 50 किलो तूर दाल और 20 लीटर सूरजमुखी तेल का क्या भाव है?',
      'Hello, I am Bhav, an AI assistant calling for a kirana shop. What is your price for 50 kg toor dal and 20 litres sunflower oil?',
    ],
  },
  {
    at: 900,
    call: 1,
    status: 'talking',
    line: [
      'bhav',
      'வணக்கம், நான் பாவ், ஒரு AI உதவியாளர். ஒரு மளிகைக் கடைக்காக பேசுகிறேன். 50 கிலோ துவரம் பருப்பு, 20 லிட்டர் சூரியகாந்தி எண்ணெய் என்ன விலை?',
      'Hello, I am Bhav, an AI assistant calling for a grocery shop. What is the price of 50 kg toor dal and 20 litres sunflower oil?',
    ],
  },
  {
    at: 1300,
    call: 2,
    status: 'talking',
    line: [
      'bhav',
      'నమస్కారం, నేను భావ్, ఒక AI సహాయకుడిని. ఒక కిరాణా దుకాణం తరపున మాట్లాడుతున్నాను. 50 కిలోల కందిపప్పు, 20 లీటర్ల సన్‌ఫ్లవర్ నూనె ధర ఎంత?',
      'Hello, I am Bhav, an AI assistant calling for a grocery shop. What is the price of 50 kg toor dal and 20 litres sunflower oil?',
    ],
  },
  {
    at: 3500,
    call: 0,
    line: [
      'supplier',
      'दाल 142 रुपये किलो, तेल 145 रुपये लीटर। डिलीवरी के 200 रुपये, परसों पहुँचा देंगे।',
      'Dal is 142 rupees a kg, oil 145 a litre. Delivery is 200 rupees, we will bring it the day after tomorrow.',
    ],
    terms: { prices: [14200, 14500], delivery: 20000, day: 2, credit: 0 },
  },
  {
    at: 4600,
    call: 1,
    line: [
      'supplier',
      'பருப்பு கிலோ 138, எண்ணெய் லிட்டர் 139. டெலிவரி 150 ரூபாய், மூன்று நாளில் வரும்.',
      'Dal 138 a kg, oil 139 a litre. Delivery 150 rupees, it will come in three days.',
    ],
    terms: { prices: [13800, 13900], delivery: 15000, day: 3, credit: 0 },
  },
  {
    at: 5600,
    call: 2,
    line: [
      'supplier',
      'కందిపప్పు కిలో 140, కానీ ప్రీమియం లేదు, సాధారణ రకం ఉంది. నూనె స్టాక్ లేదు. రవాణా 100 రూపాయలు, రేపే పంపుతాం.',
      'Toor dal is 140 a kg, but no premium, only the regular grade. No oil in stock. Delivery 100 rupees, we can send it tomorrow.',
    ],
    terms: { prices: [14000, null], delivery: 10000, day: 1, credit: 0, qualityMatches: false },
  },
  {
    at: 7500,
    call: 0,
    line: [
      'bhav',
      'क्या आप दाल 132 और तेल 136 में दे सकते हैं?',
      'Could you do dal at 132 and oil at 136?',
    ],
  },
  {
    at: 10000,
    call: 0,
    line: [
      'supplier',
      'दाल 135 कर दूँगा, तेल 140। डिलीवरी फ़्री।',
      'I will make dal 135 and oil 140. Delivery free.',
    ],
    terms: { prices: [13500, 14000], delivery: 0, day: 2, credit: 0 },
  },
  {
    at: 11000,
    call: 1,
    line: [
      'bhav',
      'வேறு இடத்தில் மொத்தம் குறைவாக உள்ளது. பருப்பு 134, எண்ணெய் 137 முடியுமா?',
      'I have a lower total elsewhere. Can you do dal at 134 and oil at 137?',
    ],
  },
  {
    at: 13500,
    call: 1,
    line: [
      'supplier',
      'சரி, பருப்பு 134, எண்ணெய் 137. டெலிவரி 150 தான்.',
      'All right, dal 134 and oil 137. Delivery stays 150.',
    ],
    terms: { prices: [13400, 13700], delivery: 15000, day: 3, credit: 0 },
  },
  {
    at: 14500,
    call: 2,
    line: ['bhav', 'పప్పు 133కి ఇవ్వగలరా?', 'Can you give the dal at 133?'],
  },
  {
    at: 16500,
    call: 2,
    line: ['supplier', 'సరే, 133. రవాణా 100.', 'Fine, 133. Delivery 100.'],
    terms: { prices: [13300, null], delivery: 10000, day: 1, credit: 0, qualityMatches: false },
  },
  {
    at: 17500,
    call: 0,
    line: [
      'bhav',
      'अगर पैसे 7 दिन बाद दें, और दाल 132, तेल 136?',
      'With payment after 7 days, and dal at 132, oil at 136?',
    ],
  },
  {
    at: 20000,
    call: 0,
    line: ['supplier', 'ठीक है, 7 दिन चलेगा।', 'All right, 7 days is fine.'],
    terms: { prices: [13200, 13600], delivery: 0, day: 2, credit: 7 },
  },
  // Each offer is ready only after a read-back and a clear yes.
  {
    at: 21000,
    call: 0,
    line: [
      'bhav',
      'दोहराता हूँ: दाल 132, तेल 136, डिलीवरी मुफ़्त, परसों, पैसे 7 दिन बाद। सही है?',
      'To confirm: dal 132, oil 136, free delivery, the day after tomorrow, payment after 7 days. Is that right?',
    ],
  },
  {
    at: 22000,
    call: 0,
    status: 'offer-ready',
    line: ['supplier', 'हाँ, सही है।', 'Yes, that is right.'],
  },
  {
    at: 22500,
    call: 1,
    line: [
      'bhav',
      'உறுதி செய்கிறேன்: பருப்பு 134, எண்ணெய் 137, டெலிவரி 150, மூன்று நாளில், டெலிவரியின் போது பணம். சரியா?',
      'To confirm: dal 134, oil 137, delivery 150, in three days, payment on delivery. Is that right?',
    ],
  },
  {
    at: 23500,
    call: 1,
    status: 'offer-ready',
    line: ['supplier', 'ஆமா, சரிதான்.', 'Yes, that is correct.'],
  },
  {
    at: 24000,
    call: 2,
    line: [
      'bhav',
      'ఒకసారి సరిచూస్తాను: సాధారణ పప్పు 133, నూనె లేదు, రవాణా 100, రేపు, డెలివరీ సమయంలో చెల్లింపు. సరేనా?',
      'To confirm: regular dal 133, no oil, delivery 100, tomorrow, payment on delivery. Is that right?',
    ],
  },
  { at: 25000, call: 2, status: 'offer-ready', line: ['supplier', 'అవును, సరే.', 'Yes, agreed.'] },
];

/** A shorter run in which nobody agrees. */
export const NO_DEAL_ENDS = ['no-deal', 'not-available', 'supplier-left'] as const;

/** The human supplier's page: what Bhav and a sample supplier say, in each language. */
export const SUPPLIER_LINES: Record<Language, [string, string, string]> = {
  'en-IN': [
    'Hello, I am Bhav, an AI assistant calling for a shop. What is your price for these items?',
    'The dal is 142 rupees a kilo.',
    'Could you do 136 rupees a kilo?',
  ],
  'hi-IN': [
    'नमस्ते, मैं भाव हूँ, एक AI सहायक, और एक दुकान की तरफ़ से बोल रहा हूँ। इस सामान का क्या भाव है?',
    'दाल 142 रुपये किलो है।',
    'क्या आप 136 रुपये किलो में दे सकते हैं?',
  ],
  'ta-IN': [
    'வணக்கம், நான் பாவ், ஒரு AI உதவியாளர். ஒரு கடைக்காக பேசுகிறேன். இந்தப் பொருட்கள் என்ன விலை?',
    'பருப்பு கிலோ 142 ரூபாய்.',
    'கிலோ 136 ரூபாய்க்கு தர முடியுமா?',
  ],
  'te-IN': [
    'నమస్కారం, నేను భావ్, ఒక AI సహాయకుడిని. ఒక దుకాణం తరపున మాట్లాడుతున్నాను. ఈ సరుకుల ధర ఎంత?',
    'పప్పు కిలో 142 రూపాయలు.',
    'కిలో 136 రూపాయలకు ఇవ్వగలరా?',
  ],
};
