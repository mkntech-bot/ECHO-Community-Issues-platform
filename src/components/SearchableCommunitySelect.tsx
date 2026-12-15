import {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Check, ChevronDown, Loader2, MapPin, Search, X} from 'lucide-react';
import {getCommunitiesForRegion, type RegionCommunityOption} from '../lib/locations';
import {searchInternationalPlaces, type GeocodeResult} from '../lib/echoLogic';

export interface CommunitySelection {
  community: string;
  region?: string;
  district?: string;
  lat?: number;
  lng?: number;
}

interface SearchableCommunitySelectProps {
  id?: string;
  country: string;
  region: string;
  district: string;
  value: string;
  onSelect: (selection: CommunitySelection) => void;
}

export function SearchableCommunitySelect({
  id,
  country,
  region,
  district,
  value,
  onSelect,
}: SearchableCommunitySelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [geoResults, setGeoResults] = useState<GeocodeResult[]>([]);
  const [geoLoading, setGeoLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const regionCommunities = useMemo(
    () => getCommunitiesForRegion(country, region),
    [country, region],
  );

  // Focus search input when sheet opens so mobile keyboards appear immediately
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setGeoResults([]);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 35);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Capture Escape so closing this picker does not close parent modals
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

  // Live OpenStreetMap place lookup when typing >= 2 characters
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setGeoResults([]);
      setGeoLoading(false);
      return;
    }

    let cancelled = false;
    setGeoLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const searchTerm = [trimmed, region, country].filter(Boolean).join(', ');
        const rows = await searchInternationalPlaces(searchTerm);
        if (!cancelled) {
          setGeoResults(rows);
        }
      } catch {
        if (!cancelled) {
          setGeoResults([]);
        }
      } finally {
        if (!cancelled) {
          setGeoLoading(false);
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, region, country]);

  const filteredLocal = useMemo(() => {
    const q = query.trim().toLowerCase();
    const activeDistLower = district.trim().toLowerCase();

    if (!q) {
      return [...regionCommunities].sort((a, b) => {
        const aInDist = a.district.toLowerCase() === activeDistLower ? 0 : 1;
        const bInDist = b.district.toLowerCase() === activeDistLower ? 0 : 1;
        if (aInDist !== bInDist) return aInDist - bInDist;
        return a.name.localeCompare(b.name);
      });
    }

    const matches = regionCommunities.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.district.toLowerCase().includes(q),
    );

    return matches.sort((a, b) => {
      const aName = a.name.toLowerCase();
      const bName = b.name.toLowerCase();
      const aExact = aName === q ? 0 : aName.startsWith(q) ? 1 : 2;
      const bExact = bName === q ? 0 : bName.startsWith(q) ? 1 : 2;
      if (aExact !== bExact) return aExact - bExact;
      return aName.localeCompare(bName);
    });
  }, [regionCommunities, district, query]);

  const trimmedQuery = query.trim();
  const hasExactPresetMatch = filteredLocal.some(
    (item) => item.name.toLowerCase() === trimmedQuery.toLowerCase(),
  );

  // Deduplicate live geocode results against already-shown preset names
  const extraGeoResults = useMemo(() => {
    if (!trimmedQuery || geoResults.length === 0) return [];
    const seenNames = new Set(
      filteredLocal.map((item) => item.name.toLowerCase()),
    );
    const out: Array<{
      name: string;
      subtitle: string;
      region: string;
      district: string;
      lat: number;
      lng: number;
    }> = [];
    for (const row of geoResults) {
      const name = (row.community || row.displayName.split(',')[0] || '').trim();
      if (!name || seenNames.has(name.toLowerCase())) continue;
      seenNames.add(name.toLowerCase());
      out.push({
        name,
        subtitle: row.displayName,
        region: row.region || region,
        district: row.district || district,
        lat: row.lat,
        lng: row.lng,
      });
    }
    return out.slice(0, 5);
  }, [geoResults, filteredLocal, trimmedQuery, district]);

  const handleChoosePreset = (item: RegionCommunityOption) => {
    onSelect({
      community: item.name,
      district: item.district,
      lat: item.lat,
      lng: item.lng,
    });
    setOpen(false);
  };

  const modalContent =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Search communities in ${region || country || 'your region'}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setOpen(false);
              }
            }}
            className="fixed inset-0 z-[650] bg-slate-950/60 dark:bg-[#020617]/80 backdrop-blur-[1px] flex items-stretch sm:items-center justify-center p-0 sm:p-4"
          >
            <div className="bg-white dark:bg-[#0b162c] border-t sm:border border-slate-200 dark:border-[#1e3358] sm:rounded-xl w-full sm:max-w-md h-full sm:h-auto sm:max-h-[78dvh] flex flex-col overflow-hidden shadow-2xl">
              {/* Top header */}
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1e3358] flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                    Select Preferred Community
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {[region, country].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close community search"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#11203d] transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search input */}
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
                    placeholder={`Search any community in ${region || 'this region'}...`}
                    className="w-full min-h-[42px] pl-9 pr-9 py-2 text-sm border border-slate-300 dark:border-[#2a436e] rounded-lg bg-white dark:bg-[#11203d] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-sky-400"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        inputRef.current?.focus();
                      }}
                      aria-label="Clear community search"
                      className="absolute right-2 min-h-[32px] min-w-[32px] flex items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    {filteredLocal.length} {filteredLocal.length === 1 ? 'community' : 'communities'} in {region || 'region'}
                  </span>
                  {geoLoading && (
                    <span className="inline-flex items-center gap-1 text-blue-600 dark:text-sky-400">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Searching map...
                    </span>
                  )}
                </div>
              </div>

              {/* Scrollable list */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-100 dark:divide-[#1e3358]">
                {filteredLocal.map((item) => {
                  const isSelected =
                    item.name.toLowerCase() === value.trim().toLowerCase();
                  return (
                    <button
                      key={`${item.district}::${item.name}`}
                      type="button"
                      onClick={() => handleChoosePreset(item)}
                      className={`w-full min-h-[48px] px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-50/80 dark:bg-[#11203d]'
                          : 'hover:bg-slate-50 dark:hover:bg-[#11203d]/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {item.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {item.district}
                        </p>
                      </div>
                      {isSelected && (
                        <Check className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                      )}
                    </button>
                  );
                })}

                {extraGeoResults.length > 0 && (
                  <div className="bg-slate-50/70 dark:bg-[#071024]/70 px-4 py-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    More places found nearby
                  </div>
                )}

                {extraGeoResults.map((place, idx) => (
                  <button
                    key={`${place.name}-${idx}`}
                    type="button"
                    onClick={() => {
                      onSelect({
                        community: place.name,
                        region: place.region,
                        district: place.district,
                        lat: place.lat,
                        lng: place.lng,
                      });
                      setOpen(false);
                    }}
                    className="w-full min-h-[48px] px-4 py-2.5 text-left flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-[#11203d]/70 transition-colors cursor-pointer"
                  >
                    <MapPin className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {place.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {place.subtitle}
                      </p>
                    </div>
                  </button>
                ))}

                {trimmedQuery.length >= 2 && !hasExactPresetMatch && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelect({
                        community: trimmedQuery,
                        district: district || undefined,
                      });
                      setOpen(false);
                    }}
                    className="w-full min-h-[48px] px-4 py-2.5 text-left flex items-center justify-between gap-2 text-blue-700 dark:text-sky-400 hover:bg-blue-50/60 dark:hover:bg-[#11203d] transition-colors cursor-pointer"
                  >
                    <span className="text-sm font-medium truncate">
                      Use &ldquo;{trimmedQuery}&rdquo;
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                      Custom town
                    </span>
                  </button>
                )}

                {filteredLocal.length === 0 &&
                  extraGeoResults.length === 0 &&
                  trimmedQuery.length < 2 && (
                    <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      Type at least 2 characters to search any city, town, or neighborhood in {[region, country].filter(Boolean).join(', ')}.
                    </div>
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
          {value || 'Search or select community...'}
        </span>
        <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
      </button>
      {modalContent}
    </>
  );
}
