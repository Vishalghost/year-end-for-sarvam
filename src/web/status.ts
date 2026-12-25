import type { CallView } from '../shared/types';

const ENDED: Record<NonNullable<CallView['endReason']>, string> = {
  'no-deal': 'No deal',
  'not-available': 'Does not have it',
  'supplier-left': 'Supplier left the call',
  'too-long': 'Call took too long',
  'not-chosen': 'Not chosen',
};

export function statusWords(call: Pick<CallView, 'status' | 'endReason'>): string {
  if (call.status === 'waiting') return 'Waiting to join';
  if (call.status === 'talking') return 'Bargaining now';
  if (call.status === 'offer-ready') return 'Offer ready';
  if (call.status === 'confirmed') return 'Order confirmed';
  return call.endReason ? ENDED[call.endReason] : 'Call ended';
}
