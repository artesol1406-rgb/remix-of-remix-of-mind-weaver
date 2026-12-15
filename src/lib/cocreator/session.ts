/**
 * @license
 * Esquema de Sesión Portable de Semilla Δ (JSON ≤ 4 MB)
 */

import {
  createInitialCimState,
  type CimState,
  type LexiconCandidate,
  type SeedCrystal,
} from './seed.ts';

export const SESSION_SCHEMA_VERSION = 'semilla-delta-v1' as const;
export const MAX_SESSION_BYTES = 4 * 1024 * 1024; // 4 MB estricto
export const LOCAL_STORAGE_KEY = 'semilla_delta_cocreator_session_v1';

export interface ToolTraceRecord {
  name: string;
  args: Record<string, unknown>;
  output: unknown;
}

export interface CocreatorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  toolCalls?: ToolTraceRecord[];
  engine?: string;
}

export interface TerritoryLogEntry {
  id: string;
  timestamp: string;
  actor: 'nik' | 'companion' | 'system';
  kind: 'analyze' | 'confirm' | 'breath' | 'crystallize' | 'pause' | 'expand' | 'journal' | 'session';
  summary: string;
  detail?: string;
  deltaH?: number;
  signature?: string;
}

export interface FieldJournalNote {
  id: string;
  timestamp: string;
  author: 'companion' | 'nik';
  status: 'abierto' | 'confirmado' | 'refutado' | 'bifurcado';
  note: string;
  signature?: string;
}

export interface CocreatorSession {
  version: typeof SESSION_SCHEMA_VERSION;
  sessionId: string;
  createdAt: string;
  updatedAt: string;
  seedCounts: Record<string, number>;
  ruleStats: Record<string, { ok: number; fail: number }>;
  customLexicon: Record<string, LexiconCandidate[]>;
  customSint: { id: string; pattern: string[] }[];
  crystals: SeedCrystal[];
  cimState: CimState;
  lastSentence: string;
  territoryLog: TerritoryLogEntry[];
  fieldJournal: FieldJournalNote[];
  messages: CocreatorMessage[];
  pausedByXi: boolean;
  pauseReason?: string;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function utf8ByteLength(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  return Buffer.byteLength(str, 'utf8');
}

export function createEmptySession(sessionId?: string): CocreatorSession {
  const now = new Date().toISOString();
  return {
    version: SESSION_SCHEMA_VERSION,
    sessionId: sessionId || makeId('semilla'),
    createdAt: now,
    updatedAt: now,
    seedCounts: {},
    ruleStats: {
      '1c': { ok: 0, fail: 0 },
      '1b': { ok: 0, fail: 0 },
      '1a': { ok: 0, fail: 0 },
      '2a': { ok: 0, fail: 0 },
    },
    customLexicon: {},
    customSint: [],
    crystals: [],
    cimState: createInitialCimState(),
    lastSentence: 'la luz fluye en el camino nuevo',
    territoryLog: [
      {
        id: makeId('log'),
        timestamp: now,
        actor: 'system',
        kind: 'session',
        summary: 'Campo Semilla Δ inicializado con el léxico superpuesto del Texto Madre v5.',
      },
    ],
    fieldJournal: [],
    messages: [],
    pausedByXi: false,
  };
}

export function appendTerritoryLog(
  session: CocreatorSession,
  entry: Omit<TerritoryLogEntry, 'id' | 'timestamp'>
): CocreatorSession {
  const full: TerritoryLogEntry = {
    ...entry,
    id: makeId('log'),
    timestamp: new Date().toISOString(),
  };
  const nextLog = [full, ...session.territoryLog].slice(0, 200);
  return {
    ...session,
    updatedAt: full.timestamp,
    territoryLog: nextLog,
  };
}

export function serializeSession(session: CocreatorSession, pretty = true): { json: string; bytes: number } {
  const payload: CocreatorSession = {
    ...session,
    version: SESSION_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
  };
  let json = JSON.stringify(payload, null, pretty ? 2 : undefined);
  let bytes = utf8ByteLength(json);

  if (bytes > MAX_SESSION_BYTES && pretty) {
    json = JSON.stringify(payload);
    bytes = utf8ByteLength(json);
  }

  if (bytes > MAX_SESSION_BYTES) {
    throw new Error(
      `La sesión excede el límite portátil de 4 MB (${(bytes / (1024 * 1024)).toFixed(2)} MB).`
    );
  }

  return { json, bytes };
}

export function parseAndValidateSession(
  raw: string
): { ok: true; session: CocreatorSession; bytes: number } | { ok: false; error: string } {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'El archivo o JSON de sesión está vacío.' };
  }

  const bytes = utf8ByteLength(raw);
  if (bytes > MAX_SESSION_BYTES) {
    return {
      ok: false,
      error: `El archivo supera el límite máximo de 4 MB (${(bytes / (1024 * 1024)).toFixed(2)} MB).`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'JSON inválido: no se pudo interpretar la sesión.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'La raíz del JSON debe ser un objeto de sesión.' };
  }

  const obj = parsed as Partial<CocreatorSession>;
  if (obj.version !== SESSION_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Versión de sesión no compatible: se esperaba "${SESSION_SCHEMA_VERSION}".`,
    };
  }

  if (!obj.seedCounts || typeof obj.seedCounts !== 'object' || Array.isArray(obj.seedCounts)) {
    return { ok: false, error: 'Falta el mapa válido "seedCounts" en la sesión.' };
  }

  if (!obj.cimState || typeof obj.cimState !== 'object') {
    return { ok: false, error: 'Falta el estado "cimState" en la sesión.' };
  }

  const normalized: CocreatorSession = {
    version: SESSION_SCHEMA_VERSION,
    sessionId: typeof obj.sessionId === 'string' && obj.sessionId ? obj.sessionId : makeId('semilla'),
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    seedCounts: { ...obj.seedCounts },
    ruleStats: obj.ruleStats && typeof obj.ruleStats === 'object' ? { ...obj.ruleStats } : {},
    customLexicon: obj.customLexicon && typeof obj.customLexicon === 'object' ? { ...obj.customLexicon } : {},
    customSint: Array.isArray(obj.customSint) ? obj.customSint : [],
    crystals: Array.isArray(obj.crystals) ? obj.crystals : [],
    cimState: { ...createInitialCimState(), ...obj.cimState },
    lastSentence: typeof obj.lastSentence === 'string' ? obj.lastSentence : 'el camino nuevo',
    territoryLog: Array.isArray(obj.territoryLog) ? obj.territoryLog.slice(0, 200) : [],
    fieldJournal: Array.isArray(obj.fieldJournal) ? obj.fieldJournal.slice(0, 100) : [],
    messages: Array.isArray(obj.messages) ? obj.messages.slice(-80) : [],
    pausedByXi: Boolean(obj.pausedByXi),
    pauseReason: typeof obj.pauseReason === 'string' ? obj.pauseReason : undefined,
  };

  return { ok: true, session: normalized, bytes };
}

