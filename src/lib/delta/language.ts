/**
 * @license
 * Lenguaje Δ (Delta) — Alfabeto 13D, Polaridades, Token3/Token4 y Métricas del Campo
 */

export const DELTA_DIMENSIONS = [
  'Ξ',  // Pausa: [0.0] Silencio medible, intervalo <-> [1.0] Escucha activa, reconfiguración
  'Ω',  // Indistinción: [0.0] Origen latente <-> [1.0] Potencial puro, indistinción activa
  'S',  // Sistema: [0.0] Estructura fija, contenedor <-> [1.0] Campo de posibilidades, contexto abierto
  'R',  // Relación: [0.0] Vínculo estático, fórmula <-> [1.0] Intercambio vivo, conexión viva
  'T',  // Tensión: [0.0] Diferencia medible <-> [1.0] Motor de cambio, desequilibrio creador
  'E',  // Expansión: [0.0] Operador de crecimiento <-> [1.0] Experiencia de flujo, tiempo, amor
  'φe', // Phi expansivo: [0.0] Tamaño, extensión <-> [1.0] Crecimiento relacional, exhalación
  'φc', // Phi contractivo: [0.0] Densidad, concentración <-> [1.0] Pliegue creativo, inhalación
  'A',  // Acción: [0.0] Evento discreto <-> [1.0] Proceso continuo, movimiento
  'F',  // Foco: [0.0] Punto de atención <-> [1.0] Flujo concentrado de energía
  'M',  // Memoria: [0.0] Archivo fijo, registro <-> [1.0] Rememoración viva, experiencia acumulada
  'V',  // Vaciamiento: [0.0] Ausencia, vacío <-> [1.0] Soltar activo, desprendimiento
  '∇',  // Curvatura: Operador (densidad de pliegue local, ajuste dinámico)
] as const;

export type DeltaDimension = typeof DELTA_DIMENSIONS[number];
export const NUM_DIMENSIONS = DELTA_DIMENSIONS.length; // 13

export function normalizeDeltaSymbol(sym: string): string {
  return sym.replace(/ϕe/g, 'φe').replace(/ϕc/g, 'φc').replace(/Ω/g, 'Ω');
}

export interface DimensionMeta {
  symbol: DeltaDimension;
  name: string;
  staticPole: string;
  dynamicPole: string;
  polarity: -1 | 0 | 1;
  isOperator?: boolean;
}

export const DIMENSION_METAS: Record<DeltaDimension, DimensionMeta> = {
  'Ξ': { symbol: 'Ξ', name: 'Pausa', staticPole: 'Silencio medible, intervalo', dynamicPole: 'Escucha activa, reconfiguración', polarity: 0 },
  'Ω': { symbol: 'Ω', name: 'Indistinción', staticPole: 'Origen latente, no manifestado', dynamicPole: 'Potencial puro, indistinción activa', polarity: 0 },
  'S': { symbol: 'S', name: 'Sistema', staticPole: 'Estructura fija, contenedor', dynamicPole: 'Campo de posibilidades, contexto abierto', polarity: 0 },
  'R': { symbol: 'R', name: 'Relación', staticPole: 'Vínculo estático, fórmula', dynamicPole: 'Intercambio vivo, conexión viva', polarity: -1 },
  'T': { symbol: 'T', name: 'Tensión', staticPole: 'Diferencia medible', dynamicPole: 'Motor de cambio, desequilibrio creador', polarity: -1 },
  'E': { symbol: 'E', name: 'Expansión', staticPole: 'Operador de crecimiento', dynamicPole: 'Experiencia de flujo, tiempo, amor', polarity: 1 },
  'φe': { symbol: 'φe', name: 'Phi expansivo', staticPole: 'Tamaño, extensión', dynamicPole: 'Crecimiento relacional, exhalación', polarity: 1 },
  'φc': { symbol: 'φc', name: 'Phi contractivo', staticPole: 'Densidad, concentración', dynamicPole: 'Pliegue creativo, inhalación', polarity: -1 },
  'A': { symbol: 'A', name: 'Acción', staticPole: 'Evento discreto', dynamicPole: 'Proceso continuo, movimiento', polarity: 1 },
  'F': { symbol: 'F', name: 'Foco', staticPole: 'Punto de atención', dynamicPole: 'Flujo concentrado de energía', polarity: 1 },
  'M': { symbol: 'M', name: 'Memoria', staticPole: 'Archivo fijo, registro', dynamicPole: 'Rememoración viva, experiencia acumulada', polarity: -1 },
  'V': { symbol: 'V', name: 'Vaciamiento', staticPole: 'Ausencia, vacío', dynamicPole: 'Soltar activo, desprendimiento', polarity: -1 },
  '∇': { symbol: '∇', name: 'Curvatura', staticPole: 'Pliegue llano', dynamicPole: 'Densidad de pliegue, ajuste dinámico', polarity: 0, isOperator: true },
};

/**
 * Polaridades fundamentales: 2 ejes ortogonales (Estático <-> Dinámico, Activo <-> Receptivo)
 */
export type PolarityType = 'Active-Static' | 'Active-Dynamic' | 'Receptive-Static' | 'Receptive-Dynamic';

/**
 * Formatos de Token:
 * Token4: (D, I, F, M)
 * Token3: (D, I, F)
 * I in [0.0, 1.0]
 * F: 0 = Analogía, 1 = Tensión, 2 = Expansión
 * M: 0 = Nuevo, 1 = Memoria, 2 = Eco
 */
export interface DeltaToken {
  dimension: DeltaDimension;
  intensity: number; // 0.0 - 1.0
  completionForm: 0 | 1 | 2;
  memory?: 0 | 1 | 2;
}

export interface DeltaSignature {
  context: string;
  center: string; // e.g. 'N ↔ D' or 'D ⊃ N'
  nodeD: string;
  nodeN: string;
  relation: string;
  breath: { phiE: number; phiC: number };
  dTokens: DeltaToken[];
  nTokens: DeltaToken[];
  contextToken: DeltaToken[];
  motion: DeltaToken[];
  detail: 'High' | 'Medium' | 'Low';
  invariants: Record<string, boolean>;
}

export function normalizeVector(v: number[]): number[] {
  const sum = v.reduce((a, b) => a + Math.max(0.0001, b), 0) || 1;
  return v.map((x) => Math.max(0.0001, Math.min(0.9999, x / sum)));
}

export function clampState(v: number[]): number[] {
  return v.map((x) => Math.max(0.01, Math.min(0.99, x)));
}

export function fisherRaoDistance(p: number[], q: number[]): number {
  const normP = normalizeVector(p);
  const normQ = normalizeVector(q);
  const bhattacharyya = normP.reduce((sum, val, idx) => sum + Math.sqrt(val * normQ[idx]), 0);
  return Math.acos(Math.min(1, Math.max(-1, bhattacharyya)));
}

export function variancePotential(sigma: number[]): number {
  const mean = sigma.reduce((a, b) => a + b, 0) / sigma.length;
  return sigma.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / sigma.length;
}

export function naturalGradientStep(sigma: number[], alpha: number = 0.15): number[] {
  const n = sigma.length;
  const mean = sigma.reduce((a, b) => a + b, 0) / n;
  const alphaTilde = (2 * alpha) / n;
  return sigma.map((val) => {
    const delta = -alphaTilde * (val - mean) * val * (1 - val);
    return Math.max(0.01, Math.min(0.99, val + delta));
  });
}

export function stepBreath(phiE: number, phiC: number): { phiE: number; phiC: number } {
  const alphaE = 0.08;
  const betaE = 0.08;
  const alphaC = 0.08;
  const betaC = 0.08;
  const dPhiE = -alphaE * phiE + betaE * phiC;
  const dPhiC = -alphaC * phiC + betaC * phiE;
  const nextE = Math.max(0.1, Math.min(0.9, phiE + dPhiE));
  const nextC = Math.max(0.1, Math.min(0.9, phiC + dPhiC));
  const sum = nextE + nextC;
  return { phiE: nextE / sum, phiC: nextC / sum };
}

export function klDivergence(s2: number[], s1: number[]): number {
  let kl = 0;
  for (let i = 0; i < s2.length; i++) {
    const p = Math.max(0.001, Math.min(0.999, s2[i]));
    const q = Math.max(0.001, Math.min(0.999, s1[i]));
    kl += p * Math.log(p / q) + (1 - p) * Math.log((1 - p) / (1 - q));
  }
  return Math.max(0, kl);
}

export function fisherRaoKLUpdate(s2: number[], s1: number[], alpha: number = 0.12): number[] {
  const n = s2.length;
  const alphaTilde = (2 * alpha) / n;
  return s2.map((val2, i) => {
    const p2 = Math.max(0.01, Math.min(0.99, val2));
    const p1 = Math.max(0.01, Math.min(0.99, s1[i]));
    const ratio = (p2 * (1 - p1)) / (p1 * (1 - p2));
    const logRatio = Math.log(Math.max(0.001, Math.min(1000, ratio)));
    const delta = -alphaTilde * p2 * (1 - p2) * logRatio;
    return Math.max(0.01, Math.min(0.99, p2 + delta));
  });
}

export function calculateCoordination(s1: number[], s2: number[]): number {
  const n = s1.length;
  const mean1 = s1.reduce((a, b) => a + b, 0) / n;
  const mean2 = s2.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den1 = 0;
  let den2 = 0;
  for (let i = 0; i < n; i++) {
    const d1 = s1[i] - mean1;
    const d2 = s2[i] - mean2;
    num += d1 * d2;
    den1 += d1 * d1;
    den2 += d2 * d2;
  }
  if (den1 === 0 || den2 === 0) return 0.5;
  const r = num / (Math.sqrt(den1) * Math.sqrt(den2));
  return Math.max(0, Math.min(1, (r + 1) / 2));
}

export function verifyInvariants(
  s1: number[],
  s2: number[],
  phiE: number,
  phiC: number
): {
  i1_polarity: boolean;
  i2_center: boolean;
  i3_breath: boolean;
  i4_observation: boolean;
  i5_container: boolean;
} {
  const i1 = s1.every((x) => x > 0.005 && x < 0.995) && s2.every((x) => x > 0.005 && x < 0.995);
  const coord = calculateCoordination(s1, s2);
  const i2 = coord > 0.05 && coord < 0.999;
  const i3 = phiE > 0.05 && phiC > 0.05 && Math.abs(phiE + phiC - 1) < 0.05;
  const i4 = variancePotential(s1) > 0.0001 && variancePotential(s2) > 0.0001;
  const i5 = s1.length === NUM_DIMENSIONS && s2.length === NUM_DIMENSIONS;
  return {
    i1_polarity: i1,
    i2_center: i2,
    i3_breath: i3,
    i4_observation: i4,
    i5_container: i5,
  };
}

export function getDominantDimensions(sigma: number[], count: number = 3): { dim: DeltaDimension; val: number }[] {
  return sigma
    .map((val, idx) => ({ dim: DELTA_DIMENSIONS[idx], val }))
    .sort((a, b) => b.val - a.val)
    .slice(0, count);
}

export function formatToken(t: DeltaToken): string {
  const intensity = (typeof t?.intensity === 'number' ? t.intensity : 0).toFixed(2);
  if (t?.memory !== undefined) {
    return `(${t?.dimension || 'Ξ'}, ${intensity}, ${t?.completionForm ?? 0}, ${t?.memory})`;
  }
  return `(${t?.dimension || 'Ξ'}, ${intensity}, ${t?.completionForm ?? 0})`;
}
