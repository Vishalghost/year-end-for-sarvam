import { useEffect, useRef } from 'react';
import type { BuyRequest, CallView, Caption } from '../../shared/types';
import { formatDate, formatRupees } from '../format';
import { LANGUAGE_NAMES } from '../languages';
import { statusWords } from '../status';
import { Price } from './parts';

export function Captions({ captions, lang }: { captions: Caption[]; lang: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [captions.length]);
  return (
    <div className="captions" ref={box} tabIndex={0} role="group" aria-label="Captions">
      <ol>
        {captions.map((caption) => (
          <li key={caption.id} className={caption.from}>
            <span className="who">{caption.from === 'bhav' ? 'Bhav' : 'Supplier'}</span>
            <p lang={lang}>{caption.text}</p>
            {lang !== 'en-IN' && caption.english && <p className="english">{caption.english}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function CallColumn({
  call,
  request,
  listening,
  canListen,
  example,
  onListen,
}: {
  call: CallView;
  request: BuyRequest;
  listening: boolean;
  canListen: boolean;
  example: boolean;
  onListen: () => void;
}) {
  const { supplier, offer, firstOffer } = call;
  return (
    <article className="call" aria-labelledby={`call-${supplier.id}`}>
      <header>
        <h3 id={`call-${supplier.id}`}>{supplier.name}</h3>
        <p className="meta">
          {LANGUAGE_NAMES[supplier.language]}
          <span className="tag">{supplier.kind === 'human' ? 'Real person' : 'Simulated'}</span>
        </p>
        <p className={`status ${call.status}`}>{statusWords(call)}</p>
      </header>

      <dl className="board">
        {request.items.map((item) => {
          const line = offer?.items.find((i) => i.itemId === item.id);
          const first = firstOffer?.items.find((i) => i.itemId === item.id);
          return (
            <div className="board-row" key={item.id}>
              <dt>
                {item.name}
                <span className="per">per {item.unit}</span>
              </dt>
              <dd>
                {line?.available === false ? (
                  <span className="problem-text">Not available</span>
                ) : line?.pricePaise != null ? (
                  <Price paise={line.pricePaise} earlier={first?.pricePaise ?? null} />
                ) : (
                  <span className="unknown">No price yet</span>
                )}
                {line?.qualityMatches === false && (
                  <span className="problem-text">Not the {item.quality} you asked for</span>
                )}
              </dd>
            </div>
          );
        })}
        <div className="board-row small">
          <dt>Delivery</dt>
          <dd>
            {offer?.deliveryChargePaise == null
              ? '–'
              : offer.deliveryChargePaise === 0
                ? 'Free'
                : formatRupees(offer.deliveryChargePaise)}
            {offer?.deliveryDate && `, ${formatDate(offer.deliveryDate)}`}
          </dd>
        </div>
        <div className="board-row small">
          <dt>Credit</dt>
          <dd>{offer?.creditDays == null ? '–' : `${offer.creditDays} days`}</dd>
        </div>
        <div className="board-row total">
          <dt>Total</dt>
          <dd>{call.totalPaise === null ? '–' : formatRupees(call.totalPaise)}</dd>
        </div>
      </dl>

      {canListen && (
        <>
          <button type="button" className="listen" aria-pressed={listening} onClick={onListen}>
            {listening ? 'Listening' : 'Listen'}{' '}
            <span className="visually-hidden">to {supplier.name}</span>
          </button>
          {listening && example && <p className="hint">The example has no sound.</p>}
        </>
      )}
      <Captions captions={call.captions} lang={supplier.language} />
    </article>
  );
}
