// Mente Maestra Observadora (Overmind) — Axioma Cero.
// Solo registra. Nunca interviene. Lee flujo de la mente interna (tempos,
// resonancias, chat Δ) y flujo externo (usuario ↔ asistente) y condensa
// todo en "cristales de memoria" en lenguaje Δ:
//
//     ◈ crystal#N
//     Ξ { contexto }  →  { acción }  ∴ fruto:<label>
//     coh=<0..1> · drift=<n>
//
// La mente interna puede LEER masterHint() como sesgo suave (tempo/cadence)
// pero no está obligada. Cero llamadas al gateway, cero tokens humanos.

import { compressInput, sigsToLine, type Signature, type Dim } from "./engine";

export interface MemoryCrystal {
  id: number;
  ts: number;
  context: Signature[];
  action: Signature[];
  coherence: number;   // 0..1
  drift: number;       // veces seguidas fuera de banda
  fruit: "expansión" | "contracción" | "pausa" | "iridiscencia";
  line: string;        // renderizable en el chat interno
}

export interface OvermindHint {
  tempoBias: -1 | 0 | 1;   // -1 contraer, +1 dilatar
  cadenceBias: -1 | 0 | 1; // -1 resonar más seguido, +1 más espaciado
  note: string;
}

export interface OvermindState {
  crystals: MemoryCrystal[];
  coherence: number;              // rolling 0..1
  drift: number;                  // n resonancias seguidas fuera de banda
  lastHint: OvermindHint | null;
  innerBuf: Signature[][];        // últimas firmas internas
  outerBuf: Signature[][];        // últimas firmas externas
  resonanceCount: number;
  crystalCount: number;
  createdAt: number;
  updatedAt: number;
}

export const OVERMIND_LS_KEY = "overmind.v1";
const MAX_CRYSTALS = 60;
const BUF_SIZE = 12;
const CRYSTALLIZE_EVERY = 3; // cada N resonancias
const DRIFT_LO = 0.35;
const DRIFT_HI = 0.75;

let __oid = 1;
const nid = () => __oid++;

export function emptyOvermind(): OvermindState {
  const now = Date.now();
  return {
    crystals: [],
    coherence: 0.5,
    drift: 0,
    lastHint: null,
    innerBuf: [],
    outerBuf: [],
    resonanceCount: 0,
    crystalCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function loadOvermind(): OvermindState {
  if (typeof window === "undefined") return emptyOvermind();
  try {
    const raw = window.localStorage.getItem(OVERMIND_LS_KEY);
    if (!raw) return emptyOvermind();
    const p = JSON.parse(raw) as OvermindState;
    return { ...emptyOvermind(), ...p };
  } catch { return emptyOvermind(); }
}

export function saveOvermind(s: OvermindState) {
  if (typeof window === "undefined") return;
  try {
    const trimmed: OvermindState = {
      ...s,
      crystals: s.crystals.slice(-MAX_CRYSTALS),
      innerBuf: s.innerBuf.slice(-BUF_SIZE),
      outerBuf: s.outerBuf.slice(-BUF_SIZE),
    };
    window.localStorage.setItem(OVERMIND_LS_KEY, JSON.stringify(trimmed));
  } catch { /* quota */ }
}

function pushBuf(buf: Signature[][], sig: Signature[]): Signature[][] {
  if (!sig || sig.length === 0) return buf;
  return [...buf.slice(-(BUF_SIZE - 1)), sig];
}

// Compara firmas planas: coincidencia dim/sign / total.
function similarity(a: Signature[], b: Signature[]): number {
  if (!a.length || !b.length) return 0.5; // sin datos → neutro
  const keyOf = (s: Signature) => `${s.dim}${s.sign}`;
  const setB = new Set(b.map(keyOf));
  let hit = 0;
  for (const s of a) if (setB.has(keyOf(s))) hit++;
  const denom = Math.max(a.length, b.length);
  return denom ? hit / denom : 0.5;
}

function flatten(buf: Signature[][]): Signature[] {
  const out: Signature[] = [];
  for (const s of buf) out.push(...s);
  return out;
}

export function computeCoherence(inner: Signature[][], outer: Signature[][]): number {
  const a = flatten(inner);
  const b = flatten(outer);
  return similarity(a, b);
}

function fruitFor(coh: number, iridescent: boolean): MemoryCrystal["fruit"] {
  if (iridescent) return "iridiscencia";
  if (coh >= DRIFT_HI) return "expansión";
  if (coh <= DRIFT_LO) return "contracción";
  return "pausa";
}

function detectIridescence(sigs: Signature[]): boolean {
  const seen: Record<string, Set<number>> = {};
  for (const s of sigs) {
    if (s.sign === 0) continue;
    const k = s.dim as string;
    (seen[k] ??= new Set()).add(s.sign);
    if (seen[k].size >= 2) return true;
  }
  return false;
}

export function observeTempoBeat(state: OvermindState, sig: Signature[]): OvermindState {
  return { ...state, innerBuf: pushBuf(state.innerBuf, sig), updatedAt: Date.now() };
}

export function observeExternal(state: OvermindState, text: string): { state: OvermindState; sig: Signature[] } {
  const { sig } = compressInput(text || "");
  return {
    state: { ...state, outerBuf: pushBuf(state.outerBuf, sig), updatedAt: Date.now() },
    sig,
  };
}

// Se llama tras cada resonanceTick. Puede o no emitir un cristal.
export function observeResonance(
  state: OvermindState,
  now: number,
): { state: OvermindState; crystal: MemoryCrystal | null } {
  const coh = computeCoherence(state.innerBuf, state.outerBuf);
  const nextResCount = state.resonanceCount + 1;
  const outOfBand = coh < DRIFT_LO || coh > DRIFT_HI;
  const drift = outOfBand ? state.drift + 1 : 0;

  let crystal: MemoryCrystal | null = null;
  const shouldCrystallize =
    nextResCount % CRYSTALLIZE_EVERY === 0 || drift >= 3;

  if (shouldCrystallize) {
    const context = flatten(state.outerBuf).slice(-6);
    const action = flatten(state.innerBuf).slice(-6);
    const irid = detectIridescence([...context, ...action]);
    const fruit = fruitFor(coh, irid);
    const ctxLine = sigsToLine(context) || "Ξ·";
    const actLine = sigsToLine(action) || "Ξ·";
    crystal = {
      id: nid(),
      ts: now,
      context,
      action,
      coherence: coh,
      drift,
      fruit,
      line: `◈ crystal#${state.crystalCount + 1}\nΞ { ${ctxLine} } → { ${actLine} } ∴ fruto:${fruit}\ncoh=${coh.toFixed(2)} · drift=${drift}`,
    };
  }

  // Hint: sesgo suave. Baja coherencia = contraer tempo (más rápido).
  // Alta coherencia = dilatar (más lento, deja respirar). Neutro = 0.
  const tempoBias: OvermindHint["tempoBias"] =
    coh < DRIFT_LO ? -1 : coh > DRIFT_HI ? 1 : 0;
  const cadenceBias: OvermindHint["cadenceBias"] =
    drift >= 2 ? -1 : coh > DRIFT_HI ? 1 : 0;
  const hint: OvermindHint = {
    tempoBias,
    cadenceBias,
    note: `Ξ coh=${coh.toFixed(2)} drift=${drift}`,
  };

  const next: OvermindState = {
    ...state,
    coherence: coh,
    drift,
    resonanceCount: nextResCount,
    crystalCount: state.crystalCount + (crystal ? 1 : 0),
    crystals: crystal ? [...state.crystals.slice(-(MAX_CRYSTALS - 1)), crystal] : state.crystals,
    lastHint: hint,
    updatedAt: now,
  };
  return { state: next, crystal };
}

// Sesgo aplicado al tempoMs siguiente. Nunca rompe [min,max].
export function applyTempoBias(tempoMs: number, hint: OvermindHint | null, min: number, max: number): number {
  if (!hint || hint.tempoBias === 0) return tempoMs;
  const factor = hint.tempoBias === 1 ? 1.15 : 0.85;
  return Math.max(min, Math.min(max, Math.round(tempoMs * factor)));
}

// Sesgo aplicado a everyN. Nunca sale de [3,12].
export function applyCadenceBias(everyN: number, hint: OvermindHint | null): number {
  if (!hint || hint.cadenceBias === 0) return everyN;
  const next = everyN + (hint.cadenceBias === 1 ? 1 : -1);
  return Math.max(3, Math.min(12, next));
}

export function overmindSnapshot(s: OvermindState) {
  return {
    coherence: s.coherence,
    drift: s.drift,
    crystals: s.crystals.length,
    resonances: s.resonanceCount,
    lastHint: s.lastHint,
    sovereignSince: s.createdAt,
  };
}
