/**
 * @license
 * Motor Físico Continuo 7D ↔ 13D (Pecera Viva 7D + Marco Gaia)
 *
 * Implementa:
 * - Integrador RK2 (Heun) sobre el espacio 7D [T, R, E, M, A, F, S] con métrica Fisher-Rao g⁻¹ = 4s(1-s)
 * - Doble pozo V_DP (λ), operador de acoplamiento Amor (α) y memoria holográfica circular (HRR)
 * - Proyección simplicial bidireccional 7D ↔ 13D y distancia geodésica fisherRao13
 * - Referencia arquetípica de 7 ejes Gaia (Matriz de Destino + efemérides lunares/solares)
 * - Coherencia Fractal Global C = (V, I, D) y Energía Libre Variacional (FEP)
 */

import { DIMS, DeltaDim, flattenAst, parseDeltaExpr } from './deltaParser';
import { parseCompleteCanonicalSignature } from './contextualTokenEngine';

export interface Axis7DMeta {
  key: 'T' | 'R' | 'E' | 'M' | 'A' | 'F' | 'S';
  name: string;
  color: string;
}

export const DIMS_7: Axis7DMeta[] = [
  { key: 'T', name: 'Tiempo / Tensión', color: '#38bdf8' },
  { key: 'R', name: 'Relación', color: '#34d399' },
  { key: 'E', name: 'Energía / Expansión', color: '#fbbf24' },
  { key: 'M', name: 'Memoria', color: '#a78bfa' },
  { key: 'A', name: 'Acción', color: '#fb7185' },
  { key: 'F', name: 'Foco', color: '#60a5fa' },
  { key: 'S', name: 'Sistema / Sí mismo', color: '#f472b6' },
];

export type BreathPhaseTri = 'φe' | 'φc' | 'φs';

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function gaussianRand(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

/**
 * Normaliza un vector al símplex 13D de Lenguaje Δ
 */
export function normalize13(v: number[]): number[] {
  let sum = 1e-8;
  for (let i = 0; i < 13; i++) {
    sum += Math.max(0, v[i] ?? 0);
  }
  const out = new Array(13);
  for (let i = 0; i < 13; i++) {
    out[i] = Math.max(0, v[i] ?? 0) / sum;
  }
  return out;
}

/**
 * Distancia geodésica exacta de Fisher-Rao sobre el símplex Δ^12
 * d_FR(p, q) = arccos( sum_i sqrt(p_i * q_i) )
 */
export function fisherRao13(p: number[], q: number[]): number {
  const pn = normalize13(p);
  const qn = normalize13(q);
  let dot = 0;
  for (let i = 0; i < 13; i++) {
    dot += Math.sqrt(pn[i] * qn[i]);
  }
  return Math.acos(clamp(dot, -1, 1));
}

/**
 * Proyección pura de un vector continuo 7D [T, R, E, M, A, F, S] al símplex 13D canonizado:
 * Orden: [Ξ, Ω, S, R, T, E, φe, φc, A, F, M, V, ∇]
 */
export function projectVector7Dto13D(
  sigmaVec: number[],
  breathState: BreathPhaseTri,
  recentErrors: number = 0,
  gradRetro: number = 0
): number[] {
  const T = clamp(sigmaVec[0] ?? 0.5, 0.01, 0.99);
  const R = clamp(sigmaVec[1] ?? 0.5, 0.01, 0.99);
  const E = clamp(sigmaVec[2] ?? 0.5, 0.01, 0.99);
  const M = clamp(sigmaVec[3] ?? 0.5, 0.01, 0.99);
  const A = clamp(sigmaVec[4] ?? 0.5, 0.01, 0.99);
  const F = clamp(sigmaVec[5] ?? 0.5, 0.01, 0.99);
  const S = clamp(sigmaVec[6] ?? 0.5, 0.01, 0.99);

  const isSleep = breathState === 'φs';
  const isExp = breathState === 'φe';
  const phiE = isExp ? 0.85 : isSleep ? 0.55 : 0.25;
  const phiC = !isExp && !isSleep ? 0.85 : isSleep ? 0.65 : 0.25;
  const pauseXi = isSleep ? 0.92 : clamp(1 - A * 0.7, 0.15, 0.85);
  const omega = clamp((1 - T) * 0.5 + S * 0.4, 0.1, 0.95);
  const vacV = clamp(recentErrors * 0.1 + (1 - M) * 0.3, 0.05, 0.9);
  const nabla = clamp(Math.abs(gradRetro) * 2.5 + (isSleep ? 0.45 : 0.15), 0.05, 0.98);

  return normalize13([pauseXi, omega, S, R, T, E, phiE, phiC, A, F, M, vacV, nabla]);
}

/**
 * Construye una firma estructural canónica Ξ{...} desde las 4 dimensiones dominantes del símplex 13D
 */
export function buildCanonicalSignature13D(vec13: number[]): string {
  const ranked = vec13
    .map((v, idx) => ({ sym: DIMS[idx], val: v }))
    .filter((x) => x.sym !== 'Ξ')
    .sort((a, b) => b.val - a.val)
    .slice(0, 4);
  if (ranked.length < 4) return 'Ξ { Ω }';
  return `Ξ { ${ranked[0].sym} { ${ranked[1].sym} { ${ranked[2].sym} { ${ranked[3].sym} } } } }`;
}

/**
 * Extrae un estado inicial continuo 7D [T, R, E, M, A, F, S] y fase respiratoria
 * desde cualquier firma Δ 2026.9.2 completa o árbol compacto.
 */
export function extractSigma7DFromSpec(rawSpec: string): {
  sigma7: number[];
  breathState: BreathPhaseTri;
  center: string;
  anchor?: string;
} {
  const parsed = parseCompleteCanonicalSignature(rawSpec);
  const intensities: Record<DeltaDim, number> = {
    'Ξ': 0.5,
    'Ω': 0.5,
    S: 0.5,
    R: 0.5,
    T: 0.5,
    E: 0.5,
    'φe': 0.45,
    'φc': 0.45,
    A: 0.5,
    F: 0.5,
    M: 0.5,
    V: 0.4,
    '∇': 0.4,
  };

  const tokenList = [...parsed.nTokens, ...parsed.dTokens, ...parsed.contextTokens];
  const seen = new Set<DeltaDim>();
  for (const tk of tokenList) {
    if (!seen.has(tk.dimension)) {
      intensities[tk.dimension] = clamp(tk.intensity, 0.05, 0.96);
      seen.add(tk.dimension);
    } else {
      intensities[tk.dimension] = clamp((intensities[tk.dimension] + tk.intensity) * 0.5, 0.05, 0.96);
    }
  }

  // Respaldar con profundidad AST si no hay tokens explícitos para ejes 7D
  const astList = [parsed.astN, parsed.astD, parsed.astContext].filter(Boolean);
  for (const ast of astList) {
    try {
      const nodes = flattenAst(ast!);
      for (const n of nodes) {
        const d = n.s as DeltaDim;
        if (!seen.has(d) && intensities[d] !== undefined) {
          intensities[d] = clamp(0.84 - n.d * 0.08, 0.25, 0.92);
        }
      }
    } catch {
      // ignore malformed branches
    }
  }

  // Fallback si la entrada era solo una expresión Ξ{...}
  if (!parsed.astN && !parsed.astD && rawSpec.includes('Ξ')) {
    try {
      const root = parseDeltaExpr(rawSpec.trim());
      for (const n of flattenAst(root)) {
        const d = n.s as DeltaDim;
        if (intensities[d] !== undefined) {
          intensities[d] = clamp(0.86 - n.d * 0.09, 0.28, 0.94);
        }
      }
    } catch {
      // keep defaults
    }
  }

  const sigma7 = [
    intensities.T,
    intensities.R,
    intensities.E,
    intensities.M,
    intensities.A,
    intensities.F,
    intensities.S,
  ];

  const hasSleep = rawSpec.includes('φs');
  const phiE = intensities['φe'];
  const phiC = intensities['φc'];
  const breathState: BreathPhaseTri = hasSleep
    ? 'φs'
    : phiE >= phiC
    ? 'φe'
    : 'φc';

  return {
    sigma7,
    breathState,
    center: parsed.center || 'N ↔ D',
    anchor: parsed.anchor,
  };
}

/**
 * Convolución circular HRR en 7D para vincular estado interno con estímulo ambiental
 */
export function circularBind7D(a: number[], b: number[]): number[] {
  const out = new Array(7).fill(0);
  for (let i = 0; i < 7; i++) {
    let sum = 0;
    for (let j = 0; j < 7; j++) {
      sum += (a[j] ?? 0) * (b[(i - j + 7) % 7] ?? 0);
    }
    out[i] = sum / 7;
  }
  return out;
}

export function cosineSim7D(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < 7; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na > 1e-8 && nb > 1e-8 ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

export interface PhysicsFieldParams {
  alpha: number; // Operador Amor (acoplamiento relacional)
  lambda: number; // Potencial Doble Pozo V_DP (tensión polar relacional)
  useFisherRao: boolean; // Métrica Fisher-Rao g⁻¹ = 4s(1-s)
  noise: number; // Agitación térmica relacional η
}

export interface CircadianState {
  ambientLight: number;
  phase: 'dawn' | 'day' | 'sunset' | 'night';
  icon: string;
  label: string;
  nightFactor: number;
  dawnFactor: number;
  duskFactor: number;
}

export function formatWorldClock(hours: number): string {
  const norm = ((hours % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.floor((norm - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getCircadianState(hours: number): CircadianState {
  const h = ((hours % 24) + 24) % 24;
  const smoothstep = (t: number) => {
    const k = clamp(t, 0, 1);
    return k * k * (3 - 2 * k);
  };
  let ambientLight = 0.08;
  let phase: CircadianState['phase'] = 'night';
  let icon = '🌙';
  let label = 'Noche';
  let dawnFactor = 0;
  let duskFactor = 0;

  if (h >= 5.5 && h < 7.5) {
    const t = (h - 5.5) / 2.0;
    ambientLight = 0.08 + (1.0 - 0.08) * smoothstep(t);
    phase = 'dawn';
    icon = '🌄';
    label = 'Amanecer';
    dawnFactor = Math.sin(t * Math.PI);
  } else if (h >= 7.5 && h < 17.5) {
    const mid = Math.sin(((h - 7.5) / 10.0) * Math.PI);
    ambientLight = 0.92 + (1.0 - 0.92) * clamp(mid, 0, 1);
    phase = 'day';
    icon = '☀️';
    label = 'Día';
  } else if (h >= 17.5 && h < 19.5) {
    const t = (h - 17.5) / 2.0;
    ambientLight = 1.0 + (0.08 - 1.0) * smoothstep(t);
    phase = 'sunset';
    icon = '🌅';
    label = 'Atardecer';
    duskFactor = Math.sin(t * Math.PI);
  }

  const nightFactor = clamp((1.0 - ambientLight) / 0.92, 0, 1);
  return { ambientLight, phase, icon, label, nightFactor, dawnFactor, duskFactor };
}

export interface UniverseFlowState {
  lunarPhaseLabel: string;
  lunarPhaseRatio: number;
  cosmicWave: number;       // 0..1 marea armónica del universo
  universeCoherence: number; // 0..1 síntesis de coherencia Gaia, ciclo solar y orden R
  metaTension: number;      // |R - h|
  ambientLight: number;     // 0.08..1.0 luz circadiana solar
  circadianLabel: string;
  flowPhaseLabel: 'Exhalación Cósmica' | 'Inhalación Cósmica' | 'Tránsito Metaestable';
}

export interface RelationalNodeFieldResult {
  localMean: number[];
  neighbors: number;
  alphaRel: number;
  lambdaRel: number;
  noiseRel: number;
  neighborAffinity: number;
  neighborDivergence: number;
  polarityBridge: number;
}

/**
 * Calcula el estado continuo del flujo del universo combinando efemérides Gaia,
 * ciclo solar circadiano 24h, orden de Kuramoto R del campo holográfico y marea armónica.
 */
export function computeUniverseFlowState(params: {
  timeSec: number;
  holoOrderR: number;
  metaTension: number;
  gaiaReading?: GaiaFieldReading;
  ambientLight?: number;
  worldTimeHours?: number;
}): UniverseFlowState {
  const gaia = params.gaiaReading ?? computeGaiaFieldReading();
  const circ = getCircadianState(params.worldTimeHours ?? 10.5);
  const ambientLight = params.ambientLight ?? circ.ambientLight;
  const solarAngle = ((params.worldTimeHours ?? 10.5) / 24) * 2 * Math.PI;
  const phaseAngle = 2 * Math.PI * gaia.lunarPhaseRatio + params.timeSec * 0.14 + solarAngle * 0.25;
  const waveSin = Math.sin(phaseAngle);
  const cosmicWave = clamp(0.5 + 0.38 * waveSin + 0.12 * (ambientLight * 2 - 1), 0.02, 0.98);
  const universeCoherence = clamp(
    0.40 * gaia.coherenceGaia + 0.50 * params.holoOrderR + 0.10 * ambientLight,
    0.05,
    0.99
  );
  const flowPhaseLabel =
    waveSin > 0.25 ? 'Exhalación Cósmica' : waveSin < -0.25 ? 'Inhalación Cósmica' : 'Tránsito Metaestable';

  return {
    lunarPhaseLabel: gaia.lunarPhaseLabel,
    lunarPhaseRatio: gaia.lunarPhaseRatio,
    cosmicWave,
    universeCoherence,
    metaTension: params.metaTension,
    ambientLight,
    circadianLabel: circ.label,
    flowPhaseLabel,
  };
}

/**
 * Deriva α (Amor), λ (Doble Pozo) y η (Ruido) como magnitudes puramente relacionales
 * entre un nodo y sus pares vecinos, moduladas por el flujo del universo.
 */
export function computeRelationalNodeParams(params: {
  node: {
    id: number;
    x: number;
    y: number;
    sigma: number[];
    polarityRole: 'active' | 'receptive';
  };
  allNodes: {
    id: number;
    x: number;
    y: number;
    sigma: number[];
    polarityRole: 'active' | 'receptive';
  }[];
  horizonRadius?: number;
  threatScore: number;
  universeFlow: UniverseFlowState;
}): RelationalNodeFieldResult {
  const R = params.horizonRadius ?? 165;
  const self = params.node;
  const weightedSum = new Array(7).fill(0);
  let totalWeight = 0;
  let affinityWeighted = 0;
  let divergenceWeighted = 0;
  let oppPolarityWeight = 0;
  let neighbors = 0;

  for (const other of params.allNodes) {
    if (other.id === self.id) continue;
    const dist = Math.hypot(other.x - self.x, other.y - self.y);
    if (dist >= R) continue;

    const spatialW = 1 - dist / R;
    const sim = clamp(cosineSim7D(self.sigma, other.sigma), 0, 1);
    const linkWeight = spatialW * (0.35 + 0.65 * sim);

    let l1Diff = 0;
    for (let d = 0; d < 7; d++) {
      weightedSum[d] += other.sigma[d] * linkWeight;
      l1Diff += Math.abs(self.sigma[d] - other.sigma[d]);
    }

    totalWeight += linkWeight;
    affinityWeighted += sim * spatialW;
    divergenceWeighted += (l1Diff / 7) * spatialW;
    if (other.polarityRole !== self.polarityRole) {
      oppPolarityWeight += spatialW;
    }
    neighbors++;
  }

  const localMean =
    totalWeight > 1e-6
      ? weightedSum.map((v) => v / totalWeight)
      : [...self.sigma];

  const avgSpatial = neighbors > 0 ? Math.max(1e-4, totalWeight / 0.7) : 1;
  const neighborAffinity = neighbors > 0 ? clamp(affinityWeighted / Math.max(0.25, avgSpatial * 0.72), 0, 1) : 0.32;
  const neighborDivergence = neighbors > 0 ? clamp(divergenceWeighted / Math.max(0.25, avgSpatial * 0.72), 0, 1) : 0.25;
  const polarityBridge = neighbors > 0 ? clamp(oppPolarityWeight / Math.max(0.25, avgSpatial * 0.72), 0, 1) : 0.2;

  const { cosmicWave, universeCoherence, metaTension } = params.universeFlow;

  // Amor (α): emerge de la afinidad relacional y el puente polar N↔D, modulado por la coherencia cósmica y exhalación
  const alphaRel = clamp(
    (0.14 + 0.68 * neighborAffinity + 0.34 * polarityBridge) *
      (0.65 + 0.65 * universeCoherence) *
      (0.82 + 0.36 * cosmicWave),
    0.08,
    1.45
  );

  // Doble Pozo (λ): emerge de la diferenciación/contraste entre nodos y meta-tensión, modulado por la contracción cósmica
  const lambdaRel = clamp(
    (0.18 + 0.85 * neighborDivergence + 0.28 * metaTension) *
      (0.72 + 0.56 * (1 - cosmicWave)),
    0.10,
    1.45
  );

  // Ruido (η): emerge de fricción relacional (baja afinidad en encuentros cercanos) + turbulencia residual del universo
  const relationalFriction = neighbors > 0 ? (1 - neighborAffinity) * clamp(neighbors / 5, 0.2, 1.0) : 0.18;
  const noiseRel = clamp(
    (0.015 + 0.16 * relationalFriction + 0.11 * (1 - universeCoherence) + 0.12 * params.threatScore) *
      (0.78 + 0.44 * (1 - cosmicWave * 0.5)),
    0.008,
    0.34
  );

  return {
    localMean,
    neighbors,
    alphaRel,
    lambdaRel,
    noiseRel,
    neighborAffinity,
    neighborDivergence,
    polarityBridge,
  };
}

export function evalAmalgamDerivative(
  sigmaVec: number[],
  memoryHRR: number[],
  localMean: number[],
  threatLevel: number,
  foodPull: number,
  envStimulus: number[],
  params: PhysicsFieldParams
): number[] {
  const dSigma = new Array(7);
  for (let d = 0; d < 7; d++) {
    const s = clamp(sigmaVec[d], 0.01, 0.99);
    const xw = 2 * s - 1;
    const doubleWellForce = -4.0 * params.lambda * xw * (xw * xw - 1);
    const loveForce = params.alpha * ((localMean[d] ?? s) - s);
    const bioForce = 0.28 * ((envStimulus[d] ?? s) - s) + 0.12 * (memoryHRR[d] ?? 0);
    const gInv = params.useFisherRao ? Math.max(0.06, 4 * s * (1 - s)) : 1.0;
    dSigma[d] = gInv * (doubleWellForce + loveForce + bioForce);
  }
  dSigma[4] += threatLevel * 0.45;
  dSigma[5] += (foodPull - threatLevel * 0.5) * 0.35;
  return dSigma;
}

/**
 * Integrador Heun RK2 en 7D con métrica de Fisher-Rao
 */
export function stepFisherRao7DRK2(
  sigmaVec: number[],
  memoryHRR: number[],
  localMean: number[],
  threatLevel: number,
  foodPull: number,
  envStimulus: number[],
  params: PhysicsFieldParams,
  dt: number,
  deterministic: boolean = false
): number[] {
  const k1 = evalAmalgamDerivative(sigmaVec, memoryHRR, localMean, threatLevel, foodPull, envStimulus, params);
  const midSigma = sigmaVec.map((s, d) => clamp(s + k1[d] * dt * 0.5, 0.01, 0.99));
  const k2 = evalAmalgamDerivative(midSigma, memoryHRR, localMean, threatLevel, foodPull, envStimulus, params);

  return sigmaVec.map((s, d) => {
    const thermal = deterministic ? 0 : params.noise * gaussianRand() * Math.sqrt(dt) * 0.34;
    return clamp(s + 0.5 * (k1[d] + k2[d]) * dt + thermal, 0.015, 0.985);
  });
}

/* =========================================================================
 * MARCO GAIA (Referencia 7D de Matriz de Destino + Efemérides + Opuestos 23-n)
 * ========================================================================= */

export const GAIA_ARCANOS: Record<number, { name: string; essence: string }> = {
  1: { name: 'El Loco', essence: 'Potencial infinito, salto al vacío' },
  2: { name: 'El Mago', essence: 'Voluntad, canalización activa' },
  3: { name: 'La Sacerdotisa', essence: 'Intuición receptiva, silencio' },
  4: { name: 'La Emperatriz', essence: 'Creación fértil, nutrición' },
  5: { name: 'El Emperador', essence: 'Estructura, orden, límite' },
  6: { name: 'El Hierofante', essence: 'Tradición, enseñanza, marco' },
  7: { name: 'Los Enamorados', essence: 'Elección, dualidad, vínculo' },
  8: { name: 'El Carro', essence: 'Dirección, impulso conducido' },
  9: { name: 'La Justicia / Ermitaño', essence: 'Equilibrio causal / luz interior' },
  10: { name: 'La Rueda', essence: 'Ciclo, retorno dinámico' },
  11: { name: 'La Fuerza', essence: 'Dominio interno, templanza viva' },
  12: { name: 'El Colgado', essence: 'Suspensión e inversión de ancla' },
  13: { name: 'La Muerte', essence: 'Vaciamiento V, transmutación' },
  14: { name: 'La Templanza', essence: 'Síntesis e integración amalgámica' },
  15: { name: 'El Diablo', essence: 'Tensión T concentrada, deseo' },
  16: { name: 'La Torre', essence: 'Ruptura de pliegue rígido' },
  17: { name: 'La Estrella', essence: 'Guía distante, apertura φe' },
  18: { name: 'La Luna', essence: 'Reflejo inconsciente, inhalación φc' },
  19: { name: 'El Sol', essence: 'Claridad irradiante, vitalidad' },
  20: { name: 'El Juicio', essence: 'Evaluación, despertar de memoria' },
  21: { name: 'El Mundo', essence: 'Totalidad integrada en cierre' },
  22: { name: 'El Loco (Ω)', essence: 'Indistinción primordial Ω' },
};

export const GAIA_LINEAS_MATRIZ: Record<Axis7DMeta['key'], number[]> = {
  T: [22, 10, 6, 17, 11, 21, 10],
  R: [5, 21, 16, 9, 11, 21, 10],
  E: [9, 4, 22, 8, 22, 6, 20],
  M: [10, 6, 17, 9, 11, 21, 10],
  A: [21, 16, 9, 8, 22, 6, 20],
  F: [4, 22, 8, 22, 6, 20, 10],
  S: [9, 8, 22, 6, 20, 10, 10],
};

export interface GaiaFieldReading {
  lunarPhaseLabel: string;
  lunarPhaseRatio: number;
  sigmaNeutro: number[];
  sigmaActual: number[];
  destinoLogico: number[];
  coherenceGaia: number;
  distanciaDestino: number;
  polarPairs: { arcano: number; nombre: string; opuesto: number; opuestoNombre: string }[];
  suggestedMode: string;
  deltaFormula: string;
}

export function computeGaiaFieldReading(date: Date = new Date()): GaiaFieldReading {
  const year = date.getMonth() + 1 <= 2 ? date.getFullYear() - 1 : date.getFullYear();
  const month = date.getMonth() + 1 <= 2 ? date.getMonth() + 13 : date.getMonth() + 1;
  const day = date.getDate();
  const A = Math.floor(year / 100);
  const B = 2 - A + Math.floor(A / 4);
  const jd = Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + B - 1524.5;
  const synodic = 29.53058867;
  const phaseFloat = (((jd - 2451550.259) % synodic) + synodic) % synodic / synodic;

  let lunarPhaseLabel = 'Luna Nueva';
  let lunarMod = 0.2;
  let arcanoMod = 0.12;
  if (phaseFloat >= 0.0625 && phaseFloat < 0.3125) {
    lunarPhaseLabel = 'Luna Creciente';
    lunarMod = 0.4;
    arcanoMod = 0.05;
  } else if (phaseFloat >= 0.3125 && phaseFloat < 0.5625) {
    lunarPhaseLabel = 'Luna Llena';
    lunarMod = -0.1;
    arcanoMod = -0.05;
  } else if (phaseFloat >= 0.5625 && phaseFloat < 0.9) {
    lunarPhaseLabel = 'Luna Menguante';
    lunarMod = -0.3;
    arcanoMod = 0.12;
  }

  const sigmaNeutro = [0.65, 0.70, 0.55, 0.68, 0.75, 0.35, 0.55];
  const sigmaActual = sigmaNeutro.map((v) =>
    clamp(v + lunarMod * 0.3 + arcanoMod * 0.2, 0.05, 0.95)
  );

  const mean = sigmaActual.reduce((acc, v) => acc + v, 0) / 7;
  const variance = sigmaActual.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / 7;
  const coherenceGaia = clamp(1 - variance, 0, 1);

  const primeraColumna = [22, 10, 6, 17, 11, 21, 10];
  const arquetipo = primeraColumna.map((v) => clamp((v / 22) * 1.2 + 0.1, 0.05, 0.95));
  const pesoDestino = 0.3 + 0.5 * (1 - coherenceGaia);
  const destinoLogico = sigmaNeutro.map((n, idx) =>
    clamp((1 - pesoDestino) * n + pesoDestino * arquetipo[idx], 0.05, 0.95)
  );

  const distSq = sigmaActual.reduce((acc, s, idx) => acc + Math.pow(s - destinoLogico[idx], 2), 0);
  const distanciaDestino = Math.sqrt(distSq);

  const diffE = sigmaActual[2] - sigmaNeutro[2];
  const diffF = sigmaActual[5] - sigmaNeutro[5];
  const suggestedMode =
    diffE > 0.1 ? 'Expansión (φe)' : diffF > 0.1 ? 'Contracción (φc)' : 'Equilibrio Metaestable (φs)';

  const vec13 = projectVector7Dto13D(sigmaActual, diffE > 0.1 ? 'φe' : diffF > 0.1 ? 'φc' : 'φs');
  const deltaFormula = buildCanonicalSignature13D(vec13);

  const polarPairs = [9, 13, 17].map((arc) => {
    const opp = 23 - arc;
    return {
      arcano: arc,
      nombre: GAIA_ARCANOS[arc]?.name || `Arcano ${arc}`,
      opuesto: opp,
      opuestoNombre: GAIA_ARCANOS[opp]?.name || `Arcano ${opp}`,
    };
  });

  return {
    lunarPhaseLabel,
    lunarPhaseRatio: phaseFloat,
    sigmaNeutro,
    sigmaActual,
    destinoLogico,
    coherenceGaia,
    distanciaDestino,
    polarPairs,
    suggestedMode,
    deltaFormula,
  };
}

export interface GlobalObservablesSnapshot {
  vdp: number;
  gramMean: number;
  variance: number;
  fep: number;
  V: number; // Vitalidad
  I: number; // Integración
  D: number; // Diversidad
  epsMean: number;
}

export function computeGlobalObservablesFromAgents(
  agents: { sigma: number[]; energy: number; purity: number; epsRed: number; species: string; quadrant: string }[],
  params: { alpha: number; lambda: number }
): GlobalObservablesSnapshot {
  const N = agents.length;
  if (N === 0) {
    return { vdp: 0, gramMean: 0, variance: 0, fep: 0, V: 0, I: 0, D: 0, epsMean: 0 };
  }

  const means = new Array(7).fill(0);
  let energySum = 0;
  let puritySum = 0;
  let epsSum = 0;

  for (const o of agents) {
    energySum += o.energy;
    puritySum += o.purity;
    epsSum += o.epsRed;
    for (let d = 0; d < 7; d++) means[d] += o.sigma[d];
  }
  for (let d = 0; d < 7; d++) means[d] /= N;

  let vdpSum = 0;
  let varSum = 0;
  for (const o of agents) {
    for (let d = 0; d < 7; d++) {
      const xw = 2 * o.sigma[d] - 1;
      vdpSum += params.lambda * Math.pow(xw * xw - 1, 2);
      varSum += Math.pow(o.sigma[d] - means[d], 2);
    }
  }
  const vdp = vdpSum / (N * 7);
  const variance = varSum / (N * 7);

  let gramSum = 0;
  let pairs = 0;
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      gramSum += Math.max(0, cosineSim7D(agents[i].sigma, agents[j].sigma));
      pairs++;
    }
  }
  const gramMean = pairs > 0 ? gramSum / pairs : 1;
  const fep = vdp + 0.5 * params.alpha * variance * 7;

  const V = clamp(energySum / N, 0, 1);
  const I = clamp(gramMean * 0.65 + (puritySum / N) * 0.35, 0, 1);
  const speciesPresent = new Set(agents.map((o) => o.species)).size / 4;
  const quadsPresent = new Set(agents.map((o) => o.quadrant)).size / 4;
  const D = clamp(Math.sqrt(variance) * 1.4 + speciesPresent * 0.35 + quadsPresent * 0.25, 0, 1);

  return {
    vdp,
    gramMean,
    variance,
    fep,
    V,
    I,
    D,
    epsMean: epsSum / N,
  };
}

/* =========================================================================
 * BIOLOGÍA PERCEPTUAL, POLARIDAD B ↔ B*, ONTOGENIA Y FLORA VIVA Δ
 * ========================================================================= */

export type BioSpeciesKey = 'betta' | 'jelly' | 'tetra' | 'snail';
export type GenderKey = 'M' | 'F';
export type LifeStageId = 'Juvenil' | 'Adulto' | 'Senescente';

export interface GenderPolarProfile {
  code: '♂' | '♀';
  polarityRole: 'active' | 'receptive';
  badge: string;
  label: string;
  speedMult: number;
  fovMult: number;
  visionMult: number;
  chemMult: number;
  resonanceMult: number;
  energyBurnMult: number;
  memoryCapacity: number;
  skills: string;
  limits: string;
}

export const GENDERS_POLAR: Record<GenderKey, GenderPolarProfile> = {
  M: {
    code: '♂',
    polarityRole: 'active',
    badge: '♂⚡ Polo Activo (B)',
    label: 'Masculino Coagulativo',
    speedMult: 1.2,
    fovMult: 0.82,
    visionMult: 1.15,
    chemMult: 0.85,
    resonanceMult: 0.9,
    energyBurnMult: 1.16,
    memoryCapacity: 5,
    skills: 'Impulso +20%, alcance frontal +15%, foco de caza agudo.',
    limits: 'Cono visual -18% (punto ciego amplio), consumo +16%.',
  },
  F: {
    code: '♀',
    polarityRole: 'receptive',
    badge: '♀🌊 Polo Receptivo (B*)',
    label: 'Femenino Gestacional',
    speedMult: 0.88,
    fovMult: 1.24,
    visionMult: 0.95,
    chemMult: 1.2,
    resonanceMult: 1.22,
    energyBurnMult: 0.84,
    memoryCapacity: 7,
    skills: 'Campo visual +24%, resonancia Δ +22%, memoria 13D ampliada.',
    limits: 'Velocidad punta -12%, menor empuje en persecución directa.',
  },
};

export const POLAR_BASES_DELTA = [
  { id: 'P1', activeB: 'E · A · φ_e', receptiveBStar: 'R · M · φ_c', relation: 'Impulso ↔ Acogida' },
  { id: 'P2', activeB: 'T · F · φ_e', receptiveBStar: 'S · M · φ_c', relation: 'Proyección ↔ Memoria' },
  { id: 'P3', activeB: 'A · S · φ_e', receptiveBStar: 'R · E · φ_c', relation: 'Forma ↔ Fluidez' },
];

export interface SpeciesBioConfig {
  label: string;
  trophic: number;
  trophicTag: string;
  initialCount: number;
  minCount: number;
  speed: number;
  size: number;
  maxLifespan: number;
  reproEnergy: number;
  colors: string[];
  preys: BioSpeciesKey[];
  predators: BioSpeciesKey[];
  baseVision: number;
  baseFovDeg: number;
  baseChem: number;
  baseResonance: number;
  universeLens: string;
  photoProfile: {
    label: string;
    baseSens: number;
    darkFloor: number;
    darkResBonus: number;
  };
}

export const SPECIES_BIO_CONFIG: Record<BioSpeciesKey, SpeciesBioConfig> = {
  betta: {
    label: 'Betta Ápice',
    trophic: 3,
    trophicTag: 'T3 Ápice',
    initialCount: 2,
    minCount: 1,
    speed: 90,
    size: 14,
    maxLifespan: 240,
    reproEnergy: 0.8,
    colors: ['#4fc3f7', '#e8604c', '#b08ad8'],
    preys: ['jelly', 'tetra'],
    predators: [],
    baseVision: 205,
    baseFovDeg: 118,
    baseChem: 0.48,
    baseResonance: 0.44,
    universeLens: 'Visión frontal teleobjetivo de precisión; punto ciego trasero amplio.',
    photoProfile: { label: 'Ojo teleobjetivo diurno', baseSens: 1.0, darkFloor: 0.55, darkResBonus: 0.0 },
  },
  jelly: {
    label: 'Medusa Biolum.',
    trophic: 2,
    trophicTag: 'T2 Carnívoro',
    initialCount: 3,
    minCount: 2,
    speed: 44,
    size: 12.5,
    maxLifespan: 210,
    reproEnergy: 0.78,
    colors: ['#b08ad8', '#22bfa6', '#e0568f'],
    preys: ['tetra', 'snail'],
    predators: ['betta'],
    baseVision: 150,
    baseFovDeg: 360,
    baseChem: 0.85,
    baseResonance: 0.66,
    universeLens: 'Percepción omnidireccional 360° por ondas T y bioluminiscencia.',
    photoProfile: { label: 'Fotorreceptor + biolum.', baseSens: 0.88, darkFloor: 0.85, darkResBonus: 0.22 },
  },
  tetra: {
    label: 'Tetra Neón',
    trophic: 1,
    trophicTag: 'T1 Herbívoro',
    initialCount: 10,
    minCount: 5,
    speed: 100,
    size: 8,
    maxLifespan: 170,
    reproEnergy: 0.76,
    colors: ['#27a6df', '#3fb97a', '#4fc3f7'],
    preys: [],
    predators: ['betta', 'jelly'],
    baseVision: 170,
    baseFovDeg: 270,
    baseChem: 0.66,
    baseResonance: 0.54,
    universeLens: 'Visión periférica panorámica de cardumen; detecta amenazas laterales.',
    photoProfile: { label: 'Retina mixta cardumen', baseSens: 0.92, darkFloor: 0.75, darkResBonus: 0.04 },
  },
  snail: {
    label: 'Caracol Nerita',
    trophic: 0,
    trophicTag: 'T0 Detritívoro',
    initialCount: 2,
    minCount: 2,
    speed: 24,
    size: 8.5,
    maxLifespan: 280,
    reproEnergy: 0.76,
    colors: ['#ffb300', '#e0b816', '#a8662a'],
    preys: [],
    predators: ['jelly'],
    baseVision: 105,
    baseFovDeg: 225,
    baseChem: 0.96,
    baseResonance: 0.58,
    universeLens: 'Quimiorrecepción bentónica extrema; mide gradientes del sustrato.',
    photoProfile: { label: 'Ocelos bentónicos', baseSens: 0.35, darkFloor: 1.0, darkResBonus: 0.05 },
  },
};

export interface PlantSpeciesDelta {
  id: 'P1' | 'P2';
  name: string;
  color: string;
  tipColor: string;
  polarity: string;
  isMale: boolean;
  basePhotoRate: number;
  baseFilterRate: number;
  baseSpreadDist: number;
  desc: string;
}

export const PLANT_SPECIES_DELTA: PlantSpeciesDelta[] = [
  {
    id: 'P1',
    name: 'Vallisneria Spiralis',
    color: '#22bfa6',
    tipColor: '#67e8c9',
    polarity: '♂ Coagulativa (Emisora O₂)',
    isMale: true,
    basePhotoRate: 0.88,
    baseFilterRate: 0.36,
    baseSpreadDist: 76,
    desc: 'Emite oxígeno hacia la columna de agua y crece buscando la luz circadiana.',
  },
  {
    id: 'P2',
    name: 'Anubias & Musgo Δ',
    color: '#10b981',
    tipColor: '#34d399',
    polarity: '♀ Gestacional (Biofiltradora)',
    isMale: false,
    basePhotoRate: 0.48,
    baseFilterRate: 0.92,
    baseSpreadDist: 62,
    desc: 'Absorbe detritos y tensión T del sustrato; refugia juveniles y estabiliza memoria.',
  },
];

export interface LifeStageInfo {
  id: LifeStageId;
  icon: string;
  scale: number;
  visionMult: number;
  chemMult: number;
  resonanceMult: number;
  speedMult: number;
  canReproduce: boolean;
  learnRateBonus: number;
  desc: string;
}

export function getLifeStageInfo(ageSec: number, maxLifespanSec: number): LifeStageInfo {
  const ratio = clamp(ageSec / Math.max(1, maxLifespanSec), 0, 1);
  if (ratio < 0.22) {
    return {
      id: 'Juvenil',
      icon: '🌱',
      scale: 0.54 + (ratio / 0.22) * 0.46,
      visionMult: 0.68,
      chemMult: 0.76,
      resonanceMult: 0.72,
      speedMult: 1.12,
      canReproduce: false,
      learnRateBonus: 1.35,
      desc: 'Percepción reducida (68%), aprendizaje rápido, sin madurez reproductiva.',
    };
  } else if (ratio < 0.76) {
    return {
      id: 'Adulto',
      icon: '⚡',
      scale: 1.0,
      visionMult: 1.0,
      chemMult: 1.0,
      resonanceMult: 1.0,
      speedMult: 1.0,
      canReproduce: true,
      learnRateBonus: 1.0,
      desc: 'Plenitud sensorial (100%), Coniunctio polar y consolidación 3/3.',
    };
  }
  return {
    id: 'Senescente',
    icon: '🔮',
    scale: 0.96,
    visionMult: 0.72,
    chemMult: 0.86,
    resonanceMult: 1.38,
    speedMult: 0.76,
    canReproduce: false,
    learnRateBonus: 0.8,
    desc: 'Visión atenuada (72%), Resonancia Δ +38%: transmite reglas 3/3 a Juveniles.',
  };
}

export interface EpigeneticGenes {
  vision: number;
  fov: number;
  chem: number;
  resonance: number;
}

export interface EffectivePerception {
  stage: LifeStageInfo;
  effectiveVisionRange: number;
  baseVisionRange: number;
  lightSensitivity: number;
  perceivedLight: number;
  photoLabel: string;
  photoStateLabel: string;
  fovDeg: number;
  fovRad: number;
  chemRange: number;
  deltaResonance: number;
}

export function computeEffectivePerception(params: {
  species: BioSpeciesKey;
  genderKey: GenderKey;
  ageSec: number;
  maxLifespanSec: number;
  sigma: number[];
  energy: number;
  breathState: BreathPhaseTri;
  genes: EpigeneticGenes;
  ambientLight: number;
}): EffectivePerception {
  const stage = getLifeStageInfo(params.ageSec, params.maxLifespanSec);
  const cfg = SPECIES_BIO_CONFIG[params.species];
  const g = GENDERS_POLAR[params.genderKey];
  const profile = cfg.photoProfile;

  const agePhotoMult = stage.id === 'Juvenil' ? 1.12 : stage.id === 'Senescente' ? 0.68 : 1.0;
  const lightSensitivity = clamp(profile.baseSens * agePhotoMult, 0.2, 1.25);
  const perceivedLight = clamp(params.ambientLight * lightSensitivity, 0.02, 1.0);
  const focusMod = 0.85 + 0.3 * (params.sigma[5] ?? 0.5);
  const energyMod = 0.92 + 0.08 * params.energy;
  const isSleeping = params.breathState === 'φs';

  const baseVisionRange = cfg.baseVision * g.visionMult * stage.visionMult * params.genes.vision;
  const photoMod =
    params.species === 'betta'
      ? 0.55 + 0.45 * clamp(params.ambientLight * lightSensitivity, 0, 1)
      : profile.darkFloor + (1.0 - profile.darkFloor) * clamp(params.ambientLight * lightSensitivity, 0, 1);

  const sleepAtten = isSleeping ? 0.35 : 1.0;
  const effectiveVisionRange = baseVisionRange * photoMod * focusMod * energyMod * sleepAtten;

  const fovDeg = clamp(cfg.baseFovDeg * g.fovMult * params.genes.fov, 72, 360);
  const chemRange = 175 * cfg.baseChem * g.chemMult * stage.chemMult * params.genes.chem;
  const darkFactor = clamp((1.0 - params.ambientLight) / 0.92, 0, 1);
  const deltaResonance = clamp(
    cfg.baseResonance * g.resonanceMult * stage.resonanceMult * params.genes.resonance + darkFactor * profile.darkResBonus,
    0.22,
    0.98
  );

  return {
    stage,
    effectiveVisionRange,
    baseVisionRange,
    lightSensitivity,
    perceivedLight,
    photoLabel: profile.label,
    photoStateLabel: isSleeping ? 'φs Atenuado ×0.35' : `${params.breathState} · F=${(params.sigma[5] ?? 0.5).toFixed(2)}`,
    fovDeg,
    fovRad: (fovDeg * Math.PI) / 180,
    chemRange,
    deltaResonance,
  };
}

export function canSeeTarget(
  org: { x: number; y: number; heading: number },
  perc: EffectivePerception,
  tx: number,
  ty: number
): boolean {
  const dx = tx - org.x;
  const dy = ty - org.y;
  const dist = Math.hypot(dx, dy);
  if (dist > perc.effectiveVisionRange) return false;
  if (perc.fovDeg >= 355) return true;
  const targetAngle = Math.atan2(dy, dx);
  let diff = targetAngle - org.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= perc.fovRad * 0.5;
}

export const ENDOGENOUS_LEXICON: Record<'e1' | 'e2' | 'e3' | 'e4' | 'sleep', string[]> = {
  e1: [
    'Firma Ξ{R{φ_e{E}}}: navego con apertura activa buscando resonancia y alimento.',
    'La exhalación φ_e expande mi horizonte sensorial y cinemático.',
    'Exploro nuevos gradientes sin perder coherencia 7D.',
  ],
  e2: [
    'Firma Ξ{R{φ_c{M}}}: sincronizo mi fase con vecinos afines; el Operador Amor estabiliza el grupo.',
    'La integración I crece: compartimos rumbo y memoria holográfica.',
    'En acoplamiento íntimo, la estructura colectiva sostiene cada individuo.',
  ],
  e3: [
    'Firma Ξ{T{φ_c{A}}}: detecto perturbación o depredador; priorizo compresión alerta y evasión.',
    'El cero dinámico π reequilibra mis polos ante la amenaza.',
    'Contengo energía para maniobrar fuera del cono de captura.',
  ],
  e4: [
    'Firma Ξ{S{φ_c{M}}}: inhalo hacia φ_c; decanto ruido en mi memoria 13D y HRR K(t).',
    'Opero vaciamiento V̂: desaprendo sesgos rígidos para sostener novedad.',
    'En reposición pasiva consolido mis reglas lógicas antes del siguiente ciclo.',
  ],
  sleep: [
    'Fase φs activa: patrón 3/3 reconocido; simulo horizonte H=4 antes de colapsar.',
    'Suspensión del colapso por resonancia 13D: proyectando geodésica 7D↔13D.',
  ],
};

