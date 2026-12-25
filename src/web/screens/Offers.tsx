import { useEffect, useRef, useState } from 'react';
import type { BuyRequest, CallView, Offer, SessionView } from '../../shared/types';
import { formatDate, formatQuantity, formatRupees } from '../format';

function problemsWith(request: BuyRequest, offer: Offer): string[] {
  const problems: string[] = [];
  for (const item of request.items) {
    const line = offer.items.find((i) => i.itemId === item.id);
    if (!line || line.available === false) problems.push(`Missing: ${item.name}`);
    else if (line.qualityMatches === false)
      problems.push(
        `${item.name}: offers ${line.qualityOffered ?? 'another grade'}, you asked for ${item.quality}`,
      );
  }
  if (offer.deliveryDate && offer.deliveryDate > request.deliverBy)
    problems.push(
      `Delivery ${formatDate(offer.deliveryDate)} is later than you wanted (${formatDate(request.deliverBy)})`,
    );
  if (offer.creditDays !== null && offer.creditDays < request.creditDaysWanted)
    problems.push(`Less credit than the ${request.creditDaysWanted} days you wanted`);
  return problems;
}

function Terms({ request, call }: { request: BuyRequest; call: CallView }) {
  const offer = call.offer!;
  return (
    <dl className="terms-list">
      {request.items.map((item) => {
        const line = offer.items.find((i) => i.itemId === item.id);
        return (
          <div key={item.id}>
            <dt>
              {item.name}, {formatQuantity(item.quantity, item.unit)}
            </dt>
            <dd>
              {line?.pricePaise != null && line.available !== false
                ? `${formatRupees(line.pricePaise)} per ${item.unit}`
                : 'Not available'}
              {line?.qualityOffered && `, ${line.qualityOffered}`}
            </dd>
          </div>
        );
      })}
      <div>
        <dt>Delivery charge</dt>
        <dd>{offer.deliveryChargePaise ? formatRupees(offer.deliveryChargePaise) : 'Free'}</dd>
      </div>
      <div>
        <dt>Delivery date</dt>
        <dd>{offer.deliveryDate ? formatDate(offer.deliveryDate) : 'Not said'}</dd>
      </div>
      <div>
        <dt>Credit</dt>
        <dd>{offer.creditDays ? `${offer.creditDays} days` : 'Pay on delivery'}</dd>
      </div>
    </dl>
  );
}

function Total({ call, best }: { call: CallView; best: boolean }) {
  const partial = call.offer?.items.some((i) => i.available === false);
  return (
    <div className="offer-total">
      <p>
        <strong className={`total-figure${partial ? ' partial' : best ? ' best' : ''}`}>
          {call.totalPaise === null ? 'Total not known' : formatRupees(call.totalPaise)}
        </strong>
        <span className="meta">{partial ? 'total for what they have' : 'total'}</span>
      </p>
      {call.savedPaise !== null && call.savedPaise > 0 && (
        <p className="saved">{formatRupees(call.savedPaise)} less than their first price</p>
      )}
    </div>
  );
}

export function Offers({
  view,
  onApprove,
}: {
  view: SessionView;
  onApprove: (supplierId: string) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState<{ id: string; terms: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (confirming) heading.current?.focus();
  }, [confirming]);

  const offers = view.ranking
    .map((id) => view.calls.find((call) => call.supplier.id === id))
    .filter((call): call is CallView => Boolean(call?.offer));

  const approve = async (id: string) => {
    setSending(true);
    setFailed(false);
    try {
      await onApprove(id);
    } catch {
      setFailed(true);
    }
    setSending(false);
    setConfirming(null);
  };

  return (
    <section className="offers" id="offers" aria-labelledby="offers-heading">
      <h2 id="offers-heading">Offers, best first</h2>
      {failed && (
        <p className="notice problem" role="alert">
          The approval did not go through. Check the offer and try again.
        </p>
      )}
      <ol>
        {offers.map((call, index) => {
          const { id, name } = call.supplier;
          const terms = JSON.stringify([call.offer, call.totalPaise]);
          const open = confirming?.id === id && confirming.terms === terms;
          return (
            <li key={id} className="offer">
              <h3>
                <span className="rank">{index + 1}.</span> {name}
              </h3>
              <Total call={call} best={index === 0} />
              {problemsWith(view.request, call.offer!).map((problem) => (
                <p key={problem} className="problem-text">
                  {problem}
                </p>
              ))}
              <Terms request={view.request} call={call} />
              {open ? (
                <div className="confirm" role="group" aria-labelledby={`confirm-${id}`}>
                  <h4 id={`confirm-${id}`} ref={heading} tabIndex={-1}>
                    Order from {name} on these terms?
                  </h4>
                  <Terms request={view.request} call={call} />
                  <p>
                    <strong>
                      Total {call.totalPaise === null ? '–' : formatRupees(call.totalPaise)}
                    </strong>
                  </p>
                  <p className="hint">No payment is taken on this page.</p>
                  <div className="buttons">
                    <button
                      type="button"
                      className="primary"
                      disabled={sending}
                      onClick={() => void approve(id)}
                    >
                      {sending ? 'Approving' : 'Yes, approve'}
                    </button>
                    <button type="button" onClick={() => setConfirming(null)}>
                      Go back
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {confirming?.id === id && (
                    <p className="problem-text" role="alert">
                      The terms changed. Check them again.
                    </p>
                  )}
                  <button
                    type="button"
                    className={index === 0 ? 'primary' : undefined}
                    onClick={() => setConfirming({ id, terms })}
                  >
                    Approve this offer <span className="visually-hidden">from {name}</span>
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function Summary({ view }: { view: SessionView }) {
  const call = view.calls.find((c) => c.supplier.id === view.chosenSupplierId);
  if (!call?.offer) return null;
  return (
    <section className="summary" aria-labelledby="summary-heading">
      <h2 id="summary-heading" role="status">
        You approved {call.supplier.name}
      </h2>
      <Total call={call} best />
      <Terms request={view.request} call={call} />
      <p>No payment has been taken. Pay your supplier as agreed.</p>
      <a className="button" href="#/">
        New order
      </a>
    </section>
  );
}
