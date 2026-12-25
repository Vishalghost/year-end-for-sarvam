/*
 * The saved example. It implements `BhavClient` entirely in the browser, so it still works when
 * there is no server. Ids and tokens pick a scenario:
 *   sessions:  example, example-no-deal, example-reconnecting, example-busy, example-expired
 *   suppliers: example, example-en, example-hi, example-ta, example-te, example-busy,
 *              example-expired
 */
import {
  LANGUAGES,
  type BuyRequest,
  type Caption,
  type Language,
  type Offer,
  type SessionView,
  type Supplier,
  type SupplierView,
} from '../../shared/types';
import { addDays, todayInIndia } from '../format';
import {
  ClientError,
  type BhavClient,
  type SessionEvent,
  type SpokenDraft,
  type SupplierEvent,
} from './client';
import { NO_DEAL_ENDS, STEPS, SUPPLIER_LINES, type Step, type Terms } from './script';

export const EXAMPLE_SESSION = 'example';

function exampleRequest(today: string): BuyRequest {
  return {
    id: EXAMPLE_SESSION,
    ownerLanguage: 'en-IN',
    items: [
      {
        id: 'dal',
        name: 'Toor dal',
        localName: {
          'en-IN': 'Toor dal',
          'hi-IN': 'तूर दाल',
          'ta-IN': 'துவரம் பருப்பு',
          'te-IN': 'కందిపప్పు',
        },
        quantity: 50,
        unit: 'kg',
        quality: 'Premium',
        maxPricePaise: 13500,
      },
      {
        id: 'oil',
        name: 'Sunflower oil',
        localName: {
          'en-IN': 'Sunflower oil',
          'hi-IN': 'सूरजमुखी तेल',
          'ta-IN': 'சூரியகாந்தி எண்ணெய்',
          'te-IN': 'సన్‌ఫ్లవర్ నూనె',
        },
        quantity: 20,
        unit: 'litre',
        quality: null,
        maxPricePaise: 14000,
      },
    ],
    deliverBy: addDays(today, 2),
    creditDaysWanted: 7,
  };
}

const SUPPLIERS: Supplier[] = [
  { id: 'gupta', name: 'Gupta Traders', language: 'hi-IN', kind: 'simulated' },
  { id: 'murugan', name: 'Murugan Stores', language: 'ta-IN', kind: 'simulated' },
  { id: 'lakshmi', name: 'Lakshmi Agencies', language: 'te-IN', kind: 'simulated' },
];

function toOffer(terms: Terms, today: string): Offer {
  return {
    items: ['dal', 'oil'].map((itemId, index) => {
      const price = terms.prices[index] ?? null;
      const asked = itemId === 'dal';
      return {
        itemId,
        available: price !== null,
        pricePaise: price,
        qualityOffered: asked ? (terms.qualityMatches === false ? 'Regular' : 'Premium') : null,
        qualityMatches: asked && price !== null ? (terms.qualityMatches ?? true) : null,
      };
    }),
    deliveryChargePaise: terms.delivery,
    deliveryDate: addDays(today, terms.day),
    creditDays: terms.credit,
  };
}

function totalOf(request: BuyRequest, offer: Offer): number {
  return offer.items.reduce((sum, line) => {
    const item = request.items.find((i) => i.id === line.itemId);
    return sum + (item && line.pricePaise !== null ? item.quantity * line.pricePaise : 0);
  }, offer.deliveryChargePaise ?? 0);
}

/** Complete offers first, then lower totals. The real ranking comes from the engine. */
function rank(view: SessionView): string[] {
  const missing = (offer: Offer) => offer.items.filter((i) => i.available === false).length;
  return view.calls
    .filter((call) => call.status === 'offer-ready' || call.status === 'confirmed')
    .sort(
      (a, b) => missing(a.offer!) - missing(b.offer!) || (a.totalPaise ?? 0) - (b.totalPaise ?? 0),
    )
    .map((call) => call.supplier.id);
}

function createSession(id: string, today: string, speed: number) {
  const view: SessionView = {
    id,
    request: exampleRequest(today),
    calls: SUPPLIERS.map((supplier) => ({
      supplier,
      status: 'waiting',
      captions: [],
      offer: null,
      firstOffer: null,
      totalPaise: null,
      savedPaise: null,
      endReason: null,
    })),
    ranking: [],
    chosenSupplierId: null,
    example: true,
  };
  const listeners = new Set<(event: SessionEvent) => void>();
  const timers: ReturnType<typeof setTimeout>[] = [];
  let started = false;
  let captionCount = 0;

  const emit = (event: SessionEvent) => listeners.forEach((listener) => listener(event));
  const publish = () => {
    view.ranking = rank(view);
    emit({ type: 'view', view: structuredClone(view) });
  };
  const after = (ms: number, run: () => void) => timers.push(setTimeout(run, ms / speed));

  const apply = (step: Step) => {
    const call = view.calls[step.call]!;
    if (step.status) call.status = step.status;
    if (step.line) {
      const [from, text, english] = step.line;
      captionCount += 1;
      const caption: Caption = {
        id: `c${captionCount}`,
        from,
        text,
        english,
        at: new Date().toISOString(),
      };
      call.captions.push(caption);
    }
    if (step.terms) {
      call.offer = toOffer(step.terms, today);
      call.firstOffer ??= call.offer;
      call.totalPaise = totalOf(view.request, call.offer);
      const saved = totalOf(view.request, call.firstOffer) - call.totalPaise;
      call.savedPaise = saved > 0 ? saved : null;
    }
    publish();
  };

  const start = () => {
    if (started) return;
    started = true;
    if (id === 'example-no-deal') {
      STEPS.slice(0, 3).forEach((step) => after(step.at, () => apply(step)));
      NO_DEAL_ENDS.forEach((reason, index) =>
        after(3000 + index * 800, () => {
          const call = view.calls[index]!;
          call.status = 'ended';
          call.endReason = reason;
          publish();
        }),
      );
      return;
    }
    STEPS.forEach((step) => after(step.at, () => apply(step)));
    if (id === 'example-reconnecting') {
      after(6000, () => {
        timers.forEach(clearTimeout);
        emit({ type: 'connection', state: 'reconnecting' });
      });
    }
  };

  return {
    subscribe(listener: (event: SessionEvent) => void) {
      listeners.add(listener);
      listener({ type: 'connection', state: 'live' });
      listener({ type: 'view', view: structuredClone(view) });
      start();
      return () => {
        listeners.delete(listener);
      };
    },
    approve(supplierId: string) {
      const chosen = view.calls.find((call) => call.supplier.id === supplierId);
      if (chosen?.status !== 'offer-ready') throw new ClientError('expired');
      timers.forEach(clearTimeout);
      view.chosenSupplierId = supplierId;
      for (const call of view.calls) {
        if (call === chosen) call.status = 'confirmed';
        else {
          call.status = 'ended';
          call.endReason = 'not-chosen';
        }
      }
      publish();
    },
    stop() {
      timers.forEach(clearTimeout);
    },
  };
}

function createSupplierSession(token: string, today: string, speed: number) {
  const suffix = token.split('-')[1];
  const language: Language = LANGUAGES.find((l) => l.startsWith(`${suffix}-`)) ?? 'hi-IN';
  const full = exampleRequest(today);
  // Built field by field: the owner's limit must never be copied here.
  const view: SupplierView = {
    supplier: { id: 'invited', name: 'Sample supplier', language, kind: 'human' },
    request: {
      items: full.items.map(({ id, name, localName, quantity, unit, quality }) => ({
        id,
        name,
        localName,
        quantity,
        unit,
        quality,
      })),
      deliverBy: full.deliverBy,
    },
    status: 'waiting',
    captions: [],
    offer: null,
  };
  const listeners = new Set<(event: SupplierEvent) => void>();
  const timers: ReturnType<typeof setTimeout>[] = [];
  const emit = (event: SupplierEvent) => listeners.forEach((listener) => listener(event));
  const publish = () => emit({ type: 'view', view: structuredClone(view) });
  const after = (ms: number, run: () => void) => timers.push(setTimeout(run, ms / speed));
  let count = 0;
  const say = (from: Caption['from'], text: string) => {
    count += 1;
    view.captions.push({ id: `s${count}`, from, text, english: null, at: '' });
    publish();
  };
  const [greeting, reply, counter] = SUPPLIER_LINES[language];

  const stop = () => timers.splice(0).forEach(clearTimeout);

  return {
    subscribe(listener: (event: SupplierEvent) => void) {
      listeners.add(listener);
      listener({ type: 'connection', state: 'live' });
      listener({ type: 'view', view: structuredClone(view) });
      return () => {
        listeners.delete(listener);
      };
    },
    join() {
      stop();
      view.status = 'talking';
      view.captions = [];
      view.offer = null;
      publish();
      emit({ type: 'turn', turn: 'speaking' });
      say('bhav', greeting);
      after(3000, () => emit({ type: 'turn', turn: 'listening' }));
      after(6000, () => {
        say('supplier', reply);
        emit({ type: 'turn', turn: 'thinking' });
      });
      after(7500, () => {
        view.offer = {
          items: view.request.items.map((item, index) => ({
            itemId: item.id,
            available: index === 0 ? true : null,
            pricePaise: index === 0 ? 14200 : null,
            qualityOffered: null,
            qualityMatches: null,
          })),
          deliveryChargePaise: null,
          deliveryDate: null,
          creditDays: null,
        };
        say('bhav', counter);
        emit({ type: 'turn', turn: 'speaking' });
      });
      after(10000, () => emit({ type: 'turn', turn: 'listening' }));
    },
    type(text: string) {
      say('supplier', text);
    },
    stop,
    leave() {
      stop();
      view.status = 'ended';
      publish();
    },
  };
}

const SAMPLE_DRAFT: Omit<SpokenDraft, 'deliverBy'> = {
  items: [
    { name: 'Toor dal', quantity: 50, unit: 'kg', quality: 'Premium', maxPricePaise: 13500 },
    { name: 'Sunflower oil', quantity: 20, unit: 'litre', quality: null, maxPricePaise: 14000 },
  ],
  creditDaysWanted: 7,
};

export function createExampleClient({
  speed = 1,
  today = todayInIndia(),
}: { speed?: number; today?: string } = {}): BhavClient {
  const sessions = new Map<string, ReturnType<typeof createSession>>();
  const suppliers = new Map<string, ReturnType<typeof createSupplierSession>>();
  const sessionIds = [EXAMPLE_SESSION, 'example-no-deal', 'example-reconnecting'];
  const tokens = [EXAMPLE_SESSION, ...['en', 'hi', 'ta', 'te'].map((l) => `example-${l}`)];

  const session = (id: string) => {
    let found = sessions.get(id);
    if (!found) sessions.set(id, (found = createSession(id, today, speed)));
    return found;
  };
  const supplier = (token: string) => {
    let found = suppliers.get(token);
    if (!found) suppliers.set(token, (found = createSupplierSession(token, today, speed)));
    return found;
  };
  const sample: SpokenDraft = { ...SAMPLE_DRAFT, deliverBy: addDays(today, 2) };
  const delay = <T>(value: T) =>
    new Promise<T>((resolve) => setTimeout(() => resolve(value), 600 / speed));

  return {
    mode: 'example',
    captureRequest: async () => ({
      send: () => {},
      finish: () => delay(sample),
      cancel: () => {},
    }),
    draftFromText: () => delay(sample),
    createInvite: async (language) => ({ token: `example-${language.slice(0, 2)}` }),
    createSession: async () => {
      // Start the replay from the beginning.
      sessions.get(EXAMPLE_SESSION)?.stop();
      sessions.delete(EXAMPLE_SESSION);
      return { sessionId: EXAMPLE_SESSION };
    },
    subscribeSession(id, listener) {
      if (sessionIds.includes(id)) return session(id).subscribe(listener);
      listener({ type: 'gone', reason: id === 'example-busy' ? 'busy' : 'expired' });
      return () => {};
    },
    listen: () => () => {},
    approve: async (id, supplierId) => session(id).approve(supplierId),
    leaveSession(id) {
      sessions.get(id)?.stop();
      sessions.delete(id);
    },
    subscribeSupplier(token, listener) {
      if (tokens.includes(token)) return supplier(token).subscribe(listener);
      listener({ type: 'gone', reason: token === 'example-busy' ? 'busy' : 'expired' });
      return () => {};
    },
    join: async (token) => supplier(token).join(),
    sendAudio: () => {},
    sendText: (token, text) => supplier(token).type(text),
    receiveAudio: () => () => {},
    leave: (token) => supplier(token).leave(),
  };
}
