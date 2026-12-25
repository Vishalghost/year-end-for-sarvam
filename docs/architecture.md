# How Bhav fits together

A kirana owner asks for up to 3 items. Bhav bargains with three suppliers at once, by voice, each in their own language (English, Hindi, Tamil, Telugu). The owner approves one offer.

**AI talks, code decides.** One supplier turn:

1. `server/sarvam` turns live speech into text (Saaras v4).
2. `dialogue` builds a prompt; `sarvam-105b-conversations` returns an `Understood` object. It is untrusted.
3. `engine` validates it and picks the next `Move`. Pure code.
4. `dialogue` builds a prompt to word that `Move`.
5. `engine.checkWording` confirms the sentence carries the right numbers. If not, `dialogue.fallbackText` is spoken instead.
6. `server/sarvam` streams the voice (Bulbul v4 Flash).

`server/session` joins these. All shapes are in `src/shared/types.ts`.

## Rules that must always hold

- Bhav never offers or accepts a unit price above `maxPricePaise`, and never says what the limit is.
- `maxPricePaise` never reaches a supplier page or a model prompt about a supplier. Only `PublicRequest` does.
- `betterOfferExists` is true only when another supplier in this request has a lower complete total.
- Bhav says it is an AI in its first sentence.
- An offer is ready for the owner only after a read-back and a clear yes to it. A changed term needs a new read-back.
- Unclear prices are asked again, never guessed.
- No order is confirmed without the owner choosing it.
- No audio is stored. The API key never leaves the server.

## Module contracts

### `src/engine/index.ts` (no network, no clock, no randomness; inputs are never mutated)

```ts
type EngineEvent =
  | { type: 'start' } | { type: 'heard'; understood: Understood } | { type: 'silence' }
  | { type: 'supplier-left' } | { type: 'owner-chose' } | { type: 'owner-passed' };
interface Context { today: string; bestOtherTotalPaise: number | null }

createNegotiation(request: BuyRequest): Negotiation      // plain JSON-safe state
next(state: Negotiation, event: EngineEvent, context: Context): { state: Negotiation; move: Move }
toPublicRequest(request: BuyRequest): PublicRequest
offerTotalPaise(request: BuyRequest, offer: Offer): number | null
savedPaise(request: BuyRequest, first: Offer | null, last: Offer | null): number | null
rankOffers(request: BuyRequest, offers: { supplierId: string; offer: Offer }[]): string[]
checkWording(text: string, move: Move, request: PublicRequest, language: Language): boolean
```

`Negotiation` exposes at least `status: CallStatus`, `offer`, `firstOffer`, `endReason`.

### `src/dialogue/index.ts` (no network)

```ts
type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };
understandPrompt(input: { request: PublicRequest; language: Language; lastMove: Move | null; heard: string; today: string })
  : { messages: ChatMessage[]; schema: object }
parseUnderstood(json: string, request: PublicRequest): Understood | null
wordPrompt(input: { move: Move; request: PublicRequest; language: Language; heard: string | null }): ChatMessage[]
fallbackText(move: Move, request: PublicRequest, language: Language): string   // en-IN doubles as the caption
ownerPrompt(input: { heard: string; today: string }): { messages: ChatMessage[]; schema: object }
parseOwnerRequest(json: string): OwnerDraft | null       // fields may be null; the owner completes the form
simulatedSuppliers: SimulatedPersona[]
simulate(persona, state, move, request, seed): { state; text: string; english: string; understood: Understood }
```

### `src/server/sarvam/index.ts`

Create one per server process, and run one process per ledger file: rate limits and the spend total live in memory.

```ts
loadConfig(env): SarvamConfig
createSarvam(config, deps?): {
  listen(options: { language: Language; onPartial(text): void; onFinal(text): void; onSpeechStart(): void; onError(error): void })
    : { send(pcm16k: Buffer): void; close(): void };
  chat(messages, options: { maxTokens; temperature?; signal? }): Promise<string>;
  chatJson(messages, schema, options): Promise<string>;
  speak(text, options: { language: Language; voice: string; signal? }): AsyncIterable<Buffer>;  // linear16, 16 kHz, mono
  toEnglish(text, from: Language): Promise<string>;
  spent(): number;
  spentToday(): number;  // since midnight in India
}
```

## Joining the engine to the rest

- If `next` returns the same `state` object it was given, nothing happened: do not speak the move.
- Pass only complete totals from other suppliers as `bestOtherTotalPaise`.
- `ask delivery-date` must say `deliverBy`, because a plain "yes" is recorded as that date. Asked a second time, it means their date is late.
- In a read-back or confirmation, `available: false` means "not in this offer". Do not name that item.
- While a call is `talking`, `offer` holds the supplier's asking prices, which may be above the limit.
- `checkWording` refuses unknown Latin-letter words in Hindi, Tamil and Telugu.
- A supplier who refuses every counter can estimate the limit: the last counter is 2% below it. Bhav never says it.

## `src/server/session`

- `Session.create(...)` then `start()`. It owns the calls, the approval and the view the screens show.
- A turn is hear, understand, decide, word, speak. The negotiation moves on only when Bhav starts to speak; more words before that restart the turn with everything said.
- The greeting, "who are you", read-back, hold and order are always prewritten. The model words the rest.
- An interrupted read-back cannot be agreed to: it is read again.
- An approval is refused while the supplier has said something that is not answered yet.
- No voice is bought for a call nobody is listening to.
- Simulated suppliers' prices come from fixed demo prices, or for other goods from the model's guess. Neither sees the owner's limit.

## `src/server/http`

- `hub.ts` holds sessions, invites and limits: daily credits, live sessions, and uses per visitor per hour. All in memory.
- `server.ts` serves the built app, `/api/*` (JSON) and `/ws/*`: `session/:id` (owner), `listen/:id/:supplier`, `supplier/:token`, `capture`. Binary messages are linear16, 16 kHz, mono.
- Ids and tokens are random, and whoever holds one may use it. They stop working when the session is forgotten.
- With no owner's screen open for 30 seconds the calls end, so an abandoned tab stops spending.
- Run one process only: limits and spending are held in memory.
