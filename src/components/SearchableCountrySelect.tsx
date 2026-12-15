import {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Check, ChevronDown, Globe, Search, X} from 'lucide-react';
import {INTERNATIONAL_LOCATIONS, WORLD_COUNTRIES} from '../lib/locations';

interface SearchableCountrySelectProps {
  id?: string;
  value: string;
  onSelect: (countryName: string) => void;
}

export function SearchableCountrySelect({
  id,
  value,
  onSelect,
}: SearchableCountrySelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const detailedSet = useMemo(
    () => new Set(INTERNATIONAL_LOCATIONS.map((c) => c.name.toLowerCase())),
    [],
  );

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 35);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open]);

  const filteredCountries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = !q
      ? WORLD_COUNTRIES
      : WORLD_COUNTRIES.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            item.dialCode.toLowerCase().includes(q),
        );

    return [...list].sort((a, b) => {
      const aName = a.name.toLowerCase();
      const bName = b.name.toLowerCase();
      if (q) {
        const aRank = aName === q ? 0 : aName.startsWith(q) ? 1 : 2;
        const bRank = bName === q ? 0 : bName.startsWith(q) ? 1 : 2;
        if (aRank !== bRank) return aRank - bRank;
      } else {
        // Put the currently selected country first, then detailed countries, then alphabetical
        const aSelected = aName === value.trim().toLowerCase() ? 0 : 1;
        const bSelected = bName === value.trim().toLowerCase() ? 0 : 1;
        if (aSelected !== bSelected) return aSelected - bSelected;
      }
      return a.name.localeCompare(b.name);
    });
  }, [query, value]);

  const trimmedQuery = query.trim();
  const hasExactMatch = WORLD_COUNTRIES.some(
    (c) => c.name.toLowerCase() === trimmedQuery.toLowerCase(),
  );

  const modalContent =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Select country"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setOpen(false);
              }
            }}
            className="fixed inset-0 z-[650] bg-slate-950/60 dark:bg-[#020617]/80 backdrop-blur-[1px] flex items-stretch sm:items-center justify-center p-0 sm:p-4"
          >
            <div className="bg-white dark:bg-[#0b162c] border-t sm:border border-slate-200 dark:border-[#1e3358] sm:rounded-xl w-full sm:max-w-md h-full sm:h-auto sm:max-h-[78dvh] flex flex-col overflow-hidden shadow-2xl">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1e3358] flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                    Select Country
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close country search"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#11203d] transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1e3358] bg-slate-50/70 dark:bg-[#071024] shrink-0 space-y-1.5">
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 pointer-events-none" />
                  <input
                    ref={inputRef}
                    type="search"
                    inputMode="search"
                    enterKeyHint="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search country name or dial code..."
                    className="w-full min-h-[42px] pl-9 pr-9 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        inputRef.current?.focus();
                      }}
                      aria-label="Clear country search"
                      className="absolute right-2 min-h-[32px] min-w-[32px] flex items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {filteredCountries.length} {filteredCountries.length === 1 ? 'country' : 'countries'}
                </p>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-100 dark:divide-[#1e3358]">
                {filteredCountries.map((countryItem) => {
                  const isSelected =
                    countryItem.name.toLowerCase() === value.trim().toLowerCase();
                  const hasDirectory = detailedSet.has(countryItem.name.toLowerCase());
                  return (
                    <button
                      key={countryItem.name}
                      type="button"
                      onClick={() => {
                        onSelect(countryItem.name);
                        setOpen(false);
                      }}
                      className={`w-full min-h-[46px] px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-50/80 dark:bg-[#11203d]'
                          : 'hover:bg-slate-50 dark:hover:bg-[#11203d]/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {countryItem.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {countryItem.dialCode}
                          {hasDirectory ? ' · Regional directory' : ''}
                        </p>
                      </div>
                      {isSelected && (
                        <Check className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                      )}
                    </button>
                  );
                })}

                {trimmedQuery.length >= 2 && !hasExactMatch && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(trimmedQuery);
                      setOpen(false);
                    }}
                    className="w-full min-h-[46px] px-4 py-2.5 text-left flex items-center justify-between gap-2 text-blue-700 dark:text-sky-400 hover:bg-blue-50/60 dark:hover:bg-[#11203d] transition-colors cursor-pointer"
                  >
                    <span className="text-sm font-medium truncate">
                      Use &ldquo;{trimmedQuery}&rdquo;
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                      Custom country
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        id={id}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2 text-left focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400 cursor-pointer"
      >
        <span className={`truncate ${value ? '' : 'text-slate-400 dark:text-slate-500'}`}>
          {value || 'Search or select country...'}
        </span>
        <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
      </button>
      {modalContent}
    </>
  );
}
