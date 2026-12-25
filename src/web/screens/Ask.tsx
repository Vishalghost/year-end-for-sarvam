import { Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LANGUAGES, MAX_ITEMS, UNITS, type Language, type Unit } from '../../shared/types';
import { ClientError, type NewSupplier, type SpokenDraft } from '../data/client';
import { applyDraft, emptyItem, validateForm, type FormFields, type ItemFields } from '../form';
import { todayInIndia } from '../format';
import { LANGUAGE_NAMES } from '../languages';
import { navigate } from '../router';
import { useServices } from '../services';
import { BusyNotice, ExampleTag, FieldError } from '../ui/parts';
import { useSpeak, type SpeakState } from '../ui/useSpeak';

const SPEAK_LABEL: Record<SpeakState['name'], string> = {
  idle: 'Speak',
  asking: 'Cancel',
  listening: 'Done speaking',
  thinking: 'Thinking',
  error: 'Speak',
};

const SPEAK_HINT: Record<Exclude<SpeakState['name'], 'error'>, string> = {
  idle: 'Say the items, quantity, your highest price and when you need them.',
  asking: 'Allow the microphone when your browser asks.',
  listening: 'Listening. Tap when you have finished.',
  thinking: 'Working out what you said.',
};

const PROBLEMS = {
  refused:
    'The microphone is blocked. Allow it in your browser’s site settings, or type your order.',
  unavailable: 'No microphone could be used here. Type your order instead.',
  failed: 'That did not work. Try again, or type your order.',
};

interface SupplierChoiceFields {
  kind: 'simulated' | 'human';
  language: Language;
  invite: { token: string; language: Language } | null;
}

export function Ask() {
  const { live } = useServices();
  const today = todayInIndia();
  const [form, setForm] = useState<FormFields>(() => ({
    items: [emptyItem()],
    deliverBy: '',
    creditDays: '0',
  }));
  const [suppliers, setSuppliers] = useState<SupplierChoiceFields[]>(() =>
    (['hi-IN', 'ta-IN', 'te-IN'] as const).map((language) => ({
      kind: 'simulated',
      language,
      invite: null,
    })),
  );
  const [submitted, setSubmitted] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startProblem, setStartProblem] = useState<'busy' | 'failed' | 'invite' | null>(null);
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const [filled, setFilled] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const onDraft = (draft: SpokenDraft) => {
    setForm((current) => applyDraft(current, draft));
    setFilled(true);
  };
  const speak = useSpeak(onDraft);
  const errors = submitted ? validateForm(form, today).errors : {};

  const setItem = (key: string, change: Partial<ItemFields>) =>
    setForm((current) => ({
      ...current,
      items: current.items.map((item) => (item.key === key ? { ...item, ...change } : item)),
    }));

  const setSupplier = (index: number, change: Partial<SupplierChoiceFields>) =>
    setSuppliers((current) => current.map((s, i) => (i === index ? { ...s, ...change } : s)));

  const invite = async (index: number, language: Language) => {
    setSupplier(index, { kind: 'human', language, invite: null });
    try {
      const { token } = await live.createInvite(language);
      setSuppliers((current) =>
        current.map((s, i) =>
          i === index && s.kind === 'human' && s.language === language
            ? { ...s, invite: { token, language } }
            : s,
        ),
      );
    } catch (error) {
      setSupplier(index, { kind: 'simulated' });
      setStartProblem(error instanceof ClientError && error.code === 'busy' ? 'busy' : 'invite');
    }
  };

  const readText = async () => {
    if (!text.trim()) return;
    setReading(true);
    try {
      onDraft(await live.draftFromText(text.trim()));
    } catch (error) {
      setStartProblem(error instanceof ClientError && error.code === 'busy' ? 'busy' : 'failed');
    }
    setReading(false);
  };

  // After a failed submit, take the owner to the first problem.
  const [focusRequest, setFocusRequest] = useState(0);
  useEffect(() => {
    if (focusRequest > 0)
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [focusRequest]);

  const waitingForLink = suppliers.some((s) => s.kind === 'human' && !s.invite);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const { request } = validateForm(form, today);
    if (!request) {
      setFocusRequest((n) => n + 1);
      return;
    }
    if (waitingForLink) return;
    setStarting(true);
    setStartProblem(null);
    const chosen: NewSupplier[] = suppliers.map((s) =>
      s.kind === 'human'
        ? { kind: 'human', language: s.language, inviteToken: s.invite!.token }
        : { kind: 'simulated', language: s.language },
    );
    try {
      const { sessionId } = await live.createSession({ request, suppliers: chosen });
      navigate(`/s/${sessionId}`);
    } catch (error) {
      setStartProblem(error instanceof ClientError && error.code === 'busy' ? 'busy' : 'failed');
      setStarting(false);
    }
  };

  const field = (name: string) => ({
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  });

  return (
    <main className="page narrow">
      <header className="masthead">
        <h1>Bhav</h1>
        <p className="lede">Bhav calls three suppliers and bargains the price for your shop.</p>
      </header>

      {live.mode === 'example' && (
        <p className="notice">
          <ExampleTag /> This build has no server. Starting the calls plays a saved example, not
          your order. <a href="#/s/example">Watch it now</a>
        </p>
      )}

      <section className="speak" aria-label="Say your order">
        <button
          type="button"
          className={`speak-button ${speak.state.name}`}
          onClick={speak.press}
          disabled={speak.state.name === 'thinking'}
        >
          {speak.state.name === 'listening' ? (
            <Square aria-hidden size={22} />
          ) : (
            <Mic aria-hidden size={22} />
          )}
          {SPEAK_LABEL[speak.state.name]}
        </button>
        <p className="hint" role="status">
          {speak.state.name === 'error' ? '' : SPEAK_HINT[speak.state.name]}
        </p>
        {speak.state.name === 'error' &&
          (speak.state.reason === 'busy' ? (
            <BusyNotice />
          ) : (
            <p className="notice problem" role="alert">
              {PROBLEMS[speak.state.reason]}
            </p>
          ))}

        <div className="typed">
          <label htmlFor="typed">Or type your order</label>
          <div className="typed-row">
            <textarea
              id="typed"
              rows={2}
              value={text}
              placeholder="50 kg toor dal under 135, by Friday"
              onChange={(event) => setText(event.target.value)}
            />
            <button type="button" onClick={readText} disabled={reading || !text.trim()}>
              {reading ? 'Reading' : 'Fill the form'}
            </button>
          </div>
        </div>
        {filled && (
          <p className="hint" role="status">
            {live.mode === 'example'
              ? 'Filled with a sample order. Check it below.'
              : 'Filled from your words. Check it below.'}
          </p>
        )}
      </section>

      <form ref={formRef} onSubmit={submit} noValidate>
        <h2>Your order</h2>
        {form.items.map((item, index) => (
          <fieldset key={item.key} className="item">
            <legend>Item {index + 1}</legend>
            <div className="grid">
              <div className="field wide">
                <label htmlFor={`${item.key}.name`}>Name</label>
                <input
                  id={`${item.key}.name`}
                  value={item.name}
                  onChange={(e) => setItem(item.key, { name: e.target.value })}
                  {...field(`${item.key}.name`)}
                />
                <FieldError id={`${item.key}.name-error`} message={errors[`${item.key}.name`]} />
              </div>
              <div className="field">
                <label htmlFor={`${item.key}.quantity`}>Quantity</label>
                <input
                  id={`${item.key}.quantity`}
                  inputMode="decimal"
                  value={item.quantity}
                  onChange={(e) => setItem(item.key, { quantity: e.target.value })}
                  {...field(`${item.key}.quantity`)}
                />
                <FieldError
                  id={`${item.key}.quantity-error`}
                  message={errors[`${item.key}.quantity`]}
                />
              </div>
              <div className="field">
                <label htmlFor={`${item.key}.unit`}>Unit</label>
                <select
                  id={`${item.key}.unit`}
                  value={item.unit}
                  onChange={(e) => setItem(item.key, { unit: e.target.value as Unit })}
                >
                  {UNITS.map((unit) => (
                    <option key={unit}>{unit}</option>
                  ))}
                </select>
              </div>
              <div className="field wide">
                <label htmlFor={`${item.key}.quality`}>Grade or brand (optional)</label>
                <input
                  id={`${item.key}.quality`}
                  value={item.quality}
                  onChange={(e) => setItem(item.key, { quality: e.target.value })}
                />
              </div>
              <div className="field wide">
                <label htmlFor={`${item.key}.maxPrice`}>
                  Highest price per {item.unit}, in rupees
                </label>
                <input
                  id={`${item.key}.maxPrice`}
                  inputMode="decimal"
                  value={item.maxPrice}
                  onChange={(e) => setItem(item.key, { maxPrice: e.target.value })}
                  {...field(`${item.key}.maxPrice`)}
                />
                <p className="hint">Bhav never tells suppliers your highest price.</p>
                <FieldError
                  id={`${item.key}.maxPrice-error`}
                  message={errors[`${item.key}.maxPrice`]}
                />
              </div>
            </div>
            {form.items.length > 1 && (
              <button
                type="button"
                className="link"
                onClick={() =>
                  setForm((f) => ({ ...f, items: f.items.filter((i) => i.key !== item.key) }))
                }
              >
                Remove item {index + 1}
              </button>
            )}
          </fieldset>
        ))}
        {form.items.length < MAX_ITEMS && (
          <button
            type="button"
            onClick={() => setForm((f) => ({ ...f, items: [...f.items, emptyItem()] }))}
          >
            Add another item
          </button>
        )}

        <div className="grid terms">
          <div className="field">
            <label htmlFor="deliverBy">Deliver by</label>
            <input
              id="deliverBy"
              type="date"
              min={today}
              value={form.deliverBy}
              onChange={(e) => setForm((f) => ({ ...f, deliverBy: e.target.value }))}
              {...field('deliverBy')}
            />
            <FieldError id="deliverBy-error" message={errors.deliverBy} />
          </div>
          <div className="field">
            <label htmlFor="creditDays">Credit days wanted</label>
            <input
              id="creditDays"
              inputMode="numeric"
              value={form.creditDays}
              onChange={(e) => setForm((f) => ({ ...f, creditDays: e.target.value }))}
              {...field('creditDays')}
            />
            <FieldError id="creditDays-error" message={errors.creditDays} />
          </div>
        </div>

        <h2>Who Bhav calls</h2>
        {suppliers.map((supplier, index) => (
          <fieldset key={index} className="supplier-choice">
            <legend>Supplier {index + 1}</legend>
            <div className="choices">
              <label className="radio">
                <input
                  type="radio"
                  name={`kind-${index}`}
                  checked={supplier.kind === 'simulated'}
                  onChange={() => setSupplier(index, { kind: 'simulated', invite: null })}
                />
                Simulated
              </label>
              <label className="radio">
                <input
                  type="radio"
                  name={`kind-${index}`}
                  checked={supplier.kind === 'human'}
                  onChange={() => void invite(index, supplier.language)}
                />
                Invite a real person
              </label>
              <label className="language">
                Speaks
                <select
                  value={supplier.language}
                  onChange={(e) => {
                    const language = e.target.value as Language;
                    if (supplier.kind === 'human') void invite(index, language);
                    else setSupplier(index, { language });
                  }}
                >
                  {LANGUAGES.map((language) => (
                    <option key={language} value={language}>
                      {LANGUAGE_NAMES[language]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {supplier.kind === 'human' &&
              (supplier.invite ? (
                <InviteLink token={supplier.invite.token} number={index + 1} />
              ) : (
                <p className="hint" role="status">
                  Making a link.
                </p>
              ))}
          </fieldset>
        ))}

        {startProblem === 'busy' && <BusyNotice />}
        {startProblem === 'failed' && (
          <p className="notice problem" role="alert">
            Could not reach Bhav. Check your connection and try again.
          </p>
        )}
        {startProblem === 'invite' && (
          <p className="notice problem" role="alert">
            Could not make an invite link. Try again.
          </p>
        )}
        {Object.keys(errors).length > 0 && (
          <p className="field-error" role="alert">
            Fix the marked fields to start the calls.
          </p>
        )}
        <button type="submit" className="primary start" disabled={starting || waitingForLink}>
          {starting ? 'Starting' : 'Start the calls'}
        </button>
      </form>
    </main>
  );
}

function InviteLink({ token, number }: { token: string; number: number }) {
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const url = `${window.location.origin}${window.location.pathname}#/join/${token}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  };
  return (
    <div className="invite">
      <input
        readOnly
        value={url}
        aria-label={`Invite link for supplier ${number}`}
        onFocus={(e) => e.target.select()}
      />
      <button type="button" onClick={copy}>
        Copy link
      </button>
      <p className="hint" role="status">
        {copied === 'yes' && 'Copied. Send it to your supplier.'}
        {copied === 'no' && 'Could not copy. Select the link and copy it.'}
      </p>
    </div>
  );
}
