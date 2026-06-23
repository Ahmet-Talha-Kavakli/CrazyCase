'use client';

import { Flame, Zap, TrendingUp } from 'lucide-react';

export type Difficulty = 'easy' | 'medium' | 'hard';

interface Props {
  selected: Difficulty;
  onSelect: (d: Difficulty) => void;
  disabled?: boolean;
}

interface OptionMeta {
  id: Difficulty;
  label: string;
  band: string;
  edge: string;
  Icon: typeof Flame;
  accent: string;
}

const OPTIONS: OptionMeta[] = [
  { id: 'easy',   label: 'Sakin',  band: '0.6× – 1.6×', edge: '%5',  Icon: TrendingUp, accent: '#10b981' },
  { id: 'medium', label: 'Orta',   band: '0.3× – 3.0×', edge: '%8',  Icon: Zap,        accent: '#06b6d4' },
  { id: 'hard',   label: 'Çılgın', band: '0.1× – 8.0×', edge: '%12', Icon: Flame,      accent: '#f43f5e' },
];

export function DifficultySelector({ selected, onSelect, disabled = false }: Props) {
  return (
    <div className="contracts-diff">
      {OPTIONS.map((opt) => {
        const Icon = opt.Icon;
        const isActive = selected === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(opt.id)}
            data-active={isActive}
            className="contracts-diff__card"
            style={
              isActive
                ? {
                    background: `linear-gradient(135deg, ${opt.accent}22 0%, rgba(20,18,38,0.95) 70%)`,
                    borderColor: opt.accent,
                  }
                : undefined
            }
            aria-pressed={isActive}
          >
            <div className="contracts-diff__head">
              <Icon size={16} style={isActive ? { color: opt.accent } : undefined} aria-hidden />
              <strong>{opt.label}</strong>
            </div>
            <div className="contracts-diff__meta">
              <span>Aralık <em>{opt.band}</em></span>
              <span>House <em>{opt.edge}</em></span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
