import { useEffect, useRef, useState } from 'react';
import type { CallView, SessionView } from '../../shared/types';
import type { Connection, GoneReason } from '../data/client';
import { formatRupees } from '../format';
import { useClientFor, useServices } from '../services';
import { statusWords } from '../status';
import { CallColumn } from '../ui/CallColumn';
import { BusyNotice, ExampleTag } from '../ui/parts';
import { Offers, Summary } from './Offers';

/** One sentence about a call's offer, for screen readers. */
function describeOffer(view: SessionView, call: CallView): string {
  const prices = view.request.items.map((item) => {
    const line = call.offer?.items.find((i) => i.itemId === item.id);
    if (line?.available === false) return `${item.name} not available`;
    return line?.pricePaise == null
      ? ''
      : `${item.name} ${formatRupees(line.pricePaise)} per ${item.unit}`;
  });
  const total = call.totalPaise === null ? '' : `total ${formatRupees(call.totalPaise)}`;
  return `${call.supplier.name}: ${[...prices, total].filter(Boolean).join(', ')}.`;
}

/** Sentences for the offers that changed since the last view. */
function changedOffers(view: SessionView, seen: Map<string, string>): string {
  const changed: string[] = [];
  for (const call of view.calls) {
    if (!call.offer) continue;
    const sentence = describeOffer(view, call);
    if (seen.get(call.supplier.id) !== sentence) changed.push(sentence);
    seen.set(call.supplier.id, sentence);
  }
  return changed.join(' ');
}

export function Watch({ sessionId }: { sessionId: string }) {
  const client = useClientFor(sessionId);
  const { createPlayer } = useServices();
  const [view, setView] = useState<SessionView | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [gone, setGone] = useState<GoneReason | null>(null);
  const [shown, setShown] = useState(0);
  const [listening, setListening] = useState<string | null>(null);
  const audio = useRef<(() => void) | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [run, setRun] = useState(0);

  useEffect(() => {
    const seen = new Map<string, string>();
    return client.subscribeSession(sessionId, (event) => {
      if (event.type === 'view') {
        setView(event.view);
        const changed = changedOffers(event.view, seen);
        if (changed) setAnnouncement(changed);
      } else if (event.type === 'connection') setConnection(event.state);
      else setGone(event.reason);
    });
  }, [client, sessionId, run]);

  const replay = () => {
    stopListening();
    setListening(null);
    client.leaveSession(sessionId);
    setAnnouncement('');
    setRun((n) => n + 1);
  };

  const stop = () => {
    if (window.confirm('End every call and order nothing?')) client.leaveSession(sessionId);
  };

  const stopListening = () => {
    audio.current?.();
    audio.current = null;
  };
  useEffect(() => stopListening, []);

  const listen = (supplierId: string) => {
    stopListening();
    if (listening === supplierId) return setListening(null);
    // Made inside the tap, so that the browser allows sound.
    const player = createPlayer();
    const unsubscribe = client.listen(sessionId, supplierId, player);
    audio.current = () => {
      unsubscribe();
      player.close();
    };
    setListening(supplierId);
  };

  if (gone)
    return (
      <main className="page narrow">
        <h1>Bhav</h1>
        {gone === 'busy' ? (
          <BusyNotice />
        ) : (
          <>
            <p className="notice problem" role="alert">
              This session is over or the link has expired.
            </p>
            <a className="button" href="#/">
              Start a new order
            </a>
          </>
        )}
      </main>
    );

  if (!view)
    return (
      <main className="page narrow">
        <h1>Bhav</h1>
        <p role="status">Connecting.</p>
      </main>
    );

  const active = view.calls.some((c) => c.status === 'waiting' || c.status === 'talking');
  const chosen = view.chosenSupplierId !== null;
  const hasOffers = view.ranking.length > 0;
  const noDeal = !chosen && !active && !hasOffers;
  const heading = chosen
    ? 'Order approved'
    : noDeal
      ? 'No deal this time'
      : active
        ? 'Bhav is calling'
        : 'Choose an offer';
  const offers = !chosen && hasOffers && (
    <Offers key="offers" view={view} onApprove={(id) => client.approve(sessionId, id)} />
  );

  const calls = (
    <section key="calls" aria-labelledby="calls-heading">
      <h2 id="calls-heading">The calls</h2>
      <div className="switcher" role="group" aria-label="Show a call">
        {view.calls.map((call, index) => (
          <button
            type="button"
            key={call.supplier.id}
            aria-pressed={shown === index}
            onClick={() => setShown(index)}
          >
            <span className="switch-name">{call.supplier.name}</span>
            <span className="switch-detail">
              {call.totalPaise === null ? statusWords(call) : formatRupees(call.totalPaise)}
            </span>
          </button>
        ))}
      </div>
      <div className="calls">
        {view.calls.map((call, index) => (
          <div key={call.supplier.id} className={shown === index ? 'slot shown' : 'slot'}>
            <CallColumn
              call={call}
              request={view.request}
              example={view.example}
              canListen={call.status === 'talking' || call.status === 'offer-ready'}
              listening={listening === call.supplier.id}
              onListen={() => listen(call.supplier.id)}
            />
          </div>
        ))}
      </div>
    </section>
  );

  return (
    <main className="page">
      <header className="bar">
        <a href="#/" className="wordmark">
          Bhav
        </a>
        {view.example && (
          <span className="example-controls">
            <ExampleTag />
            <button type="button" className="link" onClick={replay}>
              Play again
            </button>
          </span>
        )}
      </header>
      <h1>{heading}</h1>
      {connection !== 'live' && (
        <p className="notice problem" role="status">
          {connection === 'connecting' ? 'Connecting.' : 'Connection lost. Reconnecting.'}
        </p>
      )}
      {active && hasOffers && !chosen && (
        <p className="notice">
          {view.ranking.length === 1 ? '1 offer is' : `${view.ranking.length} offers are`} ready.{' '}
          <button
            type="button"
            className="link"
            onClick={() => document.getElementById('offers')?.scrollIntoView()}
          >
            See offers
          </button>
        </p>
      )}
      {noDeal && (
        <section className="no-deal">
          <p>No supplier agreed. Nothing has been ordered.</p>
          <a className="button primary" href="#/">
            Start a new order
          </a>
        </section>
      )}
      {chosen && <Summary view={view} />}
      {!view.example && !chosen && !noDeal && (
        <p>
          <button type="button" className="link" onClick={stop}>
            Stop and order nothing
          </button>
        </p>
      )}
      {/* Offers come first once every call has finished. */}
      {active ? [calls, offers] : [offers, calls]}
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </main>
  );
}
