import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Monitor,
  Share,
  Smartphone,
  Tablet,
  WifiOff,
  X,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

type DeviceTab = 'desktop' | 'phone' | 'tablet';

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent;
    const iosDevice = /iPad|iPhone|iPod/.test(ua) && !(window as unknown as { MSStream?: unknown }).MSStream;
    setIsIOS(iosDevice);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const promptInstall = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    return outcome === 'accepted';
  };

  return {
    canPrompt: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    promptInstall,
  };
}

export function PWAInstallButton({
  compact = false,
  defaultDevice = 'desktop',
}: {
  compact?: boolean;
  defaultDevice?: DeviceTab;
}) {
  const { canPrompt, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [deviceTab, setDeviceTab] = useState<DeviceTab>(defaultDevice);
  const [copied, setCopied] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (canPrompt) {
      await promptInstall();
    } else {
      setShowGuide(true);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 hover:bg-slate-700 text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-2.5 py-1.5' : 'px-3.5 py-2'
        }`}
        title="Installeer AppCollectie op desktop, telefoon of Android-tablet"
      >
        <Download className="w-3.5 h-3.5 text-sky-400" />
        <span className={compact ? 'hidden sm:inline' : ''}>Installeer app</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setShowGuide(false)}
        >
          <div className="bg-[#111827] border border-slate-700 text-slate-100 rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-5 max-h-[90vh] overflow-y-auto custom-scroll">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Installeer op al je apparaten</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Eén app-link voor desktop, telefoon en Android-tablet — allemaal op dezelfde Gemini API-sleutel.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Device Selector Tabs */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800">
              <button
                type="button"
                onClick={() => setDeviceTab('desktop')}
                className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  deviceTab === 'desktop' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                Desktop
              </button>
              <button
                type="button"
                onClick={() => setDeviceTab('phone')}
                className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  deviceTab === 'phone' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                Telefoon
              </button>
              <button
                type="button"
                onClick={() => setDeviceTab('tablet')}
                className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  deviceTab === 'tablet' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Tablet className="w-3.5 h-3.5" />
                Android-tablet
              </button>
            </div>

            {deviceTab === 'desktop' && (
              <ol className="space-y-2.5 text-sm text-slate-300 list-decimal list-inside">
                <li>Open de gepubliceerde app-URL in <strong>Chrome</strong> of <strong>Edge</strong> (niet in het preview-venster).</li>
                <li>Klik rechts in de adresbalk op het <strong>Installeer-icoon</strong> (of menu ⋮ &gt; <strong>App installeren</strong>).</li>
                <li>AppCollectie opent nu in een eigen desktopvenster met taakbalk-/dock-icoon en logt in met je Google-account.</li>
              </ol>
            )}

            {deviceTab === 'phone' && (
              <ol className="space-y-2.5 text-sm text-slate-300 list-decimal list-inside">
                <li>Kopieer de link hieronder en open die op je telefoon.</li>
                {isIOS ? (
                  <li>
                    Tik in <strong>Safari</strong> op het <Share className="w-3.5 h-3.5 inline mx-0.5 text-sky-400" />{' '}
                    <strong>Deel-icoon</strong> &gt; <strong>Zet op beginscherm</strong>.
                  </li>
                ) : (
                  <li>
                    Tik in <strong>Chrome (Android)</strong> op menu <strong>⋮</strong> &gt;{' '}
                    <strong>App installeren</strong> (of <strong>Toevoegen aan startscherm</strong>). Op iPhone kies je in Safari <strong>Deel &gt; Zet op beginscherm</strong>.
                  </li>
                )}
                <li>Log eenmalig in met je Google-account: je projecten, Sudoku-stand en Kijkkompas-lijst lopen direct synchroon.</li>
              </ol>
            )}

            {deviceTab === 'tablet' && (
              <ol className="space-y-2.5 text-sm text-slate-300 list-decimal list-inside">
                <li>Open de gepubliceerde app-URL in <strong>Google Chrome</strong> op je Android-tablet.</li>
                <li>Tik rechtsboven op het menu <strong>⋮</strong> en kies <strong>App installeren</strong> (of tik op de installatiebalk in de adresbalk).</li>
                <li>
                  Je krijgt een volwaardige Android-tablet app op je startscherm (houd het icoon ingedrukt voor directe snelkoppelingen naar SimpelStudio, Sudoku Pro en Kijkkompas).
                </li>
              </ol>
            )}

            {/* Shared API Key & Copy Link Box */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
              <p className="text-xs text-slate-300 leading-relaxed">
                <strong className="text-white">Eén gedeelde Gemini API-sleutel:</strong> stel{' '}
                <code className="font-mono text-sky-300">GEMINI_API_KEY</code> één keer in via{' '}
                <strong>Settings &gt; Secrets</strong> in AI Studio. Alle apparaten gebruiken diezelfde sleutel
                automatisch via de server.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'App-link gekopieerd' : 'Kopieer app-link voor mobiel/tablet'}
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold transition-colors cursor-pointer"
              >
                Sluiten
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const [offline, setOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false));

  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-950/95 border border-amber-700/70 text-amber-100 text-xs font-medium shadow-lg backdrop-blur-md">
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>Offline modus — lokaal opgeslagen apps blijven bruikbaar.</span>
    </div>
  );
}
