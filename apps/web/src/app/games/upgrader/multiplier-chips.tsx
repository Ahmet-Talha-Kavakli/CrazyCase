'use client';

interface Props {
  selected: number | null;
  onSelect: (mult: number | null) => void;
  disabled?: boolean;
}

const PRESETS = [1.5, 2, 5, 10, 20];

export function MultiplierChips({ selected, onSelect, disabled = false }: Props) {
  return (
    <div className="upgrader-mult">
      {PRESETS.map((m) => (
        <button
          key={m}
          type="button"
          data-active={selected === m}
          disabled={disabled}
          onClick={() => onSelect(selected === m ? null : m)}
          className="upgrader-mult__chip"
        >
          {m % 1 === 0 ? `${m}x` : `${m}x`}
        </button>
      ))}
    </div>
  );
}
