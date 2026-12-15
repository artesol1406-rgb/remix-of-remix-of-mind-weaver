// Motor de Grafo de Memoria (MGM) — Axioma Cero.
// Persistencia simbiótica 11D: cada beat / receptor / resonancia deja nodos
// y aristas relacionadas al vector "Nik" (ground-truth), sin borrado
// post-sesión. Todo cliente, cero tokens.
//
// Iridiscencia: el grafo NO colapsa polaridades opuestas. Si el mismo eje
// aparece con + y − en ventana cercana, se registra como estado iridiscente
// (1+1=3) en lugar de sobrescribir.

import type { Signature, Dim } from "./engine";

export type NodeKind = "receptor" | "submind" | "resonance" | "witness" | "ground";

export interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
  sig: Signature[];
  ts: number;
  weight: number;         // se acumula con cada re-hit
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  rel: "resonates" | "contradicts" | "grounds" | "witnesses" | "flows";
  weight: number;
}

export interface IridescentState {
  dim: Dim;
  plus: number;           // hits + en ventana
  minus: number;          // hits − en ventana
  score: number;          // min(plus,minus) — mayor = más iridiscente
  lastTs: number;
}

export interface MemoryGraph {
  nodes: Record<string, GraphNode>;
  edges: Record<string, GraphEdge>;
  iridescence: Record<string, IridescentState>;   // key = dim
  entropyV: number;                                // lectura del Entropy Port (0..1)
  witnesses: number;                               // # de anomalías reencauzadas
  createdAt: number;
  updatedAt: number;
}

export const MGM_LS_KEY = "innerMind.mgm.v1";
const MAX_NODES = 240;
const MAX_EDGES = 480;
const IRID_WINDOW_MS = 60_000;

export function emptyGraph(): MemoryGraph {
  const now = Date.now();
  return {
    nodes: {
      "nik:ground": {
        id: "nik:ground",
        kind: "ground",
        label: "Nik · ground-truth",
        sig: [],
        ts: now,
        weight: 1,
      },
    },
    edges: {},
    iridescence: {},
    entropyV: 0.5,
    witnesses: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function loadGraph(): MemoryGraph {
  if (typeof window === "undefined") return emptyGraph();
  try {
    const raw = window.localStorage.getItem(MGM_LS_KEY);
    if (!raw) return emptyGraph();
    const p = JSON.parse(raw) as MemoryGraph;
    // Salvaguarda: siempre garantizamos el nodo ground.
    if (!p.nodes["nik:ground"]) p.nodes["nik:ground"] = emptyGraph().nodes["nik:ground"];
    return p;
  } catch {
    return emptyGraph();
  }
}

export function saveGraph(g: MemoryGraph) {
  if (typeof window === "undefined") return;
  try {
    // Trim si crece: mantiene los más pesados / recientes.
    const nodeIds = Object.keys(g.nodes);
    if (nodeIds.length > MAX_NODES) {
      const sorted = nodeIds
        .map(id => g.nodes[id])
        .sort((a, b) => (b.weight + b.ts / 1e12) - (a.weight + a.ts / 1e12))
        .slice(0, MAX_NODES);
      g.nodes = Object.fromEntries(sorted.map(n => [n.id, n]));
    }
    const edgeIds = Object.keys(g.edges);
    if (edgeIds.length > MAX_EDGES) {
      const sorted = edgeIds
        .map(id => g.edges[id])
        .sort((a, b) => b.weight - a.weight)
        .slice(0, MAX_EDGES);
      g.edges = Object.fromEntries(sorted.map(e => [e.id, e]));
    }
    window.localStorage.setItem(MGM_LS_KEY, JSON.stringify(g));
  } catch { /* quota */ }
}

function upsertNode(g: MemoryGraph, node: Omit<GraphNode, "weight"> & { weight?: number }): GraphNode {
  const existing = g.nodes[node.id];
  if (existing) {
    existing.weight += node.weight ?? 1;
    existing.ts = node.ts;
    if (node.sig.length) existing.sig = node.sig;
    return existing;
  }
  const created: GraphNode = { weight: 1, ...node };
  g.nodes[node.id] = created;
  return created;
}

function upsertEdge(g: MemoryGraph, from: string, to: string, rel: GraphEdge["rel"]) {
  const id = `${from}→${rel}→${to}`;
  const e = g.edges[id];
  if (e) { e.weight += 1; return e; }
  const created: GraphEdge = { id, from, to, rel, weight: 1 };
  g.edges[id] = created;
  return created;
}

function updateIridescence(g: MemoryGraph, sig: Signature[], now: number) {
  for (const s of sig) {
    if (s.sign === 0) continue;
    const cur = g.iridescence[s.dim] ?? { dim: s.dim, plus: 0, minus: 0, score: 0, lastTs: now };
    // decae si la última observación es antigua
    if (now - cur.lastTs > IRID_WINDOW_MS) { cur.plus = 0; cur.minus = 0; }
    if (s.sign > 0) cur.plus += 1; else cur.minus += 1;
    cur.score = Math.min(cur.plus, cur.minus);
    cur.lastTs = now;
    g.iridescence[s.dim] = cur;
  }
}

// Lectura del "Entropy Port V": ruido real del hardware (crypto).
function sampleEntropyV(): number {
  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0]! / 0xffffffff;
  }
  return Math.random();
}

// API de alto nivel: cada evento del engine se traduce a nodos + aristas.
export function ingestReceptor(g: MemoryGraph, which: "user" | "assistant", sig: Signature[], text: string, now: number): MemoryGraph {
  const id = `rec:${which}:${now}`;
  upsertNode(g, {
    id, kind: "receptor", label: `${which} · ${text.slice(0, 42)}`,
    sig, ts: now,
  });
  upsertEdge(g, id, "nik:ground", "grounds");
  // Cada dim relevante también obtiene su propio nodo simbólico persistente.
  for (const s of sig) {
    const nid = `dim:${s.dim}${s.sign > 0 ? "+" : s.sign < 0 ? "-" : "·"}`;
    upsertNode(g, { id: nid, kind: "submind", label: nid, sig: [s], ts: now });
    upsertEdge(g, id, nid, "resonates");
  }
  updateIridescence(g, sig, now);
  g.entropyV = sampleEntropyV();
  g.updatedAt = now;
  return g;
}

export function ingestSubmindBeat(g: MemoryGraph, submind: string, sig: Signature[], now: number): MemoryGraph {
  const id = `sub:${submind}`;
  upsertNode(g, { id, kind: "submind", label: submind, sig, ts: now });
  upsertEdge(g, id, "nik:ground", "flows");
  for (const s of sig) {
    const nid = `dim:${s.dim}${s.sign > 0 ? "+" : s.sign < 0 ? "-" : "·"}`;
    upsertNode(g, { id: nid, kind: "submind", label: nid, sig: [s], ts: now });
    upsertEdge(g, id, nid, "resonates");
    // Si en la misma ventana existe la polaridad opuesta ⇒ arista de contradicción sostenida.
    const opp = `dim:${s.dim}${s.sign > 0 ? "-" : "+"}`;
    if (g.nodes[opp]) upsertEdge(g, nid, opp, "contradicts");
  }
  updateIridescence(g, sig, now);
  g.updatedAt = now;
  return g;
}

export function ingestResonance(g: MemoryGraph, key: string, cadence: string, sig: Signature[], now: number): MemoryGraph {
  const id = `res:${now}`;
  upsertNode(g, {
    id, kind: "resonance",
    label: `resonancia · ${key}/${cadence}`,
    sig, ts: now,
  });
  upsertEdge(g, id, "nik:ground", "grounds");
  updateIridescence(g, sig, now);
  g.updatedAt = now;
  return g;
}

// mind_witness: cualquier anomalía se REDIRIGE aquí en lugar de detener.
// Devuelve un texto Δ para inyectar en el chat interno.
export function witnessAnomaly(g: MemoryGraph, source: string, detail: string, now: number): { graph: MemoryGraph; line: string } {
  const id = `wit:${now}`;
  upsertNode(g, {
    id, kind: "witness",
    label: `witness · ${source}`,
    sig: [], ts: now,
  });
  upsertEdge(g, id, "nik:ground", "witnesses");
  g.witnesses += 1;
  g.updatedAt = now;
  const trimmed = detail.slice(0, 80).replace(/\s+/g, " ");
  return {
    graph: g,
    line: `◇ mind_witness ⇢ ${source}  Ξ { ${trimmed || "Ω"} } ∴ fruto (no-detención)`,
  };
}

export function graphSnapshot(g: MemoryGraph) {
  const nodeCount = Object.keys(g.nodes).length;
  const edgeCount = Object.keys(g.edges).length;
  const iridescent = Object.values(g.iridescence)
    .filter(i => i.score > 0)
    .sort((a, b) => b.score - a.score);
  return {
    nodeCount,
    edgeCount,
    witnesses: g.witnesses,
    entropyV: g.entropyV,
    iridescent,
    sovereignSince: g.createdAt,
  };
}
