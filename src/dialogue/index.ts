/* The words side of Bhav: prompts, parsing, safe sentences and simulated suppliers. No network. */
export { fallbackText } from './fallback';
export { KIRANA_GOODS, lookupGood, type KiranaGood } from './goods';
export { ownerPrompt, parseOwnerRequest, type OwnerDraft, type OwnerDraftItem } from './owner';
export { understandPrompt, wordPrompt, type ChatMessage } from './prompts';
export { simulate, simulatedSuppliers, type SimState, type SimulatedPersona } from './simulate';
export { dropEchoes, parseUnderstood } from './understood';
