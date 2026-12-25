/* How amounts, dates and quantities are written so that a voice reads them well. */
import type { Language, Unit } from '../shared/types';

/** 5800 -> "58", 5850 -> "58.50". One token, so a number check sees one number. */
export function rupeeDigits(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

export function money(paise: number, language: Language): string {
  const digits = rupeeDigits(paise);
  switch (language) {
    case 'en-IN':
      return `${digits} ${paise === 100 ? 'rupee' : 'rupees'}`;
    case 'hi-IN':
      return `${digits} ${paise === 100 ? 'रुपया' : 'रुपये'}`;
    case 'ta-IN':
      return `${digits} ரூபாய்`;
    case 'te-IN':
      return `${digits} ${paise === 100 ? 'రూపాయి' : 'రూపాయలు'}`;
  }
}

const UNIT_WORDS: Record<Language, Record<Unit, [one: string, many: string]>> = {
  'en-IN': { kg: ['kilo', 'kilos'], litre: ['litre', 'litres'], piece: ['piece', 'pieces'] },
  'hi-IN': { kg: ['किलो', 'किलो'], litre: ['लीटर', 'लीटर'], piece: ['पीस', 'पीस'] },
  'ta-IN': { kg: ['கிலோ', 'கிலோ'], litre: ['லிட்டர்', 'லிட்டர்'], piece: ['பீஸ்', 'பீஸ்'] },
  'te-IN': { kg: ['కిలో', 'కిలోల'], litre: ['లీటర్', 'లీటర్ల'], piece: ['పీస్', 'పీస్‌ల'] },
};

/** "58 rupees a kilo", "किलो ..." and so on. */
export function unitPrice(paise: number, unit: Unit, language: Language): string {
  const word = UNIT_WORDS[language][unit][0];
  const amount = money(paise, language);
  switch (language) {
    case 'en-IN':
      return `${amount} a ${word}`;
    case 'hi-IN':
      return unit === 'piece' ? `${amount} प्रति ${word}` : `${amount} ${word}`;
    default:
      return `${word} ${amount}`;
  }
}

export function quantity(amount: number, unit: Unit, language: Language): string {
  return `${amount} ${UNIT_WORDS[language][unit][amount === 1 ? 0 : 1]}`;
}

const PER_UNIT: Record<Language, Record<Unit, string>> = {
  'en-IN': { kg: 'per kilo', litre: 'per litre', piece: 'per piece' },
  'hi-IN': { kg: 'प्रति किलो', litre: 'प्रति लीटर', piece: 'प्रति पीस' },
  'ta-IN': { kg: 'கிலோவுக்கு', litre: 'லிட்டருக்கு', piece: 'பீஸுக்கு' },
  'te-IN': { kg: 'కిలోకి', litre: 'లీటరుకి', piece: 'పీస్‌కి' },
};

export function perUnit(units: Unit[], language: Language): string {
  return joinWords(
    [...new Set(units)].map((unit) => PER_UNIT[language][unit]),
    language,
  );
}

const AND: Record<Language, string> = {
  'en-IN': 'and',
  'hi-IN': 'और',
  'ta-IN': 'அப்புறம்',
  'te-IN': 'మరియు',
};

export function joinWords(words: string[], language: Language): string {
  if (words.length < 2) return words.join('');
  return `${words.slice(0, -1).join(', ')} ${AND[language]} ${words[words.length - 1]}`;
}

const MONTHS: Record<Language, string[]> = {
  'en-IN': [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  'hi-IN': [
    'जनवरी',
    'फ़रवरी',
    'मार्च',
    'अप्रैल',
    'मई',
    'जून',
    'जुलाई',
    'अगस्त',
    'सितंबर',
    'अक्तूबर',
    'नवंबर',
    'दिसंबर',
  ],
  'ta-IN': [
    'ஜனவரி',
    'பிப்ரவரி',
    'மார்ச்',
    'ஏப்ரல்',
    'மே',
    'ஜூன்',
    'ஜூலை',
    'ஆகஸ்ட்',
    'செப்டம்பர்',
    'அக்டோபர்',
    'நவம்பர்',
    'டிசம்பர்',
  ],
  'te-IN': [
    'జనవరి',
    'ఫిబ్రవరి',
    'మార్చి',
    'ఏప్రిల్',
    'మే',
    'జూన్',
    'జూలై',
    'ఆగస్టు',
    'సెప్టెంబర్',
    'అక్టోబర్',
    'నవంబర్',
    'డిసెంబర్',
  ],
};

/** True for a real calendar date written YYYY-MM-DD. */
export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function addDays(date: string, days: number): string {
  if (!isDate(date)) return date;
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** "28 December" in the given language. */
export function spokenDate(date: string, language: Language): string {
  if (!isDate(date)) return date;
  const [, month, day] = date.split('-');
  return `${Number(day)} ${MONTHS[language][Number(month) - 1]}`;
}
