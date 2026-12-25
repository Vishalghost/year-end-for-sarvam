/* Small helpers for strict JSON schemas, and for reading what a model sends back. */
import { z } from 'zod';

export function nullable(type: 'string' | 'number' | 'integer' | 'boolean', values?: string[]) {
  return { type: [type, 'null'], ...(values ? { enum: [...values, null] } : {}) };
}

export function object(properties: Record<string, object>) {
  return {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

export function array(items: object) {
  return { type: 'array', items };
}

/** The outermost {...} in the reply, so that code fences or stray words do not matter. */
export function readJson(reply: string): unknown {
  if (typeof reply !== 'string') return null;
  try {
    return JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1));
  } catch {
    return null;
  }
}

/* Each field falls back to null on its own, so one bad value does not lose the whole turn. */
export const text = z.string().trim().min(1).max(80).nullable().catch(null);
export const flag = z.boolean().nullable().catch(null);
export const amount = z.number().min(0).max(1e8).nullable().catch(null);
export const days = z.number().int().min(0).max(365).nullable().catch(null);

/** Whole paise, or null. A price of nothing is not a price. */
export function toPaise(rupees: number | null): number | null {
  if (rupees === null) return null;
  return Math.round(rupees * 100);
}
