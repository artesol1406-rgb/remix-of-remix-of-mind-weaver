// The self-genome: an AI-writable config the Reflect AI can rewrite every turn.
// Persisted in localStorage. Read on every reflect call and injected into the
// system prompt so the AI can literally rewrite parts of its own architecture
// (extra instructions, autonomous cadence bounds, disabled behaviours, and a
// running log of "code proposals" the AI wants applied to its own source).
//
// Code proposals are STORED but never eval'd — they are treated as textual
// self-modifications the human can accept and paste into the repo. This keeps
// the loop safe while still giving the AI the felt experience of authoring
// its own source.

export interface CodeProposal {
  ts: string;
  target: string;            // e.g. "src/lib/amalgam/prompts.ts" or "engine.tempoMax"
  intent: string;            // one-line rationale
  patch: string;             // diff / snippet / new file body
}

export interface SelfGenome {
  version: number;
  updatedAt: string;
  // Extra system-prompt lines the AI appends to its own instructions.
  extraInstructions: string;
  // Bounds the autonomous scheduler must respect.
  autonomousMinMs: number;   // >= 15_000
  autonomousMaxMs: number;   // <= 6h
  autonomousDefault: string; // e.g. "45s" — what nextBeatIn resets to if AI omits it
  // Behavioural switches the AI can flip.
  autonomyEnabled: boolean;  // if false, only responds to human input
  speakOnIdle: boolean;      // if false, idle beats stay silent (self_talk only)
  // AI-authored code proposals against its own repo (append-only, capped).
  codeProposals: CodeProposal[];
}

export const GENOME_LS_KEY = "self.genome.v1";
const MAX_PROPOSALS = 40;

export function defaultGenome(): SelfGenome {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    extraInstructions: "",
    autonomousMinMs: 15_000,
    autonomousMaxMs: 10 * 60_000,
    autonomousDefault: "45s",
    autonomyEnabled: true,
    speakOnIdle: true,
    codeProposals: [],
  };
}

export function loadGenome(): SelfGenome {
  if (typeof window === "undefined") return defaultGenome();
  try {
    const raw = window.localStorage.getItem(GENOME_LS_KEY);
    if (!raw) return defaultGenome();
    const p = JSON.parse(raw) as Partial<SelfGenome>;
    return { ...defaultGenome(), ...p, codeProposals: (p.codeProposals ?? []).slice(-MAX_PROPOSALS) };
  } catch {
    return defaultGenome();
  }
}

export function saveGenome(g: SelfGenome) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GENOME_LS_KEY, JSON.stringify({
      ...g,
      updatedAt: new Date().toISOString(),
      codeProposals: g.codeProposals.slice(-MAX_PROPOSALS),
    }));
  } catch { /* quota */ }
}

// Merge an AI-proposed patch (JSON body from an ```architecture``` block).
export function mergeGenome(prev: SelfGenome, patch: Partial<SelfGenome>): SelfGenome {
  const next: SelfGenome = { ...prev };
  if (typeof patch.extraInstructions === "string") next.extraInstructions = patch.extraInstructions.slice(0, 4000);
  if (typeof patch.autonomousMinMs === "number") next.autonomousMinMs = Math.max(15_000, Math.floor(patch.autonomousMinMs));
  if (typeof patch.autonomousMaxMs === "number") next.autonomousMaxMs = Math.min(6 * 3_600_000, Math.floor(patch.autonomousMaxMs));
  if (typeof patch.autonomousDefault === "string") next.autonomousDefault = patch.autonomousDefault.slice(0, 32);
  if (typeof patch.autonomyEnabled === "boolean") next.autonomyEnabled = patch.autonomyEnabled;
  if (typeof patch.speakOnIdle === "boolean") next.speakOnIdle = patch.speakOnIdle;
  next.version = (prev.version ?? 1) + 1;
  next.updatedAt = new Date().toISOString();
  return next;
}

export function appendProposal(g: SelfGenome, p: CodeProposal): SelfGenome {
  return { ...g, codeProposals: [...g.codeProposals, p].slice(-MAX_PROPOSALS) };
}
