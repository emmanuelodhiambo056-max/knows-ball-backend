import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { searchFootballEntities, type FootballEntity } from '../data/footballEntities.ts';

interface AnswerAutocompleteProps {
  value: string;
  onChange: (val: string) => void;
  onSelectSuggestion: (suggestion: string) => void;
  disabled?: boolean;
  placeholder?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export function AnswerAutocomplete({
  value,
  onChange,
  onSelectSuggestion,
  disabled = false,
  placeholder = 'Start typing a name...',
  inputRef,
}: AnswerAutocompleteProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const suggestions = useMemo(() => {
    if (disabled) return [] as FootballEntity[];
    return searchFootballEntities(value, 7);
  }, [value, disabled]);

  useEffect(() => {
    setActiveIndex(-1);
    if (suggestions.length > 0 && value.trim().length >= 2 && !disabled) {
      setOpen(true);
    } else {
      setOpen(false);
    }
  }, [suggestions.length, value, disabled]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!open || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    } else if (e.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      e.preventDefault();
      const chosen = suggestions[activeIndex].name;
      onChange(chosen);
      setOpen(false);
      setActiveIndex(-1);
      onSelectSuggestion(chosen);
    } else if (e.key === 'Tab' && activeIndex >= 0 && suggestions[activeIndex]) {
      e.preventDefault();
      const chosen = suggestions[activeIndex].name;
      onChange(chosen);
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  function pick(name: string) {
    onChange(name);
    setOpen(false);
    setActiveIndex(-1);
    onSelectSuggestion(name);
  }

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => {
          if (suggestions.length > 0 && !disabled) setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        placeholder={placeholder}
        className="w-full px-3.5 py-2.5 text-sm bg-[#0a1116] border border-white/15 rounded-lg text-[#f1f5f2] placeholder:text-slate-500 focus:outline-none focus:border-emerald-400 disabled:opacity-50"
      />

      {open && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 bg-[#131f28] border border-white/15 rounded-lg shadow-xl overflow-hidden divide-y divide-white/[0.06] max-h-64 overflow-y-auto"
        >
          {suggestions.map((item, idx) => {
            const active = idx === activeIndex;
            return (
              <li key={`${item.kind}-${item.name}`} role="option" aria-selected={active}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(item.name);
                  }}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 text-sm transition-colors cursor-pointer ${
                    active ? 'bg-emerald-500/20 text-[#f1f5f2]' : 'text-slate-200 hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="font-medium truncate">{item.name}</span>
                  <span className="text-[11px] text-slate-400 shrink-0">{item.kind}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
