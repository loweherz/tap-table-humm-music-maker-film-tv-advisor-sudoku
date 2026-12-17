import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Cloud,
  Compass,
  Grid3x3,
  KeyRound,
  LayoutGrid,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Music,
  Smartphone,
  Tablet,
} from 'lucide-react';
import SimpelStudioApp from './apps/simpelstudio/SimpelStudioApp';
import SudokuProApp from './apps/sudoku/SudokuProApp';
import KijkkompasApp from './apps/kijkkompas/KijkkompasApp';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstall';
import { AppErrorBoundary, AuthProvider, useAuth } from './context/AuthContext';

type AppRoute = 'home' | 'simpelstudio' | 'sudoku' | 'kijkkompas';

function parseHashRoute(): AppRoute {
  const raw = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (raw === 'simpelstudio') return 'simpelstudio';
  if (raw === 'sudoku') return 'sudoku';
  if (raw === 'kijkkompas') return 'kijkkompas';
  return 'home';
}

interface LocalSummaries {
  studio: string;
  sudoku: string;
  kijkkompas: string;
}

function readLocalSummaries(): LocalSummaries {
  let studio = '11 instrumenten · 10-delig drumstel · WAV-export';
  let sudoku = '4 niveaus · 5-staps logisch hintsysteem';
  let kijkkompas = '32 voorgeselecteerde titels · AI-curator';

  try {
    const rawStudio = localStorage.getItem('simpelstudio_pro_v2');
    if (rawStudio) {
      const parsed = JSON.parse(rawStudio);
      if (Array.isArray(parsed.tracks) && parsed.tracks.length > 0) {
        studio = `${parsed.tracks.length} sporen opgeslagen · ${parsed.bpm || 112} BPM · ${parsed.bars || 4} maten`;
      }
    }
  } catch {
    // keep default
  }

  try {
    const rawSudokuStats = localStorage.getItem('sudoku_pro_nl_stats_v1');
    const rawSudokuState = localStorage.getItem('sudoku_pro_nl_state_v1');
    const parts: string[] = [];
    if (rawSudokuState) {
      const st = JSON.parse(rawSudokuState);
      if (st?.difficulty) {
        const label = String(st.difficulty).charAt(0).toUpperCase() + String(st.difficulty).slice(1);
        parts.push(st.isCompleted ? `Laatste bord (${label}) opgelost` : `Lopend spel: ${label}`);
      }
    }
    if (rawSudokuStats) {
      const stats = JSON.parse(rawSudokuStats);
      const totalWon = Object.values(stats).reduce(
        (sum: number, item) => sum + (Number((item as { won?: number })?.won) || 0),
        0
      );
      if (totalWon > 0) parts.push(`${totalWon} opgelost`);
    }
    if (parts.length > 0) sudoku = parts.join(' · ');
  } catch {
    // keep default
  }

  try {
    const rawKijk = localStorage.getItem('kijkkompas_state_v2');
    if (rawKijk) {
      const st = JSON.parse(rawKijk);
      const parts: string[] = [];
      if (st?.currentlyFollowing?.title) {
        parts.push(`Nu bezig: ${st.currentlyFollowing.title}`);
      }
      if (Array.isArray(st?.watchlist)) {
        parts.push(`${st.watchlist.length} op kijklijst`);
      }
      if (Array.isArray(st?.ratings)) {
        parts.push(`${st.ratings.length} beoordeeld`);
      }
      if (parts.length > 0) kijkkompas = parts.join(' · ');
    }
  } catch {
    // keep default
  }

  return { studio, sudoku, kijkkompas };
}

function AppShell() {
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute());
  const { user, authReady, profileReady, signingIn, authError, signIn, signOut, clearAuthError } = useAuth();

  useEffect(() => {
    const onHashChange = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (next: AppRoute) => {
    const nextHash = next === 'home' ? '' : `#${next}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash || window.location.pathname);
    }
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const summaries = useMemo(() => readLocalSummaries(), [route, profileReady]);

  const navItems: Array<{ id: AppRoute; label: string; shortLabel: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Overzicht', shortLabel: 'Overzicht', icon: <LayoutGrid className="w-4 h-4 md:w-3.5 md:h-3.5" /> },
    { id: 'simpelstudio', label: 'SimpelStudio', shortLabel: 'Studio', icon: <Music className="w-4 h-4 md:w-3.5 md:h-3.5" /> },
    { id: 'sudoku', label: 'Sudoku Pro', shortLabel: 'Sudoku', icon: <Grid3x3 className="w-4 h-4 md:w-3.5 md:h-3.5" /> },
    { id: 'kijkkompas', label: 'Kijkkompas', shortLabel: 'Kompas', icon: <Compass className="w-4 h-4 md:w-3.5 md:h-3.5" /> },
  ];

  const appCards: Array<{
    id: Exclude<AppRoute, 'home'>;
    title: string;
    category: string;
    description: string;
    summary: string;
    icon: React.ReactNode;
    accentBg: string;
    accentBorder: string;
    ctaClass: string;
  }> = [
    {
      id: 'simpelstudio',
      title: 'SimpelStudio',
      category: 'Muziekstudio',
      description:
        'Browser-DAW met 11 instrumenten (inclusief jaren 80 Minneapolis-synths), 10-delig drumstel, live keyboard-opname, audio-omzetter en WAV-export.',
      summary: summaries.studio,
      icon: <Music className="w-5 h-5 text-sky-400" />,
      accentBg: 'bg-sky-500/10',
      accentBorder: 'border-sky-500/25',
      ctaClass: 'bg-sky-500 hover:bg-sky-400 text-slate-950',
    },
    {
      id: 'sudoku',
      title: 'Sudoku Pro',
      category: 'Logische Puzzel',
      description:
        'Unieke puzzels op vier moeilijkheidsgraden met een 5-staps menselijk hintsysteem, potloodkandidaten, statistieken en licht/donker thema.',
      summary: summaries.sudoku,
      icon: <Grid3x3 className="w-5 h-5 text-blue-400" />,
      accentBg: 'bg-blue-500/10',
      accentBorder: 'border-blue-500/25',
      ctaClass: 'bg-blue-600 hover:bg-blue-500 text-white',
    },
    {
      id: 'kijkkompas',
      title: 'Kijkkompas',
      category: 'Film & Seriecurator',
      description:
        'Persoonlijke film- en seriegids met regionale curatie, kijklijst, 1-serie focusmodus, smaakprofiel en AI-selecties via Gemini.',
      summary: summaries.kijkkompas,
      icon: <Compass className="w-5 h-5 text-[#d6aa55]" />,
      accentBg: 'bg-[#d6aa55]/10',
      accentBorder: 'border-[#d6aa55]/30',
      ctaClass: 'bg-[#d6aa55] hover:bg-[#e3ba69] text-[#0d0f12]',
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#090d16] text-slate-100">
      {/* Unified 3-Zone Top Navigation Bar (Desktop & Tablet full nav, Mobile compact header) */}
      <header className="sticky top-0 z-40 h-14 bg-[#0b101d]/95 border-b border-slate-800/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-3">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-2 text-left shrink-0 cursor-pointer group"
          >
            <div className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-sky-400 group-hover:border-sky-500/50 transition-colors">
              <LayoutGrid className="w-4 h-4" />
            </div>
            <span className="text-sm font-extrabold tracking-tight whitespace-nowrap text-white">
              AppCollectie
            </span>
          </button>

          {/* Zone 2: Desktop & Tablet App Switcher (hidden on small mobile phones where bottom nav is active) */}
          <nav
            aria-label="App navigatie"
            className="hidden md:flex items-center gap-1 overflow-x-auto no-scrollbar py-1"
          >
            {navItems.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-slate-800 text-white border border-slate-700'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Account Sync + Install */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {authReady && (
              user ? (
                <div className="flex items-center gap-1.5">
                  <div
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-xs text-slate-200 max-w-[150px] sm:max-w-[200px]"
                    title={`Ingelogd als ${user.email || user.displayName} — cloudsynchronisatie actief`}
                  >
                    <Cloud className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate font-medium">
                      {user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'Account'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={signOut}
                    className="p-1.5 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
                    title="Uitloggen"
                    aria-label="Uitloggen"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={signIn}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  title="Log in met je Google-account voor synchronisatie tussen desktop, telefoon en Android-tablet"
                >
                  {signingIn ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogIn className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">Google-sync</span>
                  <span className="sm:hidden">Inloggen</span>
                </button>
              )
            )}
            <PWAInstallButton compact />
          </div>
        </div>
      </header>

      {/* Auth Error Banner */}
      {authError && (
        <div className="bg-red-950/80 border-b border-red-800/70 text-red-100 px-4 py-2.5 text-xs flex items-center justify-between gap-3">
          <span>{authError}</span>
          <button
            type="button"
            onClick={clearAuthError}
            className="px-2 py-0.5 rounded border border-red-700 hover:bg-red-900 cursor-pointer shrink-0"
          >
            Sluiten
          </button>
        </div>
      )}

      {/* Active View (extra bottom padding on mobile phones for fixed bottom navigation) */}
      <div className="flex-1 pb-20 md:pb-0">
        {route === 'home' && (
          <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 sm:space-y-10">
            {/* Editorial Header + Account Sync Banner */}
            <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="max-w-2xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-400">
                  Desktop · Mobiele telefoon · Android-tablet
                </p>
                <h1 className="font-editorial text-3xl sm:text-5xl font-medium tracking-tight text-white leading-[1.12]">
                  Jouw eigen apps, gesynchroniseerd op elk apparaat.
                </h1>
                <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
                  Alledrie je apps werken op één gedeelde Gemini API-sleutel en synchroniseren automatisch via je
                  Google-account tussen desktop, telefoon en Android-tablet.
                </p>
              </div>

              {/* Account Sync Status Card */}
              <div className="bg-[#101726] border border-slate-800 rounded-2xl p-4 sm:min-w-[300px] lg:max-w-sm space-y-2.5 shrink-0">
                {user ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                        <Cloud className="w-3.5 h-3.5" />
                        Google-synchronisatie actief
                      </span>
                      <button
                        type="button"
                        onClick={signOut}
                        className="text-xs text-slate-400 hover:text-white cursor-pointer"
                      >
                        Uitloggen
                      </button>
                    </div>
                    <p className="text-xs text-slate-300 truncate">{user.email || user.displayName}</p>
                    <p className="text-[11px] text-slate-400">
                      Log op je telefoon en Android-tablet met ditzelfde Google-account in om direct verder te werken.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="text-xs font-semibold text-white">Synchroniseer tussen al je apparaten</div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Log in met je Google-account om je muziekprojecten, Sudoku-stand en Kijkkompas-lijst op elk scherm
                      bij te houden.
                    </p>
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={signIn}
                      className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-100 text-slate-950 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                    >
                      {signingIn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogIn className="w-3.5 h-3.5" />}
                      Inloggen met Google
                    </button>
                  </>
                )}
              </div>
            </header>

            {/* 3 App Cards (1 col mobile, 2 cols tablet, 3 cols desktop) */}
            <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {appCards.map((card) => (
                <article
                  key={card.id}
                  className="bg-[#101726] border border-slate-800 hover:border-slate-700 rounded-2xl p-6 flex flex-col justify-between gap-6 transition-colors"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className={`w-11 h-11 rounded-xl border flex items-center justify-center ${card.accentBg} ${card.accentBorder}`}
                      >
                        {card.icon}
                      </div>
                      <span className="text-xs font-medium text-slate-400">{card.category}</span>
                    </div>

                    <div className="space-y-2">
                      <h2 className="font-editorial text-2xl font-medium text-white">{card.title}</h2>
                      <p className="text-sm text-slate-400 leading-relaxed">{card.description}</p>
                    </div>
                  </div>

                  <div className="space-y-4 pt-4 border-t border-slate-800/90">
                    <p className="text-xs text-slate-300 leading-relaxed">{card.summary}</p>
                    <button
                      type="button"
                      onClick={() => navigate(card.id)}
                      className={`w-full py-3 md:py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${card.ctaClass}`}
                    >
                      <span>Open {card.title}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              ))}
            </section>

            {/* Multi-Device Install & Shared Gemini API Key Guide */}
            <section className="bg-[#101726]/80 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-white">
                    Eén app voor Desktop, Mobiele telefoon &amp; Android-tablet
                  </h3>
                  <p className="text-xs text-slate-400">
                    Alle drie de apparaten gebruiken automatisch dezelfde server-side Gemini API-sleutel.
                  </p>
                </div>
                <PWAInstallButton />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-[#0b101d] border border-slate-800/90 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <Monitor className="w-4 h-4 text-sky-400" />
                    Desktop (Windows / Mac)
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Open de gepubliceerde app-URL in Chrome of Edge en klik op het installatie-icoon in de adresbalk
                    voor een eigen desktop-venster.
                  </p>
                </div>

                <div className="bg-[#0b101d] border border-slate-800/90 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <Smartphone className="w-4 h-4 text-sky-400" />
                    Mobiele telefoon
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Open de link in Chrome (Android: menu ⋮ &gt; <strong>App installeren</strong>) of Safari (iPhone:{' '}
                    <strong>Deel &gt; Zet op beginscherm</strong>) met duim-navigatie onderaan.
                  </p>
                </div>

                <div className="bg-[#0b101d] border border-slate-800/90 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <Tablet className="w-4 h-4 text-sky-400" />
                    Android-tablet
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Open de link in Chrome op je Android-tablet en kies <strong>App installeren</strong> voor een
                    touch-geoptimaliseerde tablet-app met snelkoppelingen per app.
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/90 flex items-start gap-2.5 text-xs text-slate-300">
                <KeyRound className="w-4 h-4 text-[#d6aa55] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong className="text-white">Gedeelde Gemini API-sleutel:</strong> stel{' '}
                  <code className="font-mono text-sky-300">GEMINI_API_KEY</code> één keer in via{' '}
                  <strong>Settings &gt; Secrets</strong> in AI Studio. Je hoeft de sleutel nooit opnieuw op je telefoon
                  of Android-tablet in te voeren.
                </p>
              </div>
            </section>
          </main>
        )}

        {route === 'simpelstudio' && <SimpelStudioApp />}
        {route === 'sudoku' && <SudokuProApp />}
        {route === 'kijkkompas' && <KijkkompasApp />}
      </div>

      {/* Mobile Bottom Navigation Bar (< md) for native phone ergonomics */}
      <nav
        aria-label="Mobiele navigatie"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0b101d]/95 border-t border-slate-800 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4 h-16">
          {navItems.map((item) => {
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.icon}
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </AppErrorBoundary>
  );
}
