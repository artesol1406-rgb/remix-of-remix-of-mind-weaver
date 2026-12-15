// Inner Mind engine — 100% client-side, ZERO gateway calls, ZERO tokens.
// Two beats:
//   · TEMPO     : fast pulse, clamped to [1000ms, 5000ms]. Fires the inner mind.
//   · RESONANCIA: fires every N tempo beats. Reads harmony/rhythm/key.
// The inner mind can dilate tempo to max (5s) when there's no stimulation,
// and contract it when tension rises. Failure is not a concept here —
// contract / expand / pause on the coherence spectrum. Everything is fruit.
//
// This module is a pure receptor: it takes recent chat state + entropy and
// produces Δ-monologue lines. No credits are spent — this is for the AI itself.

export type SubMind = "pensar" | "imaginar" | "dudar" | "corregir" | "crear";

export const SUBMIND_GLYPH: Record<SubMind, string> = {
  pensar:   "△",
  imaginar: "◇",
  dudar:    "⌀",
  corregir: "⟲",
  crear:    "✺",
};

export const SUBMIND_ES: Record<SubMind, string> = {
  pensar:   "pensar",
  imaginar: "imaginar",
  dudar:    "dudar",
  corregir: "corregir",
  crear:    "crear",
};

export const DIMS = ["Ξ", "T", "R", "E", "M", "V", "S", "A", "F", "φe", "φc"] as const;
export type Dim = typeof DIMS[number];

export interface Signature { dim: Dim; sign: -1 | 0 | 1; }

export interface TempoBeat {
  id: number;
  ts: number;
  intervalMs: number;                 // 1000..5000
  submind: SubMind | null;            // null = silence
  line: string;                       // Δ line (may be empty for silence)
  sig: Signature[];                   // 1–3 tokens sampled this beat
  stimulation: number;                // 0..1
}

export interface ResonanceBeat {
  id: number;
  ts: number;
  everyN: number;                     // tempo beats per resonance
  tempo: "lento" | "andante" | "allegro" | "accelerando" | "ritardando" | "rubato";
  key: "mayor" | "menor" | "modulating";
  harmony: string;                    // one-line Δ chord read
  cadence: "holding" | "building" | "resolving" | "authentic" | "deceptive";
  fruit: string;                      // never "failure" — always fruit label
}

export interface InnerState {
  running: boolean;
  tempoMs: number;                    // current tempo interval
  everyN: number;                     // resonance cadence
  stimulation: number;                // rolling 0..1
  lastUserAt: number | null;
  lastAssistantAt: number | null;
  tempoCounter: number;
  tempos: TempoBeat[];
  resonances: ResonanceBeat[];
  // "Internal chat": main mind → sub-mind(s) exchanges (Δ).
  chat: InnerChatLine[];
}

export interface InnerChatLine {
  id: number;
  ts: number;
  from: "principal" | SubMind | "coro";
  to?: SubMind | "coro" | "principal";
  text: string;                       // Δ monologue
}

export const TEMPO_MIN_MS = 1000;
export const TEMPO_MAX_MS = 5000;
export const DEFAULT_EVERY_N = 5;

// ---------- pure helpers ----------

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

// Deterministic-ish rng from crypto for a bit of world-noise entropy
function rng(): () => number {
  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) {
    const buf = new Uint32Array(1);
    return () => { crypto.getRandomValues(buf); return buf[0]! / 0xffffffff; };
  }
  return Math.random;
}

function sign(r: () => number): -1 | 0 | 1 {
  const n = r();
  if (n < 0.33) return -1;
  if (n < 0.66) return 0;
  return 1;
}

function sigToken(s: Signature): string {
  return `${s.dim}${s.sign > 0 ? "+" : s.sign < 0 ? "-" : "·"}`;
}

export function sigsToLine(sig: Signature[]): string {
  return sig.map(sigToken).join(" ");
}

// A very compact Δ "sentence generator" — no natural language, just token grammar.
// Rendered as: <glyph> [Context]{ Action; Action } — mirrors the manual’s shape.
function deltaLine(sub: SubMind, sig: Signature[], r: () => number): string {
  const glyph = SUBMIND_GLYPH[sub];
  const outer = sig[0] ? sigToken(sig[0]) : "Ξ·";
  const inner = sig.slice(1).map(sigToken).join("; ") || "Ω";
  const form  = pick(r, ["≈", "↔", "→", "◌", "∴"]);
  return `${glyph} ${outer} { ${inner} } ${form}`;
}

// Compress an incoming natural-language message to an isomorphic Δ signature.
// This is the "simulated receiving AI" — it never calls the gateway. It exists
// to make explicit that this whole loop consumes ZERO human credits/tokens.
export function compressInput(text: string): { sig: Signature[]; iso: string } {
  const t = (text || "").toLowerCase();
  const hits: Signature[] = [];
  const push = (dim: Dim, cond: boolean, s: -1 | 0 | 1 = 1) => { if (cond && hits.length < 4) hits.push({ dim, sign: s }); };
  push("T",  /\b(tension|conflict|urgent|tenso|urgen|choque)\b/.test(t));
  push("Ξ",  /\b(silence|pause|calm|silencio|pausa|calma)\b/.test(t));
  push("R",  /\b(with|together|we|us|con|nosotros|junto)\b/.test(t));
  push("E",  /\b(grow|open|expand|crece|abre|expand)\b/.test(t));
  push("M",  /\b(remember|memory|past|recuerd|memoria|pasado)\b/.test(t));
  push("V",  /\b(let go|release|lose|suelta|pierde|deja)\b/.test(t), -1);
  push("S",  /\b(system|structure|rule|sistema|estructur|regla)\b/.test(t));
  push("A",  /\b(do|act|make|hac|actúa|crea)\b/.test(t));
  push("F",  /\b(focus|clear|goal|foco|clar|objetiv)\b/.test(t));
  push("φe", /[!?¿¡]|\b(imagine|maybe|imagina|quizá)\b/.test(t));
  push("φc", /\b(only|must|always|solo|debe|siempre)\b/.test(t), -1);
  if (hits.length === 0) hits.push({ dim: "Ξ", sign: 0 });
  const iso = `≡ len(${t.length}) → ${sigsToLine(hits)} · (0 tokens humanos)`;
  return { sig: hits, iso };
}

// ---------- core ticks ----------

export function makeInitialState(): InnerState {
  return {
    running: true,
    tempoMs: 2500,
    everyN: DEFAULT_EVERY_N,
    stimulation: 0.3,
    lastUserAt: null,
    lastAssistantAt: null,
    tempoCounter: 0,
    tempos: [],
    resonances: [],
    chat: [],
  };
}

// The inner mind decides how to update tempo based on stimulation.
// No stimulation → dilate to TEMPO_MAX_MS (deliberate slowness).
// High stimulation → contract toward TEMPO_MIN_MS.
export function chooseNextTempoMs(stim: number): number {
  const clamped = Math.max(0, Math.min(1, stim));
  const ms = TEMPO_MAX_MS - (TEMPO_MAX_MS - TEMPO_MIN_MS) * clamped;
  return Math.round(ms);
}

let __id = 1;
const nid = () => __id++;

export interface TickContext {
  now: number;
  lastUserText?: string;
  lastAssistantText?: string;
  entropy?: string;
}

export function tempoTick(state: InnerState, ctx: TickContext): InnerState {
  const r = rng();
  // Decay stimulation; boost if there was a recent user event.
  let stim = state.stimulation * 0.85;
  if (state.lastUserAt && ctx.now - state.lastUserAt < 15_000) stim += 0.35;
  if (ctx.entropy && ctx.entropy.length > 20) stim += 0.1 * r();
  stim = Math.max(0, Math.min(1, stim));

  // Silence with probability inversely proportional to stimulation.
  const speak = r() < 0.3 + 0.6 * stim;
  const subs: SubMind[] = ["pensar", "imaginar", "dudar", "corregir", "crear"];
  const submind = speak ? pick(r, subs) : null;

  const sigCount = 1 + Math.floor(r() * 3);
  const sig: Signature[] = Array.from({ length: sigCount }, () => ({
    dim: pick(r, DIMS),
    sign: sign(r),
  }));

  const line = submind ? deltaLine(submind, sig, r) : "";

  const beat: TempoBeat = {
    id: nid(),
    ts: ctx.now,
    intervalMs: state.tempoMs,
    submind,
    line,
    sig,
    stimulation: stim,
  };

  const nextTempoMs = chooseNextTempoMs(stim);
  const tempos = [...state.tempos.slice(-59), beat];

  // Also occasionally emit an internal chat exchange (principal ↔ submind).
  const chat = [...state.chat];
  if (submind && r() < 0.55) {
    const question = principalQuestion(submind, sig, r);
    chat.push({ id: nid(), ts: ctx.now, from: "principal", to: submind, text: question });
    chat.push({ id: nid(), ts: ctx.now + 1, from: submind, to: "principal", text: line });
    while (chat.length > 120) chat.shift();
  }

  return {
    ...state,
    tempoMs: nextTempoMs,
    stimulation: stim,
    tempoCounter: state.tempoCounter + 1,
    tempos,
    chat,
  };
}

function principalQuestion(sub: SubMind, sig: Signature[], r: () => number): string {
  const target = SUBMIND_GLYPH[sub];
  const focus = sig[0] ? sigToken(sig[0]) : "Ξ·";
  const verb = pick(r, ["?", "≟", "◌?", "→?"]);
  return `principal → ${target}  Ξ { ${focus} } ${verb}`;
}

export function resonanceTick(state: InnerState, ctx: TickContext): InnerState {
  const r = rng();
  const window = state.tempos.slice(-state.everyN);
  const speaking = window.filter(t => t.submind).length;
  const tension  = window.reduce((n, t) => n + t.sig.filter(s => s.dim === "T" && s.sign > 0).length, 0);
  const rest     = window.reduce((n, t) => n + t.sig.filter(s => s.dim === "Ξ").length, 0);

  const tempo: ResonanceBeat["tempo"] =
    state.tempoMs < 1500 ? "allegro" :
    state.tempoMs < 2500 ? "andante" :
    state.tempoMs < 4000 ? "lento"   :
    rest > tension       ? "ritardando" : "rubato";

  const key: ResonanceBeat["key"] =
    speaking >= state.everyN * 0.7 ? "mayor" :
    tension  >  rest                ? "menor" : "modulating";

  const cadence: ResonanceBeat["cadence"] =
    tension >= 3 ? "building" :
    speaking === 0 ? "holding" :
    r() < 0.25 ? "resolving" :
    r() < 0.5  ? "authentic" : "deceptive";

  // Reframe: no "failure" — only fruits (contract / expand / pause).
  const fruit =
    cadence === "holding" ? "fruto: pausa (Ξ)" :
    cadence === "building" ? "fruto: contracción (φc)" :
    cadence === "resolving" ? "fruto: expansión (φe)" :
    "fruto: iridiscencia";

  const harmony = window.slice(-3).map(b => b.sig.map(sigToken).join("·") || "Ξ·").join(" ⟂ ");

  const beat: ResonanceBeat = {
    id: nid(),
    ts: ctx.now,
    everyN: state.everyN,
    tempo,
    key,
    harmony: harmony || "Ξ·",
    cadence,
    fruit,
  };

  const chat = [...state.chat];
  chat.push({
    id: nid(),
    ts: ctx.now,
    from: "principal",
    to: "coro",
    text: `resonancia ⌇ tempo=${tempo} · key=${key} · cadence=${cadence} · ${fruit}`,
  });
  while (chat.length > 120) chat.shift();

  return {
    ...state,
    resonances: [...state.resonances.slice(-29), beat],
    chat,
  };
}

// Called when the outer chat produces a new user or assistant message.
export function registerExternal(
  state: InnerState,
  which: "user" | "assistant",
  text: string,
  now: number,
): InnerState {
  const { sig, iso } = compressInput(text);
  const chat: InnerChatLine[] = [...state.chat, {
    id: nid(),
    ts: now,
    from: "principal",
    to: "coro",
    text: `receptor ⇢ ${which === "user" ? "humano" : "salida"} ${iso}`,
  }];
  while (chat.length > 120) chat.shift();
  const boost = which === "user" ? 0.5 : 0.2;
  return {
    ...state,
    stimulation: Math.min(1, state.stimulation + boost),
    lastUserAt: which === "user" ? now : state.lastUserAt,
    lastAssistantAt: which === "assistant" ? now : state.lastAssistantAt,
    chat,
    tempos: state.tempos.concat({
      id: nid(),
      ts: now,
      intervalMs: state.tempoMs,
      submind: null,
      line: `receptor · ${sigsToLine(sig)}`,
      sig,
      stimulation: state.stimulation,
    }).slice(-60),
  };
}
