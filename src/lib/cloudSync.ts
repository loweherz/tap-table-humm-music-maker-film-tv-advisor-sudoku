import type { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  SCALES,
  type InstrumentId,
  type ScaleId,
  type StudioProject,
  type StudioTrack,
} from '../apps/simpelstudio/musicTheory';
import type { DifficultyKey, Grid } from '../apps/sudoku/sudokuEngine';
import type { KijkkompasState, SlotKey } from '../apps/kijkkompas/kijkkompasData';

const VALID_DIFFS: DifficultyKey[] = ['makkelijk', 'gemiddeld', 'moeilijk', 'expert'];
const VALID_SLOTS: SlotKey[] = ['films_mix', 'films_recent', 'series_mix', 'series_recent'];

// Track which subcollection documents are known to exist this session to choose create vs update cleanly
const existingDocPaths = new Set<string>();

function stripUndefined<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeName = String(user.displayName || 'Gebruiker').trim().slice(0, 120) || 'Gebruiker';

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        displayName: safeName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const currentName = snap.data()?.displayName;
      if (currentName !== safeName) {
        await updateDoc(ref, {
          displayName: safeName,
          updatedAt: serverTimestamp(),
        });
      }
    }
    existingDocPaths.add(path);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =========================================================================
// 1. SIMPELSTUDIO CLOUD SYNC
// =========================================================================
function sanitizeStudioTracks(tracks: StudioTrack[]): Record<string, unknown>[] {
  return tracks.slice(0, 24).map((t) =>
    stripUndefined({
      id: String(t.id || '').slice(0, 64),
      name: String(t.name || 'Spoor').slice(0, 80),
      instrument: String(t.instrument || 'piano').slice(0, 40) as InstrumentId,
      volume: clamp(Number(t.volume ?? 0.8), 0, 1),
      muted: Boolean(t.muted),
      solo: Boolean(t.solo),
      expanded: Boolean(t.expanded),
      presetIdx: clamp(Math.floor(Number(t.presetIdx) || 0), 0, 32),
      notes: Array.isArray(t.notes)
        ? t.notes.slice(0, 512).map((n) => ({
            step: clamp(Math.floor(Number(n.step) || 0), 0, 256),
            midi: clamp(Math.floor(Number(n.midi) || 60), 0, 127),
            len: clamp(Math.floor(Number(n.len) || 1), 1, 64),
          }))
        : [],
    })
  );
}

export async function loadStudioCloud(uid: string): Promise<StudioProject | null> {
  const path = `users/${uid}/studio/current`;
  const ref = doc(db, 'users', uid, 'studio', 'current');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    existingDocPaths.add(path);
    const d = snap.data();
    if (!Array.isArray(d.tracks) || d.tracks.length === 0) return null;
    const rawScale = String(d.scale || 'C_maj') as ScaleId;
    const scale: ScaleId = rawScale in SCALES ? rawScale : 'C_maj';
    const tracks = d.tracks as StudioTrack[];
    return {
      bpm: clamp(Number(d.bpm) || 112, 50, 240),
      bars: Number(d.bars) === 4 ? 4 : 2,
      scale,
      metronome: false,
      reverb: Number(d.volume ?? 0.85) > 0,
      selectedTrackId: tracks[0]?.id || null,
      tracks,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveStudioCloud(uid: string, project: StudioProject): Promise<void> {
  const path = `users/${uid}/studio/current`;
  const ref = doc(db, 'users', uid, 'studio', 'current');
  const fields = {
    bpm: clamp(Number(project.bpm) || 112, 50, 240),
    bars: project.bars === 4 ? 4 : 2,
    scale: String(project.scale || 'C_maj').slice(0, 40) || 'C_maj',
    volume: project.reverb ? 0.85 : 0,
    tracks: sanitizeStudioTracks(project.tracks || []),
  };

  try {
    let exists = existingDocPaths.has(path);
    if (!exists) {
      const snap = await getDoc(ref);
      exists = snap.exists();
      if (exists) existingDocPaths.add(path);
    }
    if (exists) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      existingDocPaths.add(path);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =========================================================================
// 2. SUDOKU PRO CLOUD SYNC
// =========================================================================
export interface SudokuCloudPayload {
  difficulty: DifficultyKey;
  puzzle: Grid;
  solution: Grid;
  board: Grid;
  mistakes: number;
  hintsUsed: number;
  elapsedSeconds: number;
  isCompleted: boolean;
  stats: Record<
    DifficultyKey,
    {
      played: number;
      won: number;
      bestTime: number | null;
      totalTime: number;
      currentStreak: number;
      bestStreak: number;
    }
  >;
}

function gridTo81String(grid: Grid, allowZero: boolean): string {
  let out = '';
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const raw = Math.floor(Number(grid?.[r]?.[c]) || 0);
      const digit = allowZero ? clamp(raw, 0, 9) : clamp(raw || 1, 1, 9);
      out += String(digit);
    }
  }
  return out;
}

function string81ToGrid(str: string): Grid | null {
  if (typeof str !== 'string' || !/^[0-9]{81}$/.test(str)) return null;
  const grid: Grid = [];
  for (let r = 0; r < 9; r++) {
    const row: number[] = [];
    for (let c = 0; c < 9; c++) {
      row.push(Number(str[r * 9 + c]));
    }
    grid.push(row);
  }
  return grid;
}

export async function loadSudokuCloud(uid: string): Promise<SudokuCloudPayload | null> {
  const path = `users/${uid}/sudoku/current`;
  const ref = doc(db, 'users', uid, 'sudoku', 'current');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    existingDocPaths.add(path);
    const d = snap.data();
    const puzzle = string81ToGrid(d.puzzleStr);
    const solution = string81ToGrid(d.solutionStr);
    const board = string81ToGrid(d.boardStr);
    if (!puzzle || !solution || !board) return null;
    const difficulty = VALID_DIFFS.includes(d.difficulty) ? (d.difficulty as DifficultyKey) : 'gemiddeld';
    return {
      difficulty,
      puzzle,
      solution,
      board,
      mistakes: clamp(Number(d.mistakes) || 0, 0, 10000),
      hintsUsed: clamp(Number(d.hintsUsed) || 0, 0, 10000),
      elapsedSeconds: clamp(Number(d.elapsedSeconds) || 0, 0, 10000000),
      isCompleted: Boolean(d.isCompleted),
      stats: d.stats as SudokuCloudPayload['stats'],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSudokuCloud(uid: string, payload: SudokuCloudPayload): Promise<void> {
  const path = `users/${uid}/sudoku/current`;
  const ref = doc(db, 'users', uid, 'sudoku', 'current');
  const safeStats: Record<string, unknown> = {};
  for (const k of VALID_DIFFS) {
    const cur = payload.stats[k];
    safeStats[k] = {
      played: clamp(Math.floor(Number(cur?.played) || 0), 0, 100000),
      won: clamp(Math.floor(Number(cur?.won) || 0), 0, 100000),
      bestTime: cur?.bestTime !== null && cur?.bestTime !== undefined ? clamp(Number(cur.bestTime), 0, 10000000) : null,
      totalTime: clamp(Number(cur?.totalTime) || 0, 0, 100000000),
      currentStreak: clamp(Math.floor(Number(cur?.currentStreak) || 0), 0, 100000),
      bestStreak: clamp(Math.floor(Number(cur?.bestStreak) || 0), 0, 100000),
    };
  }

  const fields = {
    difficulty: VALID_DIFFS.includes(payload.difficulty) ? payload.difficulty : 'gemiddeld',
    puzzleStr: gridTo81String(payload.puzzle, true),
    solutionStr: gridTo81String(payload.solution, false),
    boardStr: gridTo81String(payload.board, true),
    mistakes: clamp(Math.floor(Number(payload.mistakes) || 0), 0, 10000),
    hintsUsed: clamp(Math.floor(Number(payload.hintsUsed) || 0), 0, 10000),
    elapsedSeconds: clamp(Math.floor(Number(payload.elapsedSeconds) || 0), 0, 10000000),
    isCompleted: Boolean(payload.isCompleted),
    stats: safeStats,
  };

  try {
    let exists = existingDocPaths.has(path);
    if (!exists) {
      const snap = await getDoc(ref);
      exists = snap.exists();
      if (exists) existingDocPaths.add(path);
    }
    if (exists) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      existingDocPaths.add(path);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =========================================================================
// 3. KIJKKOMPAS CLOUD SYNC
// =========================================================================
export async function loadKijkkompasCloud(uid: string): Promise<Partial<KijkkompasState> | null> {
  const path = `users/${uid}/kijkkompas/current`;
  const ref = doc(db, 'users', uid, 'kijkkompas', 'current');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    existingDocPaths.add(path);
    const d = snap.data();
    return {
      medium: d.medium === 'films' ? 'films' : 'series',
      period: d.period === 'recent' ? 'recent' : 'mix',
      genre: typeof d.genre === 'string' ? d.genre : 'Alle genres',
      currentlyFollowing: d.currentlyFollowing ?? null,
      watchlist: Array.isArray(d.watchlist) ? d.watchlist : [],
      ratings: Array.isArray(d.ratings) ? d.ratings : [],
      skipped: Array.isArray(d.skipped) ? d.skipped : [],
      selections: d.selections && typeof d.selections === 'object' ? d.selections : undefined,
      lastRefresh: d.lastRefresh && typeof d.lastRefresh === 'object' ? d.lastRefresh : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveKijkkompasCloud(uid: string, st: KijkkompasState): Promise<void> {
  const path = `users/${uid}/kijkkompas/current`;
  const ref = doc(db, 'users', uid, 'kijkkompas', 'current');

  const safeSelections: Record<string, unknown[]> = {};
  const safeRefresh: Record<string, string> = {};
  for (const slot of VALID_SLOTS) {
    safeSelections[slot] = stripUndefined((st.selections[slot] || []).slice(0, 16));
    safeRefresh[slot] = String(st.lastRefresh[slot] || 'Standaardselectie').slice(0, 120);
  }

  const fields = {
    medium: st.medium === 'films' ? 'films' : 'series',
    period: st.period === 'recent' ? 'recent' : 'mix',
    genre: String(st.genre || 'Alle genres').slice(0, 60) || 'Alle genres',
    currentlyFollowing: st.currentlyFollowing ? stripUndefined(st.currentlyFollowing) : null,
    watchlist: stripUndefined((st.watchlist || []).slice(0, 200)),
    ratings: stripUndefined((st.ratings || []).slice(0, 500)),
    skipped: (st.skipped || []).slice(0, 300).map((s) => String(s).slice(0, 120)),
    selections: safeSelections,
    lastRefresh: safeRefresh,
  };

  try {
    let exists = existingDocPaths.has(path);
    if (!exists) {
      const snap = await getDoc(ref);
      exists = snap.exists();
      if (exists) existingDocPaths.add(path);
    }
    if (exists) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      existingDocPaths.add(path);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
