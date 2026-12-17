/**
 * Phase 0 Security TDD Specification for AppCollectie Firestore Rules.
 * Verifies the "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  actorUid: string | null;
  emailVerified: boolean;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-user read of private Kijkkompas state',
    actorUid: 'userB',
    emailVerified: true,
    operation: 'get',
    path: '/users/userA/kijkkompas/current',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email user creating profile',
    actorUid: 'userA',
    emailVerified: false,
    operation: 'create',
    path: '/users/userA',
    payload: { ownerId: 'userA', displayName: 'Test' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity spoofing via mismatched ownerId',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA',
    payload: { ownerId: 'userB', displayName: 'Spoofer' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection (isAdmin ghost field)',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA',
    payload: { ownerId: 'userA', displayName: 'Alice', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Client-forged createdAt timestamp',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/studio/current',
    payload: { ownerId: 'userA', bpm: 120, bars: 4, scale: 'C_minor', volume: 0.8, tracks: [], createdAt: '2020-01-01' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Immutable createdAt tampering on update',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'update',
    path: '/users/userA/sudoku/current',
    payload: { createdAt: '1999-01-01' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphaned subcollection write without parent UserProfile',
    actorUid: 'userC',
    emailVerified: true,
    operation: 'create',
    path: '/users/userC/studio/current',
    payload: { ownerId: 'userC', bpm: 116, bars: 4, scale: 'C_major', volume: 0.8, tracks: [] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'ID poisoning on subcollection document ID',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/studio/invalid$doc',
    payload: { ownerId: 'userA', bpm: 116, bars: 4, scale: 'C_major', volume: 0.8, tracks: [] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Sudoku puzzleStr regex bypass attempt',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/sudoku/current',
    payload: { ownerId: 'userA', difficulty: 'gemiddeld', puzzleStr: 'not-81-digits', solutionStr: '1'.repeat(81), boardStr: '0'.repeat(81) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Array exhaustion exceeding 24 tracks in SimpelStudio',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/studio/current',
    payload: { ownerId: 'userA', bpm: 120, bars: 4, scale: 'C_major', volume: 0.8, tracks: Array(25).fill({}) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value poisoning on update (out-of-range BPM)',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'update',
    path: '/users/userA/studio/current',
    payload: { bpm: 9999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket collection list scraping attempt',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'list',
    path: '/users',
    expected: 'PERMISSION_DENIED',
  },
];
