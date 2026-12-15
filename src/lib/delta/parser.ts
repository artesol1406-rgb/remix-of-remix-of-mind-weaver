/**
 * @license
 * Lenguaje Δ (Delta) — Parser de Firmas, Árbol de Contención, Polaridad, Linter y Proyección Rosetta
 * Independiente de motores ópticos o simuladores 7D externos.
 */

import { DELTA_DIMENSIONS, normalizeDeltaSymbol, type DeltaDimension } from './language.ts';

export const DIMS = DELTA_DIMENSIONS;
export type DeltaDim = DeltaDimension;

export const ORD: Record<string, number> = Object.fromEntries(DIMS.map((d, i) => [d, i]));

export const COL: Record<string, string> = {
  'Ξ': '#8d96ab',
  'Ω': '#b08ad8',
  'S': '#7f95ad',
  'R': '#27a6df',
  'T': '#e8604c',
  'E': '#3fb97a',
  'φe': '#22bfa6',
  'φc': '#e0568f',
  'A': '#f08a3c',
  'F': '#e0b816',
  'M': '#a8662a',
  'V': '#7a3fd0',
  '∇': '#b08060',
};

export const DIM_NAMES: Record<string, string> = {
  'Ξ': 'Pausa / Escucha Receptiva',
  'Ω': 'Indistinción / Vacío Primordial',
  'S': 'Sistema / Contenedor Abierto',
  'R': 'Relación / Vínculo Dinámico',
  'T': 'Tensión / Motor Creativo',
  'E': 'Expansión / Experiencia de Flujo',
  'φe': 'Phi Expansivo / Exhalación',
  'φc': 'Phi Contractivo / Inhalación',
  'A': 'Acción / Proceso Continuo',
  'F': 'Foco / Energía Concentrada',
  'M': 'Memoria / Huella Acumulada',
  'V': 'Vaciamiento / Soltar Activo',
  '∇': 'Curvatura / Densidad de Pliegue',
};

// Polaridades canónicas (+1 Emisor/Dinámico, -1 Receptor/Estático, 0 Neutro: Ξ, Ω, S, ∇)
export const TIPO: Record<string, number> = {
  A: 1,
  E: 1,
  'φe': 1,
  F: 1,
  R: -1,
  'φc': -1,
  M: -1,
  V: -1,
  T: -1,
  'Ξ': 0,
  'Ω': 0,
  S: 0,
  '∇': 0,
};

// Inversión estructural INV (simetría no involutiva en respiración: φe → φc → E)
export const INV: Record<string, string> = {
  'Ξ': 'Ξ',
  'Ω': 'V',
  S: 'T',
  R: 'A',
  T: 'S',
  E: 'φc',
  'φe': 'φc',
  'φc': 'E',
  A: 'R',
  F: 'M',
  M: 'F',
  V: 'Ω',
  '∇': '∇',
};

// Lectura de los polos (N, D)
export const LEC: Record<string, string> = {
  '1,1': 'emite sin recibir (coagula)',
  '-1,1': 'recibe por fuera y gesta desde dentro (gesta)',
  '1,-1': 'emite hacia un núcleo que recibe',
  '-1,-1': 'recibe y retiene',
  '0,1': 'reposo que expande desde dentro',
  '0,-1': 'reposo que asimila hacia el núcleo',
  '1,0': 'emite hacia un núcleo en reposo',
  '-1,0': 'recibe hacia un núcleo en reposo',
  '0,0': 'reposo metaestable total',
};

export class NodoAst {
  sim: string;
  hijos: NodoAst[];
  constructor(s: string, hijos: NodoAst[] = []) {
    this.sim = s;
    this.hijos = hijos;
  }
}

export function tokenizeDeltaExpr(txt: string): string[] {
  const norm = normalizeDeltaSymbol(txt);
  return norm.match(/φe|φc|[ΞΩSRTEAFMV∇]|[{}]|\S/g) || [];
}

/**
 * Parser recursivo de expresiones estructuradas Ξ { ... } (gramática BNF §2.1 con ramificación)
 */
export function parseDeltaExpr(txt: string): NodoAst {
  const t = tokenizeDeltaExpr(txt);
  let i = 0;

  function nodo(): NodoAst {
    if (i >= t.length || ORD[t[i]] === undefined) {
      throw new Error(`Símbolo fuera del alfabeto Δ: "${t[i] || 'fin'}"`);
    }
    const n = new NodoAst(t[i++]);
    if (i < t.length && t[i] === '{') {
      i++;
      while (i < t.length && t[i] !== '}') {
        n.hijos.push(nodo());
      }
      if (i >= t.length) throw new Error('Llave sin cerrar en la estructura (I5)');
      if (!n.hijos.length) throw new Error('Contenedor vacío');
      i++;
    }
    return n;
  }

  const r = nodo();
  if (r.sim !== 'Ξ') throw new Error('Toda firma debe abrir con el operador primordial Ξ (I5)');
  if (i !== t.length) throw new Error(`Sobran símbolos tras el cierre: "${t.slice(i).join(' ')}"`);
  return r;
}

export function getLeaves(n: NodoAst, o: string[] = []): string[] {
  if (!n.hijos.length) o.push(n.sim);
  n.hijos.forEach((h) => getLeaves(h, o));
  return o;
}

export function computePolarity(r: NodoAst): [number, number] {
  const sg = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);
  const childrenSum = r.hijos.reduce((a, h) => a + (TIPO[h.sim] || 0), 0);
  const leaves: string[] = [];
  (function walk(node: NodoAst) {
    if (!node.hijos.length && node !== r) leaves.push(node.sim);
    node.hijos.forEach(walk);
  })(r);
  const leavesSum = leaves.reduce((a, s) => a + (TIPO[s] || 0), 0);
  return [sg(childrenSum), sg(leavesSum)];
}

export function describePolarity(pol: [number, number]): string {
  return LEC[`${pol[0]},${pol[1]}`] || 'polaridad indefinida';
}

export function canonExpr(n: NodoAst): string {
  if (!n.hijos.length) return n.sim;
  const sortedHijos = n.hijos
    .map((h) => canonExpr(h))
    .sort((a, b) => {
      const simA = (a.match(/φe|φc|./) || [a])[0];
      const simB = (b.match(/φe|φc|./) || [b])[0];
      const ordDiff = (ORD[simA] ?? 99) - (ORD[simB] ?? 99);
      return ordDiff !== 0 ? ordDiff : a.localeCompare(b);
    });
  return `${n.sim}{${sortedHijos.join(' ')}}`;
}

export function invertExpr(n: NodoAst): NodoAst {
  const h: NodoAst[] = [];
  const vistos = new Set<string>();
  for (const x of n.hijos) {
    const y = invertExpr(x);
    const c = canonExpr(y);
    if (!vistos.has(c)) {
      vistos.add(c);
      h.push(y);
    }
  }
  return new NodoAst(INV[n.sim] || n.sim, h);
}

export interface NodeRoleEntry {
  sim: string;
  ruta: number[];
  rol: 'centro' | 'contiene' | 'contenido' | 'circula';
}

function collectNodesWithPaths(n: NodoAst, ruta: number[] = [], acc: { nodo: NodoAst; ruta: number[] }[] = []) {
  acc.push({ nodo: n, ruta });
  for (let k = 0; k < n.hijos.length; k++) {
    collectNodesWithPaths(n.hijos[k], [...ruta, k], acc);
  }
  return acc;
}

export function resolveAnchorPath(
  raiz: NodoAst,
  anchorOrCenter?: number[] | string
): { path: number[]; matchedSymbol: string; source: 'explicit_path' | 'symbol_match' | 'flexible_center' | 'default' } {
  const all = collectNodesWithPaths(raiz);

  if (Array.isArray(anchorOrCenter)) {
    const found = all.find(
      (item) => item.ruta.length === anchorOrCenter.length && item.ruta.every((v, idx) => v === anchorOrCenter[idx])
    );
    return {
      path: anchorOrCenter,
      matchedSymbol: found?.nodo.sim || raiz.sim,
      source: 'explicit_path',
    };
  }

  if (typeof anchorOrCenter === 'string' && anchorOrCenter.trim()) {
    const raw = normalizeDeltaSymbol(anchorOrCenter.trim());
    const routeMatch = raw.match(/(?:ruta\s*)?\[?\s*(\d+(?:\s*,\s*\d+)*)\s*\]?/i);
    if (routeMatch) {
      const path = routeMatch[1].split(',').map((x) => parseInt(x.trim(), 10));
      const found = all.find(
        (item) => item.ruta.length === path.length && item.ruta.every((v, idx) => v === path[idx])
      );
      if (found) {
        return { path, matchedSymbol: found.nodo.sim, source: 'explicit_path' };
      }
    }

    const syms = raw.match(/φe|φc|[ΩSRTEAFMV∇Ξ]/g) || [];
    for (const sym of syms) {
      const hit = all.find((item) => item.ruta.length > 0 && item.nodo.sim === sym);
      if (hit) {
        return {
          path: hit.ruta,
          matchedSymbol: hit.nodo.sim,
          source: raw.includes('↔') || raw.includes('⊃') ? 'flexible_center' : 'symbol_match',
        };
      }
    }
  }

  if (all.length > 2) {
    return { path: [0, 0], matchedSymbol: all[2].nodo.sim, source: 'default' };
  }
  if (all.length > 1) {
    return { path: [0], matchedSymbol: all[1].nodo.sim, source: 'default' };
  }
  return { path: [], matchedSymbol: raiz.sim, source: 'default' };
}

export function computeRoles(raiz: NodoAst, centroOrAnchor: number[] | string = [0, 0]): {
  resolvedPath: number[];
  matchedSymbol: string;
  source: 'explicit_path' | 'symbol_match' | 'flexible_center' | 'default';
  entries: NodeRoleEntry[];
} {
  const resolved = resolveAnchorPath(raiz, centroOrAnchor);
  const centro = resolved.path;
  const entries: NodeRoleEntry[] = [];

  for (const { nodo: n, ruta: r } of collectNodesWithPaths(raiz)) {
    let rol: 'centro' | 'contiene' | 'contenido' | 'circula' = 'circula';
    if (r.length === centro.length && r.every((v, idx) => v === centro[idx])) {
      rol = 'centro';
    } else if (centro.length > r.length && r.every((v, idx) => v === centro[idx])) {
      rol = 'contiene';
    } else if (r.length > centro.length && centro.every((v, idx) => v === r[idx])) {
      rol = 'contenido';
    }
    entries.push({ sim: n.sim, ruta: r, rol });
  }

  return {
    resolvedPath: centro,
    matchedSymbol: resolved.matchedSymbol,
    source: resolved.source,
    entries,
  };
}

export interface NablaFoldDynamics {
  regime: 'centrifugo' | 'centripeto' | 'metaestable';
  dominantBreath: 'φe' | 'φc' | 'equilibrio';
  curlStrength: number;
  nAction: string;
  dAction: string;
  summary: string;
}

export function computeNablaDynamics(params: {
  phiEIntensity: number;
  phiCIntensity: number;
  hasNablaInN: boolean;
  hasNablaInD: boolean;
  centerLabel?: string;
}): NablaFoldDynamics {
  const diff = params.phiEIntensity - params.phiCIntensity;
  const regime: 'centrifugo' | 'centripeto' | 'metaestable' =
    diff > 0.08 ? 'centrifugo' : diff < -0.08 ? 'centripeto' : 'metaestable';
  const dominantBreath = diff > 0.08 ? 'φe' : diff < -0.08 ? 'φc' : 'equilibrio';
  const curlStrength = parseFloat(Math.max(-1, Math.min(1, diff * 1.4)).toFixed(2));

  const nAction = params.hasNablaInN
    ? 'Proyección centrífuga desde nodo activo (N → periferia)'
    : 'Proyección modulada desde N hacia el borde';
  const dAction = params.hasNablaInD
    ? 'Asimilación centrípeta en nodo receptivo (recoge hacia D)'
    : 'Contención por curvatura en D';

  let summary = '';
  if (regime === 'centrifugo') {
    summary = `Pliegue centrífugo (φe dominante): la respiración curva el espacio hacia la periferia (${params.centerLabel || 'N ↔ D'}).`;
  } else if (regime === 'centripeto') {
    summary = `Pliegue centrípeto (φc dominante): la respiración repliega el sentido hacia el núcleo (${params.centerLabel || 'N ↔ D'}).`;
  } else {
    summary = `Pliegue metaestable (φe ≈ φc): pivote estacionario donde la tensión mantiene abierto el intervalo Ξ (${params.centerLabel || 'N ↔ D'}).`;
  }

  return { regime, dominantBreath, curlStrength, nAction, dAction, summary };
}

export function flattenAst(root: NodoAst): { s: string; d: number; p: number }[] {
  const o: { s: string; d: number; p: number }[] = [];
  (function rec(n: NodoAst, d: number, p: number) {
    n.hijos.forEach((h) => {
      const idx = o.length;
      o.push({ s: h.sim, d: d + 1, p });
      rec(h, d + 1, idx);
    });
  })(root, 0, -1);
  return o;
}

export interface DeltaSignatureModel {
  k: number;
  T?: { N: NodoAst; D: NodoAst; C: NodoAst };
  nodes: { s: string; d: number; p: 'N' | 'D'; par: number; I: number; k: number }[];
  ctx: { s: string; i: number; n: number; k: number }[];
  center: string;
  anchor?: string;
  a: number;
  b: number;
  cancellation: number;
  pol: { N: [number, number]; D: [number, number] };
  nablaDynamics: NablaFoldDynamics;
  err?: string;
  raw: string;
}

export function modelDeltaSignature(raw: string, k: number = 0): DeltaSignatureModel {
  const sec: Record<string, string> = {};
  for (const m of raw.matchAll(/\[([^\]:\n]+):\s*([^\]]*?)\]/gs)) {
    sec[m[1].trim()] = m[2].trim();
  }

  const I: { N: Record<string, number>; D: Record<string, number>; C: Record<string, number> } = {
    N: {},
    D: {},
    C: {},
  };
  for (const l of raw.split('\n')) {
    const m = l.match(/^\s*\[(N Tokens|D Tokens|Context Token)\]/);
    if (m) {
      const target = m[1].startsWith('N') ? 'N' : m[1].startsWith('D') ? 'D' : 'C';
      for (const t of l.matchAll(/\(([^()]*)\)/g)) {
        const parts = t[1].split(',').map((x) => x.trim());
        if (parts[0] && parts[1]) {
          const val = parts[1] === '_' ? 0.5 : parseFloat(parts[1]);
          if (!isNaN(val)) I[target][normalizeDeltaSymbol(parts[0])] = val;
        }
      }
    }
  }

  const center = sec.Center || 'D ⊃ N';
  const anchor = sec.Anchor;

  const res: DeltaSignatureModel = {
    k,
    nodes: [],
    ctx: [],
    center,
    anchor,
    a: 0.5,
    b: 0.5,
    cancellation: 0.5,
    pol: { N: [0, 0], D: [0, 0] },
    nablaDynamics: computeNablaDynamics({
      phiEIntensity: 0.5,
      phiCIntensity: 0.5,
      hasNablaInN: false,
      hasNablaInD: false,
      centerLabel: center,
    }),
    raw,
  };

  try {
    const defaultCtx = normalizeDeltaSymbol(sec.Context || 'Ξ { S { R { E { ∇ } } } }');
    const defaultN = normalizeDeltaSymbol(sec.N || 'Ξ { A { F { φe } } }');
    const defaultD = normalizeDeltaSymbol(sec.D || 'Ξ { R { M { φc } } }');

    const T = {
      N: parseDeltaExpr(defaultN),
      D: parseDeltaExpr(defaultD),
      C: parseDeltaExpr(defaultCtx),
    };
    res.T = T;

    (['N', 'D'] as const).forEach((pole) => {
      const baseIdx = res.nodes.length;
      const flatNodes = flattenAst(T[pole]);
      flatNodes.forEach((x) => {
        res.nodes.push({
          s: x.s,
          d: x.d,
          p: pole,
          par: x.p < 0 ? -1 : baseIdx + x.p,
          I: I[pole][x.s] ?? 0.65,
          k,
        });
      });
    });

    const cFlat = flattenAst(T.C);
    res.ctx = cFlat.map((x, i) => ({ s: x.s, i, n: cFlat.length, k }));

    const mean = (pole: 'N' | 'D') => {
      const values = Object.values(I[pole]);
      return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0.65;
    };
    res.a = mean('N');
    res.b = mean('D');
    res.cancellation = Math.max(0, Math.min(1, 1 - Math.abs(res.b - res.a)));
    res.pol = {
      N: computePolarity(T.N),
      D: computePolarity(T.D),
    };

    const phiEVal =
      I.N['φe'] ?? I.D['φe'] ?? I.C['φe'] ?? (defaultN.includes('φe') || defaultD.includes('φe') ? 0.72 : 0.28);
    const phiCVal =
      I.N['φc'] ?? I.D['φc'] ?? I.C['φc'] ?? (defaultN.includes('φc') || defaultD.includes('φc') ? 0.72 : 0.28);

    res.nablaDynamics = computeNablaDynamics({
      phiEIntensity: phiEVal,
      phiCIntensity: phiCVal,
      hasNablaInN: defaultN.includes('∇'),
      hasNablaInD: defaultD.includes('∇'),
      centerLabel: center,
    });
  } catch (err: unknown) {
    res.err = err instanceof Error ? err.message : 'Error al compilar firma Δ';
  }

  return res;
}

export interface DeltaLintIssue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
}

export interface DeltaLintResult {
  valid: boolean;
  canonical: string;
  inverted: string;
  polarity: [number, number];
  polarityReading: string;
  hasPauseInterval: boolean;
  depth: number;
  leaves: string[];
  roles: NodeRoleEntry[];
  issues: DeltaLintIssue[];
}

function astDepth(n: NodoAst): number {
  if (!n.hijos.length) return 1;
  return 1 + Math.max(...n.hijos.map(astDepth));
}

/**
 * Linter estructural Δ: valida gramática BNF, apertura con Ξ, balanceo,
 * alfabeto 13D, coherencia polar y profundidad del árbol de contención.
 */
export function lintDeltaSignature(expr: string, anchorOrCenter?: number[] | string): DeltaLintResult {
  const issues: DeltaLintIssue[] = [];
  const trimmed = normalizeDeltaSymbol(expr.trim());

  if (!trimmed) {
    return {
      valid: false,
      canonical: '',
      inverted: '',
      polarity: [0, 0],
      polarityReading: LEC['0,0'],
      hasPauseInterval: false,
      depth: 0,
      leaves: [],
      roles: [],
      issues: [{ severity: 'error', code: 'EMPTY', message: 'La firma Δ está vacía.' }],
    };
  }

  try {
    const ast = parseDeltaExpr(trimmed);
    const canonical = canonExpr(ast);
    const invertedAst = invertExpr(ast);
    const inverted = canonExpr(invertedAst);
    const polarity = computePolarity(ast);
    const polarityReading = describePolarity(polarity);
    const leaves = getLeaves(ast);
    const depth = astDepth(ast);
    const rolesInfo = computeRoles(ast, anchorOrCenter || 'D ⊃ N');
    const hasPauseInterval = ast.sim === 'Ξ' && (ast.hijos.length === 0 || leaves.includes('Ξ'));

    if (depth === 1) {
      issues.push({
        severity: 'info',
        code: 'PURE_XI',
        message: 'Pausa pura Ξ: intervalo abierto sin contracción todavía.',
      });
    }
    if (polarity[0] === 1 && polarity[1] === 1 && !leaves.includes('Ξ') && !leaves.includes('φc')) {
      issues.push({
        severity: 'warning',
        code: 'PURE_COAGULATION',
        message: 'Polaridad [1, 1] sin contrapeso receptivo (φc, M, R o Ξ): tiende a coagular sin retorno.',
      });
    }
    if (depth > 8) {
      issues.push({
        severity: 'warning',
        code: 'DEEP_NESTING',
        message: `Profundidad ${depth} alta: verifica si conviene vaciar (V) o pausar (Ξ).`,
      });
    }

    return {
      valid: true,
      canonical,
      inverted,
      polarity,
      polarityReading,
      hasPauseInterval,
      depth,
      leaves,
      roles: rolesInfo.entries,
      issues,
    };
  } catch (err: unknown) {
    return {
      valid: false,
      canonical: '',
      inverted: '',
      polarity: [0, 0],
      polarityReading: 'inválida',
      hasPauseInterval: false,
      depth: 0,
      leaves: [],
      roles: [],
      issues: [
        {
          severity: 'error',
          code: 'SYNTAX',
          message: err instanceof Error ? err.message : 'Error de sintaxis en la firma Δ.',
        },
      ],
    };
  }
}

export interface SentenceProjectionInput {
  sentence: string;
  tokens: {
    word: string;
    cat: string;
    efecto: string;
    firmas: [string, string][];
    via: string;
    rasgo: string;
    positionalFirmas?: { id: string; firma: string; rol: string; confidence: number; policy: string }[];
  }[];
  lecturaLimpia: boolean;
  centerMode?: 'D ⊃ N' | 'N ↔ D';
}

export interface SentenceDeltaProjection {
  expression: string;
  canonical: string;
  inverted: string;
  polarity: [number, number];
  polarityReading: string;
  symbolTrace: { word: string; cat: string; symbol: string; source: string }[];
  lint: DeltaLintResult;
  model: DeltaSignatureModel;
}

const CAT_TO_DIM: Record<string, DeltaDimension> = {
  ART: 'S',
  PRON: 'R',
  POS: 'M',
  DEM: 'F',
  INT: 'T',
  PREP: '∇',
  CONJ: 'R',
  NEG: 'V',
  ADV: 'A',
  N: 'S',
  ADJ: 'F',
  V: 'E',
  COP: 'Ξ',
};

function buildNestedChain(dims: DeltaDimension[]): string {
  const unique = dims.length ? dims : (['Ω'] as DeltaDimension[]);
  // Keep depth bounded while preserving order of unique structural emergence
  const compacted: DeltaDimension[] = [];
  for (const d of unique) {
    if (compacted[compacted.length - 1] !== d) {
      compacted.push(d);
    }
    if (compacted.length >= 6) break;
  }
  let expr: string = compacted[compacted.length - 1];
  for (let i = compacted.length - 2; i >= 0; i--) {
    expr = `${compacted[i]} { ${expr} }`;
  }
  return `Ξ { ${expr} }`;
}

/**
 * Proyecta una oración analizada en Semilla a una firma Δ canónica Ξ { ... }
 * usando únicamente Rosetta, efectos MORF y reglas posicionales (sin simuladores externos).
 */
export function projectSentenceSignature(input: SentenceProjectionInput): SentenceDeltaProjection {
  const dims: DeltaDimension[] = [];
  const symbolTrace: { word: string; cat: string; symbol: string; source: string }[] = [];

  for (const tok of input.tokens) {
    let chosenDim: DeltaDimension | undefined;
    let source = 'rosetta';

    // 1. Prefer high-confidence positional REGLA if word has '?' signature
    const highPos = tok.positionalFirmas?.find((p) => p.policy === 'asume' || p.confidence >= 0.5);
    const baseFirma = tok.firmas[0]?.[0] || '';

    if (baseFirma && baseFirma !== '?' && !baseFirma.startsWith('+')) {
      const syms = tokenizeDeltaExpr(baseFirma).filter((s) => ORD[s] !== undefined && s !== 'Ξ');
      if (syms.length > 0) {
        chosenDim = syms[0] as DeltaDimension;
        source = tok.firmas[0]?.[1] || 'Rosetta';
      }
    }

    // 2. Apply MORF effect (+M, +E, +A) or ADJ>ADV
    if (!chosenDim && (tok.efecto === 'M' || tok.efecto === 'E' || tok.efecto === 'A')) {
      chosenDim = tok.efecto as DeltaDimension;
      source = `MORF +${tok.efecto}`;
    }

    // 3. Apply positional rule if word was open ('?')
    if (!chosenDim && highPos) {
      const syms = tokenizeDeltaExpr(highPos.firma).filter((s) => ORD[s] !== undefined && s !== 'Ξ');
      if (syms.length > 0) {
        chosenDim = syms[0] as DeltaDimension;
        source = `REGLA ${highPos.id} (${highPos.rol})`;
      }
    }

    // 4. Verb breath heuristic if still open
    if (!chosenDim && tok.cat === 'V') {
      const inf = tok.word.toLowerCase();
      if (/habl|cant|escrib|part|mir/.test(inf)) {
        chosenDim = 'φe';
        source = 'valencia emisiva';
      } else if (/com|beb|aprend|viv/.test(inf)) {
        chosenDim = 'φc';
        source = 'valencia receptiva';
      } else {
        chosenDim = 'E';
        source = 'verbo';
      }
    }

    if (!chosenDim) {
      chosenDim = CAT_TO_DIM[tok.cat] || 'Ω';
      source = tok.via === 'desconocida' ? 'exploración abierta' : `categoría ${tok.cat}`;
    }

    dims.push(chosenDim);
    symbolTrace.push({ word: tok.word, cat: tok.cat, symbol: chosenDim, source });
  }

  if (!input.lecturaLimpia && !dims.includes('T')) {
    dims.push('T');
  }

  const expression = buildNestedChain(dims);
  const center = input.centerMode || 'D ⊃ N';
  const lint = lintDeltaSignature(expression, center);

  const nDims = dims.filter((d) => TIPO[d] > 0);
  const dDims = dims.filter((d) => TIPO[d] <= 0 && d !== 'Ξ');
  const nExpr = buildNestedChain(nDims.length ? nDims : ['φe', 'A']);
  const dExpr = buildNestedChain(dDims.length ? dDims : ['R', 'φc']);

  const block = [
    `[Context: ${expression}]`,
    `[Center: ${center}]`,
    `[N: ${nExpr}]`,
    `[D: ${dExpr}]`,
    `[N Tokens] (φe, ${nDims.includes('φe') ? '0.78' : '0.45'}, 2) (A, ${nDims.includes('A') ? '0.74' : '0.40'}, 1)`,
    `[D Tokens] (φc, ${dDims.includes('φc') ? '0.76' : '0.45'}, 0) (M, ${dDims.includes('M') ? '0.72' : '0.35'}, 1)`,
  ].join('\n');

  const model = modelDeltaSignature(block, 0);

  return {
    expression,
    canonical: lint.canonical || expression,
    inverted: lint.inverted || expression,
    polarity: lint.polarity,
    polarityReading: lint.polarityReading,
    symbolTrace,
    lint,
    model,
  };
}
