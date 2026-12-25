/*
 * Common kirana goods in the four languages. These names win over whatever a model suggests.
 *
 * `demoPriceRupees` is MADE UP, only so that simulated suppliers have something to bargain
 * around. It is not market data and must never be shown to an owner as a real price.
 */
import type { Language, Unit } from '../shared/types';

export interface KiranaGood {
  name: string;
  localName: Record<Language, string>;
  unit: Unit;
  demoPriceRupees: number;
  /** Other ways the same thing gets written or said. */
  aliases: string[];
}

function good(
  name: string,
  hi: string,
  ta: string,
  te: string,
  demoPriceRupees: number,
  aliases: string[] = [],
  unit: Unit = 'kg',
): KiranaGood {
  return {
    name,
    localName: { 'en-IN': name, 'hi-IN': hi, 'ta-IN': ta, 'te-IN': te },
    unit,
    demoPriceRupees,
    aliases,
  };
}

export const KIRANA_GOODS: readonly KiranaGood[] = [
  good('Rice', 'चावल', 'அரிசி', 'బియ్యం', 52, ['chawal', 'arisi', 'biyyam']),
  good('Basmati rice', 'बासमती चावल', 'பாஸ்மதி அரிசி', 'బాస్మతి బియ్యం', 110, ['basmati']),
  good('Wheat', 'गेहूँ', 'கோதுமை', 'గోధుమలు', 34, ['gehu', 'गेहूं']),
  good('Wheat flour', 'आटा', 'கோதுமை மாவு', 'గోధుమ పిండి', 42, ['atta', 'gehu atta']),
  good('Maida', 'मैदा', 'மைதா', 'మైదా', 40),
  good('Rava', 'सूजी', 'ரவை', 'రవ్వ', 45, ['sooji', 'suji', 'semolina', 'rawa']),
  good('Besan', 'बेसन', 'கடலை மாவு', 'శనగ పిండి', 90, ['gram flour']),
  good('Poha', 'पोहा', 'அவல்', 'అటుకులు', 55, ['aval', 'flattened rice']),
  good('Toor dal', 'तूर दाल', 'துவரம் பருப்பு', 'కందిపప్పు', 128, [
    'tur dal',
    'arhar dal',
    'toor dhal',
    'अरहर दाल',
  ]),
  good('Urad dal', 'उड़द दाल', 'உளுத்தம் பருப்பு', 'మినపప్పు', 130, ['urad dhal']),
  good('Moong dal', 'मूंग दाल', 'பாசிப் பருப்பு', 'పెసరపప్పు', 115, ['moong dhal']),
  good('Chana dal', 'चना दाल', 'கடலைப் பருப்பு', 'శనగపప్పు', 85, ['channa dal']),
  good('Masoor dal', 'मसूर दाल', 'மைசூர் பருப்பு', 'ఎర్ర పప్పు', 90),
  good('Chickpeas', 'काबुली चना', 'கொண்டைக்கடலை', 'కాబూలీ శనగలు', 100, ['kabuli chana', 'chole']),
  good('Green gram', 'साबुत मूंग', 'பச்சைப் பயறு', 'పెసలు', 105, ['whole moong']),
  good('Rajma', 'राजमा', 'ராஜ்மா', 'రాజ్మా', 130, ['kidney beans']),
  good('Groundnut', 'मूंगफली', 'நிலக்கடலை', 'వేరుశనగలు', 110, ['peanut', 'peanuts', 'groundnuts']),
  good('Sugar', 'चीनी', 'சர்க்கரை', 'చక్కెర', 44, ['cheeni', 'shakkar', 'शक्कर']),
  good('Jaggery', 'गुड़', 'வெல்லம்', 'బెల్లం', 65, ['gud', 'gur']),
  good('Salt', 'नमक', 'உப்பு', 'ఉప్పు', 22, ['namak']),
  good(
    'Sunflower oil',
    'सूरजमुखी तेल',
    'சூரியகாந்தி எண்ணெய்',
    'సన్‌ఫ్లవర్ నూనె',
    130,
    ['sunflower'],
    'litre',
  ),
  good('Groundnut oil', 'मूंगफली तेल', 'கடலை எண்ணெய்', 'వేరుశనగ నూనె', 180, ['peanut oil'], 'litre'),
  good('Mustard oil', 'सरसों तेल', 'கடுகு எண்ணெய்', 'ఆవ నూనె', 165, [], 'litre'),
  good('Coconut oil', 'नारियल तेल', 'தேங்காய் எண்ணெய்', 'కొబ్బరి నూనె', 260, [], 'litre'),
  good('Palm oil', 'पाम तेल', 'பாமாயில்', 'పామాయిల్', 115, ['palmolein'], 'litre'),
  good('Ghee', 'घी', 'நெய்', 'నెయ్యి', 580, [], 'litre'),
  good('Turmeric powder', 'हल्दी पाउडर', 'மஞ்சள் தூள்', 'పసుపు', 220, ['haldi', 'turmeric']),
  good('Chilli powder', 'लाल मिर्च पाउडर', 'மிளகாய் தூள்', 'కారం పొడి', 260, [
    'red chilli powder',
    'mirchi powder',
  ]),
  good('Coriander powder', 'धनिया पाउडर', 'மல்லித் தூள்', 'ధనియాల పొడి', 180, ['dhania powder']),
  good('Cumin', 'जीरा', 'சீரகம்', 'జీలకర్ర', 320, ['jeera', 'cumin seeds']),
  good('Mustard seeds', 'राई', 'கடுகு', 'ఆవాలు', 110, ['rai', 'mustard']),
  good('Black pepper', 'काली मिर्च', 'மிளகு', 'మిరియాలు', 650, ['pepper']),
  good('Fenugreek', 'मेथी दाना', 'வெந்தயம்', 'మెంతులు', 130, ['methi']),
  good('Tamarind', 'इमली', 'புளி', 'చింతపండు', 160, ['imli', 'puli']),
  good('Dry red chilli', 'सूखी लाल मिर्च', 'காய்ந்த மிளகாய்', 'ఎండు మిర్చి', 240, ['red chilli']),
  good('Tea powder', 'चाय पत्ती', 'டீ தூள்', 'టీ పొడి', 380, ['tea', 'chai patti']),
  good('Coffee powder', 'कॉफ़ी पाउडर', 'காபி தூள்', 'కాఫీ పొడి', 520, ['coffee']),
  good('Onion', 'प्याज़', 'வெங்காயம்', 'ఉల్లిపాయలు', 35, ['onions', 'pyaz', 'प्याज']),
  good('Potato', 'आलू', 'உருளைக்கிழங்கு', 'బంగాళాదుంపలు', 30, ['potatoes', 'aloo']),
  good('Garlic', 'लहसुन', 'பூண்டு', 'వెల్లుల్లి', 180, ['lahsun']),
  good('Vermicelli', 'सेवई', 'சேமியா', 'సేమియా', 75, ['semiya']),
  good('Bath soap', 'नहाने का साबुन', 'குளியல் சோப்', 'స్నానం సబ్బు', 35, ['soap'], 'piece'),
  good('Washing soap', 'कपड़े धोने का साबुन', 'துணி சோப்', 'బట్టల సబ్బు', 20, [], 'piece'),
];

function normalise(name: string): string {
  return name.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

const BY_NAME = new Map<string, KiranaGood>();
for (const item of KIRANA_GOODS) {
  for (const name of [...Object.values(item.localName), ...item.aliases]) {
    const key = normalise(name);
    if (!BY_NAME.has(key)) BY_NAME.set(key, item);
  }
}

/** Exact match on any name or alias, ignoring case and spacing. Never a partial match. */
export function lookupGood(name: string): KiranaGood | null {
  return BY_NAME.get(normalise(name)) ?? null;
}
