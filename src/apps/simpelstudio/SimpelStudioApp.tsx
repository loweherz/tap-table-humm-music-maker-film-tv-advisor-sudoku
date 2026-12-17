import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FolderOpen,
  Keyboard,
  Mic,
  Music,
  Play,
  Plus,
  Radio,
  Save,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  buildDrumNotesFromPreset,
  createDemoProject,
  createTrack,
  DRUM_KIT,
  DRUM_PRESETS,
  generateSmartBass,
  getChordProgression,
  getScaleSequence,
  InstrumentId,
  INSTRUMENTS,
  KBD_LETTERS,
  midiToName,
  ScaleId,
  SCALES,
  snapMidiToScale,
  STORAGE_KEY,
  StudioProject,
  StudioTrack,
  TrackNote,
} from './musicTheory';
import { renderProjectToWavBlob, SoundEngine } from './soundEngine';
import { analyzeAudioBuffer, AudioAnalysisResult } from './audioAnalyzer';
import { useAuth } from '../../context/AuthContext';
import { loadStudioCloud, saveStudioCloud } from '../../lib/cloudSync';

interface ToastItem {
  id: number;
  message: string;
  type: 'info' | 'success' | 'error';
}

type PresetCategory = 'beat' | 'bass' | 'chords';

function loadInitialProject(): StudioProject {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<StudioProject>;
      if (p && Array.isArray(p.tracks) && p.tracks.length > 0) {
        return {
          bpm: Number(p.bpm) || 112,
          bars: p.bars === 4 ? 4 : 2,
          scale: p.scale && SCALES[p.scale] ? p.scale : 'C_maj',
          metronome: Boolean(p.metronome),
          reverb: p.reverb !== undefined ? Boolean(p.reverb) : true,
          selectedTrackId: p.selectedTrackId || p.tracks[0]?.id || null,
          tracks: p.tracks,
        };
      }
    }
  } catch {
    // Fallback to demo
  }
  return createDemoProject();
}

export default function SimpelStudioApp() {
  const [project, setProject] = useState<StudioProject>(loadInitialProject);
  const projectRef = useRef(project);
  projectRef.current = project;

  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadStep, setPlayheadStep] = useState<number | null>(null);

  // Keyboard dock & live recording
  const [kbdOpen, setKbdOpen] = useState(false);
  const [kbdOctave, setKbdOctave] = useState(4);
  const [kbdRecordMode, setKbdRecordMode] = useState<'overdub' | 'replace'>('overdub');
  const [kbdTargetTrackId, setKbdTargetTrackId] = useState<string>(() => {
    const melodic = project.tracks.find((t) => t.instrument !== 'drums');
    return melodic?.id ?? '';
  });
  const [isKbdCountingDown, setIsKbdCountingDown] = useState(false);
  const [countdownNum, setCountdownNum] = useState(4);
  const [countdownTrackName, setCountdownTrackName] = useState('');
  const [isKbdRecording, setIsKbdRecording] = useState(false);
  const [kbdRecordTrackId, setKbdRecordTrackId] = useState<string | null>(null);
  const [pressedKeys, setPressedKeys] = useState<Set<number>>(new Set());

  // Modals
  const [audioModalOpen, setAudioModalOpen] = useState(false);
  const [audioTab, setAudioTab] = useState<'upload' | 'mic'>('upload');
  const [dragOver, setDragOver] = useState(false);
  const [pendingConv, setPendingConv] = useState<(AudioAnalysisResult & { label: string }) | null>(null);
  const [selectedConvInst, setSelectedConvInst] = useState<InstrumentId>('eguitar');

  // Mic recording
  const [micCountdown, setMicCountdown] = useState<number | null>(null);
  const [micRecording, setMicRecording] = useState(false);
  const [micVu, setMicVu] = useState(0);
  const [micProgress, setMicProgress] = useState(0);
  const [micMetro, setMicMetro] = useState(true);

  // Preset & clear modals
  const [presetCat, setPresetCat] = useState<PresetCategory | null>(null);
  const [presetReplace, setPresetReplace] = useState(true);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Busy & toasts
  const [busyText, setBusyText] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Audio & scheduler refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const engineRef = useRef<SoundEngine | null>(null);
  const schedulerTimerRef = useRef<number | null>(null);
  const currentStepRef = useRef(0);
  const nextNoteTimeRef = useRef(0);
  const loopCycleStartRef = useRef(0);
  const isPlayingRef = useRef(false);
  const isKbdRecordingRef = useRef(false);
  const kbdRecordTrackIdRef = useRef<string | null>(null);
  const tapTimesRef = useRef<number[]>([]);
  const countdownTimersRef = useRef<number[]>([]);
  const heldNotesRef = useRef<Map<string, { trackId: string | null; step: number; midi: number; startTime: number }>>(
    new Map(),
  );

  // Mic refs
  const micStreamRef = useRef<MediaStream | null>(null);
  const micRecorderRef = useRef<MediaRecorder | null>(null);
  const micChunksRef = useRef<Blob[]>([]);
  const micVuRafRef = useRef<number | null>(null);
  const micTimerRef = useRef<number | null>(null);
  const micProgIntRef = useRef<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);

  isPlayingRef.current = isPlaying;
  isKbdRecordingRef.current = isKbdRecording;
  kbdRecordTrackIdRef.current = kbdRecordTrackId;

  const showToast = useCallback((message: string, type: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  const { user, profileReady } = useAuth();
  const cloudHydratedRef = useRef<string | null>(null);
  const lastSyncedHashRef = useRef<string>('');

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    } catch {
      // Ignore quota errors
    }
  }, [project]);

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
        const cloud = await loadStudioCloud(user.uid);
        if (cancelled) return;
        if (cloud) {
          lastSyncedHashRef.current = JSON.stringify({
            bpm: cloud.bpm,
            bars: cloud.bars,
            scale: cloud.scale,
            reverb: cloud.reverb,
            tracks: cloud.tracks,
          });
          setProject(cloud);
        } else {
          const cur = projectRef.current;
          lastSyncedHashRef.current = JSON.stringify({
            bpm: cur.bpm,
            bars: cur.bars,
            scale: cur.scale,
            reverb: cur.reverb,
            tracks: cur.tracks,
          });
          await saveStudioCloud(user.uid, cur);
        }
        cloudHydratedRef.current = user.uid;
      } catch (err) {
        console.error('SimpelStudio cloud sync load error:', err);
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
      bpm: project.bpm,
      bars: project.bars,
      scale: project.scale,
      reverb: project.reverb,
      tracks: project.tracks,
    });
    if (hash === lastSyncedHashRef.current) return;
    const timer = window.setTimeout(() => {
      lastSyncedHashRef.current = hash;
      void saveStudioCloud(user.uid, project).catch((err) => {
        console.error('SimpelStudio cloud sync save error:', err);
      });
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [profileReady, user, project]);

  // Keep kbdTargetTrackId valid
  useEffect(() => {
    const melodic = project.tracks.filter((t) => t.instrument !== 'drums');
    if (melodic.length === 0) {
      if (kbdTargetTrackId !== '') setKbdTargetTrackId('');
    } else if (!melodic.some((t) => t.id === kbdTargetTrackId)) {
      setKbdTargetTrackId(melodic[0].id);
    }
  }, [project.tracks, kbdTargetTrackId]);

  const ensureAudio = useCallback(() => {
    if (!audioCtxRef.current) {
      const AC =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      audioCtxRef.current = ctx;
      engineRef.current = new SoundEngine(ctx, projectRef.current.reverb);
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  const cleanupMic = useCallback(() => {
    if (micVuRafRef.current) cancelAnimationFrame(micVuRafRef.current);
    if (micTimerRef.current) clearTimeout(micTimerRef.current);
    if (micProgIntRef.current) clearInterval(micProgIntRef.current);
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    micRecorderRef.current = null;
    setMicCountdown(null);
    setMicRecording(false);
    setMicVu(0);
    setMicProgress(0);
  }, []);

  const stopKeyboardRecording = useCallback(
    (stopTransport = true) => {
      countdownTimersRef.current.forEach((id) => clearTimeout(id));
      countdownTimersRef.current = [];
      heldNotesRef.current.clear();
      setPressedKeys(new Set());

      const wasRec = isKbdRecordingRef.current;
      setIsKbdCountingDown(false);
      setIsKbdRecording(false);
      setKbdRecordTrackId(null);

      if (stopTransport && isPlayingRef.current) {
        setIsPlaying(false);
        isPlayingRef.current = false;
        if (schedulerTimerRef.current) {
          clearInterval(schedulerTimerRef.current);
          schedulerTimerRef.current = null;
        }
        setPlayheadStep(null);
      }

      if (wasRec) {
        showToast('Opname opgeslagen in je spoor!', 'success');
      }
    },
    [showToast],
  );

  const stopPlayback = useCallback(() => {
    if (isKbdRecordingRef.current || countdownTimersRef.current.length > 0) {
      stopKeyboardRecording(false);
    }
    setIsPlaying(false);
    isPlayingRef.current = false;
    if (schedulerTimerRef.current) {
      clearInterval(schedulerTimerRef.current);
      schedulerTimerRef.current = null;
    }
    setPlayheadStep(null);
  }, [stopKeyboardRecording]);

  const scheduleStep = useCallback((stepIndex: number, time: number) => {
    const p = projectRef.current;
    const engine = engineRef.current;
    const ctx = audioCtxRef.current;
    if (!engine || !ctx) return;

    const anySolo = p.tracks.some((t) => t.solo);
    const stepDur = 60 / p.bpm / 4;

    if (stepIndex === 0) {
      loopCycleStartRef.current = time;
    }

    if ((p.metronome || isKbdRecordingRef.current) && stepIndex % 4 === 0) {
      engine.playClick(time, stepIndex % 16 === 0);
    }

    for (const track of p.tracks) {
      if (track.muted) continue;
      if (anySolo && !track.solo) continue;

      for (const n of track.notes) {
        if (n.step === stepIndex) {
          const len = Math.max(1, n.len || 1);
          const dur = Math.max(stepDur * 1.15, len * stepDur * 0.96);
          engine.playNote(track.instrument, n.midi, time, dur, track.volume);
        }
      }
    }

    const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
    window.setTimeout(() => {
      if (isPlayingRef.current) {
        setPlayheadStep(stepIndex);
      }
    }, delayMs);
  }, []);

  const startPlayback = useCallback(() => {
    if (projectRef.current.tracks.length === 0) {
      showToast('Voeg eerst een spoor toe om af te spelen', 'error');
      return;
    }
    const ctx = ensureAudio();
    engineRef.current?.setReverb(projectRef.current.reverb);
    setIsPlaying(true);
    isPlayingRef.current = true;
    currentStepRef.current = 0;
    nextNoteTimeRef.current = ctx.currentTime + 0.04;
    loopCycleStartRef.current = nextNoteTimeRef.current;

    if (schedulerTimerRef.current) clearInterval(schedulerTimerRef.current);
    schedulerTimerRef.current = window.setInterval(() => {
      const p = projectRef.current;
      const stepDur = 60 / p.bpm / 4;
      const total = p.bars * 16;
      const c = audioCtxRef.current;
      if (!c) return;
      while (nextNoteTimeRef.current < c.currentTime + 0.11) {
        scheduleStep(currentStepRef.current, nextNoteTimeRef.current);
        nextNoteTimeRef.current += stepDur;
        currentStepRef.current = (currentStepRef.current + 1) % total;
      }
    }, 22);
  }, [ensureAudio, scheduleStep, showToast]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (schedulerTimerRef.current) clearInterval(schedulerTimerRef.current);
      countdownTimersRef.current.forEach((id) => clearTimeout(id));
      cleanupMic();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close();
      }
    };
  }, [cleanupMic]);

  // Live Keyboard Recording
  const startKeyboardRecording = useCallback(
    (explicitTrackId?: string | null) => {
      if (isKbdRecordingRef.current || isKbdCountingDown) {
        stopKeyboardRecording(true);
        return;
      }

      const ctx = ensureAudio();
      let target =
        (explicitTrackId
          ? projectRef.current.tracks.find((t) => t.id === explicitTrackId && t.instrument !== 'drums')
          : null) ||
        projectRef.current.tracks.find((t) => t.id === kbdTargetTrackId && t.instrument !== 'drums') ||
        projectRef.current.tracks.find((t) => t.instrument !== 'drums');

      if (!target) {
        const created = createTrack({
          name: 'Ingespeeld Deuntje',
          instrument: 'piano',
          notes: [],
          volume: 0.85,
          expanded: true,
        });
        target = created;
        setProject((prev) => ({
          ...prev,
          selectedTrackId: created.id,
          tracks: [created, ...prev.tracks],
        }));
      }

      const targetId = target.id;
      const targetName = target.name;
      setKbdRecordTrackId(targetId);
      setKbdTargetTrackId(targetId);
      setKbdOpen(true);

      if (isPlayingRef.current) stopPlayback();

      if (kbdRecordMode === 'replace') {
        setProject((prev) => ({
          ...prev,
          selectedTrackId: targetId,
          tracks: prev.tracks.map((t) => (t.id === targetId ? { ...t, notes: [] } : t)),
        }));
      } else {
        setProject((prev) => ({ ...prev, selectedTrackId: targetId }));
      }

      setIsKbdCountingDown(true);
      setCountdownTrackName(targetName);
      const beatMs = (60 / projectRef.current.bpm) * 1000;

      countdownTimersRef.current.forEach((id) => clearTimeout(id));
      countdownTimersRef.current = [];
      [4, 3, 2, 1].forEach((num, idx) => {
        const tid = window.setTimeout(() => {
          setCountdownNum(num);
          engineRef.current?.playClick(ctx.currentTime, num === 4);
        }, idx * beatMs);
        countdownTimersRef.current.push(tid);
      });

      const startTid = window.setTimeout(() => {
        setIsKbdCountingDown(false);
        setIsKbdRecording(true);
        isKbdRecordingRef.current = true;
        kbdRecordTrackIdRef.current = targetId;
        heldNotesRef.current.clear();
        startPlayback();
        showToast(`Opname gestart in "${targetName}" — speel op A t/m L!`, 'info');
      }, 4 * beatMs);
      countdownTimersRef.current.push(startTid);
    },
    [ensureAudio, isKbdCountingDown, kbdRecordMode, kbdTargetTrackId, showToast, startPlayback, stopKeyboardRecording, stopPlayback],
  );

  const createNewTrackAndRecord = useCallback(() => {
    const newTrack = createTrack({
      name: 'Toetsenbord Melodie',
      instrument: 'piano',
      notes: [],
      volume: 0.85,
      expanded: true,
    });
    setProject((prev) => ({
      ...prev,
      selectedTrackId: newTrack.id,
      tracks: [newTrack, ...prev.tracks],
    }));
    projectRef.current = {
      ...projectRef.current,
      selectedTrackId: newTrack.id,
      tracks: [newTrack, ...projectRef.current.tracks],
    };
    setKbdTargetTrackId(newTrack.id);
    setKbdOpen(true);
    startKeyboardRecording(newTrack.id);
  }, [startKeyboardRecording]);

  const handleKeyboardNoteOn = useCallback(
    (keyIdx: number, midi: number) => {
      const ctx = ensureAudio();
      const keyId = `k_${keyIdx}`;
      if (heldNotesRef.current.has(keyId)) return;

      setPressedKeys((prev) => {
        const next = new Set(prev);
        next.add(keyIdx);
        return next;
      });

      const p = projectRef.current;
      const target =
        (isKbdRecordingRef.current && p.tracks.find((t) => t.id === kbdRecordTrackIdRef.current)) ||
        p.tracks.find((t) => t.id === kbdTargetTrackId && t.instrument !== 'drums') ||
        p.tracks.find((t) => t.instrument !== 'drums');

      const inst: InstrumentId = target ? target.instrument : 'piano';
      const vol = target ? target.volume : 0.85;
      engineRef.current?.playNote(inst, midi, ctx.currentTime, 0.55, vol);

      if (isKbdRecordingRef.current && target) {
        const stepDur = 60 / p.bpm / 4;
        const total = p.bars * 16;
        const elapsed = Math.max(0, ctx.currentTime - loopCycleStartRef.current);
        const qStep = Math.round(elapsed / stepDur) % total;

        const trackId = target.id;
        setProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) => {
            if (t.id !== trackId) return t;
            const filtered = t.notes.filter((n) => !(n.step === qStep && n.midi === midi));
            return { ...t, notes: [...filtered, { step: qStep, midi, len: 1 }] };
          }),
        }));
        heldNotesRef.current.set(keyId, { trackId, step: qStep, midi, startTime: ctx.currentTime });
      } else {
        heldNotesRef.current.set(keyId, { trackId: null, step: 0, midi, startTime: ctx.currentTime });
      }
    },
    [ensureAudio, kbdTargetTrackId],
  );

  const handleKeyboardNoteOff = useCallback((keyIdx: number) => {
    const keyId = `k_${keyIdx}`;
    setPressedKeys((prev) => {
      if (!prev.has(keyIdx)) return prev;
      const next = new Set(prev);
      next.delete(keyIdx);
      return next;
    });

    const held = heldNotesRef.current.get(keyId);
    if (!held) return;
    heldNotesRef.current.delete(keyId);

    if (held.trackId && audioCtxRef.current) {
      const stepDur = 60 / projectRef.current.bpm / 4;
      const heldSec = Math.max(0, audioCtxRef.current.currentTime - held.startTime);
      const lenSteps = Math.max(1, Math.min(8, Math.round(heldSec / stepDur)));
      if (lenSteps > 1) {
        setProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) => {
            if (t.id !== held.trackId) return t;
            return {
              ...t,
              notes: t.notes.map((n) =>
                n.step === held.step && n.midi === held.midi ? { ...n, len: lenSteps } : n,
              ),
            };
          }),
        }));
      }
    }
  }, []);

  // Physical keyboard listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag && ['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (isKbdRecordingRef.current || isKbdCountingDown) stopKeyboardRecording(true);
        else if (isPlayingRef.current) stopPlayback();
        else startPlayback();
        return;
      }

      const k = e.key.toUpperCase();
      if (k === 'Z') {
        setKbdOctave((o) => Math.max(2, o - 1));
        return;
      }
      if (k === 'X') {
        setKbdOctave((o) => Math.min(6, o + 1));
        return;
      }

      const idx = KBD_LETTERS.indexOf(k);
      if (idx > -1) {
        const seq = getScaleSequence(projectRef.current.scale, kbdOctave, 9);
        handleKeyboardNoteOn(idx, seq[idx]);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const idx = KBD_LETTERS.indexOf(e.key.toUpperCase());
      if (idx > -1) handleKeyboardNoteOff(idx);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleKeyboardNoteOff, handleKeyboardNoteOn, isKbdCountingDown, kbdOctave, startPlayback, stopKeyboardRecording, stopPlayback]);

  // Project controls
  const setBpm = (val: number) => {
    const clamped = Math.max(60, Math.min(160, Math.round(val)));
    setProject((prev) => ({ ...prev, bpm: clamped }));
  };

  const handleTapTempo = () => {
    const now = Date.now();
    const arr = tapTimesRef.current;
    if (arr.length && now - arr[arr.length - 1] > 2000) arr.length = 0;
    arr.push(now);
    if (arr.length > 5) arr.shift();
    if (arr.length >= 2) {
      let sum = 0;
      for (let i = 1; i < arr.length; i++) sum += arr[i] - arr[i - 1];
      setBpm(60000 / (sum / (arr.length - 1)));
    }
  };

  const handleBarsChange = (nb: 2 | 4) => {
    if (nb === project.bars) return;
    setProject((prev) => {
      const tracks = prev.tracks.map((t) => {
        if (nb === 4 && prev.bars === 2) {
          const extra = t.notes
            .filter((n) => !(t.instrument === 'drums' && n.midi === 49))
            .map((n) => ({ ...n, step: n.step + 32 }));
          return { ...t, notes: [...t.notes, ...extra] };
        }
        return { ...t, notes: t.notes.filter((n) => n.step < 32) };
      });
      return { ...prev, bars: nb, tracks };
    });
    currentStepRef.current = currentStepRef.current % (nb * 16);
  };

  const handleScaleChange = (newScale: ScaleId) => {
    setProject((prev) => ({
      ...prev,
      scale: newScale,
      tracks: prev.tracks.map((t) =>
        t.instrument === 'drums'
          ? t
          : { ...t, notes: t.notes.map((n) => ({ ...n, midi: snapMidiToScale(n.midi, newScale) })) },
      ),
    }));
    showToast(`Toonsoort ingesteld op ${SCALES[newScale].name}`);
  };

  const handleToggleReverb = () => {
    setProject((prev) => {
      const next = !prev.reverb;
      engineRef.current?.setReverb(next);
      return { ...prev, reverb: next };
    });
  };

  const handleSaveJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SimpelStudio-project-${project.bpm}bpm.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    showToast('Projectbestand (.json) opgeslagen!', 'success');
  };

  const handleLoadJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const text = await f.text();
      const parsed = JSON.parse(text) as Partial<StudioProject>;
      if (!parsed || !Array.isArray(parsed.tracks)) throw new Error('Invalid');
      stopPlayback();
      setProject({
        bpm: Number(parsed.bpm) || 112,
        bars: parsed.bars === 4 ? 4 : 2,
        scale: parsed.scale && SCALES[parsed.scale] ? parsed.scale : 'C_maj',
        metronome: Boolean(parsed.metronome),
        reverb: parsed.reverb !== undefined ? Boolean(parsed.reverb) : true,
        selectedTrackId: parsed.tracks[0]?.id ?? null,
        tracks: parsed.tracks,
      });
      showToast(`Project "${f.name}" geladen!`, 'success');
    } catch {
      showToast('Ongeldig projectbestand.', 'error');
    }
    e.target.value = '';
  };

  const handleExportWav = async () => {
    if (project.tracks.length === 0) {
      showToast('Voeg eerst sporen toe om te exporteren.', 'error');
      return;
    }
    setBusyText('Mixen naar 16-bit .WAV bestand…');
    try {
      const blob = await renderProjectToWavBlob(project);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `SimpelStudio-${project.bpm}bpm-${project.scale}.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast('Jouw .WAV bestand is gedownload!', 'success');
    } catch {
      showToast('Exporteren mislukt. Probeer het opnieuw.', 'error');
    } finally {
      setBusyText(null);
    }
  };

  const handleLoadDemo = () => {
    stopPlayback();
    const demo = createDemoProject();
    setProject(demo);
    projectRef.current = demo;
    showToast('Demo geladen! Klik op een spoor om noten te bewerken of op te nemen.', 'success');
    startPlayback();
  };

  // Audio upload / mic analysis
  const processAudioBuffer = async (arrayBuffer: ArrayBuffer, label: string) => {
    setBusyText('Toonhoogtes en ritme analyseren…');
    try {
      const ctx = ensureAudio();
      const audioBuf = await ctx.decodeAudioData(arrayBuffer.slice(0));
      const res = analyzeAudioBuffer(audioBuf, projectRef.current.bpm, projectRef.current.bars * 16);
      if (res.melodicRaw.length === 0 && res.drumNotes.length === 0) {
        showToast('Geen duidelijke toon gehoord. Probeer iets luider of een duidelijker fragment.', 'error');
        return;
      }
      setPendingConv({ label, ...res });
      setSelectedConvInst(res.melodicRaw.length >= 2 ? 'eguitar' : 'drums');
    } catch {
      showToast('Kon dit audiobestand niet lezen. Probeer .wav, .mp3 of .m4a.', 'error');
    } finally {
      setBusyText(null);
    }
  };

  const buildConvertedNotes = useCallback(
    (inst: InstrumentId): TrackNote[] => {
      if (!pendingConv) return [];
      if (inst === 'drums') {
        if (pendingConv.drumNotes.length > 0) return pendingConv.drumNotes;
        return pendingConv.melodicRaw.map((m, i) => ({ step: m.step, midi: i % 2 === 0 ? 36 : 38, len: 1 }));
      }
      const meta = INSTRUMENTS[inst];
      return pendingConv.melodicRaw.map((item) => {
        let midi = snapMidiToScale(item.rawMidi, project.scale);
        if (meta.isBass) {
          while (midi > 50) midi -= 12;
          while (midi < 36) midi += 12;
        } else if (meta.isHigh) {
          while (midi < 67) midi += 12;
          while (midi > 86) midi -= 12;
        } else {
          while (midi < 55) midi += 12;
          while (midi > 76) midi -= 12;
        }
        return { step: item.step, midi, len: item.len || 1 };
      });
    },
    [pendingConv, project.scale],
  );

  const previewConverted = (instOverride?: InstrumentId) => {
    const inst = instOverride || selectedConvInst;
    const ctx = ensureAudio();
    const notes = buildConvertedNotes(inst);
    const stepDur = 60 / project.bpm / 4;
    const now = ctx.currentTime + 0.05;
    notes.forEach((n) => {
      engineRef.current?.playNote(inst, n.midi, now + n.step * stepDur, Math.max(stepDur, (n.len || 1) * stepDur), 0.85);
    });
  };

  const startMicRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Microfoon niet ondersteund in deze browser. Gebruik Upload bestand.', 'error');
      return;
    }
    let stream: MediaStream;
    try {
      ensureAudio();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
    } catch {
      showToast('Geen toegang tot microfoon. Geef toestemming of upload een spraakmemo.', 'error');
      return;
    }

    const ctx = ensureAudio();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 256;
    src.connect(an);
    const arr = new Uint8Array(an.frequencyBinCount);
    const vuLoop = () => {
      an.getByteTimeDomainData(arr);
      let s = 0;
      for (let i = 0; i < arr.length; i++) {
        const v = (arr[i] - 128) / 128;
        s += v * v;
      }
      setMicVu(Math.min(100, Math.round(Math.sqrt(s / arr.length) * 350)));
      micVuRafRef.current = requestAnimationFrame(vuLoop);
    };
    vuLoop();

    const beatMs = (60 / project.bpm) * 1000;
    let c = 3;
    const stepCount = () => {
      setMicCountdown(c);
      if (micMetro) engineRef.current?.playClick(ctx.currentTime, c === 1);
      if (c > 1) {
        c--;
        micTimerRef.current = window.setTimeout(stepCount, beatMs);
      } else {
        micTimerRef.current = window.setTimeout(() => {
          setMicCountdown(null);
          setMicRecording(true);
          micChunksRef.current = [];
          try {
            const recorder = new MediaRecorder(stream);
            micRecorderRef.current = recorder;
            recorder.ondataavailable = (ev) => {
              if (ev.data && ev.data.size > 0) micChunksRef.current.push(ev.data);
            };
            recorder.onstop = async () => {
              const blob = new Blob(micChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
              cleanupMic();
              const buf = await blob.arrayBuffer();
              await processAudioBuffer(buf, 'Microfoon-opname');
            };
            recorder.start();

            const loopMs = project.bars * 16 * (60 / project.bpm / 4) * 1000;
            if (micMetro) {
              for (let b = 0; b < project.bars * 4; b++) {
                engineRef.current?.playClick(ctx.currentTime + (b * beatMs) / 1000, b % 4 === 0);
              }
            }
            const t0 = Date.now();
            micProgIntRef.current = window.setInterval(() => {
              setMicProgress(Math.min(100, ((Date.now() - t0) / loopMs) * 100));
            }, 60);
            micTimerRef.current = window.setTimeout(() => {
              if (micRecorderRef.current && micRecorderRef.current.state === 'recording') {
                micRecorderRef.current.stop();
              }
            }, loopMs + 140);
          } catch {
            cleanupMic();
            showToast('Opname starten mislukt.', 'error');
          }
        }, beatMs);
      }
    };
    stepCount();
  };

  // Prince GR-700 1-click track
  const addPrinceGr700Track = () => {
    const seq = getScaleSequence(project.scale, 4, 9);
    const total = project.bars * 16;
    const notes: TrackNote[] = [];
    const pattern = [
      { s: 0, d: 4, l: 1 },
      { s: 2, d: 5, l: 1 },
      { s: 3, d: 4, l: 1 },
      { s: 6, d: 2, l: 2 },
      { s: 10, d: 4, l: 1 },
      { s: 12, d: 7, l: 2 },
      { s: 15, d: 5, l: 1 },
    ];
    for (let bar = 0; bar < project.bars; bar++) {
      const off = bar * 16;
      pattern.forEach((p) => {
        if (off + p.s < total) notes.push({ step: off + p.s, midi: seq[p.d], len: p.l });
      });
    }

    const t = createTrack({
      name: 'Prince Synth (GR-700)',
      instrument: 'gr700',
      notes,
      volume: 0.82,
      expanded: true,
    });
    setProject((prev) => {
      const next = { ...prev, selectedTrackId: t.id, tracks: [t, ...prev.tracks] };
      projectRef.current = next;
      return next;
    });
    setKbdTargetTrackId(t.id);
    setKbdOpen(true);
    showToast('Quacky Guitar Synth (GR-700) toegevoegd! Speel direct mee op A t/m L.', 'success');
    if (!isPlayingRef.current) startPlayback();
  };

  // Track mutations
  const updateTrack = (id: string, fn: (t: StudioTrack) => StudioTrack) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === id ? fn(t) : t)),
    }));
  };

  const changeTrackInstrument = (track: StudioTrack, newInst: InstrumentId) => {
    const wasDrums = track.instrument === 'drums';
    const meta = INSTRUMENTS[newInst];
    let notes = track.notes;
    if (newInst === 'drums' && !wasDrums) {
      notes = buildDrumNotesFromPreset(DRUM_PRESETS[0], project.bars);
    } else if (wasDrums && newInst !== 'drums') {
      notes = [];
    } else if (meta.isBass) {
      notes = notes.map((n) => {
        let m = n.midi;
        while (m > 48) m -= 12;
        while (m < 34) m += 12;
        return { ...n, midi: m };
      });
    } else if (meta.isHigh) {
      notes = notes.map((n) => {
        let m = n.midi;
        while (m < 67) m += 12;
        while (m > 86) m -= 12;
        return { ...n, midi: m };
      });
    } else if (!wasDrums) {
      notes = notes.map((n) => {
        let m = n.midi;
        while (m < 55) m += 12;
        while (m > 76) m -= 12;
        return { ...n, midi: m };
      });
    }
    updateTrack(track.id, (t) => ({ ...t, instrument: newInst, notes }));
  };

  const toggleGridCell = (track: StudioTrack, step: number, midi: number) => {
    ensureAudio();
    const exists = track.notes.some((n) => n.step === step && n.midi === midi);
    if (!exists) {
      engineRef.current?.playNote(track.instrument, midi, audioCtxRef.current!.currentTime, 0.25, track.volume);
    }
    updateTrack(track.id, (t) => ({
      ...t,
      notes: exists
        ? t.notes.filter((n) => !(n.step === step && n.midi === midi))
        : [...t.notes, { step, midi, len: 1 }],
    }));
  };

  const totalSteps = project.bars * 16;
  const kbdNotes = useMemo(() => getScaleSequence(project.scale, kbdOctave, 9), [project.scale, kbdOctave]);
  const melodicTracks = useMemo(() => project.tracks.filter((t) => t.instrument !== 'drums'), [project.tracks]);
  const maat = playheadStep !== null ? Math.floor(playheadStep / 16) + 1 : 1;
  const tel = playheadStep !== null ? Math.floor((playheadStep % 16) / 4) + 1 : 1;
  const loopSec = (totalSteps * (60 / project.bpm / 4)).toFixed(1);

  return (
    <div className={`min-h-[calc(100vh-57px)] bg-[#0a0e17] text-slate-50 ${kbdOpen ? 'pb-64' : 'pb-24'}`}>
      {/* Transport Toolbar */}
      <div className="sticky top-[57px] z-30 bg-[#0a0e17]/95 backdrop-blur-md border-b border-[#24304a]">
        <div className="max-w-7xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          {/* Play + Brand */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center shadow-sm shrink-0">
                <Music className="w-4 h-4 text-white" />
              </div>
              <span className="font-extrabold text-sm tracking-tight whitespace-nowrap">
                Simpel<span className="text-sky-400">Studio</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => (isPlaying ? stopPlayback() : startPlayback())}
              title="Afspelen of stoppen (Spatiebalk)"
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs transition cursor-pointer whitespace-nowrap ${
                isPlaying
                  ? 'bg-rose-500 hover:bg-rose-400 text-white'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{isPlaying ? 'Stoppen' : 'Afspelen'}</span>
            </button>
          </div>

          {/* BPM, Bars, Scale, Metronome, Reverb */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 bg-[#1a2336] border border-[#24304a] rounded-xl px-2.5 py-1.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setBpm(project.bpm - 2)}
                className="px-1.5 py-0.5 rounded bg-[#25324d] hover:bg-[#334569] cursor-pointer"
              >
                −
              </button>
              <span className="font-mono tabular-nums text-sky-400 font-bold min-w-[54px] text-center">
                {project.bpm} BPM
              </span>
              <input
                type="range"
                min={60}
                max={160}
                value={project.bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="studio-range w-16"
                aria-label="Tempo BPM"
              />
              <button
                type="button"
                onClick={() => setBpm(project.bpm + 2)}
                className="px-1.5 py-0.5 rounded bg-[#25324d] hover:bg-[#334569] cursor-pointer"
              >
                +
              </button>
              <button
                type="button"
                onClick={handleTapTempo}
                className="px-2 py-0.5 rounded bg-[#25324d] hover:bg-[#334569] cursor-pointer"
              >
                Tap
              </button>
            </div>

            <div className="inline-flex bg-[#1a2336] border border-[#24304a] rounded-xl p-0.5">
              {([2, 4] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => handleBarsChange(b)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                    project.bars === b ? 'bg-sky-400 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {b} maten
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1.5 bg-[#1a2336] border border-[#24304a] rounded-xl px-2.5 py-1.5 text-xs">
              <span className="text-slate-400">Toonsoort:</span>
              <select
                value={project.scale}
                onChange={(e) => handleScaleChange(e.target.value as ScaleId)}
                className="bg-transparent font-bold text-slate-100 outline-none cursor-pointer"
              >
                {Object.values(SCALES).map((s) => (
                  <option key={s.id} value={s.id} className="bg-[#121826] text-slate-100">
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setProject((prev) => ({ ...prev, metronome: !prev.metronome }))}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                project.metronome
                  ? 'bg-sky-400/15 border-sky-400/50 text-sky-300'
                  : 'bg-[#1a2336] border-[#24304a] text-slate-400 hover:text-white'
              }`}
            >
              Metronoom
            </button>

            <button
              type="button"
              onClick={handleToggleReverb}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                project.reverb
                  ? 'bg-sky-400/15 border-sky-400/50 text-sky-300'
                  : 'bg-[#1a2336] border-[#24304a] text-slate-400 hover:text-white'
              }`}
            >
              Galm
            </button>
          </div>

          {/* Save / Load / Export */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1a2336] hover:bg-[#232f48] border border-[#24304a] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              Opslaan
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1a2336] hover:bg-[#232f48] border border-[#24304a] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Laden
            </button>
            <input ref={fileInputRef} type="file" accept=".json,application/json" onChange={handleLoadJson} className="hidden" />
            <button
              type="button"
              onClick={handleExportWav}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-extrabold cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download .WAV
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 py-5 space-y-5">
        {/* Hero Card */}
        <section className="rounded-2xl border border-[#24304a] bg-[#121826] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <h2 className="text-lg font-extrabold tracking-tight text-white">Maak binnen 1 minuut je eigen track</h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Upload of neurie een deuntje en zet het om in gitaar, bas, piano of drums — of speel direct zuivere noten in met je toetsenbord.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (isPlaying) stopPlayback();
                setPendingConv(null);
                setAudioTab('upload');
                setAudioModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Mic className="w-4 h-4" />
              Upload of Neurie Deuntje
            </button>
            <button
              type="button"
              onClick={createNewTrackAndRecord}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Radio className="w-4 h-4" />
              Neem op met toetsenbord
            </button>
            <button
              type="button"
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1a2336] hover:bg-[#232f48] border border-[#334366] text-sky-300 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Zap className="w-4 h-4" />
              Speel Demo
            </button>
          </div>
        </section>

        {/* Tracks Section */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-bold tracking-wide text-slate-400">
              Jouw sporen ({project.tracks.length})
            </h3>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(true)}
                className="text-xs text-slate-400 hover:text-white px-2.5 py-1 rounded-lg border border-[#24304a] cursor-pointer"
              >
                Leeg project
              </button>
              <span className="font-mono tabular-nums text-xs text-sky-400">
                Maat {maat} · Tel {tel}
              </span>
            </div>
          </div>

          {project.tracks.length === 0 ? (
            <div className="rounded-2xl border border-[#24304a] bg-[#121826] p-10 text-center space-y-2">
              <p className="text-base font-bold text-white">Nog geen sporen in je nummer</p>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                Klik hieronder op Beat toevoegen, Opnemen (Toetsenbord) of upload een spraakmemo om te beginnen.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {project.tracks.map((track) => {
                const inst = INSTRUMENTS[track.instrument] || INSTRUMENTS.piano;
                const isSelected = project.selectedTrackId === track.id;
                const isRecThis = isKbdRecording && kbdRecordTrackId === track.id;

                return (
                  <div
                    key={track.id}
                    onClick={() => {
                      if (project.selectedTrackId !== track.id) {
                        setProject((prev) => ({ ...prev, selectedTrackId: track.id }));
                        if (track.instrument !== 'drums') setKbdTargetTrackId(track.id);
                      }
                    }}
                    className={`rounded-2xl bg-[#121826] border overflow-hidden transition ${
                      isRecThis
                        ? 'border-rose-500 ring-2 ring-rose-500/40'
                        : isSelected
                          ? 'border-sky-400/60'
                          : 'border-[#24304a]'
                    }`}
                  >
                    {/* Track Header */}
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: inst.color }}
                        />
                        <input
                          type="text"
                          value={track.name}
                          onChange={(e) => updateTrack(track.id, (t) => ({ ...t, name: e.target.value }))}
                          aria-label="Spoornaam"
                          className="bg-transparent hover:bg-[#1a2336] focus:bg-[#1a2336] border border-transparent focus:border-[#334366] rounded-lg px-2 py-1 text-sm font-bold text-white w-44 outline-none"
                        />
                        <select
                          value={track.instrument}
                          onChange={(e) => changeTrackInstrument(track, e.target.value as InstrumentId)}
                          style={{ backgroundColor: inst.bg, color: inst.text }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-white/10 outline-none cursor-pointer"
                        >
                          <optgroup label="80s / Prince (Minneapolis)" className="bg-[#121826] text-slate-100">
                            {Object.values(INSTRUMENTS)
                              .filter((i) => i.isPrince)
                              .map((i) => (
                                <option key={i.id} value={i.id} className="bg-[#121826] text-slate-100">
                                  {i.name}
                                </option>
                              ))}
                          </optgroup>
                          <optgroup label="Standaard Instrumenten" className="bg-[#121826] text-slate-100">
                            {Object.values(INSTRUMENTS)
                              .filter((i) => !i.isPrince)
                              .map((i) => (
                                <option key={i.id} value={i.id} className="bg-[#121826] text-slate-100">
                                  {i.name}
                                </option>
                              ))}
                          </optgroup>
                        </select>
                        {inst.isPrince && (
                          <span className="text-[11px] font-semibold text-purple-300">80s / Prince</span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="inline-flex items-center gap-1.5 text-xs text-slate-400 mr-1">
                          <Volume2 className="w-3.5 h-3.5" />
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={track.volume}
                            onChange={(e) => updateTrack(track.id, (t) => ({ ...t, volume: Number(e.target.value) }))}
                            className="studio-range w-16"
                            aria-label="Volume"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateTrack(track.id, (t) => ({ ...t, muted: !t.muted }));
                          }}
                          title="Dempen (Mute)"
                          className={`w-8 h-8 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                            track.muted
                              ? 'bg-rose-500 border-rose-500 text-white'
                              : 'bg-[#1a2336] border-[#24304a] text-slate-400 hover:text-white'
                          }`}
                        >
                          M
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateTrack(track.id, (t) => ({ ...t, solo: !t.solo }));
                          }}
                          title="Alleen dit spoor horen (Solo)"
                          className={`w-8 h-8 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                            track.solo
                              ? 'bg-amber-400 border-amber-400 text-slate-950'
                              : 'bg-[#1a2336] border-[#24304a] text-slate-400 hover:text-white'
                          }`}
                        >
                          S
                        </button>
                        {track.instrument !== 'drums' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startKeyboardRecording(track.id);
                            }}
                            title="Direct opnemen met toetsenbord in dit spoor"
                            className={`w-8 h-8 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                              isRecThis
                                ? 'bg-rose-500 border-rose-500 text-white'
                                : 'bg-rose-500/10 border-rose-500/35 text-rose-400 hover:bg-rose-500/25'
                            }`}
                          >
                            ●
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateTrack(track.id, (t) => ({ ...t, expanded: !t.expanded }));
                          }}
                          className={`px-3 h-8 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                            track.expanded
                              ? 'bg-sky-400 border-sky-400 text-slate-950'
                              : 'bg-[#1a2336] border-[#24304a] text-slate-200 hover:bg-[#232f48]'
                          }`}
                        >
                          {track.expanded ? 'Sluit editor' : 'Bewerk noten'}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const copy = createTrack({
                              name: `${track.name} (kopie)`,
                              instrument: track.instrument,
                              notes: track.notes.map((n) => ({ ...n })),
                              volume: track.volume,
                              presetIdx: track.presetIdx,
                            });
                            setProject((prev) => ({ ...prev, tracks: [...prev.tracks, copy] }));
                            showToast('Spoor gedupliceerd');
                          }}
                          title="Dupliceer spoor"
                          className="w-8 h-8 rounded-lg bg-[#1a2336] hover:bg-[#232f48] border border-[#24304a] text-slate-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (kbdRecordTrackId === track.id) stopKeyboardRecording(false);
                            setProject((prev) => {
                              const remaining = prev.tracks.filter((t) => t.id !== track.id);
                              if (remaining.length === 0 && isPlayingRef.current) stopPlayback();
                              return { ...prev, tracks: remaining };
                            });
                          }}
                          title="Verwijder spoor"
                          className="w-8 h-8 rounded-lg bg-[#1a2336] hover:bg-rose-500/20 border border-[#24304a] text-rose-400 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Mini-Timeline */}
                    <div className="px-3.5 pb-3">
                      <div
                        className="grid gap-0.5 h-7 p-0.5 rounded-lg bg-[#0c111d] border border-slate-800"
                        style={{ gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))` }}
                      >
                        {Array.from({ length: totalSteps }, (_, s) => {
                          const notesAt = track.notes.filter((n) => s >= n.step && s < n.step + (n.len || 1));
                          const isHead = playheadStep === s;
                          return (
                            <div
                              key={s}
                              className={`relative rounded-[3px] overflow-hidden ${
                                s % 4 === 0 ? 'bg-[#1a253d]' : 'bg-[#141c2e]'
                              } ${isHead ? 'ring-2 ring-white z-10' : ''}`}
                            >
                              {notesAt.slice(0, 3).map((n, idx) => {
                                const norm =
                                  track.instrument === 'drums'
                                    ? DRUM_KIT.findIndex((d) => d.id === n.midi) / Math.max(1, DRUM_KIT.length - 1)
                                    : 1 - Math.max(0, Math.min(1, (n.midi - 36) / 40));
                                const topPct = Math.round(norm * 68) + 6;
                                return (
                                  <span
                                    key={`${n.midi}-${idx}`}
                                    className="absolute left-[1px] right-[1px] h-[5px] rounded-[2px]"
                                    style={{
                                      top: `${topPct}%`,
                                      backgroundColor: inst.color,
                                      opacity: s === n.step ? 1 : 0.55,
                                    }}
                                  />
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Expandable Editor */}
                    {track.expanded && (
                      <div className="border-t border-[#24304a] bg-[#0e1422] p-3.5 overflow-x-auto custom-scroll">
                        {track.instrument === 'drums' ? (
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                              <span>Klik op een drumnaam om het geluid te horen, of op vakjes voor het ritme.</span>
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextIdx = ((track.presetIdx || 0) + 1) % DRUM_PRESETS.length;
                                    const p = DRUM_PRESETS[nextIdx];
                                    updateTrack(track.id, (t) => ({
                                      ...t,
                                      presetIdx: nextIdx,
                                      name: `Drums (${p.name})`,
                                      notes: buildDrumNotesFromPreset(p, project.bars),
                                    }));
                                    showToast(`Drumpatroon gewisseld naar ${p.name}`);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-sky-400/15 text-sky-300 font-bold cursor-pointer"
                                >
                                  Wissel patroon
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const fillStart = totalSteps - 4;
                                    updateTrack(track.id, (t) => ({
                                      ...t,
                                      notes: [
                                        ...t.notes.filter((n) => n.step < fillStart),
                                        { step: fillStart, midi: 38, len: 1 },
                                        { step: fillStart + 1, midi: 45, len: 1 },
                                        { step: fillStart + 2, midi: 45, len: 1 },
                                        { step: fillStart + 3, midi: 38, len: 1 },
                                        { step: fillStart + 3, midi: 39, len: 1 },
                                        { step: 0, midi: 49, len: 1 },
                                      ],
                                    }));
                                    showToast('Automatische drumfill toegevoegd!', 'success');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-amber-400/15 text-amber-300 font-bold cursor-pointer"
                                >
                                  Vul maat automatisch
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateTrack(track.id, (t) => ({ ...t, notes: [] }))}
                                  className="px-2.5 py-1 rounded-lg bg-[#1a2336] text-rose-400 font-bold cursor-pointer"
                                >
                                  Wis
                                </button>
                              </div>
                            </div>

                            <div className="min-w-[680px] space-y-1">
                              <div
                                className="grid items-center gap-1"
                                style={{ gridTemplateColumns: `122px repeat(${totalSteps}, minmax(0, 1fr))` }}
                              >
                                <span />
                                {Array.from({ length: totalSteps }, (_, s) => (
                                  <span key={s} className="text-center font-mono text-[10px] text-slate-500">
                                    {s % 4 === 0 ? Math.floor(s / 4) + 1 : '·'}
                                  </span>
                                ))}
                              </div>
                              {DRUM_KIT.map((d) => (
                                <div
                                  key={d.id}
                                  className="grid items-center gap-1"
                                  style={{ gridTemplateColumns: `122px repeat(${totalSteps}, minmax(0, 1fr))` }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      ensureAudio();
                                      engineRef.current?.playNote('drums', d.id, audioCtxRef.current!.currentTime, 0.3, track.volume);
                                    }}
                                    className="text-left text-xs font-semibold text-slate-400 hover:text-white hover:bg-[#1a2336] px-1.5 py-1 rounded truncate flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                                    <span className="truncate">{d.name}</span>
                                  </button>
                                  {Array.from({ length: totalSteps }, (_, s) => {
                                    const active = track.notes.some((n) => n.step === s && n.midi === d.id);
                                    const alt = Math.floor(s / 4) % 2 === 1;
                                    const isHead = playheadStep === s;
                                    return (
                                      <button
                                        key={s}
                                        type="button"
                                        onClick={() => toggleGridCell(track, s, d.id)}
                                        style={active ? { backgroundColor: d.color } : undefined}
                                        className={`h-6 rounded transition cursor-pointer ${
                                          active ? '' : alt ? 'bg-[#131b2b] hover:bg-[#293856]' : 'bg-[#172033] hover:bg-[#293856]'
                                        } ${isHead ? 'ring-2 ring-white' : ''}`}
                                      />
                                    );
                                  })}
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                              <span>
                                Alleen zuivere noten in <strong className="text-slate-200">{SCALES[project.scale].name}</strong> — klik om noten te plaatsen of te wissen.
                              </span>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startKeyboardRecording(track.id)}
                                  className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 font-bold cursor-pointer"
                                >
                                  ● Inspelen met toetsenbord
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateTrack(track.id, (t) => ({ ...t, notes: [] }))}
                                  className="px-2.5 py-1 rounded-lg bg-[#1a2336] text-rose-400 font-bold cursor-pointer"
                                >
                                  Wis noten
                                </button>
                              </div>
                            </div>

                            <div className="min-w-[680px] space-y-1">
                              <div
                                className="grid items-center gap-1"
                                style={{ gridTemplateColumns: `56px repeat(${totalSteps}, minmax(0, 1fr))` }}
                              >
                                <span />
                                {Array.from({ length: totalSteps }, (_, s) => (
                                  <span key={s} className="text-center font-mono text-[10px] text-slate-500">
                                    {s % 4 === 0 ? Math.floor(s / 4) + 1 : '·'}
                                  </span>
                                ))}
                              </div>
                              {getScaleSequence(project.scale, inst.isBass ? 2 : inst.isHigh ? 5 : 4, 9)
                                .reverse()
                                .map((midi) => (
                                  <div
                                    key={midi}
                                    className="grid items-center gap-1"
                                    style={{ gridTemplateColumns: `56px repeat(${totalSteps}, minmax(0, 1fr))` }}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        ensureAudio();
                                        engineRef.current?.playNote(
                                          track.instrument,
                                          midi,
                                          audioCtxRef.current!.currentTime,
                                          0.3,
                                          track.volume,
                                        );
                                      }}
                                      className="text-left font-mono text-xs font-bold text-slate-400 hover:text-white hover:bg-[#1a2336] px-1.5 py-1 rounded cursor-pointer"
                                    >
                                      {midiToName(midi)}
                                    </button>
                                    {Array.from({ length: totalSteps }, (_, s) => {
                                      const exact = track.notes.find((n) => n.step === s && n.midi === midi);
                                      const sustained =
                                        !exact &&
                                        track.notes.some((n) => n.midi === midi && s > n.step && s < n.step + (n.len || 1));
                                      const alt = Math.floor(s / 4) % 2 === 1;
                                      const isHead = playheadStep === s;
                                      return (
                                        <button
                                          key={s}
                                          type="button"
                                          onClick={() => toggleGridCell(track, s, midi)}
                                          style={exact || sustained ? { backgroundColor: inst.color } : undefined}
                                          className={`h-6 rounded transition cursor-pointer ${
                                            exact
                                              ? ''
                                              : sustained
                                                ? 'opacity-55'
                                                : alt
                                                  ? 'bg-[#131b2b] hover:bg-[#293856]'
                                                  : 'bg-[#172033] hover:bg-[#293856]'
                                          } ${isHead ? 'ring-2 ring-white' : ''}`}
                                        />
                                      );
                                    })}
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 1-Klik Quick Add */}
        <section className="rounded-2xl border border-[#24304a] bg-[#121826] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-white">Met 1 klik sporen toevoegen</h3>
            <span className="text-xs text-slate-400">Past automatisch op jouw tempo &amp; toonsoort</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setPresetReplace(true);
                setPresetCat('beat');
              }}
              className="p-3.5 rounded-xl text-left border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/15 transition cursor-pointer"
            >
              <div className="text-sm font-extrabold text-rose-300 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5" /> Beat toevoegen
              </div>
              <div className="text-xs text-slate-400 mt-1">10 drumgeluiden · Pop, Minneapolis 80s, Trap, House, Funk…</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setPresetReplace(true);
                setPresetCat('bass');
              }}
              className="p-3.5 rounded-xl text-left border border-violet-500/30 bg-violet-500/10 hover:bg-violet-500/15 transition cursor-pointer"
            >
              <div className="text-sm font-extrabold text-violet-300 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5" /> Slimme Bas
              </div>
              <div className="text-xs text-slate-400 mt-1">Volgt automatisch je melodiespoor of 80s Funk Synth Bass</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setPresetReplace(true);
                setPresetCat('chords');
              }}
              className="p-3.5 rounded-xl text-left border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/15 transition cursor-pointer"
            >
              <div className="text-sm font-extrabold text-sky-300 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5" /> Warme Akkoorden
              </div>
              <div className="text-xs text-slate-400 mt-1">Muzikale akkoordprogressie op piano, pad of gitaar</div>
            </button>
            <button
              type="button"
              onClick={addPrinceGr700Track}
              className="p-3.5 rounded-xl text-left border border-purple-500/45 bg-purple-500/15 hover:bg-purple-500/20 transition cursor-pointer"
            >
              <div className="text-sm font-extrabold text-purple-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Prince Synth (GR-700)
              </div>
              <div className="text-xs text-slate-400 mt-1">Direct het kwakende 80s gitaarsynth-geluid + live toetsenbord</div>
            </button>
            <button
              type="button"
              onClick={() => {
                if (isPlaying) stopPlayback();
                setPendingConv(null);
                setAudioTab('upload');
                setAudioModalOpen(true);
              }}
              className="p-3.5 rounded-xl text-left border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/15 transition cursor-pointer"
            >
              <div className="text-sm font-extrabold text-indigo-300 flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" /> Upload / Neurie
              </div>
              <div className="text-xs text-slate-400 mt-1">Zet spraakmemo of microfoon direct om in een instrument</div>
            </button>
            <button
              type="button"
              onClick={createNewTrackAndRecord}
              className="p-3.5 rounded-xl text-left border border-rose-500/50 bg-rose-600/15 hover:bg-rose-600/25 transition cursor-pointer"
            >
              <div className="text-sm font-extrabold text-rose-200 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5" /> Opnemen (Toetsenbord)
              </div>
              <div className="text-xs text-slate-400 mt-1">Nieuw spoor maken en direct zuiver inspelen met A t/m L</div>
            </button>
          </div>
        </section>
      </div>

      {/* Bottom Keyboard Dock */}
      <section className="fixed left-0 right-0 bottom-0 z-40 bg-[#0f1522]/96 backdrop-blur-md border-t border-[#334366] shadow-2xl">
        <div className="max-w-7xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setKbdOpen((o) => !o)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#22304b] hover:bg-[#2c3d5e] text-xs font-bold text-white cursor-pointer whitespace-nowrap"
            >
              <Keyboard className="w-4 h-4" />
              {kbdOpen ? 'Sluit Toetsenbord' : 'Open Toetsenbord (A–L)'}
            </button>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400">Doelspoor:</span>
              <select
                value={kbdTargetTrackId}
                onChange={(e) => setKbdTargetTrackId(e.target.value)}
                className="bg-[#1a2336] border border-[#24304a] rounded-lg px-2.5 py-1 text-xs font-bold text-white outline-none cursor-pointer"
              >
                {melodicTracks.length > 0 ? (
                  melodicTracks.map((t) => (
                    <option key={t.id} value={t.id} className="bg-[#121826]">
                      {t.name}
                    </option>
                  ))
                ) : (
                  <option value="">(Nieuw melodiespoor)</option>
                )}
              </select>
            </div>

            <div className="inline-flex items-center gap-1 bg-[#1a2336] border border-[#24304a] rounded-lg px-2 py-1 text-xs">
              <button
                type="button"
                onClick={() => setKbdOctave((o) => Math.max(2, o - 1))}
                className="px-1.5 py-0.5 rounded bg-[#25324d] hover:bg-[#334569] font-bold cursor-pointer"
              >
                Z −
              </button>
              <span className="px-1.5 font-mono tabular-nums">
                Oct <strong>{kbdOctave}</strong>
              </span>
              <button
                type="button"
                onClick={() => setKbdOctave((o) => Math.min(6, o + 1))}
                className="px-1.5 py-0.5 rounded bg-[#25324d] hover:bg-[#334569] font-bold cursor-pointer"
              >
                X +
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex bg-[#1a2336] border border-[#24304a] rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setKbdRecordMode('overdub')}
                className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                  kbdRecordMode === 'overdub' ? 'bg-sky-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Overdub
              </button>
              <button
                type="button"
                onClick={() => setKbdRecordMode('replace')}
                className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                  kbdRecordMode === 'replace' ? 'bg-sky-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Wis &amp; opnieuw
              </button>
            </div>

            <button
              type="button"
              onClick={() => startKeyboardRecording(kbdTargetTrackId || null)}
              className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer whitespace-nowrap ${
                isKbdRecording || isKbdCountingDown
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-rose-500 hover:bg-rose-400 text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-current" />
              {isKbdCountingDown ? 'Aftellen…' : isKbdRecording ? 'Stop opname' : 'Start opname'}
            </button>
          </div>
        </div>

        {kbdOpen && (
          <div className="max-w-7xl mx-auto px-4 pb-3.5 space-y-2">
            <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-400">
              <span>
                Speel met toetsen <strong className="text-slate-200">A t/m L</strong> of tik op de toetsen — alleen zuivere noten in{' '}
                <strong className="text-sky-400">{SCALES[project.scale].name}</strong>.
              </span>
              <span>Houd een toets langer in voor langere noten.</span>
            </div>
            <div className="grid grid-cols-9 gap-1.5 select-none touch-manipulation">
              {kbdNotes.map((midi, idx) => {
                const isRoot = midi % 12 === SCALES[project.scale].root;
                const pressed = pressedKeys.has(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleKeyboardNoteOn(idx, midi);
                    }}
                    onPointerUp={() => handleKeyboardNoteOff(idx)}
                    onPointerLeave={() => handleKeyboardNoteOff(idx)}
                    onPointerCancel={() => handleKeyboardNoteOff(idx)}
                    className={`h-24 sm:h-28 rounded-xl border-b-4 flex flex-col items-center justify-between py-2.5 px-1 transition cursor-pointer ${
                      pressed
                        ? 'translate-y-0.5 border-b-2 bg-sky-500 border-sky-700 text-white'
                        : isRoot
                          ? 'bg-sky-100 border-sky-400 text-slate-900 hover:bg-sky-200'
                          : 'bg-slate-100 border-slate-400 text-slate-900 hover:bg-white'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-extrabold ${
                        pressed ? 'bg-white/25' : 'bg-slate-900/10'
                      }`}
                    >
                      {KBD_LETTERS[idx]}
                    </span>
                    <span className="font-mono text-xs sm:text-sm font-extrabold">{midiToName(midi)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Countdown Overlay */}
      {isKbdCountingDown && (
        <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center">
          <div className="bg-[#0a0e17]/95 border-2 border-rose-500 rounded-3xl px-12 py-7 text-center shadow-2xl">
            <div className="text-7xl font-black text-rose-400 font-mono tabular-nums leading-none">{countdownNum}</div>
            <div className="text-sm font-bold text-white mt-2">Opnemen in &ldquo;{countdownTrackName}&rdquo;…</div>
          </div>
        </div>
      )}

      {/* Modal: Upload / Mic */}
      {audioModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121826] border border-[#334366] rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-white">Upload of Neurie een Deuntje</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Wij herkennen automatisch de toonhoogtes en het ritme en zetten het om in een instrument.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  cleanupMic();
                  setAudioModalOpen(false);
                }}
                className="p-1.5 rounded-lg bg-[#1a2336] text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 bg-[#1a2336] border border-[#24304a] rounded-xl p-1 gap-1">
              <button
                type="button"
                onClick={() => setAudioTab('upload')}
                className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                  audioTab === 'upload' ? 'bg-sky-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Upload audiobestand
              </button>
              <button
                type="button"
                onClick={() => setAudioTab('mic')}
                className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                  audioTab === 'mic' ? 'bg-sky-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Neurie via microfoon
              </button>
            </div>

            {audioTab === 'upload' ? (
              <div
                onClick={() => audioFileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={async (e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const f = e.dataTransfer.files[0];
                  if (f) await processAudioBuffer(await f.arrayBuffer(), f.name);
                }}
                className={`border-2 border-dashed rounded-2xl p-7 text-center cursor-pointer transition ${
                  dragOver
                    ? 'border-sky-400 bg-sky-400/10'
                    : 'border-[#334366] bg-[#1a2336] hover:border-sky-400'
                }`}
              >
                <Upload className="w-8 h-8 text-sky-400 mx-auto mb-2" />
                <div className="font-extrabold text-sm text-white">Sleep een spraakmemo of audiobestand hierheen</div>
                <div className="text-xs text-slate-400 mt-1 mb-4">
                  Of klik om een bestand te kiezen (.mp3, .wav, .m4a, .ogg, .webm)
                </div>
                <span className="inline-block px-4 py-2 rounded-lg bg-sky-400 text-slate-950 text-xs font-extrabold">
                  Kies bestand
                </span>
                <input
                  ref={audioFileInputRef}
                  type="file"
                  accept=".mp3,.wav,.m4a,.ogg,.webm,audio/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) await processAudioBuffer(await f.arrayBuffer(), f.name);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="bg-[#1a2336] rounded-xl p-4 text-center space-y-3">
                  {micCountdown !== null && (
                    <div className="text-5xl font-black text-sky-400 font-mono leading-none">{micCountdown}</div>
                  )}
                  <div className="text-xs font-semibold text-slate-200">
                    {micRecording ? (
                      <span className="text-rose-400">Opname loopt — neurie of zing nu!</span>
                    ) : (
                      `Neemt ${project.bars} maten op (${loopSec} sec) op ${project.bpm} BPM.`
                    )}
                  </div>
                  <div className="h-3 rounded-full bg-[#0c111d] border border-[#24304a] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 via-amber-500 to-rose-500 transition-[width] duration-75"
                      style={{ width: `${micVu}%` }}
                    />
                  </div>
                  {micRecording && (
                    <div className="h-1.5 rounded-full bg-[#0c111d] overflow-hidden">
                      <div className="h-full bg-rose-500 transition-[width] duration-75" style={{ width: `${micProgress}%` }} />
                    </div>
                  )}
                </div>

                <label className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#1a2336] text-xs font-semibold cursor-pointer">
                  <span>Metronoom-tik tijdens opname</span>
                  <input
                    type="checkbox"
                    checked={micMetro}
                    onChange={(e) => setMicMetro(e.target.checked)}
                    className="w-4 h-4 accent-sky-400"
                  />
                </label>

                <div className="flex gap-2">
                  {!micRecording && micCountdown === null ? (
                    <button
                      type="button"
                      onClick={startMicRecording}
                      className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Start opname (3-2-1)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (micRecorderRef.current && micRecorderRef.current.state === 'recording') {
                          micRecorderRef.current.stop();
                        } else {
                          cleanupMic();
                        }
                      }}
                      className="flex-1 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                    >
                      Stop &amp; Analyseer
                    </button>
                  )}
                </div>
              </div>
            )}

            {pendingConv && (
              <div className="border-t border-[#24304a] pt-4 space-y-3">
                <div>
                  <span className="text-xs font-bold text-emerald-400">Deuntje herkend</span>
                  <p className="text-xs text-slate-400 mt-1">
                    {pendingConv.melodicRaw.length} noten en {pendingConv.drumNotes.length} ritmische aanslagen herkend uit &ldquo;
                    {pendingConv.label}&rdquo;. Alle noten worden automatisch zuiver gezet in {SCALES[project.scale].name}.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {Object.values(INSTRUMENTS).map((inst) => (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => {
                        setSelectedConvInst(inst.id);
                        previewConverted(inst.id);
                      }}
                      className={`p-2.5 rounded-xl text-left border transition cursor-pointer ${
                        selectedConvInst === inst.id
                          ? 'bg-sky-400/15 border-sky-400 text-white'
                          : 'bg-[#1a2336] border-[#24304a] text-slate-300 hover:bg-[#232f48]'
                      }`}
                    >
                      <div className="text-xs font-extrabold leading-snug">{inst.name}</div>
                      {inst.isPrince && <div className="text-[10px] text-purple-300 mt-0.5">80s / Prince</div>}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => previewConverted()}
                    className="px-4 py-2.5 rounded-xl bg-[#1a2336] hover:bg-[#232f48] border border-[#24304a] text-xs font-bold cursor-pointer"
                  >
                    Beluister
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const notes = buildConvertedNotes(selectedConvInst);
                      const instName = INSTRUMENTS[selectedConvInst].name;
                      const t = createTrack({
                        name: `Mijn deuntje (${instName})`,
                        instrument: selectedConvInst,
                        notes,
                        volume: 0.84,
                        expanded: true,
                      });
                      setProject((prev) => {
                        const next = { ...prev, selectedTrackId: t.id, tracks: [t, ...prev.tracks] };
                        projectRef.current = next;
                        return next;
                      });
                      setAudioModalOpen(false);
                      showToast(`Omgezet naar ${instName} en toegevoegd!`, 'success');
                      if (!isPlayingRef.current) startPlayback();
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    Voeg toe als nieuw spoor
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Presets */}
      {presetCat && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121826] border border-[#334366] rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  {presetCat === 'beat'
                    ? 'Beat toevoegen'
                    : presetCat === 'bass'
                      ? 'Slimme Bas toevoegen'
                      : 'Warme Akkoorden toevoegen'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {presetCat === 'beat'
                    ? 'Kies een stijl met onze 10-delige drumsynthesizer.'
                    : `Past zich automatisch aan op ${SCALES[project.scale].name}.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPresetCat(null)}
                className="p-1.5 rounded-lg bg-[#1a2336] text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {((presetCat === 'beat' && project.tracks.some((t) => t.instrument === 'drums')) ||
              (presetCat === 'bass' && project.tracks.some((t) => INSTRUMENTS[t.instrument]?.isBass))) && (
              <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#1a2336] text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={presetReplace}
                  onChange={(e) => setPresetReplace(e.target.checked)}
                  className="w-4 h-4 accent-sky-400"
                />
                <span>{presetCat === 'beat' ? 'Vervang bestaand drumspoor' : 'Vervang bestaand basspoor'}</span>
              </label>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {presetCat === 'beat' &&
                DRUM_PRESETS.map((p, pIdx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      const notes = buildDrumNotesFromPreset(p, project.bars);
                      setProject((prev) => {
                        const exIdx = prev.tracks.findIndex((t) => t.instrument === 'drums');
                        let tracks: StudioTrack[];
                        if (exIdx > -1 && presetReplace) {
                          tracks = prev.tracks.map((t, i) =>
                            i === exIdx ? { ...t, notes, name: `Drums (${p.name})`, presetIdx: pIdx } : t,
                          );
                        } else {
                          tracks = [
                            ...prev.tracks,
                            createTrack({ name: `Drums (${p.name})`, instrument: 'drums', notes, volume: 0.85, presetIdx: pIdx }),
                          ];
                        }
                        const next = { ...prev, tracks };
                        projectRef.current = next;
                        return next;
                      });
                      setPresetCat(null);
                      showToast(`Beat "${p.name}" toegevoegd!`, 'success');
                      if (!isPlayingRef.current) startPlayback();
                    }}
                    className="p-3.5 rounded-xl text-left bg-[#1a2336] hover:bg-[#232f48] border border-[#24304a] hover:border-sky-400 transition cursor-pointer"
                  >
                    <div className="text-sm font-extrabold text-white">{p.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{p.desc}</div>
                  </button>
                ))}

              {presetCat === 'bass' &&
                (
                  [
                    { id: 'follow', name: 'Volg mijn melodiespoor', desc: 'Analyseert je bovenste melodiespoor en speelt de juiste grondtonen mee', inst: 'bass' as InstrumentId, hi: true },
                    { id: 'prince80s', name: '80s Funk Synth Bass (Prince)', desc: 'Strakke Minneapolis synth-bas met pittige filteraanslag', inst: 'funk_bass80s' as InstrumentId, hi: true },
                    { id: 'groove', name: 'Funky Groove Bas', desc: 'Ritmische baslijn in jouw toonsoort', inst: 'bass' as InstrumentId },
                    { id: 'rock', name: 'Stevige Rock Bas', desc: 'Strakke achtste noten voor extra energie', inst: 'bass' as InstrumentId },
                    { id: 'octaves', name: 'Dance / Pop Octaven', desc: 'Springende octaaf-bas voor dance en pop', inst: 'bass' as InstrumentId },
                  ] as const
                ).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      const mode = o.id === 'prince80s' ? 'groove' : o.id;
                      const notes = generateSmartBass(project, mode);
                      setProject((prev) => {
                        const exIdx = prev.tracks.findIndex((t) => INSTRUMENTS[t.instrument]?.isBass);
                        let tracks: StudioTrack[];
                        if (exIdx > -1 && presetReplace) {
                          tracks = prev.tracks.map((t, i) =>
                            i === exIdx ? { ...t, notes, instrument: o.inst, name: o.name } : t,
                          );
                        } else {
                          tracks = [...prev.tracks, createTrack({ name: o.name, instrument: o.inst, notes, volume: 0.85 })];
                        }
                        const next = { ...prev, tracks };
                        projectRef.current = next;
                        return next;
                      });
                      setPresetCat(null);
                      showToast(`${o.name} toegevoegd!`, 'success');
                      if (!isPlayingRef.current) startPlayback();
                    }}
                    className={`p-3.5 rounded-xl text-left border transition cursor-pointer ${
                      'hi' in o && o.hi
                        ? 'sm:col-span-2 bg-violet-500/15 hover:bg-violet-500/25 border-violet-500/50'
                        : 'bg-[#1a2336] hover:bg-[#232f48] border-[#24304a] hover:border-sky-400'
                    }`}
                  >
                    <div className="text-sm font-extrabold text-white">{o.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{o.desc}</div>
                  </button>
                ))}

              {presetCat === 'chords' &&
                (
                  [
                    { style: 'pop', inst: 'piano' as InstrumentId, name: 'Pop Piano Akkoorden', desc: 'Heldere Rhodes-piano op bekende pop-progressie', rhy: [0, 6], len: 3 },
                    { style: 'emotional', inst: 'pad' as InstrumentId, name: 'Warme Synth Pad', desc: 'Zachte, dromerige lange akkoorden', rhy: [0], len: 8 },
                    { style: 'summer', inst: 'aguitar' as InstrumentId, name: 'Zomerse Akoestische Gitaar', desc: 'Ritmische gitaarakkoorden', rhy: [0, 3, 6], len: 2 },
                    { style: 'lofi', inst: 'piano' as InstrumentId, name: 'Chill Lo-Fi 7e Akkoorden', desc: 'Warme jazzy akkoorden voor lo-fi en chill', rhy: [0, 5], len: 4 },
                  ] as const
                ).map((o) => (
                  <button
                    key={o.name}
                    type="button"
                    onClick={() => {
                      const chords = getChordProgression(project.scale, o.style);
                      const blk = totalSteps / 4;
                      const notes: TrackNote[] = [];
                      chords.forEach((ch, idx) => {
                        const base = idx * blk;
                        o.rhy.forEach((rOff) => {
                          if (rOff < blk) ch.forEach((m) => notes.push({ step: base + rOff, midi: m, len: o.len }));
                        });
                      });
                      setProject((prev) => {
                        const next = {
                          ...prev,
                          tracks: [...prev.tracks, createTrack({ name: o.name, instrument: o.inst, notes, volume: 0.62 })],
                        };
                        projectRef.current = next;
                        return next;
                      });
                      setPresetCat(null);
                      showToast(`"${o.name}" toegevoegd!`, 'success');
                      if (!isPlayingRef.current) startPlayback();
                    }}
                    className="p-3.5 rounded-xl text-left bg-[#1a2336] hover:bg-[#232f48] border border-[#24304a] hover:border-sky-400 transition cursor-pointer"
                  >
                    <div className="text-sm font-extrabold text-white">{o.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{o.desc}</div>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Clear */}
      {confirmClearOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121826] border border-[#334366] rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-2xl">
            <div>
              <h3 className="text-base font-extrabold text-white">Alle sporen wissen?</h3>
              <p className="text-xs text-slate-400 mt-1">Je begint dan opnieuw met een helemaal leeg project.</p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-[#1a2336] border border-[#24304a] text-xs font-semibold cursor-pointer"
              >
                Annuleren
              </button>
              <button
                type="button"
                onClick={() => {
                  stopPlayback();
                  setProject((prev) => ({ ...prev, tracks: [], selectedTrackId: null }));
                  setConfirmClearOpen(false);
                  showToast('Project leeggemaakt');
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Ja, maak leeg
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Busy Overlay */}
      {busyText && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121826] border border-[#334366] px-6 py-4 rounded-2xl flex items-center gap-3 shadow-2xl">
            <div className="w-5 h-5 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
            <span className="text-sm font-bold text-white">{busyText}</span>
          </div>
        </div>
      )}

      {/* Toasts */}
      <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 pointer-events-none w-full max-w-sm px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold shadow-xl ${
              t.type === 'success'
                ? 'bg-emerald-500 text-slate-950'
                : t.type === 'error'
                  ? 'bg-rose-500 text-white'
                  : 'bg-slate-800 border border-slate-600 text-white'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
