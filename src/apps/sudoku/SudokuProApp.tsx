import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Eraser,
  EyeOff,
  Grid3x3,
  LayoutGrid,
  Lightbulb,
  Moon,
  Pause,
  Pencil,
  Play,
  Redo2,
  RotateCcw,
  Sun,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import {
  DIFFICULTIES,
  LogicalHintSolver,
  SudokuGenerator,
  cloneGrid,
  cloneNotes,
  createEmptyNotes,
  formatTime,
  getBoxIndex,
  getMathCandidates,
  isValidPlacement,
  type DifficultyKey,
  type Grid,
  type LogicalHint,
  type NotesGrid,
} from './sudokuEngine';
import { useAuth } from '../../context/AuthContext';
import { loadSudokuCloud, saveSudokuCloud } from '../../lib/cloudSync';

const STORAGE_KEYS = {
  STATE: 'sudoku_pro_nl_state_v1',
  STATS: 'sudoku_pro_nl_stats_v1',
  THEME: 'sudoku_pro_nl_theme_v1',
};

interface HistorySnapshot {
  board: Grid;
  notes: NotesGrid;
}

interface HintLogEntry {
  technique: string;
  title: string;
  explanation: string;
  time: number;
}

interface GameState {
  difficulty: DifficultyKey;
  puzzle: Grid;
  solution: Grid;
  board: Grid;
  notes: NotesGrid;
  selected: [number, number] | null;
  notesMode: boolean;
  errorCheck: boolean;
  mistakes: number;
  hintsUsed: number;
  elapsedSeconds: number;
  isPaused: boolean;
  isCompleted: boolean;
  history: HistorySnapshot[];
  redoStack: HistorySnapshot[];
  activeHint: LogicalHint | null;
  hintLog: HintLogEntry[];
}

interface LevelStats {
  played: number;
  won: number;
  bestTime: number | null;
  totalTime: number;
  currentStreak: number;
  bestStreak: number;
}

type StatsStore = Record<DifficultyKey, LevelStats>;
type StatsTab = 'totaal' | DifficultyKey;

interface ToastItem {
  id: number;
  message: string;
  variant: 'default' | 'success' | 'error';
}

function createEmptyStats(): StatsStore {
  const empty = (): LevelStats => ({
    played: 0,
    won: 0,
    bestTime: null,
    totalTime: 0,
    currentStreak: 0,
    bestStreak: 0,
  });
  return {
    makkelijk: empty(),
    gemiddeld: empty(),
    moeilijk: empty(),
    expert: empty(),
  };
}

function loadStats(): StatsStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.STATS);
    if (!raw) return createEmptyStats();
    const parsed = JSON.parse(raw) as Partial<StatsStore>;
    const def = createEmptyStats();
    (['makkelijk', 'gemiddeld', 'moeilijk', 'expert'] as DifficultyKey[]).forEach((k) => {
      if (parsed[k]) {
        def[k] = { ...def[k], ...parsed[k] };
      }
    });
    return def;
  } catch {
    return createEmptyStats();
  }
}

function saveStats(stats: StatsStore): void {
  try {
    localStorage.setItem(STORAGE_KEYS.STATS, JSON.stringify(stats));
  } catch {
    // ignore quota errors
  }
}

function loadSavedGame(): GameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.STATE);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (
      !saved ||
      !Array.isArray(saved.puzzle) ||
      saved.puzzle.length !== 9 ||
      !Array.isArray(saved.solution) ||
      !Array.isArray(saved.board)
    ) {
      return null;
    }
    return {
      difficulty: (saved.difficulty in DIFFICULTIES ? saved.difficulty : 'gemiddeld') as DifficultyKey,
      puzzle: saved.puzzle,
      solution: saved.solution,
      board: saved.board,
      notes: Array.isArray(saved.notes) && saved.notes.length === 9 ? saved.notes : createEmptyNotes(),
      selected: Array.isArray(saved.selected) ? saved.selected : null,
      notesMode: Boolean(saved.notesMode),
      errorCheck: saved.errorCheck !== undefined ? Boolean(saved.errorCheck) : true,
      mistakes: Number(saved.mistakes) || 0,
      hintsUsed: Number(saved.hintsUsed) || 0,
      elapsedSeconds: Number(saved.elapsedSeconds) || 0,
      isPaused: false,
      isCompleted: Boolean(saved.isCompleted),
      history: [],
      redoStack: [],
      activeHint: null,
      hintLog: Array.isArray(saved.hintLog) ? saved.hintLog : [],
    };
  } catch {
    return null;
  }
}

function createFreshGame(difficulty: DifficultyKey, errorCheck = true): GameState {
  const { puzzle, solution } = SudokuGenerator.generatePuzzle(difficulty);
  return {
    difficulty,
    puzzle: cloneGrid(puzzle),
    solution: cloneGrid(solution),
    board: cloneGrid(puzzle),
    notes: createEmptyNotes(),
    selected: null,
    notesMode: false,
    errorCheck,
    mistakes: 0,
    hintsUsed: 0,
    elapsedSeconds: 0,
    isPaused: false,
    isCompleted: false,
    history: [],
    redoStack: [],
    activeHint: null,
    hintLog: [],
  };
}

function readInitialTheme(): boolean {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // ignore
  }
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}

export default function SudokuProApp() {
  const [stats, setStats] = useState<StatsStore>(() => loadStats());
  const [game, setGame] = useState<GameState>(() => {
    const restored = loadSavedGame();
    if (restored) return restored;
    const fresh = createFreshGame('gemiddeld', true);
    const s = loadStats();
    s.gemiddeld.played += 1;
    saveStats(s);
    return fresh;
  });

  const [isDark, setIsDark] = useState<boolean>(() => readInitialTheme());
  const [isGenerating, setIsGenerating] = useState(false);
  const [hintTab, setHintTab] = useState<'current' | 'log'>('current');
  const [showGuide, setShowGuide] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [statsTab, setStatsTab] = useState<StatsTab>('totaal');
  const [confirmResetStats, setConfirmResetStats] = useState(false);
  const [victoryInfo, setVictoryInfo] = useState<{ open: boolean; isRecord: boolean }>({
    open: false,
    isRecord: false,
  });
  const [pendingNewDiff, setPendingNewDiff] = useState<DifficultyKey | null>(null);
  const [animCell, setAnimCell] = useState<{ key: string; kind: 'pop' | 'shake' } | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toastIdRef = useRef(1);
  const gameRef = useRef(game);
  gameRef.current = game;
  const statsRef = useRef(stats);
  statsRef.current = stats;

  const { user, profileReady } = useAuth();
  const cloudHydratedRef = useRef<string | null>(null);
  const lastSyncedHashRef = useRef<string>('');

  // Apply theme class to document root while Sudoku is mounted, and persist
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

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
        const cloud = await loadSudokuCloud(user.uid);
        if (cancelled) return;
        if (cloud) {
          const mergedStats = { ...createEmptyStats(), ...(cloud.stats || {}) };
          setStats(mergedStats);
          saveStats(mergedStats);
          setGame((prev) => ({
            ...prev,
            difficulty: cloud.difficulty,
            puzzle: cloud.puzzle,
            solution: cloud.solution,
            board: cloud.board,
            notes: createEmptyNotes(),
            mistakes: cloud.mistakes,
            hintsUsed: cloud.hintsUsed,
            elapsedSeconds: cloud.elapsedSeconds,
            isCompleted: cloud.isCompleted,
            history: [],
            redoStack: [],
            activeHint: null,
          }));
          lastSyncedHashRef.current = JSON.stringify({
            difficulty: cloud.difficulty,
            puzzle: cloud.puzzle,
            board: cloud.board,
            mistakes: cloud.mistakes,
            hintsUsed: cloud.hintsUsed,
            isCompleted: cloud.isCompleted,
            stats: mergedStats,
          });
        } else {
          const g = gameRef.current;
          const s = statsRef.current;
          lastSyncedHashRef.current = JSON.stringify({
            difficulty: g.difficulty,
            puzzle: g.puzzle,
            board: g.board,
            mistakes: g.mistakes,
            hintsUsed: g.hintsUsed,
            isCompleted: g.isCompleted,
            stats: s,
          });
          await saveSudokuCloud(user.uid, {
            difficulty: g.difficulty,
            puzzle: g.puzzle,
            solution: g.solution,
            board: g.board,
            mistakes: g.mistakes,
            hintsUsed: g.hintsUsed,
            elapsedSeconds: g.elapsedSeconds,
            isCompleted: g.isCompleted,
            stats: s,
          });
        }
        cloudHydratedRef.current = user.uid;
      } catch (err) {
        console.error('Sudoku cloud sync load error:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profileReady, user]);

  // Debounced cloud save triggered ONLY by board/stats mutations (never on 1s timer ticks)
  useEffect(() => {
    if (!profileReady || !user || cloudHydratedRef.current !== user.uid) return;
    const hash = JSON.stringify({
      difficulty: game.difficulty,
      puzzle: game.puzzle,
      board: game.board,
      mistakes: game.mistakes,
      hintsUsed: game.hintsUsed,
      isCompleted: game.isCompleted,
      stats,
    });
    if (hash === lastSyncedHashRef.current) return;
    const timer = window.setTimeout(() => {
      lastSyncedHashRef.current = hash;
      const g = gameRef.current;
      void saveSudokuCloud(user.uid, {
        difficulty: g.difficulty,
        puzzle: g.puzzle,
        solution: g.solution,
        board: g.board,
        mistakes: g.mistakes,
        hintsUsed: g.hintsUsed,
        elapsedSeconds: g.elapsedSeconds,
        isCompleted: g.isCompleted,
        stats,
      }).catch((err) => {
        console.error('Sudoku cloud sync save error:', err);
      });
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [
    profileReady,
    user,
    game.difficulty,
    game.puzzle,
    game.board,
    game.mistakes,
    game.hintsUsed,
    game.isCompleted,
    stats,
  ]);

  // Persist game state whenever key fields change
  useEffect(() => {
    try {
      const payload = {
        difficulty: game.difficulty,
        puzzle: game.puzzle,
        solution: game.solution,
        board: game.board,
        notes: game.notes,
        selected: game.selected,
        notesMode: game.notesMode,
        errorCheck: game.errorCheck,
        mistakes: game.mistakes,
        hintsUsed: game.hintsUsed,
        elapsedSeconds: game.elapsedSeconds,
        isCompleted: game.isCompleted,
        hintLog: game.hintLog,
      };
      localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }, [game]);

  // Timer tick
  useEffect(() => {
    const id = window.setInterval(() => {
      setGame((prev) => {
        if (prev.isPaused || prev.isCompleted) return prev;
        return { ...prev, elapsedSeconds: prev.elapsedSeconds + 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-pause on tab hidden
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        setGame((prev) => (prev.isCompleted || prev.isPaused ? prev : { ...prev, isPaused: true }));
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const showToast = useCallback((message: string, variant: ToastItem['variant'] = 'default') => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, message, variant }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  const triggerCellAnim = useCallback((r: number, c: number, kind: 'pop' | 'shake') => {
    setAnimCell({ key: `${r}-${c}-${Date.now()}`, kind });
  }, []);

  const hasProgress = useCallback((g: GameState) => {
    if (g.isCompleted) return false;
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (g.puzzle[r][c] === 0 && g.board[r][c] !== 0) return true;
      }
    }
    return g.elapsedSeconds > 15;
  }, []);

  const startNewGameImmediate = useCallback(
    (difficulty: DifficultyKey) => {
      setIsGenerating(true);
      setPendingNewDiff(null);
      setVictoryInfo({ open: false, isRecord: false });
      window.setTimeout(() => {
        const fresh = createFreshGame(difficulty, gameRef.current.errorCheck);
        setGame(fresh);
        setHintTab('current');
        setStats((prev) => {
          const next: StatsStore = {
            ...prev,
            [difficulty]: { ...prev[difficulty], played: prev[difficulty].played + 1 },
          };
          saveStats(next);
          return next;
        });
        setIsGenerating(false);
        showToast(`Nieuwe ${DIFFICULTIES[difficulty].label.toLowerCase()} puzzel gestart.`);
      }, 30);
    },
    [showToast]
  );

  const requestNewGame = useCallback(
    (difficulty: DifficultyKey) => {
      if (hasProgress(gameRef.current)) {
        setPendingNewDiff(difficulty);
      } else {
        startNewGameImmediate(difficulty);
      }
    },
    [hasProgress, startNewGameImmediate]
  );

  const checkAndHandleCompletion = useCallback(
    (nextBoard: Grid, solution: Grid, difficulty: DifficultyKey, elapsedSeconds: number): boolean => {
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          if (nextBoard[r][c] !== solution[r][c]) return false;
        }
      }
      let isRecord = false;
      setStats((prev) => {
        const cur = prev[difficulty];
        const nextBest = cur.bestTime === null || elapsedSeconds < cur.bestTime ? elapsedSeconds : cur.bestTime;
        isRecord = cur.bestTime === null || elapsedSeconds < cur.bestTime;
        const nextStreak = cur.currentStreak + 1;
        const next: StatsStore = {
          ...prev,
          [difficulty]: {
            ...cur,
            won: cur.won + 1,
            bestTime: nextBest,
            totalTime: cur.totalTime + elapsedSeconds,
            currentStreak: nextStreak,
            bestStreak: Math.max(cur.bestStreak, nextStreak),
          },
        };
        saveStats(next);
        return next;
      });
      setVictoryInfo({ open: true, isRecord });
      return true;
    },
    []
  );

  const handleNumberInput = useCallback(
    (digit: number) => {
      const g = gameRef.current;
      if (g.isPaused || g.isCompleted) return;
      if (!g.selected) {
        showToast('Selecteer eerst een lege cel op het bord.');
        return;
      }
      const [r, c] = g.selected;
      if (g.puzzle[r][c] !== 0) return;

      if (g.notesMode) {
        if (g.board[r][c] !== 0) return;
        const nextNotes = cloneNotes(g.notes);
        const list = nextNotes[r][c];
        const idx = list.indexOf(digit);
        if (idx >= 0) {
          list.splice(idx, 1);
        } else {
          list.push(digit);
          list.sort((a, b) => a - b);
        }
        setGame((prev) => ({
          ...prev,
          history: [...prev.history.slice(-79), { board: cloneGrid(prev.board), notes: cloneNotes(prev.notes) }],
          redoStack: [],
          notes: nextNotes,
          activeHint: null,
        }));
        return;
      }

      if (g.board[r][c] === digit) return;

      const nextBoard = cloneGrid(g.board);
      const nextNotes = cloneNotes(g.notes);
      nextBoard[r][c] = digit;
      nextNotes[r][c] = [];

      // Clear digit from peer notes
      for (let i = 0; i < 9; i++) {
        nextNotes[r][i] = nextNotes[r][i].filter((d) => d !== digit);
        nextNotes[i][c] = nextNotes[i][c].filter((d) => d !== digit);
      }
      const br = Math.floor(r / 3) * 3;
      const bc = Math.floor(c / 3) * 3;
      for (let rr = br; rr < br + 3; rr++) {
        for (let cc = bc; cc < bc + 3; cc++) {
          nextNotes[rr][cc] = nextNotes[rr][cc].filter((d) => d !== digit);
        }
      }

      const isWrong = digit !== g.solution[r][c];
      if (isWrong && g.errorCheck) {
        triggerCellAnim(r, c, 'shake');
      } else {
        triggerCellAnim(r, c, 'pop');
      }

      const completed = checkAndHandleCompletion(nextBoard, g.solution, g.difficulty, g.elapsedSeconds);

      setGame((prev) => ({
        ...prev,
        history: [...prev.history.slice(-79), { board: cloneGrid(prev.board), notes: cloneNotes(prev.notes) }],
        redoStack: [],
        board: nextBoard,
        notes: nextNotes,
        mistakes: isWrong ? prev.mistakes + 1 : prev.mistakes,
        activeHint: null,
        isCompleted: completed ? true : prev.isCompleted,
      }));
    },
    [checkAndHandleCompletion, showToast, triggerCellAnim]
  );

  const handleErase = useCallback(() => {
    const g = gameRef.current;
    if (g.isPaused || g.isCompleted || !g.selected) return;
    const [r, c] = g.selected;
    if (g.puzzle[r][c] !== 0) return;
    if (g.board[r][c] === 0 && g.notes[r][c].length === 0) return;

    const nextBoard = cloneGrid(g.board);
    const nextNotes = cloneNotes(g.notes);
    nextBoard[r][c] = 0;
    nextNotes[r][c] = [];

    setGame((prev) => ({
      ...prev,
      history: [...prev.history.slice(-79), { board: cloneGrid(prev.board), notes: cloneNotes(prev.notes) }],
      redoStack: [],
      board: nextBoard,
      notes: nextNotes,
      activeHint: null,
    }));
  }, []);

  const handleUndo = useCallback(() => {
    setGame((prev) => {
      if (prev.isPaused || prev.isCompleted || prev.history.length === 0) return prev;
      const last = prev.history[prev.history.length - 1];
      return {
        ...prev,
        history: prev.history.slice(0, -1),
        redoStack: [...prev.redoStack, { board: cloneGrid(prev.board), notes: cloneNotes(prev.notes) }],
        board: last.board,
        notes: last.notes,
        activeHint: null,
      };
    });
  }, []);

  const handleRedo = useCallback(() => {
    setGame((prev) => {
      if (prev.isPaused || prev.isCompleted || prev.redoStack.length === 0) return prev;
      const nextSnap = prev.redoStack[prev.redoStack.length - 1];
      return {
        ...prev,
        redoStack: prev.redoStack.slice(0, -1),
        history: [...prev.history, { board: cloneGrid(prev.board), notes: cloneNotes(prev.notes) }],
        board: nextSnap.board,
        notes: nextSnap.notes,
        activeHint: null,
      };
    });
  }, []);

  const handleShowAllCandidates = useCallback(() => {
    const g = gameRef.current;
    if (g.isPaused || g.isCompleted) return;
    const nextNotes = createEmptyNotes();
    let filled = 0;
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (g.board[r][c] === 0) {
          nextNotes[r][c] = getMathCandidates(g.board, r, c);
          if (nextNotes[r][c].length > 0) filled++;
        }
      }
    }
    setGame((prev) => ({
      ...prev,
      history: [...prev.history.slice(-79), { board: cloneGrid(prev.board), notes: cloneNotes(prev.notes) }],
      redoStack: [],
      notes: nextNotes,
      activeHint: null,
    }));
    showToast(`Alle mogelijke kandidaten ingevuld voor ${filled} lege cellen.`, 'success');
  }, [showToast]);

  const handleClearCandidates = useCallback(() => {
    const g = gameRef.current;
    if (g.isPaused || g.isCompleted) return;
    const hasAny = g.notes.some((row) => row.some((cell) => cell.length > 0));
    if (!hasAny) {
      showToast('Er zijn momenteel geen kandidaat-notities op het bord.');
      return;
    }
    setGame((prev) => ({
      ...prev,
      history: [...prev.history.slice(-79), { board: cloneGrid(prev.board), notes: cloneNotes(prev.notes) }],
      redoStack: [],
      notes: createEmptyNotes(),
      activeHint: null,
    }));
    showToast('Alle kandidaat-notities verborgen.');
  }, [showToast]);

  const handleRequestHint = useCallback(() => {
    const g = gameRef.current;
    if (g.isPaused || g.isCompleted) return;
    const hint = LogicalHintSolver.findNextHint(g.board, g.notes, g.solution);
    if (!hint) {
      showToast('Geen hint meer nodig — het bord is compleet!');
      return;
    }
    const logEntry: HintLogEntry = {
      technique: hint.technique,
      title: hint.title,
      explanation: hint.explanation,
      time: g.elapsedSeconds,
    };
    setGame((prev) => ({
      ...prev,
      activeHint: hint,
      hintsUsed: prev.hintsUsed + 1,
      selected: hint.targetCells.length > 0 ? hint.targetCells[0] : prev.selected,
      hintLog: [logEntry, ...prev.hintLog].slice(0, 30),
    }));
    setHintTab('current');
  }, [showToast]);

  const handleApplyHint = useCallback(() => {
    const g = gameRef.current;
    if (!g.activeHint || g.isPaused || g.isCompleted) return;
    const action = g.activeHint.applyAction;
    const nextBoard = cloneGrid(g.board);
    const nextNotes = cloneNotes(g.notes);

    if (action.kind === 'clear') {
      nextBoard[action.r][action.c] = 0;
      showToast('Foutieve invoer verwijderd.');
    } else if (action.kind === 'place') {
      const { r, c, value } = action;
      nextBoard[r][c] = value;
      nextNotes[r][c] = [];
      for (let i = 0; i < 9; i++) {
        nextNotes[r][i] = nextNotes[r][i].filter((d) => d !== value);
        nextNotes[i][c] = nextNotes[i][c].filter((d) => d !== value);
      }
      const br = Math.floor(r / 3) * 3;
      const bc = Math.floor(c / 3) * 3;
      for (let rr = br; rr < br + 3; rr++) {
        for (let cc = bc; cc < bc + 3; cc++) {
          nextNotes[rr][cc] = nextNotes[rr][cc].filter((d) => d !== value);
        }
      }
      triggerCellAnim(r, c, 'pop');
    } else if (action.kind === 'eliminate') {
      // Ensure math candidates exist where notes were empty so elimination is visible
      for (const [r, c] of action.cells) {
        if (nextBoard[r][c] === 0 && nextNotes[r][c].length === 0) {
          nextNotes[r][c] = getMathCandidates(nextBoard, r, c);
        }
        nextNotes[r][c] = nextNotes[r][c].filter((d) => !action.digits.includes(d));
      }
      showToast(`Kandidaten {${action.digits.join(', ')}} weggestreept.`, 'success');
    }

    const completed = checkAndHandleCompletion(nextBoard, g.solution, g.difficulty, g.elapsedSeconds);
    setGame((prev) => ({
      ...prev,
      history: [...prev.history.slice(-79), { board: cloneGrid(prev.board), notes: cloneNotes(prev.notes) }],
      redoStack: [],
      board: nextBoard,
      notes: nextNotes,
      activeHint: null,
      isCompleted: completed ? true : prev.isCompleted,
    }));
  }, [checkAndHandleCompletion, showToast, triggerCellAnim]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if (e.key === 'Escape') {
        setShowGuide(false);
        setShowStats(false);
        setPendingNewDiff(null);
        setVictoryInfo((v) => ({ ...v, open: false }));
        setGame((prev) => (prev.activeHint ? { ...prev, activeHint: null } : prev));
        return;
      }

      if (showGuide || showStats || pendingNewDiff !== null || victoryInfo.open) return;

      const key = e.key.toLowerCase();
      if (key === 'p') {
        e.preventDefault();
        setGame((prev) => (prev.isCompleted ? prev : { ...prev, isPaused: !prev.isPaused }));
        return;
      }

      const g = gameRef.current;
      if (g.isPaused || g.isCompleted) return;

      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        e.preventDefault();
        setGame((prev) => {
          const [r, c] = prev.selected || [0, 0];
          const nr = key === 'arrowup' ? (r + 8) % 9 : key === 'arrowdown' ? (r + 1) % 9 : r;
          const nc = key === 'arrowleft' ? (c + 8) % 9 : key === 'arrowright' ? (c + 1) % 9 : c;
          return { ...prev, selected: [nr, nc] };
        });
        return;
      }

      if (e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        handleNumberInput(Number(e.key));
        return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        handleErase();
        return;
      }

      if (key === 'n') {
        e.preventDefault();
        setGame((prev) => ({ ...prev, notesMode: !prev.notesMode }));
        return;
      }

      if (key === 'h') {
        e.preventDefault();
        handleRequestHint();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && key === 'z' && e.shiftKey) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (key === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (key === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleErase,
    handleNumberInput,
    handleRedo,
    handleRequestHint,
    handleUndo,
    pendingNewDiff,
    showGuide,
    showStats,
    victoryInfo.open,
  ]);

  // Derived board helpers
  const digitCounts = useMemo(() => {
    const counts = Array(10).fill(0) as number[];
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const val = game.board[r][c];
        if (val >= 1 && val <= 9) counts[val]++;
      }
    }
    return counts;
  }, [game.board]);

  const selectedValue = useMemo(() => {
    if (!game.selected) return 0;
    const [r, c] = game.selected;
    return game.board[r][c];
  }, [game.board, game.selected]);

  const hintSets = useMemo(() => {
    const targets = new Set<string>();
    const causes = new Set<string>();
    if (game.activeHint) {
      for (const [r, c] of game.activeHint.targetCells) targets.add(`${r}-${c}`);
      for (const [r, c] of game.activeHint.causeCells) causes.add(`${r}-${c}`);
    }
    return { targets, causes };
  }, [game.activeHint]);

  const activeStatsSummary = useMemo(() => {
    if (statsTab === 'totaal') {
      const levels = Object.values(stats);
      const played = levels.reduce((s, x) => s + x.played, 0);
      const won = levels.reduce((s, x) => s + x.won, 0);
      const totalTime = levels.reduce((s, x) => s + x.totalTime, 0);
      const bestTimes = levels.map((x) => x.bestTime).filter((t): t is number => t !== null);
      const bestTime = bestTimes.length ? Math.min(...bestTimes) : null;
      const bestStreak = Math.max(0, ...levels.map((x) => x.bestStreak));
      const winRate = played > 0 ? Math.round((won / played) * 100) : 0;
      const avgTime = won > 0 ? Math.round(totalTime / won) : null;
      return { played, won, winRate, bestTime, avgTime, bestStreak };
    }
    const cur = stats[statsTab];
    const winRate = cur.played > 0 ? Math.round((cur.won / cur.played) * 100) : 0;
    const avgTime = cur.won > 0 ? Math.round(cur.totalTime / cur.won) : null;
    return {
      played: cur.played,
      won: cur.won,
      winRate,
      bestTime: cur.bestTime,
      avgTime,
      bestStreak: cur.bestStreak,
    };
  }, [stats, statsTab]);

  return (
    <div className="min-h-[calc(100vh-56px)] bg-slate-50 dark:bg-[#0b1120] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Subheader: Niveau & acties */}
      <div className="bg-white/90 dark:bg-[#111827]/90 border-b border-slate-200 dark:border-slate-800 backdrop-blur-md sticky top-14 z-20">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          {/* App Identity */}
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Grid3x3 className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight leading-none">
                SUDOKU <span className="text-blue-600 dark:text-blue-400">PRO</span>
              </h1>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hidden sm:block">
                Logische puzzels &amp; stapsgewijze analyse
              </p>
            </div>
          </div>

          {/* Moeilijkheidsgraad & Nieuw Spel */}
          <div className="flex items-center gap-2 order-3 sm:order-2 w-full sm:w-auto justify-between sm:justify-center">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 flex-1 sm:flex-initial justify-between">
              {(['makkelijk', 'gemiddeld', 'moeilijk', 'expert'] as DifficultyKey[]).map((key) => {
                const active = game.difficulty === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => requestNewGame(key)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {DIFFICULTIES[key].label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => requestNewGame(game.difficulty)}
              className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0"
              title="Nieuw spel starten"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Nieuw spel</span>
            </button>
          </div>

          {/* Actieknoppen rechts */}
          <div className="flex items-center gap-1.5 sm:gap-2 order-2 sm:order-3">
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="p-2 sm:px-3 sm:py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Strategiegids"
            >
              <BookOpen className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <span className="hidden lg:inline">Strategiegids</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmResetStats(false);
                setShowStats(true);
              }}
              className="p-2 sm:px-3 sm:py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Statistieken"
            >
              <BarChart3 className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <span className="hidden lg:inline">Statistieken</span>
            </button>
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              title="Wissel licht/donker thema"
              aria-label="Wissel thema"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
            </button>
          </div>
        </div>
      </div>

      {/* Hoofdcontent */}
      <main className="max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-start">
          {/* LINKER KOLOM: STATUSBAR + SUDOKU BORD */}
          <section className="lg:col-span-7 flex flex-col gap-3">
            {/* Statusbalk */}
            <div className="w-full max-w-[540px] mx-auto bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
              <div className="flex items-center gap-4 text-xs sm:text-sm font-medium">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 dark:text-slate-400">Niveau:</span>
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {DIFFICULTIES[game.difficulty].label}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 dark:text-slate-400">Fouten:</span>
                  <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">{game.mistakes}</span>
                </div>
                <div className="hidden sm:flex items-center gap-1.5">
                  <span className="text-slate-500 dark:text-slate-400">Hints:</span>
                  <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">{game.hintsUsed}</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {/* Foutcontrole schakelaar */}
                <label
                  className="flex items-center gap-1.5 cursor-pointer select-none text-xs font-medium text-slate-600 dark:text-slate-300"
                  title="Markeer conflicten en fouten direct"
                >
                  <input
                    type="checkbox"
                    checked={game.errorCheck}
                    onChange={(e) => setGame((prev) => ({ ...prev, errorCheck: e.target.checked }))}
                    className="sr-only peer"
                  />
                  <div className="w-8 h-4.5 bg-slate-300 dark:bg-slate-600 rounded-full peer peer-checked:bg-blue-600 relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:after:translate-x-3.5" />
                  <span className="hidden sm:inline">Foutcontrole</span>
                </label>

                {/* Timer & Pauze */}
                <div className="flex items-center gap-1.5 pl-2.5 border-l border-slate-200 dark:border-slate-700">
                  <span className="font-mono text-sm font-bold tabular-nums tracking-tight min-w-[48px] text-right">
                    {formatTime(game.elapsedSeconds)}
                  </span>
                  <button
                    type="button"
                    disabled={game.isCompleted}
                    onClick={() => setGame((prev) => ({ ...prev, isPaused: !prev.isPaused }))}
                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-40"
                    title="Pauzeer spel (P)"
                    aria-label="Pauzeer spel"
                  >
                    {game.isPaused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4 fill-current" />}
                  </button>
                </div>
              </div>
            </div>

            {/* 9x9 Sudoku Bord */}
            <div className="relative w-full max-w-[540px] aspect-square mx-auto shadow-md rounded-xl">
              <div
                role="grid"
                aria-label="Sudoku bord"
                className={`grid grid-cols-9 grid-rows-9 w-full h-full border-[2.5px] border-slate-800 dark:border-slate-400 rounded-xl overflow-hidden bg-white dark:bg-[#0f172a] select-none transition-[filter] duration-200 ${
                  game.isPaused ? 'blur-md pointer-events-none' : ''
                }`}
              >
                {game.board.map((row, r) =>
                  row.map((val, c) => {
                    const key = `${r}-${c}`;
                    const isGiven = game.puzzle[r][c] !== 0;
                    const isSelected = game.selected !== null && game.selected[0] === r && game.selected[1] === c;
                    const isPeer =
                      game.selected !== null &&
                      !isSelected &&
                      (game.selected[0] === r ||
                        game.selected[1] === c ||
                        getBoxIndex(game.selected[0], game.selected[1]) === getBoxIndex(r, c));
                    const isSameDigit = !isSelected && selectedValue > 0 && val === selectedValue;

                    const isConflict =
                      game.errorCheck &&
                      val !== 0 &&
                      !isGiven &&
                      (val !== game.solution[r][c] || !isValidPlacement(game.board, r, c, val));

                    const isHintTarget = hintSets.targets.has(key);
                    const isHintCause = hintSets.causes.has(key);
                    const isAnim = animCell !== null && animCell.key.startsWith(`${r}-${c}-`);

                    // Border styles for crisp 3x3 blocks
                    const borderRight =
                      c === 8
                        ? ''
                        : c === 2 || c === 5
                        ? 'border-r-[2.5px] border-r-slate-800 dark:border-r-slate-400'
                        : 'border-r border-r-slate-300 dark:border-r-slate-700';
                    const borderBottom =
                      r === 8
                        ? ''
                        : r === 2 || r === 5
                        ? 'border-b-[2.5px] border-b-slate-800 dark:border-b-slate-400'
                        : 'border-b border-b-slate-300 dark:border-b-slate-700';

                    // Background precedence
                    let bgClass = 'bg-white dark:bg-[#0f172a]';
                    if (isPeer) bgClass = 'bg-slate-100 dark:bg-[#182235]';
                    if (isSameDigit) bgClass = 'bg-blue-100/90 dark:bg-blue-500/20';
                    if (isSelected) bgClass = 'bg-blue-200 dark:bg-blue-500/35 ring-2 ring-inset ring-blue-600 dark:ring-blue-400 z-10';
                    if (isConflict) bgClass = 'bg-red-100 dark:bg-red-500/25';
                    if (isHintCause) bgClass = 'bg-amber-100 dark:bg-amber-500/20 ring-2 ring-inset ring-amber-500 z-10';
                    if (isHintTarget) bgClass = 'bg-emerald-100 dark:bg-emerald-500/25 ring-[2.5px] ring-inset ring-emerald-600 dark:ring-emerald-400 z-20';

                    const textClass = isConflict
                      ? 'text-red-600 dark:text-red-400 font-bold'
                      : isGiven
                      ? 'text-slate-900 dark:text-slate-50 font-bold'
                      : 'text-blue-600 dark:text-blue-400 font-semibold';

                    const cellNotes = game.notes[r][c];
                    const hintElimDigits =
                      isHintTarget && game.activeHint?.type === 'elimination' ? game.activeHint.elimDigits || [] : [];

                    return (
                      <button
                        key={key}
                        type="button"
                        role="gridcell"
                        aria-label={`Rij ${r + 1}, kolom ${c + 1}${val ? `, waarde ${val}` : ', leeg'}`}
                        onClick={() => setGame((prev) => ({ ...prev, selected: [r, c] }))}
                        className={`relative flex items-center justify-center p-0 outline-none cursor-pointer transition-colors ${borderRight} ${borderBottom} ${bgClass} ${
                          isAnim && animCell.kind === 'shake' ? 'anim-shake' : ''
                        }`}
                      >
                        {val !== 0 ? (
                          <span
                            className={`text-[clamp(1.1rem,4.1vw,1.8rem)] leading-none tabular-nums pointer-events-none ${textClass} ${
                              isAnim && animCell.kind === 'pop' ? 'anim-pop' : ''
                            }`}
                          >
                            {val}
                          </span>
                        ) : cellNotes.length > 0 ? (
                          <div className="grid grid-cols-3 grid-rows-3 w-full h-full p-0.5 pointer-events-none">
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
                              const present = cellNotes.includes(d);
                              if (!present) return <span key={d} />;
                              const isElim = hintElimDigits.includes(d);
                              const isMatch = !isElim && selectedValue === d;
                              return (
                                <span
                                  key={d}
                                  className={`flex items-center justify-center text-[clamp(0.48rem,1.4vw,0.7rem)] font-semibold leading-none rounded-[3px] tabular-nums ${
                                    isElim
                                      ? 'bg-red-200 dark:bg-red-500/35 text-red-700 dark:text-red-200 line-through font-bold'
                                      : isMatch
                                      ? 'bg-blue-600 dark:bg-blue-500 text-white font-bold'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {d}
                                </span>
                              );
                            })}
                          </div>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>

              {/* Pauze Overlay */}
              {game.isPaused && (
                <div className="absolute inset-0 z-20 rounded-xl bg-slate-900/50 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xl max-w-xs w-full">
                    <div className="w-12 h-12 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-3">
                      <Pause className="w-5 h-5 fill-current" />
                    </div>
                    <h2 className="text-lg font-bold mb-1">Spel gepauzeerd</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                      De timer staat stil en het bord is verborgen.
                    </p>
                    <button
                      type="button"
                      onClick={() => setGame((prev) => ({ ...prev, isPaused: false }))}
                      className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors shadow-sm cursor-pointer"
                    >
                      Hervatten
                    </button>
                  </div>
                </div>
              )}

              {/* Generator Laad-overlay */}
              {isGenerating && (
                <div className="absolute inset-0 z-20 rounded-xl bg-slate-900/40 backdrop-blur-sm flex items-center justify-center">
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl px-5 py-4 shadow-xl flex items-center gap-3">
                    <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                    <span className="text-sm font-semibold">Unieke puzzel genereren...</span>
                  </div>
                </div>
              )}
            </div>

            {/* Sneltoetsen legenda */}
            <div className="hidden lg:flex w-full max-w-[540px] mx-auto items-center justify-center gap-4 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono">
                  ↑↓←→
                </kbd>{' '}
                Navigeer
              </span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono">
                  1-9
                </kbd>{' '}
                Invoer
              </span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono">
                  N
                </kbd>{' '}
                Notities
              </span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono">
                  Z
                </kbd>{' '}
                Ongedaan
              </span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono">
                  H
                </kbd>{' '}
                Hint
              </span>
            </div>
          </section>

          {/* RECHTER KOLOM: BESTURING + CIJFERPANEEL + HINTSYSTEEM */}
          <section className="lg:col-span-5 flex flex-col gap-4 w-full max-w-[540px] lg:max-w-none mx-auto">
            {/* Besturingskaart */}
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col gap-3.5">
              {/* Primaire acties */}
              <div className="grid grid-cols-5 gap-2">
                <button
                  type="button"
                  disabled={game.history.length === 0 || game.isPaused || game.isCompleted}
                  onClick={handleUndo}
                  className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-40 cursor-pointer"
                  title="Ongedaan maken (Z)"
                >
                  <Undo2 className="w-4 h-4" />
                  <span className="text-[11px] font-semibold">Ongedaan</span>
                </button>
                <button
                  type="button"
                  disabled={game.redoStack.length === 0 || game.isPaused || game.isCompleted}
                  onClick={handleRedo}
                  className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-40 cursor-pointer"
                  title="Opnieuw (Y)"
                >
                  <Redo2 className="w-4 h-4" />
                  <span className="text-[11px] font-semibold">Opnieuw</span>
                </button>
                <button
                  type="button"
                  disabled={game.isPaused || game.isCompleted}
                  onClick={handleErase}
                  className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-40 cursor-pointer"
                  title="Wissen (Backspace)"
                >
                  <Eraser className="w-4 h-4" />
                  <span className="text-[11px] font-semibold">Wissen</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGame((prev) => ({ ...prev, notesMode: !prev.notesMode }))}
                  className={`relative flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl transition-colors cursor-pointer ${
                    game.notesMode
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                  title="Notitiemodus (N)"
                >
                  <span
                    className={`absolute top-1 right-1 text-[9px] font-bold px-1 rounded ${
                      game.notesMode
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-300 dark:bg-slate-600 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {game.notesMode ? 'AAN' : 'UIT'}
                  </span>
                  <Pencil className="w-4 h-4" />
                  <span className="text-[11px] font-semibold">Notities</span>
                </button>
                <button
                  type="button"
                  disabled={game.isPaused || game.isCompleted}
                  onClick={handleRequestHint}
                  className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-400 border border-amber-500/30 transition-colors disabled:opacity-40 cursor-pointer"
                  title="Logische hint vragen (H)"
                >
                  <Lightbulb className="w-4 h-4" />
                  <span className="text-[11px] font-bold">Hint</span>
                </button>
              </div>

              {/* Kandidaten knoppen */}
              <div className="grid grid-cols-12 gap-2">
                <button
                  type="button"
                  disabled={game.isPaused || game.isCompleted}
                  onClick={handleShowAllCandidates}
                  className="col-span-8 py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <LayoutGrid className="w-4 h-4 shrink-0" />
                  <span>Toon alle mogelijkheden</span>
                </button>
                <button
                  type="button"
                  disabled={game.isPaused || game.isCompleted}
                  onClick={handleClearCandidates}
                  className="col-span-4 py-2.5 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  title="Verberg en wis alle kandidaat-notities"
                >
                  <EyeOff className="w-3.5 h-3.5 shrink-0" />
                  <span>Verberg</span>
                </button>
              </div>

              {/* Cijferpaneel 1-9 */}
              <div className="grid grid-cols-9 lg:grid-cols-3 gap-1.5 sm:gap-2">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
                  const remaining = Math.max(0, 9 - digitCounts[d]);
                  const isDone = remaining === 0;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleNumberInput(d)}
                      className={`flex flex-col items-center justify-center py-2 sm:py-2.5 rounded-xl border transition-all cursor-pointer ${
                        isDone
                          ? 'bg-slate-50 dark:bg-slate-900/50 border-slate-200/70 dark:border-slate-800 text-slate-400 dark:text-slate-600'
                          : 'bg-slate-100/90 dark:bg-slate-800/90 hover:bg-blue-50 dark:hover:bg-blue-950/50 border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      <span className="text-base sm:text-xl font-bold tabular-nums leading-none">{d}</span>
                      <span className="text-[10px] font-medium tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                        {isDone ? '✓' : remaining}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dedicated Logisch Hintsysteem Paneel */}
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
                  <h2 className="text-sm font-bold">Logisch Hintsysteem</h2>
                </div>
                <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setHintTab('current')}
                    className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                      hintTab === 'current'
                        ? 'bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Uitleg
                  </button>
                  <button
                    type="button"
                    onClick={() => setHintTab('log')}
                    className={`px-2.5 py-1 rounded-md transition-all cursor-pointer tabular-nums ${
                      hintTab === 'log'
                        ? 'bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Logboek ({game.hintLog.length})
                  </button>
                </div>
              </div>

              {hintTab === 'current' ? (
                <div className="p-4 min-h-[175px] flex flex-col justify-between gap-3">
                  {!game.activeHint ? (
                    <div className="my-auto text-center py-4">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Klaar voor logische analyse
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
                        Klik op <strong className="text-amber-600 dark:text-amber-400">Hint</strong> (of druk op{' '}
                        <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">H</kbd>) om de
                        eerstvolgende menselijk verklaarbare stap te ontdekken.
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className={`text-[11px] font-bold uppercase tracking-wider mb-0.5 ${game.activeHint.badgeClass}`}>
                            {game.activeHint.technique}
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{game.activeHint.title}</h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setGame((prev) => ({ ...prev, activeHint: null }))}
                          className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          title="Sluit markering"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {game.activeHint.explanation}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1.5">
                          <span className="w-3 h-3 rounded border-2 border-emerald-600 bg-emerald-100 dark:bg-emerald-900/40 inline-block" />
                          Doelcel(len)
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="w-3 h-3 rounded border-2 border-amber-500 bg-amber-100 dark:bg-amber-900/40 inline-block" />
                          Oorzakelijke cellen
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={handleApplyHint}
                        className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                      >
                        Pas hint toe
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 max-h-[240px] overflow-y-auto custom-scroll">
                  {game.hintLog.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                      Er zijn nog geen hints gebruikt in dit spel.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {game.hintLog.map((entry, idx) => (
                        <div
                          key={`${entry.time}-${idx}`}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                              {entry.technique}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">
                              {formatTime(entry.time)}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white mb-0.5">{entry.title}</div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {entry.explanation}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Toasts */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 pointer-events-none flex flex-col gap-2 items-center w-full max-w-sm px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium shadow-lg border backdrop-blur-md ${
              t.variant === 'success'
                ? 'bg-emerald-900/95 border-emerald-700 text-emerald-50'
                : t.variant === 'error'
                ? 'bg-red-900/95 border-red-700 text-red-50'
                : 'bg-slate-900/95 dark:bg-slate-800/95 border-slate-700 text-white'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>

      {/* Modal: Statistieken */}
      {showStats && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setShowStats(false)}
        >
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">Statistieken</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Opgeslagen resultaten per moeilijkheidsgraad
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStats(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto custom-scroll flex flex-col gap-4">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto">
                {(['totaal', 'makkelijk', 'gemiddeld', 'moeilijk', 'expert'] as StatsTab[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatsTab(tab)}
                    className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer capitalize ${
                      statsTab === tab
                        ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {tab === 'totaal' ? 'Totaal' : DIFFICULTIES[tab].label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { label: 'Gespeeld', value: String(activeStatsSummary.played) },
                  { label: 'Opgelost', value: String(activeStatsSummary.won) },
                  { label: 'Winstpercentage', value: `${activeStatsSummary.winRate}%` },
                  {
                    label: 'Beste tijd',
                    value: activeStatsSummary.bestTime !== null ? formatTime(activeStatsSummary.bestTime) : '--:--',
                  },
                  {
                    label: 'Gemiddelde tijd',
                    value: activeStatsSummary.avgTime !== null ? formatTime(activeStatsSummary.avgTime) : '--:--',
                  },
                  { label: 'Beste reeks', value: String(activeStatsSummary.bestStreak) },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70"
                  >
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{stat.label}</div>
                    <div className="text-lg font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                {!confirmResetStats ? (
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Alle opgeslagen records wissen?</span>
                    <button
                      type="button"
                      onClick={() => setConfirmResetStats(true)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                    >
                      Reset statistieken
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl px-3 py-2">
                    <span className="text-xs font-semibold text-red-700 dark:text-red-300">Weet je het zeker?</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmResetStats(false)}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        Annuleren
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const empty = createEmptyStats();
                          setStats(empty);
                          saveStats(empty);
                          setConfirmResetStats(false);
                          showToast('Statistieken zijn gewist.');
                        }}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                      >
                        Ja, wis alles
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Strategiegids */}
      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setShowGuide(false)}
        >
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">Strategiegids</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  De logische technieken achter het hintsysteem
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto custom-scroll flex flex-col gap-3.5 text-sm">
              {[
                {
                  level: 'Niveau 1',
                  accent: 'text-emerald-600 dark:text-emerald-400',
                  title: 'Enige kandidaat (Naked Single)',
                  body: 'Wanneer een lege cel in zijn rij, kolom en 3×3-blok al 8 verschillende cijfers om zich heen heeft, blijft er wiskundig maar één enkel cijfer over dat in die cel kan passen. Gebruik Toon alle mogelijkheden om deze direct te herkennen.',
                },
                {
                  level: 'Niveau 2',
                  accent: 'text-blue-600 dark:text-blue-400',
                  title: 'Verborgen enkele (Hidden Single)',
                  body: 'Zelfs als een cel meerdere kandidaten heeft, kan het zijn dat één specifiek cijfer binnen een rij, kolom of 3×3-blok nergens anders in die eenheid mag staan. Dat cijfer moet dan verplicht in deze cel worden geplaatst.',
                },
                {
                  level: 'Niveau 3',
                  accent: 'text-amber-600 dark:text-amber-400',
                  title: 'Richtingsparen / Geblokkeerde kandidaten (Pointing Pairs)',
                  body: 'Als alle mogelijke posities voor een cijfer binnen een 3×3-blok op precies één rij (of één kolom) liggen, dan moet dat cijfer in dit blok op die lijn staan. Daardoor kun je dat cijfer als kandidaat wegstrepen in de rest van die rij of kolom buiten het blok.',
                },
                {
                  level: 'Niveau 4',
                  accent: 'text-purple-600 dark:text-purple-400',
                  title: 'Naakte paren (Naked Pairs)',
                  body: 'Staan er in dezelfde rij, kolom of 3×3-blok twee lege cellen die allebei precies dezelfde twee kandidaten hebben (bijv. {3, 8})? Dan claimen deze twee cellen die cijfers onderling. Geen enkele andere cel in diezelfde eenheid mag nog een 3 of 8 bevatten.',
                },
                {
                  level: 'Expert',
                  accent: 'text-slate-600 dark:text-slate-300',
                  title: 'Geavanceerde deductie',
                  body: 'Bij de moeilijkste puzzels zijn soms complexere patronen zoals X-Wing, XY-Wing of ketenredeneringen nodig. Wanneer de bovenstaande vier stappen geen directe zet vinden, helpt het hintsysteem je verder met een gerichte deductie op de meest kansrijke cel.',
                },
              ].map((item) => (
                <article
                  key={item.title}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70"
                >
                  <div className="flex items-baseline gap-2 mb-1">
                    <span className={`text-[11px] font-bold uppercase tracking-wider ${item.accent}`}>
                      {item.level}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <h3 className="font-bold text-slate-900 dark:text-white">{item.title}</h3>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.body}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Overwinning */}
      {victoryInfo.open && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setVictoryInfo({ open: false, isRecord: false })}
        >
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-4">
              <Trophy className="w-7 h-7" />
            </div>
            {victoryInfo.isRecord && (
              <div className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-1">
                Nieuw tijdrecord
              </div>
            )}
            <h2 className="text-xl font-extrabold mb-1">Puzzel opgelost!</h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mb-5">
              Niveau {DIFFICULTIES[game.difficulty].label} voltooid met uitstekend logisch denkwerk.
            </p>

            <div className="grid grid-cols-3 gap-2.5 mb-6">
              <div className="bg-slate-100 dark:bg-slate-800 rounded-xl p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Tijd</div>
                <div className="text-base font-bold font-mono tabular-nums mt-0.5">
                  {formatTime(game.elapsedSeconds)}
                </div>
              </div>
              <div className="bg-slate-100 dark:bg-slate-800 rounded-xl p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Fouten</div>
                <div className="text-base font-bold tabular-nums mt-0.5">{game.mistakes}</div>
              </div>
              <div className="bg-slate-100 dark:bg-slate-800 rounded-xl p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Hints</div>
                <div className="text-base font-bold tabular-nums mt-0.5">{game.hintsUsed}</div>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setVictoryInfo({ open: false, isRecord: false })}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold transition-colors cursor-pointer"
              >
                Bekijk bord
              </button>
              <button
                type="button"
                onClick={() => startNewGameImmediate(game.difficulty)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
              >
                Nieuw spel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Bevestig nieuw spel */}
      {pendingNewDiff !== null && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setPendingNewDiff(null)}
        >
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-sm p-5">
            <h2 className="text-base font-bold mb-1.5">Nieuw spel starten?</h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mb-5 leading-relaxed">
              Je huidige voortgang wordt vervangen door een nieuwe{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {DIFFICULTIES[pendingNewDiff].label.toLowerCase()}
              </strong>{' '}
              puzzel.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingNewDiff(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                Annuleren
              </button>
              <button
                type="button"
                onClick={() => startNewGameImmediate(pendingNewDiff)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
              >
                Start nieuw spel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
