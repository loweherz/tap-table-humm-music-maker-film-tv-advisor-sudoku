export type DifficultyKey = 'makkelijk' | 'gemiddeld' | 'moeilijk' | 'expert';

export const DIFFICULTIES: Record<DifficultyKey, { label: string; targetClues: number }> = {
  makkelijk: { label: 'Makkelijk', targetClues: 40 },
  gemiddeld: { label: 'Gemiddeld', targetClues: 33 },
  moeilijk: { label: 'Moeilijk', targetClues: 28 },
  expert: { label: 'Expert', targetClues: 24 },
};

export type Grid = number[][];
export type NotesGrid = number[][][];

export interface HintActionPlace {
  kind: 'place';
  r: number;
  c: number;
  value: number;
}
export interface HintActionClear {
  kind: 'clear';
  r: number;
  c: number;
}
export interface HintActionEliminate {
  kind: 'eliminate';
  cells: [number, number][];
  digits: number[];
}

export type HintAction = HintActionPlace | HintActionClear | HintActionEliminate;

export interface LogicalHint {
  type: 'fix_error' | 'placement' | 'elimination';
  technique: string;
  badgeClass: string;
  title: string;
  explanation: string;
  targetCells: [number, number][];
  causeCells: [number, number][];
  elimDigits?: number[];
  applyAction: HintAction;
}

export const cloneGrid = (grid: Grid): Grid => grid.map((row) => [...row]);
export const cloneNotes = (notes: NotesGrid): NotesGrid => notes.map((row) => row.map((cell) => [...cell]));
export const createEmptyGrid = (): Grid => Array.from({ length: 9 }, () => Array(9).fill(0));
export const createEmptyNotes = (): NotesGrid =>
  Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => []));

export const getBoxIndex = (r: number, c: number): number => Math.floor(r / 3) * 3 + Math.floor(c / 3);
export const formatCoord = (r: number, c: number): string => `R${r + 1}K${c + 1}`;
export const formatTime = (sec: number): string => {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
};

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function isValidPlacement(board: Grid, r: number, c: number, d: number): boolean {
  for (let i = 0; i < 9; i++) {
    if (i !== c && board[r][i] === d) return false;
    if (i !== r && board[i][c] === d) return false;
  }
  const br = Math.floor(r / 3) * 3;
  const bc = Math.floor(c / 3) * 3;
  for (let rr = br; rr < br + 3; rr++) {
    for (let cc = bc; cc < bc + 3; cc++) {
      if ((rr !== r || cc !== c) && board[rr][cc] === d) return false;
    }
  }
  return true;
}

export function getMathCandidates(board: Grid, r: number, c: number): number[] {
  if (board[r][c] !== 0) return [];
  const used = new Set<number>();
  for (let i = 0; i < 9; i++) {
    if (board[r][i]) used.add(board[r][i]);
    if (board[i][c]) used.add(board[i][c]);
  }
  const br = Math.floor(r / 3) * 3;
  const bc = Math.floor(c / 3) * 3;
  for (let rr = br; rr < br + 3; rr++) {
    for (let cc = bc; cc < bc + 3; cc++) {
      if (board[rr][cc]) used.add(board[rr][cc]);
    }
  }
  const cands: number[] = [];
  for (let d = 1; d <= 9; d++) {
    if (!used.has(d)) cands.push(d);
  }
  return cands;
}

export const SudokuGenerator = {
  generateFullBoard(): Grid {
    const board = createEmptyGrid();
    const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];

    function fill(pos: number): boolean {
      if (pos === 81) return true;
      const r = Math.floor(pos / 9);
      const c = pos % 9;
      const order = shuffleArray(digits);
      for (const d of order) {
        if (isValidPlacement(board, r, c, d)) {
          board[r][c] = d;
          if (fill(pos + 1)) return true;
          board[r][c] = 0;
        }
      }
      return false;
    }

    fill(0);
    return board;
  },

  countSolutions(board: Grid, limit = 2): number {
    let count = 0;
    const work = cloneGrid(board);

    function solve() {
      if (count >= limit) return;
      let bestR = -1;
      let bestC = -1;
      let bestCands: number[] | null = null;

      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          if (work[r][c] === 0) {
            const cands = getMathCandidates(work, r, c);
            if (cands.length === 0) return;
            if (!bestCands || cands.length < bestCands.length) {
              bestR = r;
              bestC = c;
              bestCands = cands;
              if (cands.length === 1) break;
            }
          }
        }
        if (bestCands && bestCands.length === 1) break;
      }

      if (bestR === -1 || !bestCands) {
        count++;
        return;
      }

      for (const d of bestCands) {
        work[bestR][bestC] = d;
        solve();
        if (count >= limit) return;
        work[bestR][bestC] = 0;
      }
    }

    solve();
    return count;
  },

  generatePuzzle(difficultyKey: DifficultyKey): { puzzle: Grid; solution: Grid } {
    const config = DIFFICULTIES[difficultyKey] || DIFFICULTIES.gemiddeld;
    const solution = this.generateFullBoard();
    const puzzle = cloneGrid(solution);

    let cluesRemaining = 81;
    const positions = shuffleArray(Array.from({ length: 81 }, (_, i) => i));

    for (const pos of positions) {
      if (cluesRemaining <= config.targetClues) break;
      const r = Math.floor(pos / 9);
      const c = pos % 9;
      if (puzzle[r][c] === 0) continue;

      const backup = puzzle[r][c];
      puzzle[r][c] = 0;

      if (this.countSolutions(puzzle, 2) !== 1) {
        puzzle[r][c] = backup;
      } else {
        cluesRemaining--;
      }
    }

    return { puzzle, solution };
  },
};

export const LogicalHintSolver = {
  buildEffectiveCandidates(board: Grid, notes: NotesGrid, solution: Grid): NotesGrid {
    const eff = createEmptyNotes();
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (board[r][c] !== 0) continue;
        const mathCands = getMathCandidates(board, r, c);
        const userNotes = notes[r][c];
        if (userNotes && userNotes.length > 0 && userNotes.includes(solution[r][c])) {
          eff[r][c] = userNotes.filter((d) => mathCands.includes(d));
        } else {
          eff[r][c] = mathCands;
        }
      }
    }
    return eff;
  },

  findNextHint(board: Grid, notes: NotesGrid, solution: Grid): LogicalHint | null {
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (board[r][c] !== 0 && board[r][c] !== solution[r][c]) {
          return {
            type: 'fix_error',
            technique: 'Foutcorrectie',
            badgeClass: 'text-red-600 dark:text-red-400',
            title: `Onjuist cijfer in ${formatCoord(r, c)}`,
            explanation: `Het cijfer ${board[r][c]} in cel ${formatCoord(r, c)} komt niet overeen met de unieke oplossing van deze puzzel. Verwijder eerst deze fout voordat je verder redeneert.`,
            targetCells: [[r, c]],
            causeCells: [],
            applyAction: { kind: 'clear', r, c },
          };
        }
      }
    }

    const eff = this.buildEffectiveCandidates(board, notes, solution);

    return (
      this.findNakedSingle(board, eff) ||
      this.findHiddenSingle(board, eff) ||
      this.findPointingPairs(board, eff) ||
      this.findNakedPairs(board, eff) ||
      this.findFallbackHint(board, eff, solution)
    );
  },

  findNakedSingle(board: Grid, eff: NotesGrid): LogicalHint | null {
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (board[r][c] === 0 && eff[r][c].length === 1) {
          const digit = eff[r][c][0];
          const causeCells: [number, number][] = [];
          const seenDigits = new Set<number>();

          const addCause = (rr: number, cc: number) => {
            const val = board[rr][cc];
            if (val !== 0 && val !== digit && !seenDigits.has(val)) {
              seenDigits.add(val);
              causeCells.push([rr, cc]);
            }
          };

          for (let i = 0; i < 9; i++) {
            if (i !== c) addCause(r, i);
            if (i !== r) addCause(i, c);
          }
          const br = Math.floor(r / 3) * 3;
          const bc = Math.floor(c / 3) * 3;
          for (let rr = br; rr < br + 3; rr++) {
            for (let cc = bc; cc < bc + 3; cc++) {
              if (rr !== r || cc !== c) addCause(rr, cc);
            }
          }

          const excludedList = Array.from(seenDigits)
            .sort((a, b) => a - b)
            .join(', ');
          const boxNum = getBoxIndex(r, c) + 1;

          return {
            type: 'placement',
            technique: 'Enige kandidaat',
            badgeClass: 'text-emerald-600 dark:text-emerald-400',
            title: `Plaats ${digit} in ${formatCoord(r, c)}`,
            explanation: `In cel ${formatCoord(r, c)} blijft alleen het cijfer ${digit} over als mogelijke kandidaat. De overige cijfers (${excludedList || 'alle andere'}) worden al uitgesloten door rij ${r + 1}, kolom ${c + 1} en 3×3-blok ${boxNum}.`,
            targetCells: [[r, c]],
            causeCells,
            applyAction: { kind: 'place', r, c, value: digit },
          };
        }
      }
    }
    return null;
  },

  findHiddenSingle(board: Grid, eff: NotesGrid): LogicalHint | null {
    const units: Array<{ name: string; cells: [number, number][] }> = [];

    for (let b = 0; b < 9; b++) {
      const br = Math.floor(b / 3) * 3;
      const bc = (b % 3) * 3;
      const cells: [number, number][] = [];
      for (let dr = 0; dr < 3; dr++) {
        for (let dc = 0; dc < 3; dc++) cells.push([br + dr, bc + dc]);
      }
      units.push({ name: `3×3-blok ${b + 1}`, cells });
    }
    for (let r = 0; r < 9; r++) {
      units.push({ name: `rij ${r + 1}`, cells: Array.from({ length: 9 }, (_, c) => [r, c]) });
    }
    for (let c = 0; c < 9; c++) {
      units.push({ name: `kolom ${c + 1}`, cells: Array.from({ length: 9 }, (_, r) => [r, c]) });
    }

    for (const unit of units) {
      for (let d = 1; d <= 9; d++) {
        if (unit.cells.some(([r, c]) => board[r][c] === d)) continue;
        const spots = unit.cells.filter(([r, c]) => board[r][c] === 0 && eff[r][c].includes(d));
        if (spots.length === 1) {
          const [tr, tc] = spots[0];
          const causeMap = new Map<string, [number, number]>();
          for (const [r, c] of unit.cells) {
            if ((r === tr && c === tc) || board[r][c] !== 0) continue;
            for (let i = 0; i < 9; i++) {
              if (board[r][i] === d) causeMap.set(`${r},${i}`, [r, i]);
              if (board[i][c] === d) causeMap.set(`${i},${c}`, [i, c]);
            }
            const br = Math.floor(r / 3) * 3;
            const bc = Math.floor(c / 3) * 3;
            for (let rr = br; rr < br + 3; rr++) {
              for (let cc = bc; cc < bc + 3; cc++) {
                if (board[rr][cc] === d) causeMap.set(`${rr},${cc}`, [rr, cc]);
              }
            }
          }

          return {
            type: 'placement',
            technique: 'Verborgen enkele',
            badgeClass: 'text-blue-600 dark:text-blue-400',
            title: `Plaats ${d} in ${formatCoord(tr, tc)}`,
            explanation: `Binnen ${unit.name} kan het cijfer ${d} op maar één enkele plek staan: cel ${formatCoord(tr, tc)}. Alle andere lege cellen in ${unit.name} worden geblokkeerd door bestaande ${d}'s in kruisende rijen, kolommen of blokken.`,
            targetCells: [[tr, tc]],
            causeCells: Array.from(causeMap.values()),
            applyAction: { kind: 'place', r: tr, c: tc, value: d },
          };
        }
      }
    }
    return null;
  },

  findPointingPairs(board: Grid, eff: NotesGrid): LogicalHint | null {
    for (let b = 0; b < 9; b++) {
      const br = Math.floor(b / 3) * 3;
      const bc = (b % 3) * 3;
      const boxCells: [number, number][] = [];
      for (let dr = 0; dr < 3; dr++) {
        for (let dc = 0; dc < 3; dc++) boxCells.push([br + dr, bc + dc]);
      }

      for (let d = 1; d <= 9; d++) {
        const spots = boxCells.filter(([r, c]) => board[r][c] === 0 && eff[r][c].includes(d));
        if (spots.length < 2 || spots.length > 3) continue;

        const sameRow = spots.every(([r]) => r === spots[0][0]);
        if (sameRow) {
          const row = spots[0][0];
          const eliminations: [number, number][] = [];
          for (let c = 0; c < 9; c++) {
            if (Math.floor(c / 3) !== Math.floor(bc / 3) && board[row][c] === 0 && eff[row][c].includes(d)) {
              eliminations.push([row, c]);
            }
          }
          if (eliminations.length > 0) {
            const spotNames = spots.map(([r, c]) => formatCoord(r, c)).join(' en ');
            const elimNames = eliminations.map(([r, c]) => formatCoord(r, c)).join(', ');
            return {
              type: 'elimination',
              technique: 'Richtingspaar (Pointing Pair)',
              badgeClass: 'text-amber-600 dark:text-amber-400',
              title: `Elimineer kandidaat ${d} uit rij ${row + 1}`,
              explanation: `In 3×3-blok ${b + 1} kan het cijfer ${d} uitsluitend in rij ${row + 1} staan (${spotNames}). Daardoor moet de ${d} van dit blok in rij ${row + 1} liggen en kan kandidaat ${d} worden geschrapt uit ${elimNames}.`,
              targetCells: eliminations,
              causeCells: spots,
              elimDigits: [d],
              applyAction: { kind: 'eliminate', cells: eliminations, digits: [d] },
            };
          }
        }

        const sameCol = spots.every(([, c]) => c === spots[0][1]);
        if (sameCol) {
          const col = spots[0][1];
          const eliminations: [number, number][] = [];
          for (let r = 0; r < 9; r++) {
            if (Math.floor(r / 3) !== Math.floor(br / 3) && board[r][col] === 0 && eff[r][col].includes(d)) {
              eliminations.push([r, col]);
            }
          }
          if (eliminations.length > 0) {
            const spotNames = spots.map(([r, c]) => formatCoord(r, c)).join(' en ');
            const elimNames = eliminations.map(([r, c]) => formatCoord(r, c)).join(', ');
            return {
              type: 'elimination',
              technique: 'Richtingspaar (Pointing Pair)',
              badgeClass: 'text-amber-600 dark:text-amber-400',
              title: `Elimineer kandidaat ${d} uit kolom ${col + 1}`,
              explanation: `In 3×3-blok ${b + 1} komt kandidaat ${d} alleen voor in kolom ${col + 1} (${spotNames}). Omdat ${d} dus in dit blok binnen kolom ${col + 1} moet staan, kan ${d} als mogelijkheid worden verwijderd uit ${elimNames}.`,
              targetCells: eliminations,
              causeCells: spots,
              elimDigits: [d],
              applyAction: { kind: 'eliminate', cells: eliminations, digits: [d] },
            };
          }
        }
      }
    }
    return null;
  },

  findNakedPairs(board: Grid, eff: NotesGrid): LogicalHint | null {
    const units: Array<{ name: string; cells: [number, number][] }> = [];
    for (let r = 0; r < 9; r++) {
      units.push({ name: `rij ${r + 1}`, cells: Array.from({ length: 9 }, (_, c) => [r, c]) });
    }
    for (let c = 0; c < 9; c++) {
      units.push({ name: `kolom ${c + 1}`, cells: Array.from({ length: 9 }, (_, r) => [r, c]) });
    }
    for (let b = 0; b < 9; b++) {
      const br = Math.floor(b / 3) * 3;
      const bc = (b % 3) * 3;
      const cells: [number, number][] = [];
      for (let dr = 0; dr < 3; dr++) {
        for (let dc = 0; dc < 3; dc++) cells.push([br + dr, bc + dc]);
      }
      units.push({ name: `3×3-blok ${b + 1}`, cells });
    }

    for (const unit of units) {
      const pairCells = unit.cells.filter(([r, c]) => board[r][c] === 0 && eff[r][c].length === 2);
      for (let i = 0; i < pairCells.length; i++) {
        for (let j = i + 1; j < pairCells.length; j++) {
          const [r1, c1] = pairCells[i];
          const [r2, c2] = pairCells[j];
          const a = eff[r1][c1];
          const b = eff[r2][c2];

          if (a[0] === b[0] && a[1] === b[1]) {
            const eliminations: [number, number][] = [];
            for (const [r, c] of unit.cells) {
              if ((r === r1 && c === c1) || (r === r2 && c === c2)) continue;
              if (board[r][c] === 0 && (eff[r][c].includes(a[0]) || eff[r][c].includes(a[1]))) {
                eliminations.push([r, c]);
              }
            }

            if (eliminations.length > 0) {
              const elimNames = eliminations.map(([r, c]) => formatCoord(r, c)).join(', ');
              return {
                type: 'elimination',
                technique: 'Naakt paar (Naked Pair)',
                badgeClass: 'text-purple-600 dark:text-purple-400',
                title: `Elimineer {${a[0]}, ${a[1]}} in ${unit.name}`,
                explanation: `De cellen ${formatCoord(r1, c1)} en ${formatCoord(r2, c2)} in ${unit.name} hebben allebei exact dezelfde twee kandidaten: {${a[0]}, ${a[1]}}. Deze cijfers moeten in die twee cellen komen en kunnen daarom worden geschrapt uit ${elimNames}.`,
                targetCells: eliminations,
                causeCells: [
                  [r1, c1],
                  [r2, c2],
                ],
                elimDigits: [a[0], a[1]],
                applyAction: { kind: 'eliminate', cells: eliminations, digits: [a[0], a[1]] },
              };
            }
          }
        }
      }
    }
    return null;
  },

  findFallbackHint(board: Grid, eff: NotesGrid, solution: Grid): LogicalHint | null {
    let best: [number, number] | null = null;
    let minCands = 10;

    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (board[r][c] === 0) {
          const len = eff[r][c].length || 9;
          if (len < minCands) {
            minCands = len;
            best = [r, c];
          }
        }
      }
    }

    if (!best) return null;
    const [r, c] = best;
    const digit = solution[r][c];
    const candStr = eff[r][c].length ? eff[r][c].join(', ') : String(digit);

    return {
      type: 'placement',
      technique: 'Geavanceerde deductie',
      badgeClass: 'text-slate-600 dark:text-slate-300',
      title: `Plaats ${digit} in ${formatCoord(r, c)}`,
      explanation: `Basis- en middenniveau technieken (Enige kandidaat, Verborgen enkele, Richtingsparen en Naakte paren) leveren hier geen directe stap op. Via geavanceerde uitsluiting (zoals ketenredenering over de overgebleven kandidaten {${candStr}}) blijkt dat cel ${formatCoord(r, c)} het cijfer ${digit} moet bevatten.`,
      targetCells: [[r, c]],
      causeCells: [],
      applyAction: { kind: 'place', r, c, value: digit },
    };
  },
};
