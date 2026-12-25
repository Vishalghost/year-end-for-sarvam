import { formatRupees } from '../format';

/** The hero number. When it drops, the earlier price stands struck through beside it. */
export function Price({ paise, earlier }: { paise: number; earlier: number | null }) {
  const dropped = earlier !== null && earlier > paise;
  return (
    <span className="price-pair">
      {/* The key restarts the drop animation each time the number changes. */}
      <span key={paise} className={dropped ? 'price dropped' : 'price'}>
        {formatRupees(paise)}
      </span>
      {dropped && (
        <s className="earlier">
          <span className="visually-hidden">was </span>
          {formatRupees(earlier)}
        </s>
      )}
    </span>
  );
}

export function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p className="field-error" id={id}>
      {message}
    </p>
  );
}

export function BusyNotice() {
  return (
    <p className="notice problem" role="alert">
      Bhav is busy, or has reached today’s limit. <a href="#/s/example">Watch an example</a>
    </p>
  );
}

export function ExampleTag({ children = 'Example' }: { children?: string }) {
  return <span className="tag">{children}</span>;
}
