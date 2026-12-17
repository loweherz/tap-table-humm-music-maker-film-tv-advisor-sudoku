export type ScaleId = 'C_maj' | 'A_min' | 'G_maj' | 'E_min' | 'D_min' | 'F_maj';

export type InstrumentId =
  | 'gr700'
  | 'parade_stabs'
  | 'funk_bass80s'
  | 'high_mod80s'
  | 'eguitar'
  | 'aguitar'
  | 'bass'
  | 'piano'
  | 'synth'
  | 'pad'
  | 'drums';

export interface ScaleDef {
  id: ScaleId;
  name: string;
  root: number;
  type: 'maj' | 'min';
  intervals: number[];
}

export interface InstrumentDef {
  id: InstrumentId;
  name: string;
  icon: string;
  color: string;
  bg: string;
  text: string;
  isPrince?: boolean;
  isBass?: boolean;
  isHigh?: boolean;
}

export interface DrumPiece {
  id: number;
  name: string;
  color: string;
}

export interface DrumPreset {
  id: string;
  name: string;
  desc: string;
  p16: Record<number, number[]>;
}

export interface TrackNote {
  step: number;
  midi: number;
  len: number;
}

export interface StudioTrack {
  id: string;
  name: string;
  instrument: InstrumentId;
  notes: TrackNote[];
  volume: number;
  muted: boolean;
  solo: boolean;
  expanded: boolean;
  presetIdx: number;
}

export interface StudioProject {
  bpm: number;
  bars: 2 | 4;
  scale: ScaleId;
  metronome: boolean;
  reverb: boolean;
  selectedTrackId: string | null;
  tracks: StudioTrack[];
}

export const STORAGE_KEY = 'simpelstudio_pro_v2';
export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const KBD_LETTERS = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'];

export const SCALES: Record<ScaleId, ScaleDef> = {
  C_maj: { id: 'C_maj', name: 'C Majeur', root: 0, type: 'maj', intervals: [0, 2, 4, 5, 7, 9, 11] },
  A_min: { id: 'A_min', name: 'A Mineur', root: 9, type: 'min', intervals: [0, 2, 3, 5, 7, 8, 10] },
  G_maj: { id: 'G_maj', name: 'G Majeur', root: 7, type: 'maj', intervals: [0, 2, 4, 5, 7, 9, 11] },
  E_min: { id: 'E_min', name: 'E Mineur', root: 4, type: 'min', intervals: [0, 2, 3, 5, 7, 8, 10] },
  D_min: { id: 'D_min', name: 'D Mineur', root: 2, type: 'min', intervals: [0, 2, 3, 5, 7, 8, 10] },
  F_maj: { id: 'F_maj', name: 'F Majeur', root: 5, type: 'maj', intervals: [0, 2, 4, 5, 7, 9, 11] },
};

export const INSTRUMENTS: Record<InstrumentId, InstrumentDef> = {
  gr700: { id: 'gr700', name: 'Quacky Guitar Synth (GR-700)', icon: '💜', color: '#c084fc', bg: 'rgba(168,85,247,0.22)', text: '#e9d5ff', isPrince: true },
  parade_stabs: { id: 'parade_stabs', name: '80s Synth Stabs (Parade)', icon: '⚡', color: '#d946ef', bg: 'rgba(217,70,239,0.22)', text: '#f5d0fe', isPrince: true },
  funk_bass80s: { id: 'funk_bass80s', name: '80s Funk Synth Bass', icon: '🕺', color: '#a855f7', bg: 'rgba(147,51,234,0.24)', text: '#d8b4fe', isPrince: true, isBass: true },
  high_mod80s: { id: 'high_mod80s', name: 'High Mod Synth (80s Lead)', icon: '✨', color: '#e879f9', bg: 'rgba(232,121,249,0.2)', text: '#fae8ff', isPrince: true, isHigh: true },
  eguitar: { id: 'eguitar', name: 'Elektrische Gitaar', icon: '⚡', color: '#f59e0b', bg: 'rgba(245,158,11,0.18)', text: '#fcd34d' },
  aguitar: { id: 'aguitar', name: 'Akoestische Gitaar', icon: '🪕', color: '#10b981', bg: 'rgba(16,185,129,0.18)', text: '#6ee7b7' },
  bass: { id: 'bass', name: 'Basgitaar', icon: '🎸', color: '#8b5cf6', bg: 'rgba(139,92,246,0.2)', text: '#c4b5fd', isBass: true },
  piano: { id: 'piano', name: 'Piano / Rhodes', icon: '🎹', color: '#38bdf8', bg: 'rgba(56,189,248,0.18)', text: '#7dd3fc' },
  synth: { id: 'synth', name: 'Lead Synth', icon: '🎛️', color: '#ec4899', bg: 'rgba(236,72,153,0.18)', text: '#f9a8d4' },
  pad: { id: 'pad', name: 'Warme Pad', icon: '☁️', color: '#14b8a6', bg: 'rgba(20,184,166,0.18)', text: '#5eead4' },
  drums: { id: 'drums', name: 'Drums', icon: '🥁', color: '#f43f5e', bg: 'rgba(244,63,94,0.18)', text: '#fda4af' },
};

export const DRUM_KIT: DrumPiece[] = [
  { id: 36, name: 'Kick', color: '#f43f5e' },
  { id: 35, name: '808 Sub-Kick', color: '#e11d48' },
  { id: 38, name: 'Snare', color: '#f59e0b' },
  { id: 39, name: 'Clap', color: '#d946ef' },
  { id: 42, name: 'Gesloten Hi-Hat', color: '#38bdf8' },
  { id: 46, name: 'Open Hi-Hat', color: '#0ea5e9' },
  { id: 45, name: 'Tom', color: '#fb923c' },
  { id: 37, name: 'Rimshot', color: '#a3e635' },
  { id: 70, name: 'Shaker', color: '#2dd4bf' },
  { id: 49, name: 'Crash / Cymbal', color: '#facc15' },
];

export const DRUM_PRESETS: DrumPreset[] = [
  {
    id: 'pop_rock',
    name: 'Pop / Rock',
    desc: 'Strakke basisbeat met kick, snare, hi-hat en crash',
    p16: { 36: [0, 8, 10], 38: [4, 12], 42: [0, 2, 4, 6, 8, 10, 12, 14], 49: [0] },
  },
  {
    id: 'trap_808',
    name: 'Hip-Hop / Trap (808)',
    desc: 'Diepe 808 Sub-Kick, clap en open hi-hat',
    p16: { 35: [0, 7, 10], 39: [4, 12], 42: [0, 2, 3, 4, 6, 8, 9, 10, 12, 14], 46: [14] },
  },
  {
    id: 'house',
    name: 'House / Dance',
    desc: 'Energieke four-on-the-floor clubbeat',
    p16: { 36: [0, 4, 8, 12], 39: [4, 12], 46: [2, 6, 10, 14], 70: [0, 2, 4, 6, 8, 10, 12, 14] },
  },
  {
    id: 'funk',
    name: 'Funk Groove',
    desc: 'Syncopen met rimshot, shaker en pittige snare',
    p16: { 36: [0, 2, 10], 38: [4, 12, 15], 37: [6, 14], 70: [0, 2, 4, 6, 8, 10, 12, 14], 42: [0, 4, 8, 12] },
  },
  {
    id: 'minneapolis_80s',
    name: 'Minneapolis 80s (Prince)',
    desc: 'Strakke LinnDrum-stijl met droge clap, rimshot en funk-kick',
    p16: {
      36: [0, 6, 8, 10],
      39: [4, 12],
      37: [2, 4, 11, 12, 14],
      42: [0, 2, 4, 6, 8, 10, 12, 14],
      46: [14],
      70: [1, 5, 9, 13],
    },
  },
  {
    id: 'lofi',
    name: 'Chill Lo-Fi',
    desc: 'Relaxte beat met zachte shaker en rimshot',
    p16: { 36: [0, 6, 10], 38: [4, 12], 37: [14], 70: [2, 6, 10, 14], 42: [0, 4, 8, 12] },
  },
  {
    id: 'reggaeton',
    name: 'Reggaeton / Dembow',
    desc: 'Zomers dansritme met tom-accent',
    p16: { 36: [0, 4, 8, 12], 38: [3, 6, 11, 14], 39: [6, 14], 45: [15], 70: [0, 2, 4, 6, 8, 10, 12, 14] },
  },
  {
    id: 'afrobeat',
    name: 'Afrobeat',
    desc: 'Ritmische percussie met rimshot, shaker en tom',
    p16: { 36: [0, 6, 8, 14], 37: [3, 6, 10, 12], 45: [11, 15], 70: [0, 2, 4, 6, 8, 10, 12, 14], 46: [4] },
  },
  {
    id: 'dnb',
    name: 'Drum & Bass',
    desc: 'Snelle breakbeat met rollende hi-hats en crash',
    p16: { 36: [0, 10], 38: [4, 12], 42: [0, 2, 4, 6, 8, 10, 12, 14, 15], 46: [6], 49: [0] },
  },
];

export const midiToFreq = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);
export const midiToName = (midi: number): string =>
  `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

export function getScalePitchClasses(scaleId: ScaleId): number[] {
  const sc = SCALES[scaleId] || SCALES.C_maj;
  return sc.intervals.map((iv) => (sc.root + iv) % 12);
}

export function getScaleSequence(scaleId: ScaleId, baseOctave = 4, count = 9): number[] {
  const sc = SCALES[scaleId] || SCALES.C_maj;
  const startMidi = (baseOctave + 1) * 12 + sc.root;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const octAdd = Math.floor(i / 7) * 12;
    const deg = i % 7;
    out.push(startMidi + octAdd + sc.intervals[deg]);
  }
  return out;
}

export function snapMidiToScale(rawMidi: number, scaleId: ScaleId): number {
  const pcs = getScalePitchClasses(scaleId);
  const rounded = Math.round(rawMidi);
  let best = rounded;
  let bestDist = 99;
  for (let m = rounded - 2; m <= rounded + 2; m++) {
    const pc = ((m % 12) + 12) % 12;
    if (pcs.includes(pc)) {
      const d = Math.abs(rawMidi - m);
      if (d < bestDist) {
        bestDist = d;
        best = m;
      }
    }
  }
  return best;
}

export function getChordProgression(scaleId: ScaleId, style = 'pop'): number[][] {
  const sc = SCALES[scaleId] || SCALES.C_maj;
  const seq = getScaleSequence(scaleId, 3, 14);
  const triad = (deg: number) => [seq[deg], seq[deg + 2], seq[deg + 4]];
  const seventh = (deg: number) => [seq[deg], seq[deg + 2], seq[deg + 4], seq[deg + 6]];

  if (sc.type === 'maj') {
    if (style === 'pop') return [triad(0), triad(4), triad(5), triad(3)];
    if (style === 'emotional') return [triad(5), triad(3), triad(0), triad(4)];
    if (style === 'lofi') return [seventh(1), seventh(4), seventh(0), seventh(5)];
    return [triad(3), triad(4), triad(5), triad(0)];
  }
  if (style === 'pop') return [triad(0), triad(5), triad(2), triad(6)];
  if (style === 'emotional') return [triad(0), triad(3), triad(5), triad(4)];
  if (style === 'lofi') return [seventh(0), seventh(3), seventh(5), seventh(6)];
  return [triad(5), triad(6), triad(0), triad(2)];
}

export function buildDrumNotesFromPreset(preset: DrumPreset, bars: number): TrackNote[] {
  const notes: TrackNote[] = [];
  for (let b = 0; b < bars; b++) {
    const offset = b * 16;
    for (const [idStr, steps] of Object.entries(preset.p16)) {
      const id = Number(idStr);
      steps.forEach((s) => {
        if (id === 49 && b > 0) return;
        notes.push({ step: offset + s, midi: id, len: 1 });
      });
    }
  }
  return notes;
}

export function createTrack(params: {
  name?: string;
  instrument: InstrumentId;
  notes?: TrackNote[];
  volume?: number;
  expanded?: boolean;
  presetIdx?: number;
}): StudioTrack {
  return {
    id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: params.name || INSTRUMENTS[params.instrument].name,
    instrument: params.instrument,
    notes: params.notes ?? [],
    volume: params.volume ?? 0.8,
    muted: false,
    solo: false,
    expanded: params.expanded ?? false,
    presetIdx: params.presetIdx ?? 0,
  };
}

export function generateSmartBass(project: StudioProject, mode: 'follow' | 'groove' | 'rock' | 'octaves' = 'follow'): TrackNote[] {
  const total = project.bars * 16;
  const notes: TrackNote[] = [];
  const sc = SCALES[project.scale];
  const rootBase = 36 + sc.root;

  if (mode === 'follow') {
    const mel = project.tracks.find(
      (t) => t.instrument !== 'drums' && !INSTRUMENTS[t.instrument]?.isBass && t.notes.length > 0,
    );
    if (mel) {
      let lastRoot = rootBase > 46 ? rootBase - 12 : rootBase;
      for (let blk = 0; blk < total; blk += 8) {
        const found = mel.notes
          .filter((n) => n.step >= blk && n.step < blk + 8)
          .sort((a, b) => a.step - b.step);
        if (found.length > 0) {
          let m = found[0].midi;
          while (m > 48) m -= 12;
          while (m < 34) m += 12;
          lastRoot = m;
        }
        notes.push({ step: blk, midi: lastRoot, len: 2 });
        notes.push({ step: blk + 3, midi: lastRoot, len: 2 });
        notes.push({ step: blk + 6, midi: lastRoot, len: 2 });
      }
      return notes;
    }
  }

  const chords = getChordProgression(project.scale, 'pop');
  const blkLen = total / 4;
  chords.forEach((ch, idx) => {
    let r = ch[0];
    while (r > 47) r -= 12;
    while (r < 34) r += 12;
    const base = idx * blkLen;
    if (mode === 'rock') {
      for (let s = 0; s < blkLen; s += 2) notes.push({ step: base + s, midi: r, len: 1 });
    } else if (mode === 'octaves') {
      for (let s = 0; s < blkLen; s += 2) {
        notes.push({ step: base + s, midi: (s / 2) % 2 === 0 ? r : r + 12, len: 1 });
      }
    } else {
      notes.push({ step: base, midi: r, len: 2 });
      if (blkLen >= 8) {
        notes.push({ step: base + 3, midi: r, len: 2 });
        notes.push({ step: base + 6, midi: r, len: 2 });
      }
      if (blkLen >= 16) {
        notes.push({ step: base + 8, midi: r, len: 2 });
        notes.push({ step: base + 11, midi: r, len: 2 });
        notes.push({ step: base + 14, midi: r + 12, len: 2 });
      }
    }
  });
  return notes;
}

export function createDemoProject(): StudioProject {
  const seq = getScaleSequence('C_maj', 4, 9);
  const melodyNotes: TrackNote[] = [
    { step: 0, midi: seq[2], len: 2 },
    { step: 2, midi: seq[4], len: 2 },
    { step: 4, midi: seq[5], len: 2 },
    { step: 6, midi: seq[4], len: 2 },
    { step: 8, midi: seq[2], len: 3 },
    { step: 11, midi: seq[1], len: 1 },
    { step: 12, midi: seq[0], len: 3 },
    { step: 16, midi: seq[2], len: 2 },
    { step: 18, midi: seq[4], len: 2 },
    { step: 20, midi: seq[7], len: 2 },
    { step: 22, midi: seq[6], len: 2 },
    { step: 24, midi: seq[5], len: 2 },
    { step: 26, midi: seq[4], len: 2 },
    { step: 28, midi: seq[2], len: 4 },
  ];

  const chords = getChordProgression('C_maj', 'pop');
  const chordNotes: TrackNote[] = [];
  chords.forEach((ch, idx) => {
    ch.forEach((m) => chordNotes.push({ step: idx * 8, midi: m, len: 6 }));
  });

  const baseProject: StudioProject = {
    bpm: 112,
    bars: 2,
    scale: 'C_maj',
    metronome: false,
    reverb: true,
    selectedTrackId: null,
    tracks: [
      createTrack({ name: 'Jouw Deuntje (Gitaar)', instrument: 'eguitar', notes: melodyNotes, volume: 0.78 }),
      createTrack({ name: 'Warme Akkoorden', instrument: 'piano', notes: chordNotes, volume: 0.58 }),
      createTrack({ name: 'Slimme Bas', instrument: 'bass', notes: [], volume: 0.85 }),
      createTrack({
        name: 'Drums (Pop / Rock)',
        instrument: 'drums',
        notes: buildDrumNotesFromPreset(DRUM_PRESETS[0], 2),
        volume: 0.84,
        presetIdx: 0,
      }),
    ],
  };

  baseProject.tracks[2].notes = generateSmartBass(baseProject, 'follow');
  baseProject.selectedTrackId = baseProject.tracks[0].id;
  return baseProject;
}
