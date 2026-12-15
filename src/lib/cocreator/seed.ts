/**
 * @license
 * Semilla Δ — Motor de Análisis Superpuesto, Colapso Bayesiano, Entropía ΔH,
 * Territorio Recorrido, Cristalización y Respiración CIM (e1 · e2 · e3 · e4 · eG).
 */

import seedData from './seed-data.json';
import {
  lintDeltaSignature,
  projectSentenceSignature,
  type DeltaLintResult,
  type SentenceDeltaProjection,
} from '../delta/parser.ts';

// ---------------------------------------------------------------------------
// Tipos del Léxico y Análisis Superpuesto
// ---------------------------------------------------------------------------

export interface LexiconCandidate {
  base: string;
  cat: string;
  gen: string;
  num: string;
  via: string;
  efecto: string;
  rasgo: string;
  cop?: boolean;
  pers?: string;
  firmas: [string, string][];
}

export interface PositionalRule {
  id: string;
  prev: string[];
  next: string;
  firma: string;
  rol: string;
  ok: number;
  fail: number;
  texto: string;
}

export interface PositionalRuleMatch {
  id: string;
  firma: string;
  rol: string;
  confidence: number;
  policy: 'asume' | 'pregunta' | 'improvisa';
  texto: string;
}

export interface CandidateMarginal {
  index: number;
  candidate: LexiconCandidate;
  prior: number;
  marginal: number;
  confirmedCount: number;
}

export interface AnalyzedWordResult {
  position: number;
  word: string;
  claveElegida: string;
  chosenIndex: number;
  chosen: LexiconCandidate;
  H_antes: number;
  H_despues: number;
  deltaH: number;
  candidates: CandidateMarginal[];
  positionalRules: PositionalRuleMatch[];
}

export interface SemillaAnalysis {
  sentence: string;
  palabras: string[];
  tokens: string[];
  lecturaLimpia: boolean;
  violacionesMap: number;
  sinCoberturaMap: number;
  debilMap: number;
  H_antesTotal: number;
  H_despuesTotal: number;
  deltaHTotal: number;
  mapIndices: number[];
  words: AnalyzedWordResult[];
  projection: SentenceDeltaProjection;
  truncatedCombinations?: boolean;
}

export interface SeedCrystal {
  id: string;
  createdAt: string;
  sentence: string;
  canonicalSignature: string;
  polarity: [number, number];
  polarityReading: string;
  deltaH: number;
  H_antes: number;
  H_despues: number;
  confirmedMappings: { word: string; cat: string; rasgo: string; firma: string }[];
  cimStep: CimStepId;
  notes?: string;
}

export interface ConfirmationResult {
  confirmedWords: { word: string; key: string; newCount: number }[];
  deltaHConfirmed: number;
  updatedRules: { id: string; ok: number; fail: number; confidence: number }[];
  totalTerritoryConfirmed: number;
}

// ---------------------------------------------------------------------------
// Tipos del Motor de Respiración CIM (e1 · e2 · e3 · e4 · eG)
// ---------------------------------------------------------------------------

export type CimStepId = 'e1' | 'e2' | 'e3' | 'e4' | 'eG';
export type CimMind = 'R' | 'A' | 'R→A';
export type CimCycleId = 'H1' | 'H2';
export type CodexPhase = 'P' | 'E' | 'C';

export interface CimStepDefinition {
  id: CimStepId;
  verb: string;
  mind: CimMind;
  contrae: string;
  expande: string;
  status: string;
}

export interface CimState {
  currentStep: CimStepId;
  activeMind: 'R' | 'A';
  cycle: CimCycleId;
  breathCount: number;
  cantoIndex: number; // 0..10 en el CODEX P E P C P E P C P E P
  codexPhase: CodexPhase;
  contractionLevel: number; // [0, 1]
  expansionLevel: number;   // [0, 1]
  metastable: boolean;
  lastTransitionNote: string;
}

// ---------------------------------------------------------------------------
// Constantes y Tablas del Texto Madre
// ---------------------------------------------------------------------------

const CERRADAS_INT = new Set<string>(seedData.cerradas.INT);
const PRONP: Record<string, string> = seedData.pronPers;

const STATIC_LEXICON: Record<string, LexiconCandidate[]> = seedData.lexicon as unknown as Record<
  string,
  LexiconCandidate[]
>;

const STATIC_SINT: { id: string; pattern: string[] }[] = seedData.sint.map((s) => ({
  id: s.id,
  pattern: s.pattern,
}));

const STATIC_REGLAS: PositionalRule[] = seedData.reglas.map((r) => ({ ...r }));

export const CIM_PASOS: CimStepDefinition[] = seedData.ritmo.pasos as CimStepDefinition[];
export const CIM_MENTES = seedData.ritmo.mentes;
export const CIM_CICLOS = seedData.ritmo.ciclos;
export const CIM_CODEX_SEQUENCE = seedData.ritmo.codex.sequence as CodexPhase[];
export const CIM_CANTOS = seedData.ritmo.cantos;

// ---------------------------------------------------------------------------
// Helpers Estadísticos y de Clave
// ---------------------------------------------------------------------------

export function makeAnalysisKey(a: Pick<LexiconCandidate, 'cat' | 'gen' | 'num' | 'rasgo' | 'efecto'>): string {
  return `${a.cat}|${a.gen}|${a.num}|${a.rasgo}|${a.efecto}`;
}

export function makeCountKey(word: string, a: Pick<LexiconCandidate, 'cat' | 'gen' | 'num' | 'rasgo' | 'efecto'>): string {
  return `${word.toLowerCase()}::${makeAnalysisKey(a)}`;
}

export function shannonBits(probs: number[]): number {
  let h = 0;
  for (const p of probs) {
    if (p > 0) h -= p * Math.log2(p);
  }
  return h;
}

export function computeRuleConfidence(ok: number, fail: number): {
  confidence: number;
  policy: 'asume' | 'pregunta' | 'improvisa';
} {
  const confidence = (ok + 1) / (ok + fail + 2);
  const policy = confidence >= 0.7 ? 'asume' : confidence >= 0.3 ? 'pregunta' : 'improvisa';
  return { confidence, policy };
}

function cartesianProduct(lengths: number[]): number[][] {
  let result: number[][] = [[]];
  for (const len of lengths) {
    const next: number[][] = [];
    for (const prefix of result) {
      for (let i = 0; i < len; i++) {
        next.push([...prefix, i]);
      }
    }
    result = next;
  }
  return result;
}

function tokenizeSpanish(sentence: string): string[] {
  return sentence.toLowerCase().match(/[a-záéíóúñü]+|[¿?¡!.,;:…]/g) || [];
}

// ---------------------------------------------------------------------------
// SemillaEngine — Léxico Superpuesto y Colapso Contextual
// ---------------------------------------------------------------------------

export interface SemillaSnapshot {
  seedCounts: Record<string, number>;
  ruleStats: Record<string, { ok: number; fail: number }>;
  customLexicon: Record<string, LexiconCandidate[]>;
  customSint: { id: string; pattern: string[] }[];
}

export class SemillaEngine {
  private lexicon: Record<string, LexiconCandidate[]>;
  private sint: { id: string; pattern: string[] }[];
  private sintDebil: { id: string; pattern: string[] }[];
  private reglas: PositionalRule[];
  private cnt: Record<string, number>;
  private customLexicon: Record<string, LexiconCandidate[]>;
  private customSint: { id: string; pattern: string[] }[];

  constructor(snapshot?: Partial<SemillaSnapshot>) {
    this.customLexicon = snapshot?.customLexicon ? structuredClone(snapshot.customLexicon) : {};
    this.lexicon = { ...STATIC_LEXICON };
    for (const [word, entries] of Object.entries(this.customLexicon)) {
      this.lexicon[word.toLowerCase()] = [...(this.lexicon[word.toLowerCase()] || []), ...entries];
    }

    this.customSint = snapshot?.customSint ? structuredClone(snapshot.customSint) : [];
    this.sint = [...STATIC_SINT, ...this.customSint];
    this.sintDebil = this.buildWeakSint(this.sint);

    this.reglas = STATIC_REGLAS.map((r) => {
      const override = snapshot?.ruleStats?.[r.id];
      return override ? { ...r, ok: override.ok, fail: override.fail } : { ...r };
    });

    this.cnt = snapshot?.seedCounts ? { ...snapshot.seedCounts } : {};
  }

  private buildWeakSint(list: { id: string; pattern: string[] }[]): { id: string; pattern: string[] }[] {
    return list
      .filter((s) => s.pattern[0] === 'PRON' && s.pattern.length > 1)
      .map((s) => ({ id: `${s.id}~U4`, pattern: s.pattern.slice(1) }));
  }

  exportSnapshot(): SemillaSnapshot {
    const ruleStats: Record<string, { ok: number; fail: number }> = {};
    for (const r of this.reglas) {
      ruleStats[r.id] = { ok: r.ok, fail: r.fail };
    }
    return {
      seedCounts: { ...this.cnt },
      ruleStats,
      customLexicon: structuredClone(this.customLexicon),
      customSint: structuredClone(this.customSint),
    };
  }

  getRules(): PositionalRuleMatch[] {
    return this.reglas.map((r) => {
      const { confidence, policy } = computeRuleConfidence(r.ok, r.fail);
      return {
        id: r.id,
        firma: r.firma,
        rol: r.rol,
        confidence,
        policy,
        texto: r.texto,
      };
    });
  }

  getRawRules(): PositionalRule[] {
    return this.reglas.map((r) => ({ ...r, prev: [...r.prev] }));
  }

  territoryStats(): {
    totalForms: number;
    ambiguousForms: number;
    confirmedEntries: number;
    totalConfirmed: number;
    topConfirmed: { word: string; cat: string; rasgo: string; count: number }[];
  } {
    const allForms = Object.keys(this.lexicon);
    const entries = Object.entries(this.cnt)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1]);

    const topConfirmed = entries.slice(0, 12).map(([key, count]) => {
      const [word, spec = ''] = key.split('::');
      const [cat = '?', gen = '*', num = '*', rasgo = ''] = spec.split('|');
      return {
        word,
        cat,
        rasgo: rasgo || `${gen}${num}`,
        count,
      };
    });

    return {
      totalForms: allForms.length,
      ambiguousForms: allForms.filter((f) => this.lexicon[f].length > 1).length,
      confirmedEntries: entries.length,
      totalConfirmed: entries.reduce((acc, [, v]) => acc + v, 0),
      topConfirmed,
    };
  }

  /**
   * Transforma o amplía la semilla viva cuando la coherencia del diálogo lo exige.
   */
  addCustomWord(word: string, candidate: Omit<LexiconCandidate, 'via'> & { via?: string }): void {
    const norm = word.trim().toLowerCase();
    if (!norm) return;
    const entry: LexiconCandidate = {
      ...candidate,
      via: candidate.via || 'co-creación',
    };
    this.customLexicon[norm] = [...(this.customLexicon[norm] || []), entry];
    this.lexicon[norm] = [...(this.lexicon[norm] || []), entry];
  }

  addCustomSint(id: string, pattern: string[]): void {
    if (!id.trim() || pattern.length === 0) return;
    const item = { id: id.trim(), pattern: pattern.map((p) => p.trim().toUpperCase()) };
    this.customSint.push(item);
    this.sint.push(item);
    this.sintDebil = this.buildWeakSint(this.sint);
  }

  candidatos(word: string): LexiconCandidate[] {
    const w = word.toLowerCase();
    if (this.lexicon[w]) return this.lexicon[w];
    return (['N', 'ADJ', 'V', 'ADV'] as const).map((cat) => ({
      base: w,
      cat,
      gen: '*',
      num: '*',
      via: 'desconocida',
      efecto: '-',
      rasgo: '',
      firmas: [['?', 'improvisa']],
    }));
  }

  prior(word: string, candidates: LexiconCandidate[]): number[] {
    const w = word.toLowerCase();
    const counts = candidates.map((a) => this.cnt[makeCountKey(w, a)] || 0);
    const total = counts.reduce((s, x) => s + x, 0) + candidates.length;
    return counts.map((x) => (x + 1) / total);
  }

  cobertura(cats: string[], an: LexiconCandidate[]): { cov: boolean[]; debil: boolean[] } {
    const cov = new Array(cats.length).fill(false);
    const debil = new Array(cats.length).fill(false);

    for (const { pattern } of this.sint) {
      for (let i = 0; i <= cats.length - pattern.length; i++) {
        let match = true;
        for (let k = 0; k < pattern.length; k++) {
          if (cats[i + k] !== pattern[k]) {
            match = false;
            break;
          }
        }
        if (match) {
          // S18 pide infinitivo en el segundo verbo
          if (pattern.length === 2 && pattern[0] === 'V' && pattern[1] === 'V' && an[i + 1]?.rasgo !== 'inf') {
            continue;
          }
          for (let j = i; j < i + pattern.length; j++) cov[j] = true;
        }
      }
    }

    // REGLA 1a: palabra desconocida antes de verbo conjugado = agente
    for (let i = 0; i < cats.length - 1; i++) {
      if (an[i].via === 'desconocida' && cats[i] === 'N' && cats[i + 1] === 'V' && an[i + 1].rasgo !== 'inf') {
        cov[i] = true;
      }
    }

    // USO U4: sujeto omitido (S_debil)
    for (const { pattern } of this.sintDebil) {
      for (let i = 0; i <= cats.length - pattern.length; i++) {
        let match = true;
        for (let k = 0; k < pattern.length; k++) {
          if (cats[i + k] !== pattern[k]) {
            match = false;
            break;
          }
        }
        if (match) {
          for (let j = i; j < i + pattern.length; j++) {
            if (!cov[j]) debil[j] = true;
          }
        }
      }
    }

    // USO U4: verbo solo
    for (let i = 0; i < cats.length; i++) {
      if (cats[i] === 'V' && !cov[i]) debil[i] = true;
    }

    return { cov, debil };
  }

  violaciones(an: LexiconCandidate[]): number {
    let v = 0;
    let i = 0;
    const n = an.length;
    const isNominal = (cat: string) => cat === 'ART' || cat === 'DEM' || cat === 'N' || cat === 'ADJ';

    while (i < n) {
      if (isNominal(an[i].cat)) {
        let j = i;
        while (j < n && isNominal(an[j].cat)) j++;
        for (let a = i; a < j; a++) {
          for (let b = a + 1; b < j; b++) {
            if (an[a].gen !== '*' && an[b].gen !== '*' && an[a].gen !== an[b].gen) v++;
            if (an[a].num !== '*' && an[b].num !== '*' && an[a].num !== an[b].num) v++;
          }
        }
        i = j;
      } else {
        i++;
      }
    }
    return v;
  }

  persona(palabras: string[], an: LexiconCandidate[]): number {
    let v = 0;
    for (let i = 0; i < palabras.length - 1; i++) {
      const pronPers = PRONP[palabras[i]];
      if (pronPers && an[i + 1].cat === 'V') {
        const rasgoParts = an[i + 1].rasgo ? an[i + 1].rasgo.trim().split(/\s+/) : [];
        const p = an[i + 1].pers || (rasgoParts.length > 0 ? rasgoParts[rasgoParts.length - 1] : '');
        if (p && p.endsWith('sg') && p !== pronPers) {
          v++;
        }
      }
    }
    return v;
  }

  firmaPorPosicion(prevW: string, prevCat: string, sigCat: string): PositionalRuleMatch[] {
    const out: PositionalRuleMatch[] = [];
    for (const r of this.reglas) {
      const pv =
        r.prev[0] === '*' ||
        r.prev.includes(prevW) ||
        r.prev.some((p) => (p === 'articulo' && prevCat === 'ART') || (p === 'preposicion' && prevCat === 'PREP'));
      const nx = r.next === '*' || (r.next === 'verbo' && sigCat === 'V');
      if (pv && nx) {
        const { confidence, policy } = computeRuleConfidence(r.ok, r.fail);
        out.push({
          id: r.id,
          firma: r.firma,
          rol: r.rol,
          confidence,
          policy,
          texto: r.texto,
        });
      }
    }
    return out.sort((a, b) => b.confidence - a.confidence);
  }

  analizar(sentence: string, tope: number = 40000): SemillaAnalysis {
    const toks = tokenizeSpanish(sentence);
    const ws = toks.filter((t) => /[a-záéíóúñü]/.test(t));

    if (ws.length === 0) {
      const emptyProj = projectSentenceSignature({
        sentence,
        tokens: [],
        lecturaLimpia: false,
      });
      return {
        sentence,
        palabras: [],
        tokens: toks,
        lecturaLimpia: false,
        violacionesMap: 0,
        sinCoberturaMap: 0,
        debilMap: 0,
        H_antesTotal: 0,
        H_despuesTotal: 0,
        deltaHTotal: 0,
        mapIndices: [],
        words: [],
        projection: emptyProj,
      };
    }

    // USO U5: interrogación requiere ¿... ?
    let preguntaMal = 0;
    if (ws.length > 0 && CERRADAS_INT.has(ws[0]) && !(toks[0] === '¿' && toks[toks.length - 1] === '?')) {
      preguntaMal = 1;
    }

    let C = ws.map((w) => this.candidatos(w));
    let P = ws.map((w, i) => this.prior(w, C[i]));

    let tam = C.reduce((acc, c) => acc * c.length, 1);
    let truncatedCombinations = false;

    // Si una frase muy larga supera tope, conservamos los 2 mejores priors por palabra desconocida para mantener interactividad sin explotar memoria
    if (tam > tope) {
      truncatedCombinations = true;
      C = C.map((cands, wi) => {
        if (cands.length <= 2) return cands;
        const ranked = cands
          .map((cand, ci) => ({ cand, prob: P[wi][ci] }))
          .sort((a, b) => b.prob - a.prob)
          .slice(0, 2)
          .map((x) => x.cand);
        return ranked;
      });
      P = ws.map((w, i) => this.prior(w, C[i]));
      tam = C.reduce((acc, c) => acc * c.length, 1);
      if (tam > tope) {
        // Última salvaguarda para frases extremadamente largas: top-1 para palabras largas
        C = C.map((cands, wi) => (wi >= 8 ? [cands[0]] : cands));
        P = ws.map((w, i) => this.prior(w, C[i]));
      }
    }

    const combos = cartesianProduct(C.map((c) => c.length));
    const asig: { sc: number; idx: number[]; v: number; sin: number; debn: number }[] = [];

    for (const idx of combos) {
      const an = idx.map((k, i) => C[i][k]);
      const cats = an.map((a) => a.cat);
      const { cov, debil } = this.cobertura(cats, an);
      let pr = 1.0;
      for (let i = 0; i < idx.length; i++) pr *= P[i][idx[i]];
      let sin = 0;
      let debn = 0;
      for (let i = 0; i < an.length; i++) {
        if (!cov[i] && !debil[i]) sin++;
        if (debil[i]) debn++;
      }
      const v = this.violaciones(an) + this.persona(ws, an) + preguntaMal;
      const sc = pr * Math.pow(0.25, sin) * Math.pow(0.6, debn) * Math.pow(1e-3, v);
      asig.push({ sc, idx, v, sin, debn });
    }

    const Z = asig.reduce((acc, a) => acc + a.sc, 0) || 1e-300;
    const marg: number[][] = C.map((c) => new Array(c.length).fill(0));
    let mejor = asig[0];

    for (const a of asig) {
      if (a.sc > mejor.sc) mejor = a;
      const weight = a.sc / Z;
      for (let i = 0; i < a.idx.length; i++) {
        marg[i][a.idx[i]] += weight;
      }
    }

    const lecturaLimpia = asig.some((a) => a.v === 0 && a.sin === 0);
    const H_antes = P.map((p) => shannonBits(p));
    const H_despues = marg.map((m) => shannonBits(m));

    const words: AnalyzedWordResult[] = ws.map((word, i) => {
      const chosenIdx = mejor.idx[i];
      const chosen = C[i][chosenIdx];
      const prevW = i > 0 ? ws[i - 1] : '-';
      const prevCat = i > 0 ? C[i - 1][mejor.idx[i - 1]].cat : '-';
      const sigCat = i + 1 < ws.length ? C[i + 1][mejor.idx[i + 1]].cat : '-';
      const positionalRules = this.firmaPorPosicion(prevW, prevCat, sigCat);

      return {
        position: i,
        word,
        claveElegida: makeAnalysisKey(chosen),
        chosenIndex: chosenIdx,
        chosen,
        H_antes: H_antes[i],
        H_despues: H_despues[i],
        deltaH: H_antes[i] - H_despues[i],
        positionalRules,
        candidates: C[i].map((candidate, ci) => ({
          index: ci,
          candidate,
          prior: P[i][ci],
          marginal: marg[i][ci],
          confirmedCount: this.cnt[makeCountKey(word, candidate)] || 0,
        })),
      };
    });

    const H_antesTotal = H_antes.reduce((a, b) => a + b, 0);
    const H_despuesTotal = H_despues.reduce((a, b) => a + b, 0);

    const projection = projectSentenceSignature({
      sentence,
      lecturaLimpia,
      tokens: words.map((w) => ({
        word: w.word,
        cat: w.chosen.cat,
        efecto: w.chosen.efecto,
        firmas: w.chosen.firmas,
        via: w.chosen.via,
        rasgo: w.chosen.rasgo,
        positionalFirmas: w.positionalRules,
      })),
    });

    return {
      sentence,
      palabras: ws,
      tokens: toks,
      lecturaLimpia,
      violacionesMap: mejor.v,
      sinCoberturaMap: mejor.sin,
      debilMap: mejor.debn,
      H_antesTotal,
      H_despuesTotal,
      deltaHTotal: H_antesTotal - H_despuesTotal,
      mapIndices: [...mejor.idx],
      words,
      projection,
      truncatedCombinations,
    };
  }

  /**
   * Confirma la lectura (MAP o índices elegidos por humano/compañero)
   * y actualiza tanto el territorio recorrido (`cnt`) como los aciertos/fallos de REGLA.
   */
  confirmar(
    analysis: SemillaAnalysis,
    elegido?: number[],
    reglaFeedback?: { id: string; ok: boolean }[]
  ): ConfirmationResult {
    const indices = elegido && elegido.length === analysis.words.length ? elegido : analysis.mapIndices;
    const confirmedWords: { word: string; key: string; newCount: number }[] = [];

    for (let i = 0; i < analysis.words.length; i++) {
      const wRes = analysis.words[i];
      const candIdx = Math.max(0, Math.min(wRes.candidates.length - 1, indices[i] ?? wRes.chosenIndex));
      const chosen = wRes.candidates[candIdx].candidate;
      const key = makeCountKey(wRes.word, chosen);
      this.cnt[key] = (this.cnt[key] || 0) + 1;
      confirmedWords.push({ word: wRes.word, key, newCount: this.cnt[key] });
    }

    const updatedRules: { id: string; ok: number; fail: number; confidence: number }[] = [];
    if (reglaFeedback && reglaFeedback.length > 0) {
      for (const fb of reglaFeedback) {
        const rule = this.reglas.find((r) => r.id === fb.id);
        if (rule) {
          if (fb.ok) rule.ok += 1;
          else rule.fail += 1;
          const { confidence } = computeRuleConfidence(rule.ok, rule.fail);
          updatedRules.push({ id: rule.id, ok: rule.ok, fail: rule.fail, confidence });
        }
      }
    } else if (analysis.lecturaLimpia) {
      // Refuerza las reglas posicionales que acompañaron una lectura limpia sin violaciones
      const seenIds = new Set<string>();
      for (const wRes of analysis.words) {
        const topRule = wRes.positionalRules[0];
        if (topRule && !seenIds.has(topRule.id)) {
          seenIds.add(topRule.id);
          const rule = this.reglas.find((r) => r.id === topRule.id);
          if (rule) {
            rule.ok += 1;
            const { confidence } = computeRuleConfidence(rule.ok, rule.fail);
            updatedRules.push({ id: rule.id, ok: rule.ok, fail: rule.fail, confidence });
          }
        }
      }
    }

    return {
      confirmedWords,
      deltaHConfirmed: analysis.deltaHTotal,
      updatedRules,
      totalTerritoryConfirmed: this.territoryStats().totalConfirmed,
    };
  }

  /**
   * Cristaliza la lectura actual verificando la validez Δ con el linter estructural.
   */
  crystallize(
    analysis: SemillaAnalysis,
    cimStep: CimStepId,
    chosenIndices?: number[],
    notes?: string
  ): { crystal: SeedCrystal; lint: DeltaLintResult } {
    const indices =
      chosenIndices && chosenIndices.length === analysis.words.length ? chosenIndices : analysis.mapIndices;

    const confirmedMappings = analysis.words.map((w, i) => {
      const cand = w.candidates[indices[i] ?? w.chosenIndex]?.candidate || w.chosen;
      const trace = analysis.projection.symbolTrace[i];
      return {
        word: w.word,
        cat: cand.cat,
        rasgo: cand.rasgo || `${cand.gen}${cand.num}`,
        firma: trace ? `Ξ{${trace.symbol}}` : cand.firmas[0]?.[0] || '?',
      };
    });

    const projection = projectSentenceSignature({
      sentence: analysis.sentence,
      lecturaLimpia: analysis.lecturaLimpia,
      tokens: analysis.words.map((w, i) => {
        const cand = w.candidates[indices[i] ?? w.chosenIndex]?.candidate || w.chosen;
        return {
          word: w.word,
          cat: cand.cat,
          efecto: cand.efecto,
          firmas: cand.firmas,
          via: cand.via,
          rasgo: cand.rasgo,
          positionalFirmas: w.positionalRules,
        };
      }),
    });

    const lint = lintDeltaSignature(projection.canonical);
    const crystal: SeedCrystal = {
      id: `cr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      sentence: analysis.sentence,
      canonicalSignature: projection.canonical,
      polarity: projection.polarity,
      polarityReading: projection.polarityReading,
      deltaH: analysis.deltaHTotal,
      H_antes: analysis.H_antesTotal,
      H_despues: analysis.H_despuesTotal,
      confirmedMappings,
      cimStep,
      notes,
    };

    return { crystal, lint };
  }
}

// ---------------------------------------------------------------------------
// CimBreathEngine — Capa RITMO Exacta del Texto Madre v5
// ---------------------------------------------------------------------------

export function createInitialCimState(): CimState {
  return {
    currentStep: 'e1',
    activeMind: 'A',
    cycle: 'H1',
    breathCount: 0,
    cantoIndex: 0,
    codexPhase: CIM_CODEX_SEQUENCE[0] || 'P',
    contractionLevel: 0.25,
    expansionLevel: 0.75,
    metastable: false,
    lastTransitionNote: 'Inicio en e1 (emitir · Mente A · afirma hacia afuera).',
  };
}

export class CimBreathEngine {
  private state: CimState;

  constructor(initial?: Partial<CimState>) {
    this.state = {
      ...createInitialCimState(),
      ...(initial || {}),
    };
  }

  getState(): CimState {
    return { ...this.state };
  }

  /**
   * Ejecuta exactamente un paso CIM según las fórmulas del bloque RITMO en Texto Madre v5:
   * - e1 emitir: Mente A · contrae — · expande nodo (afirma hacia afuera)
   * - e2 fijar: Mente A · contrae polo estático anidado · expande —
   * - e3 explorar: Mente R · contrae — · expande contenedor (preguntas: superposición abierta)
   * - e4 colapsar y guardar: R→A · contrae contenedor (silencio) · expande — (lo colapsado se guarda en A)
   * - eG sintetizar: Mente A · contrae — · expande nodo contenido hasta la metaestabilidad
   */
  step(targetStep?: CimStepId): { state: CimState; definition: CimStepDefinition; cycleInfo: string } {
    const order: CimStepId[] = ['e1', 'e2', 'e3', 'e4', 'eG'];
    const nextStep = targetStep || order[(order.indexOf(this.state.currentStep) + 1) % order.length];
    const def = CIM_PASOS.find((p) => p.id === nextStep) || CIM_PASOS[0];

    let activeMind: 'R' | 'A' = this.state.activeMind;
    let cycle: CimCycleId = this.state.cycle;
    let contractionLevel = this.state.contractionLevel;
    let expansionLevel = this.state.expansionLevel;
    let metastable = false;

    switch (nextStep) {
      case 'e1':
        activeMind = 'A';
        cycle = 'H1';
        contractionLevel = 0.25;
        expansionLevel = 0.75;
        break;
      case 'e2':
        activeMind = 'A';
        cycle = 'H1'; // H1: el polo estático anidado se contrae | el contenedor se expande
        contractionLevel = 0.72;
        expansionLevel = 0.38;
        break;
      case 'e3':
        activeMind = 'R';
        cycle = 'H1';
        contractionLevel = 0.20;
        expansionLevel = 0.88; // superposición abierta en contenedor R
        break;
      case 'e4':
        activeMind = 'A'; // R→A: contrae contenedor (silencio) y lo colapsado se guarda en A
        cycle = 'H2';
        contractionLevel = 0.85;
        expansionLevel = 0.22;
        break;
      case 'eG':
        activeMind = 'A';
        cycle = 'H2'; // H2: el nodo contenido se expande hasta la metaestabilidad; reinicia
        contractionLevel = 0.50;
        expansionLevel = 0.50;
        metastable = true;
        break;
    }

    const nextBreathCount = this.state.breathCount + 1;
    const nextCantoIndex = nextStep === 'eG' ? (this.state.cantoIndex + 1) % CIM_CODEX_SEQUENCE.length : this.state.cantoIndex;
    const codexPhase = CIM_CODEX_SEQUENCE[nextCantoIndex] || 'P';
    const cycleDef = CIM_CICLOS.find((c) => c.id === cycle);
    const cycleInfo = cycleDef ? `${cycle}: ${cycleDef.contrae} | ${cycleDef.expande}` : cycle;

    this.state = {
      currentStep: nextStep,
      activeMind,
      cycle,
      breathCount: nextBreathCount,
      cantoIndex: nextCantoIndex,
      codexPhase,
      contractionLevel,
      expansionLevel,
      metastable,
      lastTransitionNote: `${def.id} (${def.verb}) · Mente ${def.mind} · Contrae: ${def.contrae} · Expande: ${def.expande}`,
    };

    return {
      state: this.getState(),
      definition: def,
      cycleInfo,
    };
  }
}
