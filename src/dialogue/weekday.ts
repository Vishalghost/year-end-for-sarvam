/* Checking a model's date against the weekday the owner named. */
import { addDays, isDate } from './format';

/** Sunday first, as in Date.getUTCDay(). English, Hindi, Tamil, Telugu. */
const WEEKDAYS = [
  /\bsunday\b|रविवार|इतवार|ஞாயிற|ஞாயிறு|ఆదివార/iu,
  /\bmonday\b|सोमवार|திங்கள்|திங்கட்|సోమవార/iu,
  /\btuesday\b|मंगलवार|செவ்வாய்|మంగళవార/iu,
  /\bwednesday\b|बुधवार|புதன்|బుధవార/iu,
  /\bthursday\b|गुरुवार|गुरूवार|बृहस्पतिवार|வியாழ|గురువార/iu,
  /\bfriday\b|शुक्रवार|வெள்ளி|శుక్రవార/iu,
  /\bsaturday\b|शनिवार|சனிக்|சனி\b|శనివార/iu,
];

const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/**
 * The model's date, corrected to the next such day if the owner named one weekday and the model
 * picked another day or a past one. A date in the past is dropped.
 */
export function checkedDate(date: string | null, heard: string, today: string): string | null {
  const good = date && isDate(date) && date >= today ? date : null;
  const named = WEEKDAYS.flatMap((pattern, day) => (pattern.test(heard) ? [day] : []));
  if (named.length !== 1) return good;
  if (good && weekdayOf(good) === named[0]) return good;
  return addDays(today, (named[0]! - weekdayOf(today) + 7) % 7 || 7);
}
