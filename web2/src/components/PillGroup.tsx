// Kompakte Auswahl aus wenigen Möglichkeiten (z. B. L/R, Einheit, Band): Knöpfe nebeneinander, der gewählte gefüllt.
// Platzsparender als IonSegment. Aussehen: .pill-group in controls.css.
interface Option<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface Props<T extends string> {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}

export default function PillGroup<T extends string>({ options, value, onChange, label, className = '' }: Props<T>) {
  return (
    <div className={`pill-group ${className}`} role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'active' : ''}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
