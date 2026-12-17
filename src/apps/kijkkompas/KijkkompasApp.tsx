import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Compass,
  Film,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Search,
  SkipForward,
  Sparkles,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import {
  GENRES,
  KIJK_STORAGE_KEY,
  RATING_LEVELS,
  REGION_META,
  getDefaultKijkkompasState,
  getSlotKey,
  loadKijkkompasState,
  syncStateLists,
  titlesMatch,
  type KijkkompasState,
  type KijkkompasTab,
  type MediumKey,
  type PeriodKey,
  type RatingItem,
  type RatingLevel,
  type SelectionItem,
  type WatchlistItem,
} from './kijkkompasData';
import { useAuth } from '../../context/AuthContext';
import { loadKijkkompasCloud, saveKijkkompasCloud } from '../../lib/cloudSync';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'gold' | 'error';
}

function getRatingTextColor(rating: RatingLevel): string {
  switch (rating) {
    case 'Briljant':
      return 'text-[#d6aa55]';
    case 'Goed':
      return 'text-emerald-400';
    case 'Vermaak':
      return 'text-sky-400';
    case 'Mwoah':
      return 'text-amber-400';
    case 'Niks':
      return 'text-red-400';
  }
}

export default function KijkkompasApp() {
  const [state, setState] = useState<KijkkompasState>(() => loadKijkkompasState());
  const [activeRatingCardId, setActiveRatingCardId] = useState<string | null>(null);
  const [activeWatchlistRatingId, setActiveWatchlistRatingId] = useState<string | null>(null);
  const [isFollowingRatingOpen, setIsFollowingRatingOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('Curator selecteert 8 titels op basis van jouw smaakprofiel...');
  const [apiError, setApiError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [ratingSearch, setRatingSearch] = useState('');
  const [swapKey, setSwapKey] = useState(0);

  // Watchlist form state
  const [wlTitle, setWlTitle] = useState('');
  const [wlType, setWlType] = useState<WatchlistItem['type']>('TV-Serie');
  const [wlYear, setWlYear] = useState('');

  // Profile rating form state
  const [rateTitle, setRateTitle] = useState('');
  const [rateType, setRateType] = useState<RatingItem['type']>('TV-Serie');
  const [rateScore, setRateScore] = useState<RatingLevel>('Briljant');
  const [rateNote, setRateNote] = useState('');

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(1);
  const stateRef = useRef(state);
  stateRef.current = state;

  const { user, profileReady } = useAuth();
  const cloudHydratedRef = useRef<string | null>(null);
  const lastSyncedHashRef = useRef<string>('');

  useEffect(() => {
    try {
      localStorage.setItem(KIJK_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  // Initial cloud sync hydration when signed in with Google
  useEffect(() => {
    if (!profileReady || !user) {
      cloudHydratedRef.current = null;
      return;
    }
    if (cloudHydratedRef.current === user.uid) return;
    let cancelled = false;
    (async () => {
      try {
        const cloud = await loadKijkkompasCloud(user.uid);
        if (cancelled) return;
        if (cloud) {
          const cur = stateRef.current;
          const merged = syncStateLists({
            ...cur,
            ...cloud,
            selections: { ...cur.selections, ...(cloud.selections || {}) },
            lastRefresh: { ...cur.lastRefresh, ...(cloud.lastRefresh || {}) },
          });
          lastSyncedHashRef.current = JSON.stringify({
            medium: merged.medium,
            period: merged.period,
            genre: merged.genre,
            currentlyFollowing: merged.currentlyFollowing,
            watchlist: merged.watchlist,
            ratings: merged.ratings,
            skipped: merged.skipped,
            selections: merged.selections,
            lastRefresh: merged.lastRefresh,
          });
          setState(merged);
        } else {
          const cur = stateRef.current;
          lastSyncedHashRef.current = JSON.stringify({
            medium: cur.medium,
            period: cur.period,
            genre: cur.genre,
            currentlyFollowing: cur.currentlyFollowing,
            watchlist: cur.watchlist,
            ratings: cur.ratings,
            skipped: cur.skipped,
            selections: cur.selections,
            lastRefresh: cur.lastRefresh,
          });
          await saveKijkkompasCloud(user.uid, cur);
        }
        cloudHydratedRef.current = user.uid;
      } catch (err) {
        console.error('Kijkkompas cloud sync load error:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profileReady, user]);

  // Debounced cloud save (skips no-op writes)
  useEffect(() => {
    if (!profileReady || !user || cloudHydratedRef.current !== user.uid) return;
    const hash = JSON.stringify({
      medium: state.medium,
      period: state.period,
      genre: state.genre,
      currentlyFollowing: state.currentlyFollowing,
      watchlist: state.watchlist,
      ratings: state.ratings,
      skipped: state.skipped,
      selections: state.selections,
      lastRefresh: state.lastRefresh,
    });
    if (hash === lastSyncedHashRef.current) return;
    const timer = window.setTimeout(() => {
      lastSyncedHashRef.current = hash;
      void saveKijkkompasCloud(user.uid, state).catch((err) => {
        console.error('Kijkkompas cloud sync save error:', err);
      });
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [profileReady, user, state]);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  const currentSlotKey = getSlotKey(state.medium, state.period);
  const activeSelection = state.selections[currentSlotKey] || [];
  const filteredSelection = useMemo(() => {
    if (state.genre === 'Alle genres') return activeSelection;
    return activeSelection.filter((item) => item.genre === state.genre);
  }, [activeSelection, state.genre]);

  const genreCounts = useMemo(() => {
    const map: Record<string, number> = { 'Alle genres': activeSelection.length };
    for (const g of GENRES) {
      if (g !== 'Alle genres') {
        map[g] = activeSelection.filter((item) => item.genre === g).length;
      }
    }
    return map;
  }, [activeSelection]);

  const switchTab = (tab: KijkkompasTab) => {
    setActiveRatingCardId(null);
    setActiveWatchlistRatingId(null);
    setIsFollowingRatingOpen(false);
    setState((prev) => ({ ...prev, activeTab: tab }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const setMedium = (medium: MediumKey) => {
    if (state.medium === medium) return;
    setActiveRatingCardId(null);
    setSwapKey((k) => k + 1);
    setState((prev) => ({ ...prev, medium }));
  };

  const setPeriod = (period: PeriodKey) => {
    if (state.period === period) return;
    setActiveRatingCardId(null);
    setSwapKey((k) => k + 1);
    setState((prev) => ({ ...prev, period }));
  };

  const setGenre = (genre: string) => {
    setActiveRatingCardId(null);
    setSwapKey((k) => k + 1);
    setState((prev) => ({ ...prev, genre }));
  };

  const upsertRatingAndSync = useCallback(
    (title: string, type: RatingItem['type'], rating: RatingLevel, note = '') => {
      setState((prev) => {
        const existingIdx = prev.ratings.findIndex((r) => titlesMatch(r.title, title));
        const nextRatings = [...prev.ratings];
        if (existingIdx >= 0) {
          nextRatings[existingIdx] = {
            ...nextRatings[existingIdx],
            rating,
            note: note || nextRatings[existingIdx].note,
          };
        } else {
          nextRatings.unshift({
            id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: title.trim(),
            type,
            rating,
            note: note.trim(),
          });
        }
        return syncStateLists({
          ...prev,
          ratings: nextRatings,
        });
      });
    },
    []
  );

  const handleFollowFromSelection = (item: SelectionItem) => {
    setState((prev) => ({
      ...prev,
      currentlyFollowing: {
        id: `cf-${Date.now()}`,
        title: item.title,
        year: item.year || '',
        country: item.country || '',
        genre: item.genre || '',
        duration: item.duration || '',
        progressNote: 'Net begonnen — S1E1',
      },
      watchlist: prev.watchlist.filter((w) => !titlesMatch(w.title, item.title)),
    }));
    showToast(`Je volgt nu "${item.title}".`, 'gold');
  };

  const handleToggleWatchlistFromSelection = (item: SelectionItem) => {
    const exists = state.watchlist.some((w) => titlesMatch(w.title, item.title));
    if (exists) {
      setState((prev) => ({
        ...prev,
        watchlist: prev.watchlist.filter((w) => !titlesMatch(w.title, item.title)),
      }));
      showToast(`"${item.title}" verwijderd van je kijklijst.`);
    } else {
      const itemType: WatchlistItem['type'] = state.medium === 'films' ? 'Film' : 'TV-Serie';
      setState((prev) => ({
        ...prev,
        watchlist: [
          {
            id: `wl-${Date.now()}`,
            title: item.title,
            type: itemType,
            year: item.year || '',
            note: `${item.country} · ${item.genre}`,
          },
          ...prev.watchlist,
        ],
      }));
      showToast(`"${item.title}" toegevoegd aan je kijklijst.`, 'gold');
    }
  };

  const handleRateFromSelection = (item: SelectionItem, rating: RatingLevel) => {
    const itemType: RatingItem['type'] = state.medium === 'films' ? 'Film' : 'TV-Serie';
    upsertRatingAndSync(item.title, itemType, rating, '');
    setActiveRatingCardId(null);
    showToast(`"${item.title}" opgeslagen als ${rating} in je smaakprofiel.`, 'gold');
  };

  const handleSkipItem = (item: SelectionItem) => {
    setState((prev) => {
      const already = prev.skipped.some((s) => titlesMatch(s, item.title));
      const nextSkipped = already ? prev.skipped : [item.title, ...prev.skipped];
      return syncStateLists({
        ...prev,
        skipped: nextSkipped,
      });
    });
    showToast(`"${item.title}" overgeslagen — wordt niet opnieuw voorgesteld.`);
  };

  const handleFollowFromWatchlist = (item: WatchlistItem) => {
    setState((prev) => ({
      ...prev,
      currentlyFollowing: {
        id: `cf-${Date.now()}`,
        title: item.title,
        year: item.year || '',
        country: '',
        genre: item.type,
        duration: '',
        progressNote: item.note || 'Net begonnen',
      },
      watchlist: prev.watchlist.filter((w) => w.id !== item.id),
    }));
    showToast(`Je volgt nu "${item.title}".`, 'gold');
  };

  const handleAddManualWatchlist = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = wlTitle.trim();
    if (!trimmed) return;
    if (state.watchlist.some((w) => titlesMatch(w.title, trimmed))) {
      showToast(`"${trimmed}" staat al op je kijklijst.`, 'error');
      return;
    }
    setState((prev) => ({
      ...prev,
      watchlist: [
        {
          id: `wl-${Date.now()}`,
          title: trimmed,
          type: wlType,
          year: wlYear.trim(),
          note: 'Handmatig toegevoegd',
        },
        ...prev.watchlist,
      ],
    }));
    setWlTitle('');
    setWlYear('');
    showToast(`"${trimmed}" toegevoegd aan je kijklijst.`, 'gold');
  };

  const handleAddRatingFromForm = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = rateTitle.trim();
    if (!trimmed) return;
    upsertRatingAndSync(trimmed, rateType, rateScore, rateNote.trim());
    setRateTitle('');
    setRateNote('');
    showToast(`"${trimmed}" (${rateScore}) toegevoegd aan je smaakprofiel.`, 'gold');
  };

  const handleGenerateSelection = async (genreOverride?: string) => {
    if (isLoading) return;
    const targetGenre = genreOverride ?? state.genre;
    setIsLoading(true);
    setApiError(null);
    setActiveRatingCardId(null);

    const mediumLabel = state.medium === 'series' ? 'TV-series' : 'films';
    const periodLabel = state.period === 'recent' ? 'recente (2024–2026)' : 'mix';
    setLoadingText(
      targetGenre === 'Alle genres'
        ? `Curator selecteert 8 nieuwe ${periodLabel} ${mediumLabel} op basis van jouw smaakprofiel...`
        : `Curator selecteert 8 nieuwe ${mediumLabel} binnen "${targetGenre}"...`
    );

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 35000);

    try {
      const response = await fetch('/api/kijkkompas/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          medium: state.medium,
          period: state.period,
          genre: targetGenre,
          ratings: state.ratings.map((r) => ({ title: r.title, rating: r.rating, note: r.note })),
          skipped: state.skipped,
          watchlist: state.watchlist.map((w) => ({ title: w.title })),
          currentlyFollowing: state.currentlyFollowing ? { title: state.currentlyFollowing.title } : null,
          currentTitles: activeSelection.map((i) => i.title),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || `Server gaf status ${response.status} terug.`);
      }

      const items = Array.isArray(data?.items) ? (data.items as SelectionItem[]) : [];
      if (items.length === 0) {
        throw new Error('Er werden geen aanbevelingen ontvangen.');
      }

      const nowLabel = new Intl.DateTimeFormat('nl-NL', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date());

      setState((prev) =>
        syncStateLists({
          ...prev,
          genre: targetGenre,
          selections: {
            ...prev.selections,
            [currentSlotKey]: items,
          },
          lastRefresh: {
            ...prev.lastRefresh,
            [currentSlotKey]: `Vernieuwd op ${nowLabel}${targetGenre !== 'Alle genres' ? ` · ${targetGenre}` : ''}`,
          },
        })
      );
      setSwapKey((k) => k + 1);
      showToast(`Nieuwe selectie van ${items.length} ${mediumLabel} gegenereerd.`, 'gold');
    } catch (err) {
      const isTimeout = err instanceof DOMException && err.name === 'AbortError';
      const msg = isTimeout
        ? 'De aanvraag duurde te lang (time-out na 35 seconden). Controleer je internetverbinding of probeer het opnieuw.'
        : err instanceof Error
          ? err.message
          : 'Onbekende fout bij genereren.';
      setApiError(msg);
      showToast('Nieuwe selectie ophalen mislukt.', 'error');
    } finally {
      window.clearTimeout(timeoutId);
      setIsLoading(false);
    }
  };

  const filteredRatings = useMemo(() => {
    const q = ratingSearch.trim().toLowerCase();
    return state.ratings.filter((item) => {
      const matchRating = state.ratingFilter === 'Alles' || item.rating === state.ratingFilter;
      const matchQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q);
      return matchRating && matchQuery;
    });
  }, [ratingSearch, state.ratingFilter, state.ratings]);

  const ratingCounts = useMemo(() => {
    const counts: Record<string, number> = { Alles: state.ratings.length };
    for (const lvl of RATING_LEVELS) {
      counts[lvl] = state.ratings.filter((r) => r.rating === lvl).length;
    }
    return counts;
  }, [state.ratings]);

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#0d0f12] text-[#f1efe9] selection:bg-[#d6aa55]/30">
      {/* Subheader: Kijkkompas merk & 3 tabs */}
      <div className="sticky top-14 z-20 bg-[#0d0f12]/90 backdrop-blur-md border-b border-[#262b35]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#d6aa55]/15 border border-[#d6aa55]/35 text-[#d6aa55] flex items-center justify-center shrink-0">
              <Compass className="w-4 h-4" />
            </div>
            <div>
              <h1 className="font-editorial text-lg font-medium tracking-tight leading-none text-[#f1efe9]">
                Kijkkompas
              </h1>
              <p className="text-[11px] text-[#a3aab8] mt-0.5 hidden sm:block">
                Persoonlijke film- &amp; seriecurator
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1 p-1 rounded-xl bg-[#16191f] border border-[#262b35] overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => switchTab('selectie')}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition whitespace-nowrap cursor-pointer ${
                state.activeTab === 'selectie'
                  ? 'bg-[#d6aa55] text-[#0d0f12] font-semibold'
                  : 'text-[#a3aab8] hover:text-[#f1efe9]'
              }`}
            >
              Selectie ({activeSelection.length})
            </button>
            <button
              type="button"
              onClick={() => switchTab('kijklijst')}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition whitespace-nowrap cursor-pointer ${
                state.activeTab === 'kijklijst'
                  ? 'bg-[#d6aa55] text-[#0d0f12] font-semibold'
                  : 'text-[#a3aab8] hover:text-[#f1efe9]'
              }`}
            >
              Nu Volgen &amp; Kijklijst ({state.watchlist.length + (state.currentlyFollowing ? 1 : 0)})
            </button>
            <button
              type="button"
              onClick={() => switchTab('profiel')}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition whitespace-nowrap cursor-pointer ${
                state.activeTab === 'profiel'
                  ? 'bg-[#d6aa55] text-[#0d0f12] font-semibold'
                  : 'text-[#a3aab8] hover:text-[#f1efe9]'
              }`}
            >
              Smaakprofiel &amp; Gezien ({state.ratings.length})
            </button>
          </nav>
        </div>
      </div>

      {/* Main Container */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pb-16">
        {/* ============================================================= */}
        {/* VIEW 1: 2-WEKELIJKSE SELECTIE                                 */}
        {/* ============================================================= */}
        {state.activeTab === 'selectie' && (
          <section className="space-y-6 pt-5">
            {/* Filter & Genereer Balk */}
            <div className="bg-[#16191f] border border-[#262b35] rounded-2xl p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Medium switch */}
                  <div className="flex items-center p-1 rounded-xl bg-[#0d0f12] border border-[#262b35]">
                    <button
                      type="button"
                      onClick={() => setMedium('series')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                        state.medium === 'series'
                          ? 'bg-[#262b35] text-[#f1efe9]'
                          : 'text-[#a3aab8] hover:text-[#f1efe9]'
                      }`}
                    >
                      <Tv className="w-3.5 h-3.5" />
                      TV-Series
                    </button>
                    <button
                      type="button"
                      onClick={() => setMedium('films')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                        state.medium === 'films'
                          ? 'bg-[#262b35] text-[#f1efe9]'
                          : 'text-[#a3aab8] hover:text-[#f1efe9]'
                      }`}
                    >
                      <Film className="w-3.5 h-3.5" />
                      Films
                    </button>
                  </div>

                  {/* Period switch */}
                  <div className="flex items-center p-1 rounded-xl bg-[#0d0f12] border border-[#262b35]">
                    <button
                      type="button"
                      onClick={() => setPeriod('mix')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                        state.period === 'mix'
                          ? 'bg-[#262b35] text-[#f1efe9]'
                          : 'text-[#a3aab8] hover:text-[#f1efe9]'
                      }`}
                    >
                      Mix (Klassiek &amp; Nieuw)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPeriod('recent')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                        state.period === 'recent'
                          ? 'bg-[#262b35] text-[#f1efe9]'
                          : 'text-[#a3aab8] hover:text-[#f1efe9]'
                      }`}
                    >
                      Recent (2024–2026)
                    </button>
                  </div>
                </div>

                {/* Primary AI Curator Action */}
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleGenerateSelection()}
                  className="bg-[#d6aa55] hover:bg-[#e3ba69] disabled:opacity-60 text-[#0d0f12] font-semibold text-xs sm:text-sm px-4 py-2 rounded-xl flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                >
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>Genereer nieuwe 2-wekelijkse selectie</span>
                </button>
              </div>

              {/* Genre filter buttons */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {GENRES.map((genre) => {
                  const active = state.genre === genre;
                  const count = genreCounts[genre] ?? 0;
                  return (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => setGenre(genre)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap cursor-pointer border ${
                        active
                          ? 'bg-[#d6aa55]/15 border-[#d6aa55]/50 text-[#d6aa55]'
                          : 'bg-[#0d0f12] border-[#262b35] text-[#a3aab8] hover:text-[#f1efe9] hover:border-[#3b4252]'
                      }`}
                    >
                      {genre}{' '}
                      <span className="opacity-70 tabular-nums">({count})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Statusbalk huidige selectie */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-[#16191f]/70 border border-[#262b35] rounded-xl px-4 py-2.5 text-xs sm:text-sm">
              <div className="text-[#f1efe9]">
                <span className="font-semibold">
                  {state.medium === 'series' ? 'TV-Series' : 'Films'} ·{' '}
                  {state.period === 'recent' ? 'Recent (2024–2026)' : 'Mix'}
                </span>
                <span className="text-[#a3aab8]">
                  {' '}
                  · {filteredSelection.length} getoond · {state.lastRefresh[currentSlotKey]}
                </span>
              </div>
              {state.genre !== 'Alle genres' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => handleGenerateSelection(state.genre)}
                    className="text-xs font-medium text-[#d6aa55] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    Genereer 8 titels voor {state.genre}
                  </button>
                  <span className="text-[#262b35]">·</span>
                  <button
                    type="button"
                    onClick={() => setGenre('Alle genres')}
                    className="text-xs text-[#a3aab8] hover:text-[#f1efe9] cursor-pointer"
                  >
                    Wis filter
                  </button>
                </div>
              )}
            </div>

            {/* API Foutmelding */}
            {apiError && (
              <div className="bg-red-950/50 border border-red-800/70 text-red-200 rounded-xl p-4 text-sm flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium text-red-100">Fout bij het ophalen van een nieuwe selectie</p>
                  <p className="text-xs text-red-300 mt-1">{apiError}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setApiError(null)}
                  className="text-red-300 hover:text-white text-xs px-2.5 py-1 rounded-lg border border-red-800 cursor-pointer shrink-0"
                >
                  Sluiten
                </button>
              </div>
            )}

            {/* Laadpaneel */}
            {isLoading && (
              <div className="bg-[#16191f] border border-[#262b35] rounded-2xl p-8 text-center space-y-2.5">
                <div className="inline-flex items-center gap-2 text-[#d6aa55] text-sm font-medium">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{loadingText}</span>
                </div>
                <p className="text-xs text-[#a3aab8] max-w-md mx-auto">
                  Alle bekeken, overgeslagen en opgeslagen titels worden uitgesloten. Verdeling: 2 Europees, 2
                  Aziatisch, 2 Amerikaans, 2 Wildcard.
                </p>
              </div>
            )}

            {/* 4 Regio-secties */}
            {!isLoading && (
              <div key={swapKey} className="space-y-8 anim-swap">
                {filteredSelection.length === 0 ? (
                  <div className="bg-[#16191f] border border-[#262b35] rounded-2xl p-8 text-center space-y-3">
                    <p className="font-editorial text-xl text-[#f1efe9]">
                      Geen titels zichtbaar binnen "{state.genre}"
                    </p>
                    <p className="text-xs sm:text-sm text-[#a3aab8] max-w-md mx-auto">
                      Laat de curator direct 8 nieuwe titels speciaal voor dit genre selecteren, of kies alle genres.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleGenerateSelection(state.genre)}
                        className="bg-[#d6aa55] hover:bg-[#e3ba69] text-[#0d0f12] font-semibold text-xs sm:text-sm px-4 py-2 rounded-xl transition cursor-pointer"
                      >
                        Genereer 8 titels voor {state.genre}
                      </button>
                      <button
                        type="button"
                        onClick={() => setGenre('Alle genres')}
                        className="bg-[#1f232b] hover:bg-[#262b35] text-[#f1efe9] text-xs sm:text-sm px-4 py-2 rounded-xl border border-[#262b35] transition cursor-pointer"
                      >
                        Toon alle genres
                      </button>
                    </div>
                  </div>
                ) : (
                  REGION_META.map((region) => {
                    const items = filteredSelection.filter((i) => i.region === region.key);
                    if (items.length === 0) return null;
                    return (
                      <div key={region.key} className="space-y-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#262b35] pb-2">
                          <h2 className="font-editorial text-xl font-medium text-[#f1efe9]">{region.label}</h2>
                          <span className="text-xs text-[#a3aab8]">{region.subtitle}</span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {items.map((item) => {
                            const onWatchlist = state.watchlist.some((w) => titlesMatch(w.title, item.title));
                            const isFollowing =
                              state.currentlyFollowing !== null &&
                              titlesMatch(state.currentlyFollowing.title, item.title);
                            const isRatingOpen = activeRatingCardId === item.id;

                            return (
                              <article
                                key={item.id}
                                className="bg-[#16191f] border border-[#262b35] hover:border-[#363d4c] rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors"
                              >
                                <div className="space-y-2.5">
                                  {/* Editorial metadata line — zero pills */}
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="text-[#a3aab8]">
                                      {item.year} · {item.country} · {item.genre}
                                    </span>
                                    <span className="font-medium text-[#d6aa55] tabular-nums">
                                      {item.imdbScore} · {item.criticBadge}
                                    </span>
                                  </div>

                                  <div>
                                    <h3 className="font-editorial text-xl font-medium text-[#f1efe9] leading-snug">
                                      {item.title}
                                    </h3>
                                    <p className="text-xs text-[#a3aab8] mt-0.5">{item.duration}</p>
                                  </div>

                                  <p className="text-sm text-[#d6d3cb] leading-relaxed">{item.rationale}</p>
                                </div>

                                <div className="space-y-2.5 pt-2 border-t border-[#262b35]">
                                  <div className="flex flex-wrap items-center gap-2">
                                    {state.medium === 'series' && (
                                      <button
                                        type="button"
                                        onClick={() => handleFollowFromSelection(item)}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                                          isFollowing
                                            ? 'bg-[#d6aa55] text-[#0d0f12] font-semibold'
                                            : 'bg-[#1f232b] hover:bg-[#262b35] text-[#f1efe9] border border-[#262b35]'
                                        }`}
                                      >
                                        <Play className="w-3.5 h-3.5" />
                                        {isFollowing ? 'Nu aan het volgen' : 'Nu volgen'}
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => handleToggleWatchlistFromSelection(item)}
                                      className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition cursor-pointer border ${
                                        onWatchlist
                                          ? 'bg-[#d6aa55]/15 border-[#d6aa55]/50 text-[#d6aa55]'
                                          : 'bg-[#1f232b] hover:bg-[#262b35] border-[#262b35] text-[#f1efe9]'
                                      }`}
                                    >
                                      {onWatchlist ? (
                                        <BookmarkCheck className="w-3.5 h-3.5" />
                                      ) : (
                                        <Bookmark className="w-3.5 h-3.5" />
                                      )}
                                      {onWatchlist ? 'Op kijklijst' : '+ Kijklijst'}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => setActiveRatingCardId(isRatingOpen ? null : item.id)}
                                      className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition cursor-pointer border ${
                                        isRatingOpen
                                          ? 'bg-[#262b35] border-[#d6aa55]/60 text-[#f1efe9]'
                                          : 'bg-transparent hover:bg-[#1f232b] border-[#262b35] text-[#a3aab8] hover:text-[#f1efe9]'
                                      }`}
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      Al gezien
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleSkipItem(item)}
                                      className="ml-auto px-2.5 py-1.5 rounded-lg text-xs text-[#a3aab8] hover:text-red-300 hover:bg-red-950/30 flex items-center gap-1 transition cursor-pointer"
                                      title="Overslaan (niet meer voorstellen)"
                                    >
                                      <SkipForward className="w-3.5 h-3.5" />
                                      <span>Overslaan</span>
                                    </button>
                                  </div>

                                  {/* Inline rating picker */}
                                  {isRatingOpen && (
                                    <div className="bg-[#0d0f12] border border-[#262b35] rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-[11px] text-[#a3aab8]">Beoordeel voor smaakprofiel:</span>
                                      <div className="flex flex-wrap gap-1.5">
                                        {RATING_LEVELS.map((lvl) => (
                                          <button
                                            key={lvl}
                                            type="button"
                                            onClick={() => handleRateFromSelection(item, lvl)}
                                            className={`px-2.5 py-1 rounded-lg text-xs font-medium bg-[#16191f] hover:bg-[#262b35] border border-[#262b35] transition cursor-pointer ${getRatingTextColor(
                                              lvl
                                            )}`}
                                          >
                                            {lvl}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </section>
        )}

        {/* ============================================================= */}
        {/* VIEW 2: NU VOLGEN & KIJKLIJST                                 */}
        {/* ============================================================= */}
        {state.activeTab === 'kijklijst' && (
          <section className="space-y-8 pt-6">
            {/* Momenteel aan het volgen */}
            <div className="bg-[#16191f] border border-[#d6aa55]/40 rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <Play className="w-4 h-4 text-[#d6aa55]" />
                  <h2 className="text-xs uppercase tracking-widest font-semibold text-[#d6aa55]">
                    Momenteel aan het volgen
                  </h2>
                </div>
                <span className="text-xs text-[#a3aab8]">Focus: 1 serie tegelijk</span>
              </div>

              {!state.currentlyFollowing ? (
                <div className="py-4 text-center sm:text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#f1efe9]">Je volgt op dit moment geen actieve serie.</p>
                    <p className="text-xs text-[#a3aab8] mt-0.5">
                      Kies een serie uit je Selectie of Kijklijst om je huidige kijksessie bij te houden.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab('selectie')}
                    className="px-4 py-2 rounded-xl bg-[#1f232b] hover:bg-[#262b35] border border-[#262b35] text-xs font-medium text-[#f1efe9] transition cursor-pointer self-center sm:self-auto"
                  >
                    Naar Selectie
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <h3 className="font-editorial text-2xl font-medium text-[#f1efe9]">
                        {state.currentlyFollowing.title}
                      </h3>
                      <p className="text-xs text-[#a3aab8] mt-1">
                        {[
                          state.currentlyFollowing.year,
                          state.currentlyFollowing.country,
                          state.currentlyFollowing.genre,
                          state.currentlyFollowing.duration,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsFollowingRatingOpen((v) => !v)}
                        className="px-3.5 py-2 rounded-xl bg-[#d6aa55] hover:bg-[#e3ba69] text-[#0d0f12] text-xs font-semibold transition cursor-pointer"
                      >
                        Afgerond &amp; beoordelen
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setState((prev) => ({ ...prev, currentlyFollowing: null }));
                          setIsFollowingRatingOpen(false);
                          showToast('Gestopt met volgen.');
                        }}
                        className="px-3 py-2 rounded-xl bg-[#1f232b] hover:bg-[#262b35] border border-[#262b35] text-xs text-[#a3aab8] hover:text-[#f1efe9] transition cursor-pointer"
                      >
                        Stoppen
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] uppercase tracking-wider text-[#a3aab8] mb-1.5">
                      Voortgang / notitie
                    </label>
                    <input
                      type="text"
                      value={state.currentlyFollowing.progressNote}
                      onChange={(e) =>
                        setState((prev) =>
                          prev.currentlyFollowing
                            ? {
                                ...prev,
                                currentlyFollowing: {
                                  ...prev.currentlyFollowing,
                                  progressNote: e.target.value,
                                },
                              }
                            : prev
                        )
                      }
                      placeholder="Bijv. Seizoen 1, aflevering 4..."
                      className="w-full sm:max-w-md bg-[#0d0f12] border border-[#262b35] rounded-xl px-3.5 py-2 text-sm text-[#f1efe9] placeholder-[#a3aab8]/50 focus:outline-none focus:border-[#d6aa55]"
                    />
                  </div>

                  {isFollowingRatingOpen && (
                    <div className="bg-[#0d0f12] border border-[#262b35] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-[#a3aab8]">Hoe vond je "{state.currentlyFollowing.title}"?</span>
                      <div className="flex flex-wrap gap-1.5">
                        {RATING_LEVELS.map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => {
                              if (!state.currentlyFollowing) return;
                              const t = state.currentlyFollowing.title;
                              upsertRatingAndSync(t, 'TV-Serie', lvl, state.currentlyFollowing.progressNote);
                              setIsFollowingRatingOpen(false);
                              showToast(`"${t}" afgerond en beoordeeld als ${lvl}.`, 'gold');
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium bg-[#16191f] hover:bg-[#262b35] border border-[#262b35] transition cursor-pointer ${getRatingTextColor(
                              lvl
                            )}`}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Compacte Kijklijst */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="font-editorial text-2xl font-medium text-[#f1efe9]">Kijklijst</h2>
                  <p className="text-xs text-[#a3aab8] mt-0.5">
                    Korte wachtrij met titels die je concreet wilt bekijken.
                  </p>
                </div>

                <form onSubmit={handleAddManualWatchlist} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <input
                    type="text"
                    required
                    value={wlTitle}
                    onChange={(e) => setWlTitle(e.target.value)}
                    placeholder="Titel toevoegen..."
                    className="bg-[#16191f] border border-[#262b35] rounded-xl px-3 py-2 text-sm text-[#f1efe9] placeholder-[#a3aab8]/60 focus:outline-none focus:border-[#d6aa55] w-44 sm:w-52"
                  />
                  <select
                    value={wlType}
                    onChange={(e) => setWlType(e.target.value as WatchlistItem['type'])}
                    className="bg-[#16191f] border border-[#262b35] rounded-xl px-2.5 py-2 text-sm text-[#f1efe9] focus:outline-none focus:border-[#d6aa55]"
                  >
                    <option value="TV-Serie">Serie</option>
                    <option value="Film">Film</option>
                    <option value="Documentaire">Docu</option>
                  </select>
                  <input
                    type="text"
                    value={wlYear}
                    onChange={(e) => setWlYear(e.target.value)}
                    placeholder="Jaar"
                    className="bg-[#16191f] border border-[#262b35] rounded-xl px-2.5 py-2 text-sm text-[#f1efe9] placeholder-[#a3aab8]/60 focus:outline-none focus:border-[#d6aa55] w-20"
                  />
                  <button
                    type="submit"
                    className="bg-[#1f232b] hover:bg-[#262b35] border border-[#262b35] text-[#f1efe9] text-sm font-medium px-3.5 py-2 rounded-xl transition cursor-pointer flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    Zet op lijst
                  </button>
                </form>
              </div>

              {state.watchlist.length === 0 ? (
                <div className="bg-[#16191f] border border-[#262b35] rounded-2xl p-8 text-center text-sm text-[#a3aab8]">
                  Je kijklijst is leeg. Voeg titels toe vanuit de Selectie of via het formulier hierboven.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {state.watchlist.map((item) => {
                    const isRatingOpen = activeWatchlistRatingId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="bg-[#16191f] border border-[#262b35] rounded-2xl p-4 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-editorial text-lg font-medium text-[#f1efe9]">{item.title}</h3>
                            <span className="text-xs text-[#a3aab8] shrink-0">
                              {item.type}
                              {item.year ? ` · ${item.year}` : ''}
                            </span>
                          </div>
                          {item.note && <p className="text-xs text-[#a3aab8] mt-1">{item.note}</p>}
                        </div>

                        <div className="space-y-2 pt-2 border-t border-[#262b35]">
                          <div className="flex flex-wrap items-center gap-2">
                            {item.type === 'TV-Serie' && (
                              <button
                                type="button"
                                onClick={() => handleFollowFromWatchlist(item)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#1f232b] hover:bg-[#262b35] border border-[#262b35] text-xs font-medium text-[#f1efe9] flex items-center gap-1 transition cursor-pointer"
                              >
                                <Play className="w-3 h-3" />
                                Nu volgen
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setActiveWatchlistRatingId(isRatingOpen ? null : item.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-transparent hover:bg-[#1f232b] border border-[#262b35] text-xs font-medium text-[#a3aab8] hover:text-[#f1efe9] flex items-center gap-1 transition cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              Gezien
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setState((prev) => ({
                                  ...prev,
                                  watchlist: prev.watchlist.filter((w) => w.id !== item.id),
                                }));
                                showToast(`"${item.title}" verwijderd van kijklijst.`);
                              }}
                              className="ml-auto p-1.5 rounded-lg text-[#a3aab8] hover:text-red-400 hover:bg-red-950/30 transition cursor-pointer"
                              title="Verwijder van kijklijst"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {isRatingOpen && (
                            <div className="bg-[#0d0f12] border border-[#262b35] rounded-xl p-2 flex flex-wrap gap-1.5">
                              {RATING_LEVELS.map((lvl) => (
                                <button
                                  key={lvl}
                                  type="button"
                                  onClick={() => {
                                    upsertRatingAndSync(item.title, item.type, lvl, item.note);
                                    setActiveWatchlistRatingId(null);
                                    showToast(`"${item.title}" verplaatst naar Gezien (${lvl}).`, 'gold');
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-medium bg-[#16191f] hover:bg-[#262b35] border border-[#262b35] cursor-pointer ${getRatingTextColor(
                                    lvl
                                  )}`}
                                >
                                  {lvl}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* ============================================================= */}
        {/* VIEW 3: SMAAKPROFIEL & GEZIEN                                 */}
        {/* ============================================================= */}
        {state.activeTab === 'profiel' && (
          <section className="space-y-6 pt-6">
            {/* Smaak-DNA Samenvatting */}
            <div className="bg-[#16191f] border border-[#262b35] rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
              <div className="space-y-2 max-w-3xl">
                <div className="text-xs uppercase tracking-widest text-[#d6aa55] font-semibold">Smaak-DNA</div>
                <p className="font-editorial text-lg sm:text-xl text-[#f1efe9] leading-relaxed">
                  Hoge informatiedichtheid, strakke 1-seizoensbogen of miniseries, institutionele ontmaskering en
                  messcherpe satire; lage tolerantie voor gerekte seizoenen, uitleggerigheid of sentiment.
                </p>
                <p className="text-xs text-[#a3aab8]">
                  Elke beoordeling hieronder wordt direct meegestuurd bij het genereren van nieuwe 2-wekelijkse
                  selecties.
                </p>
              </div>

              <div className="shrink-0">
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="text-xs text-[#a3aab8] hover:text-[#f1efe9] border border-[#262b35] hover:border-[#a3aab8]/50 px-3 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Herstel standaardprofiel
                  </button>
                ) : (
                  <div className="flex items-center gap-2 bg-[#0d0f12] border border-red-800/70 rounded-xl p-2">
                    <span className="text-xs text-red-200 px-1">Zeker weten?</span>
                    <button
                      type="button"
                      onClick={() => {
                        const fresh = syncStateLists(getDefaultKijkkompasState());
                        setState({ ...fresh, activeTab: 'profiel' });
                        setConfirmReset(false);
                        showToast('Standaardprofiel en selecties hersteld.', 'gold');
                      }}
                      className="text-xs bg-red-800 hover:bg-red-700 text-white px-2.5 py-1 rounded-lg cursor-pointer"
                    >
                      Ja, herstel
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="text-xs text-[#a3aab8] hover:text-[#f1efe9] px-2 py-1 rounded-lg cursor-pointer"
                    >
                      Annuleer
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Nieuwe beoordeling toevoegen */}
            <form
              onSubmit={handleAddRatingFromForm}
              className="bg-[#16191f] border border-[#262b35] rounded-2xl p-5 space-y-4"
            >
              <h3 className="text-sm font-semibold text-[#f1efe9]">Beoordeling toevoegen aan smaakprofiel</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                <input
                  type="text"
                  required
                  value={rateTitle}
                  onChange={(e) => setRateTitle(e.target.value)}
                  placeholder="Titel van film of serie"
                  className="lg:col-span-4 bg-[#0d0f12] border border-[#262b35] rounded-xl px-3.5 py-2.5 text-sm text-[#f1efe9] placeholder-[#a3aab8]/60 focus:outline-none focus:border-[#d6aa55]"
                />
                <select
                  value={rateType}
                  onChange={(e) => setRateType(e.target.value as RatingItem['type'])}
                  className="lg:col-span-2 bg-[#0d0f12] border border-[#262b35] rounded-xl px-3 py-2.5 text-sm text-[#f1efe9] focus:outline-none focus:border-[#d6aa55]"
                >
                  <option value="TV-Serie">TV-Serie</option>
                  <option value="Film">Film</option>
                  <option value="Documentaire">Documentaire</option>
                </select>
                <select
                  value={rateScore}
                  onChange={(e) => setRateScore(e.target.value as RatingLevel)}
                  className="lg:col-span-2 bg-[#0d0f12] border border-[#262b35] rounded-xl px-3 py-2.5 text-sm text-[#f1efe9] focus:outline-none focus:border-[#d6aa55]"
                >
                  {RATING_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={rateNote}
                  onChange={(e) => setRateNote(e.target.value)}
                  placeholder="Korte notitie (optioneel)"
                  className="lg:col-span-3 bg-[#0d0f12] border border-[#262b35] rounded-xl px-3.5 py-2.5 text-sm text-[#f1efe9] placeholder-[#a3aab8]/60 focus:outline-none focus:border-[#d6aa55]"
                />
                <button
                  type="submit"
                  className="lg:col-span-1 bg-[#d6aa55] hover:bg-[#e3ba69] text-[#0d0f12] font-semibold text-sm px-4 py-2.5 rounded-xl transition cursor-pointer"
                >
                  Opslaan
                </button>
              </div>
            </form>

            {/* Filter & Zoekbalk */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {(['Alles', ...RATING_LEVELS] as const).map((lvl) => {
                  const active = state.ratingFilter === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setState((prev) => ({ ...prev, ratingFilter: lvl }))}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition cursor-pointer border ${
                        active
                          ? 'bg-[#d6aa55]/15 border-[#d6aa55]/50 text-[#d6aa55]'
                          : 'bg-[#16191f] border-[#262b35] text-[#a3aab8] hover:text-[#f1efe9]'
                      }`}
                    >
                      {lvl} <span className="opacity-70 tabular-nums">({ratingCounts[lvl] ?? 0})</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#a3aab8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={ratingSearch}
                  onChange={(e) => setRatingSearch(e.target.value)}
                  placeholder="Zoek in beoordelingen..."
                  className="w-full bg-[#16191f] border border-[#262b35] rounded-xl pl-9 pr-3.5 py-2 text-sm text-[#f1efe9] placeholder-[#a3aab8]/60 focus:outline-none focus:border-[#d6aa55]"
                />
              </div>
            </div>

            {/* Beoordelingen grid */}
            {filteredRatings.length === 0 ? (
              <div className="bg-[#16191f] border border-[#262b35] rounded-2xl p-8 text-center text-sm text-[#a3aab8]">
                Geen beoordelingen gevonden voor dit filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredRatings.map((item) => (
                  <div
                    key={item.id}
                    className="bg-[#16191f] border border-[#262b35] rounded-2xl p-4 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h4 className="font-editorial text-base font-medium text-[#f1efe9]">{item.title}</h4>
                        <span className="text-xs text-[#a3aab8]">{item.type}</span>
                      </div>
                      {item.note && <p className="text-xs text-[#a3aab8] mt-1">{item.note}</p>}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        aria-label={`Beoordeling voor ${item.title}`}
                        value={item.rating}
                        onChange={(e) => {
                          const nextVal = e.target.value as RatingLevel;
                          setState((prev) => ({
                            ...prev,
                            ratings: prev.ratings.map((r) => (r.id === item.id ? { ...r, rating: nextVal } : r)),
                          }));
                        }}
                        className={`bg-[#0d0f12] border border-[#262b35] rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none focus:border-[#d6aa55] cursor-pointer ${getRatingTextColor(
                          item.rating
                        )}`}
                      >
                        {RATING_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl} className="text-[#f1efe9] bg-[#16191f]">
                            {lvl}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setState((prev) => ({
                            ...prev,
                            ratings: prev.ratings.filter((r) => r.id !== item.id),
                          }));
                          showToast(`"${item.title}" verwijderd uit beoordelingen.`);
                        }}
                        className="p-1.5 rounded-lg text-[#a3aab8] hover:text-red-400 hover:bg-red-950/30 transition cursor-pointer"
                        title="Verwijder beoordeling"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Overgeslagen titels */}
            <div className="pt-4 border-t border-[#262b35]">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs uppercase tracking-widest text-[#a3aab8] font-semibold">
                  Overgeslagen titels ({state.skipped.length})
                </h3>
                <span className="text-xs text-[#a3aab8]">Worden niet opnieuw voorgesteld</span>
              </div>

              {state.skipped.length === 0 ? (
                <p className="text-xs text-[#a3aab8]/80">Je hebt nog geen titels overgeslagen.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {state.skipped.map((title) => (
                    <button
                      key={title}
                      type="button"
                      onClick={() => {
                        setState((prev) => ({
                          ...prev,
                          skipped: prev.skipped.filter((s) => s !== title),
                        }));
                        showToast(`"${title}" weer toegestaan in toekomstige selecties.`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#16191f] hover:bg-[#1f232b] border border-[#262b35] text-xs text-[#a3aab8] hover:text-[#f1efe9] transition cursor-pointer"
                      title="Klik om weer toe te staan"
                    >
                      <span>{title}</span>
                      <X className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Toast Container */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto px-4 py-3 rounded-xl border shadow-xl text-xs sm:text-sm backdrop-blur-md ${
              t.tone === 'error'
                ? 'border-red-700/80 bg-red-950/90 text-red-100'
                : t.tone === 'gold'
                ? 'border-[#d6aa55]/60 bg-[#16191f]/95 text-[#f1efe9]'
                : 'border-[#262b35] bg-[#16191f]/95 text-[#f1efe9]'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
