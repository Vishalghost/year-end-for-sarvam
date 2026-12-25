/* Checks everything that comes from a browser. */
import { z } from 'zod';
import { LANGUAGES, MAX_ITEMS, UNITS } from '../../shared/types';

const language = z.enum(LANGUAGES);
const token = z.string().regex(/^[A-Za-z0-9_-]{20,40}$/);
/** One line of ordinary text: no control characters, no tags. */
const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}<>]+$/u);

const DAY_MS = 86_400_000;

const newRequest = (today: string) =>
  z.strictObject({
    ownerLanguage: language,
    items: z
      .array(
        z.strictObject({
          name: line(60),
          quantity: z.number().positive().max(10_000),
          unit: z.enum(UNITS),
          quality: line(40).nullable(),
          maxPricePaise: z.number().int().min(100).max(10_000_000),
        }),
      )
      .min(1)
      .max(MAX_ITEMS),
    deliverBy: z.iso.date().refine((date) => {
      const ahead = (Date.parse(date) - Date.parse(today)) / DAY_MS;
      return ahead >= 0 && ahead <= 60;
    }),
    creditDaysWanted: z.number().int().min(0).max(90),
  });

export const sessionInput = (today: string) =>
  z.strictObject({
    request: newRequest(today),
    suppliers: z
      .array(
        z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('simulated'), language }),
          z.strictObject({ kind: z.literal('human'), language, inviteToken: token }),
        ]),
      )
      .min(1)
      .max(3),
  });

export const inviteInput = z.strictObject({ language });
export const draftInput = z.strictObject({ text: z.string().trim().min(1).max(600) });
export const approveInput = z.strictObject({ supplierId: z.string().max(10) });

export const supplierMessage = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('join') }),
  z.strictObject({ type: z.literal('text'), text: z.string().max(500) }),
  z.strictObject({ type: z.literal('leave') }),
]);
export const captureMessage = z.strictObject({ type: z.literal('finish') });
export const ownerMessage = z.strictObject({ type: z.literal('leave') });
