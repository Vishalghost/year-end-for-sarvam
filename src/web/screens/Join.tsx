/*
 * The page a real supplier opens on a phone. It renders `SupplierView` field by field and knows
 * nothing about limits or other suppliers.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LANGUAGES, type Caption, type SupplierView } from '../../shared/types';
import { MicrophoneError, type Microphone } from '../audio/capture';
import type { Player } from '../audio/player';
import type { Connection, GoneReason, Turn } from '../data/client';
import { formatDate, formatRupees } from '../format';
import { SUPPLIER_TEXT, type SupplierText } from '../i18n';
import { useClientFor, useServices } from '../services';

type Phase = 'intro' | 'joining' | 'talking' | 'left';
type Problem = 'micRefused' | 'micUnavailable' | 'failed' | null;

/** Shown before the supplier's language is known. */
function InEveryLanguage({
  text,
}: {
  text: keyof SupplierText & ('connecting' | 'expired' | 'busy');
}) {
  return (
    <main className="page narrow" role="status">
      <h1>Bhav</h1>
      {LANGUAGES.map((language) => (
        <p key={language} lang={language}>
          {SUPPLIER_TEXT[language][text]}
        </p>
      ))}
    </main>
  );
}

/** A short window on what was said, kept at the newest line. */
function Talk({ captions, t }: { captions: Caption[]; t: SupplierText }) {
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [captions.length]);
  return (
    <ol className="talk" ref={box} tabIndex={0}>
      {captions.map((caption) => (
        <li key={caption.id} className={caption.from}>
          <span className="who">{caption.from === 'bhav' ? t.bhav : t.you}</span>
          <p>{caption.text}</p>
        </li>
      ))}
    </ol>
  );
}

export function Join({ token }: { token: string }) {
  const client = useClientFor(token);
  const { startMicrophone, createPlayer } = useServices();
  const [view, setView] = useState<SupplierView | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [gone, setGone] = useState<GoneReason | null>(null);
  const [turn, setTurn] = useState<Turn>('listening');
  const [phase, setPhase] = useState<Phase>('intro');
  const [micOn, setMicOn] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const [text, setText] = useState('');

  const mic = useRef<Microphone | null>(null);
  const player = useRef<Player | null>(null);
  const unsubscribeAudio = useRef<(() => void) | null>(null);
  const mounted = useRef(true);

  const release = () => {
    mic.current?.stop();
    mic.current = null;
    unsubscribeAudio.current?.();
    unsubscribeAudio.current = null;
    player.current?.close();
    player.current = null;
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      release();
    };
  }, []);

  useEffect(
    () =>
      client.subscribeSupplier(token, (event) => {
        if (event.type === 'view') setView(event.view);
        else if (event.type === 'turn') setTurn(event.turn);
        else if (event.type === 'connection') setConnection(event.state);
        else setGone(event.reason);
      }),
    [client, token],
  );

  const language = view?.supplier.language;
  useEffect(() => {
    if (!language) return;
    document.documentElement.lang = language;
    return () => {
      document.documentElement.lang = 'en';
    };
  }, [language]);

  const over = view?.status === 'ended' || view?.status === 'confirmed';
  useEffect(() => {
    if (over || gone) release();
  }, [over, gone]);

  const openMicrophone = async (): Promise<boolean> => {
    try {
      const started = await startMicrophone((pcm) => client.sendAudio(token, pcm));
      if (!mounted.current) {
        started.stop();
        return false;
      }
      mic.current = started;
      setMicOn(true);
      return true;
    } catch (error) {
      const refused = error instanceof MicrophoneError && error.reason === 'refused';
      setProblem(refused ? 'micRefused' : 'micUnavailable');
      return false;
    }
  };

  const join = async (withMicrophone: boolean) => {
    setProblem(null);
    setPhase('joining');
    release();
    setMicOn(false);
    // Made inside the tap, so that the browser allows sound.
    try {
      player.current = createPlayer();
    } catch {
      player.current = null; // No sound output: captions still work.
    }
    if (withMicrophone && !(await openMicrophone())) {
      release();
      setPhase('intro');
      return;
    }
    try {
      if (player.current) unsubscribeAudio.current = client.receiveAudio(token, player.current);
      await client.join(token);
      setPhase('talking');
    } catch {
      release();
      setProblem('failed');
      setPhase('intro');
    }
  };

  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    client.sendText(token, text.trim());
    setText('');
  };

  const leave = () => {
    client.leave(token);
    release();
    setPhase('left');
  };

  if (gone) return <InEveryLanguage text={gone === 'busy' ? 'busy' : 'expired'} />;
  if (!view) return <InEveryLanguage text="connecting" />;

  const lang = view.supplier.language;
  const t = SUPPLIER_TEXT[lang];
  const { offer, request } = view;
  const isExample = token.startsWith('example');

  const finished =
    view.status === 'confirmed'
      ? t.confirmed
      : phase === 'left'
        ? t.left
        : view.status === 'ended'
          ? t.over
          : null;

  return (
    <main className="page narrow join" lang={lang}>
      <header className="bar">
        <span className="wordmark">Bhav</span>
        {isExample && <span className="tag">{t.example}</span>}
      </header>

      {connection !== 'live' && (
        <p className="notice problem" role="status">
          {connection === 'connecting' ? t.connecting : t.reconnecting}
        </p>
      )}
      {problem && (
        <p className="notice problem" role="alert">
          {t[problem]}
        </p>
      )}

      {finished ? (
        <h1 role="status">{finished}</h1>
      ) : phase !== 'talking' ? (
        <>
          <h1>{t.title}</h1>
          {t.intro.map((sentence) => (
            <p key={sentence}>{sentence}</p>
          ))}
          <div className="buttons stacked">
            <button
              type="button"
              className="primary"
              disabled={phase === 'joining'}
              onClick={() => void join(true)}
            >
              {problem ? t.tryAgain : t.join}
            </button>
            <button type="button" disabled={phase === 'joining'} onClick={() => void join(false)}>
              {t.joinTyping}
            </button>
          </div>
          {phase === 'joining' && <p role="status">{t.joining}</p>}
        </>
      ) : (
        <>
          <p className={`turn ${turn}`} role="status">
            <span className="turn-mark" aria-hidden />
            {view.status === 'offer-ready'
              ? t.waitingOwner
              : turn === 'speaking'
                ? t.speaking
                : turn === 'thinking'
                  ? t.thinking
                  : t.listening}
          </p>
          {!micOn && (
            <p className="hint">
              {t.typingOnly}{' '}
              <button
                type="button"
                className="link"
                onClick={() => {
                  setProblem(null);
                  void openMicrophone();
                }}
              >
                {t.speakInstead}
              </button>
            </p>
          )}
        </>
      )}

      {phase === 'talking' && (
        <>
          <section aria-labelledby="said">
            <h2 id="said">{t.captions}</h2>
            <Talk captions={view.captions} t={t} />
          </section>

          <section aria-labelledby="terms">
            <h2 id="terms">{t.currentTerms}</h2>
            {!offer ? (
              <p>{t.noTerms}</p>
            ) : (
              <dl className="board">
                {request.items.map((item) => {
                  const line = offer.items.find((i) => i.itemId === item.id);
                  return (
                    <div className="board-row" key={item.id}>
                      <dt>
                        {item.localName[lang]}
                        <span className="per">{t.perUnit[item.unit]}</span>
                      </dt>
                      <dd>
                        {line?.available === false ? (
                          t.notAvailable
                        ) : line?.pricePaise != null ? (
                          <span className="price">{formatRupees(line.pricePaise)}</span>
                        ) : (
                          '–'
                        )}
                      </dd>
                    </div>
                  );
                })}
                <div className="board-row small">
                  <dt>{t.deliveryCharge}</dt>
                  <dd>
                    {offer.deliveryChargePaise === null
                      ? '–'
                      : offer.deliveryChargePaise === 0
                        ? t.free
                        : formatRupees(offer.deliveryChargePaise)}
                  </dd>
                </div>
                <div className="board-row small">
                  <dt>{t.deliveryDate}</dt>
                  <dd>{offer.deliveryDate ? formatDate(offer.deliveryDate, lang) : '–'}</dd>
                </div>
                <div className="board-row small">
                  <dt>{t.creditDays}</dt>
                  <dd>{offer.creditDays ?? '–'}</dd>
                </div>
              </dl>
            )}
          </section>
        </>
      )}
      <section aria-labelledby="wanted">
        <h2 id="wanted">{t.itemsWanted}</h2>
        <dl className="board">
          {request.items.map((item) => (
            <div className="board-row" key={item.id}>
              <dt>
                {item.localName[lang]}
                {item.quality && (
                  <span className="per" lang="en">
                    {item.quality}
                  </span>
                )}
              </dt>
              <dd>
                {item.quantity} {t.units[item.unit]}
              </dd>
            </div>
          ))}
          <div className="board-row small">
            <dt>{t.deliverBy}</dt>
            <dd>{formatDate(request.deliverBy, lang)}</dd>
          </div>
        </dl>
      </section>

      {phase === 'talking' && !finished && (
        <div className="dock">
          <form className="typed-row" onSubmit={send}>
            <input
              aria-label={t.typeLabel}
              placeholder={t.typeLabel}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <button type="submit" disabled={!text.trim()}>
              {t.send}
            </button>
          </form>
          <button type="button" className="leave" onClick={leave}>
            {t.leave}
          </button>
        </div>
      )}
    </main>
  );
}
