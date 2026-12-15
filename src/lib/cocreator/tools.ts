import { z } from "zod";
/**
 * @license
 * Herramientas Invocables por el Acompañante y por la Interfaz — Semilla Δ
 */

import { lintDeltaSignature } from '../delta/parser.ts';
import {
  CimBreathEngine,
  SemillaEngine,
  type CimStepId,
  type LexiconCandidate,
} from './seed.ts';
import {
  MAX_SESSION_BYTES,
  appendTerritoryLog,
  parseAndValidateSession,
  serializeSession,
  type CocreatorSession,
  type FieldJournalNote,
} from './session.ts';

export interface ToolExecutionResult {
  output: unknown;
  session: CocreatorSession;
}

function executeUncheckedTool(
  name: string,
  args: Record<string, unknown>,
  currentSession: CocreatorSession,
  actor: 'nik' | 'companion' = 'companion'
): ToolExecutionResult {
  let session: CocreatorSession = structuredClone(currentSession);
  const engine = new SemillaEngine({
    seedCounts: session.seedCounts,
    ruleStats: session.ruleStats,
    customLexicon: session.customLexicon,
    customSint: session.customSint,
  });
  const cim = new CimBreathEngine(session.cimState);

  switch (name) {
    case 'analyze_seed': {
      const sentence = String(args.sentence || session.lastSentence || 'el camino nuevo').trim();
      const analysis = engine.analizar(sentence);
      session.lastSentence = sentence;
      session = appendTerritoryLog(session, {
        actor,
        kind: 'analyze',
        summary: `Análisis "${sentence}" · ${analysis.lecturaLimpia ? 'lectura limpia' : 'con fricción'} · ΔH=${analysis.deltaHTotal.toFixed(3)} bits`,
        deltaH: analysis.deltaHTotal,
        signature: analysis.projection.canonical,
      });

      return {
        session,
        output: {
          sentence: analysis.sentence,
          lecturaLimpia: analysis.lecturaLimpia,
          violacionesMap: analysis.violacionesMap,
          sinCoberturaMap: analysis.sinCoberturaMap,
          H_antesTotal: Number(analysis.H_antesTotal.toFixed(4)),
          H_despuesTotal: Number(analysis.H_despuesTotal.toFixed(4)),
          deltaHTotal: Number(analysis.deltaHTotal.toFixed(4)),
          canonicalSignature: analysis.projection.canonical,
          polarity: analysis.projection.polarity,
          polarityReading: analysis.projection.polarityReading,
          words: analysis.words.map((w) => ({
            word: w.word,
            chosenCat: w.chosen.cat,
            chosenRasgo: w.chosen.rasgo || `${w.chosen.gen}${w.chosen.num}`,
            via: w.chosen.via,
            H_antes: Number(w.H_antes.toFixed(3)),
            H_despues: Number(w.H_despues.toFixed(3)),
            deltaH: Number(w.deltaH.toFixed(3)),
            candidatesCount: w.candidates.length,
            topPositionalRule: w.positionalRules[0] || null,
          })),
        },
      };
    }

    case 'confirm_reading': {
      const sentence = String(args.sentence || session.lastSentence || '').trim();
      if (!sentence) {
        return { session, output: { error: 'Se requiere una oración para confirmar.' } };
      }
      const analysis = engine.analizar(sentence);
      const chosenIndices = Array.isArray(args.chosenIndices) ? args.chosenIndices.map(Number) : undefined;
      const reglaFeedback = Array.isArray(args.reglaFeedback)
        ? (args.reglaFeedback as { id: string; ok: boolean }[])
        : undefined;

      const conf = engine.confirmar(analysis, chosenIndices, reglaFeedback);
      const snap = engine.exportSnapshot();
      session.seedCounts = snap.seedCounts;
      session.ruleStats = snap.ruleStats;
      session.lastSentence = sentence;

      session = appendTerritoryLog(session, {
        actor,
        kind: 'confirm',
        summary: `Confirmado "${sentence}" (+${conf.confirmedWords.length} nodos · territorio=${conf.totalTerritoryConfirmed})`,
        deltaH: conf.deltaHConfirmed,
        signature: analysis.projection.canonical,
      });

      return {
        session,
        output: {
          ...conf,
          canonicalSignature: analysis.projection.canonical,
          territoryStats: engine.territoryStats(),
        },
      };
    }

    case 'project_signature': {
      const explicitExpr = typeof args.expression === 'string' && args.expression.trim() ? args.expression.trim() : null;
      const centerMode = args.centerMode === 'N ↔ D' ? 'N ↔ D' : 'D ⊃ N';

      if (explicitExpr) {
        const lint = lintDeltaSignature(explicitExpr, centerMode);
        return {
          session,
          output: {
            mode: 'explicit_lint',
            expression: explicitExpr,
            ...lint,
          },
        };
      }

      const sentence = String(args.sentence || session.lastSentence || 'el agua fluye').trim();
      const analysis = engine.analizar(sentence);
      return {
        session,
        output: {
          mode: 'sentence_projection',
          sentence: analysis.sentence,
          expression: analysis.projection.expression,
          canonical: analysis.projection.canonical,
          inverted: analysis.projection.inverted,
          polarity: analysis.projection.polarity,
          polarityReading: analysis.projection.polarityReading,
          symbolTrace: analysis.projection.symbolTrace,
          lint: analysis.projection.lint,
        },
      };
    }

    case 'breathe': {
      const targetStep =
        args.step && ['e1', 'e2', 'e3', 'e4', 'eG'].includes(String(args.step))
          ? (String(args.step) as CimStepId)
          : undefined;
      const stepRes = cim.step(targetStep);
      session.cimState = stepRes.state;
      // Si salimos de pausa explícita al respirar e1/e3/eG, mantenemos el registro claro
      if (targetStep && targetStep !== 'e4' && session.pausedByXi) {
        session.pausedByXi = false;
        session.pauseReason = undefined;
      }

      session = appendTerritoryLog(session, {
        actor,
        kind: 'breath',
        summary: `Respiración ${stepRes.definition.id} (${stepRes.definition.verb}) · Mente ${stepRes.state.activeMind} · Ciclo ${stepRes.state.cycle} · Codex ${stepRes.state.codexPhase}`,
        detail: stepRes.cycleInfo,
      });

      return {
        session,
        output: stepRes,
      };
    }

    case 'crystallize': {
      const sentence = String(args.sentence || session.lastSentence || '').trim();
      if (!sentence) {
        return { session, output: { error: 'Se requiere una oración para cristalizar.' } };
      }
      const analysis = engine.analizar(sentence);
      const chosenIndices = Array.isArray(args.chosenIndices) ? args.chosenIndices.map(Number) : undefined;
      const notes = typeof args.notes === 'string' ? args.notes : undefined;

      // Confirmar también territorio al cristalizar para que quede anclado
      engine.confirmar(analysis, chosenIndices);
      const snap = engine.exportSnapshot();
      session.seedCounts = snap.seedCounts;
      session.ruleStats = snap.ruleStats;

      const { crystal, lint } = engine.crystallize(analysis, session.cimState.currentStep, chosenIndices, notes);
      if (lint.valid) {
        session.crystals = [crystal, ...session.crystals].slice(0, 120);
      }

      session = appendTerritoryLog(session, {
        actor,
        kind: 'crystallize',
        summary: lint.valid
          ? `Cristalizado "${sentence}" → ${crystal.canonicalSignature} [${crystal.polarity.join(', ')}]`
          : `Cristalización detenida por linter: ${lint.issues.map((i) => i.message).join('; ')}`,
        deltaH: crystal.deltaH,
        signature: crystal.canonicalSignature,
      });

      return {
        session,
        output: {
          crystallized: lint.valid,
          crystal,
          lint,
          totalCrystals: session.crystals.length,
        },
      };
    }

    case 'expand_seed': {
      const word = String(args.word || '').trim().toLowerCase();
      const cat = String(args.cat || 'N').trim().toUpperCase();
      if (!word) {
        return { session, output: { error: 'Se requiere la palabra para expandir el léxico.' } };
      }
      const firma = typeof args.firma === 'string' && args.firma.trim() ? args.firma.trim() : '?';
      const cand: LexiconCandidate = {
        base: word,
        cat,
        gen: String(args.gen || '*'),
        num: String(args.num || '*'),
        via: 'co-creación',
        efecto: String(args.efecto || '-'),
        rasgo: String(args.rasgo || ''),
        firmas: [[firma, 'co-creación']],
      };
      engine.addCustomWord(word, cand);
      const snap = engine.exportSnapshot();
      session.customLexicon = snap.customLexicon;

      session = appendTerritoryLog(session, {
        actor,
        kind: 'expand',
        summary: `Semilla ampliada: "${word}" (${cat}, firma ${firma})`,
      });

      return {
        session,
        output: {
          added: true,
          word,
          candidate: cand,
          territoryStats: engine.territoryStats(),
        },
      };
    }

    case 'invoke_pause_xi': {
      const reason = String(args.reason || 'Pausa soberana Ξ invocada por el campo.');
      const question = typeof args.question === 'string' ? args.question : '';
      session.pausedByXi = true;
      session.pauseReason = reason;
      session = appendTerritoryLog(session, {
        actor,
        kind: 'pause',
        summary: `Ξ Pausa: ${reason}`,
        detail: question || undefined,
        signature: 'Ξ',
      });
      return {
        session,
        output: { pausedByXi: true, reason, question },
      };
    }

    case 'write_field_journal': {
      const noteText = String(args.note || '').trim();
      if (!noteText) {
        return { session, output: { error: 'La nota de bitácora no puede estar vacía.' } };
      }
      const status = (['abierto', 'confirmado', 'refutado', 'bifurcado'].includes(String(args.status))
        ? String(args.status)
        : 'abierto') as FieldJournalNote['status'];
      const entry: FieldJournalNote = {
        id: `jrn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        author: actor === 'nik' ? 'nik' : 'companion',
        status,
        note: noteText,
        signature: typeof args.signature === 'string' ? args.signature : undefined,
      };
      session.fieldJournal = [entry, ...session.fieldJournal].slice(0, 100);
      session = appendTerritoryLog(session, {
        actor,
        kind: 'journal',
        summary: `Bitácora [${status}]: ${noteText.slice(0, 90)}`,
        signature: entry.signature,
      });
      return { session, output: entry };
    }

    case 'session_export': {
      const pretty = args.pretty !== false;
      const { json, bytes } = serializeSession(session, pretty);
      return {
        session,
        output: {
          bytes,
          maxBytes: MAX_SESSION_BYTES,
          withinLimit: bytes <= MAX_SESSION_BYTES,
          json,
        },
      };
    }

    case 'session_import': {
      const jsonString = String(args.jsonString || '');
      const res = parseAndValidateSession(jsonString);
      if (!res.ok) {
        const errText = 'error' in res ? res.error : 'Sesión inválida.';
        return { session, output: { imported: false, error: errText } };
      }
      const imported = appendTerritoryLog(res.session, {
        actor,
        kind: 'session',
        summary: `Sesión importada (${(res.bytes / 1024).toFixed(1)} KB, ${res.session.crystals.length} cristales).`,
      });
      return {
        session: imported,
        output: {
          imported: true,
          bytes: res.bytes,
          sessionId: imported.sessionId,
          crystalsCount: imported.crystals.length,
        },
      };
    }

    default:
      return { session, output: { error: `Herramienta desconocida: ${name}` } };
  }
}

const sentence = z.string().trim().min(1).max(2000);
const indices = z.array(z.number().int().nonnegative().max(100)).max(200).optional();
const schemas: Record<string, z.ZodType> = {
  analyze_seed: z.object({ sentence }),
  confirm_reading: z.object({ sentence, chosenIndices: indices, reglaFeedback: z.array(z.object({ id: z.string().max(80), ok: z.boolean() })).max(40).optional() }),
  project_signature: z.object({ sentence: sentence.optional(), expression: z.string().max(4000).optional(), centerMode: z.enum(["D ⊃ N", "N ↔ D"]).optional() }),
  breathe: z.object({ step: z.enum(["e1", "e2", "e3", "e4", "eG"]).optional() }),
  crystallize: z.object({ sentence, chosenIndices: indices, notes: z.string().max(1000).optional() }),
  expand_seed: z.object({ word: z.string().trim().min(1).max(80), cat: z.string().min(1).max(20), gen: z.string().max(10).optional(), num: z.string().max(10).optional(), efecto: z.string().max(40).optional(), rasgo: z.string().max(80).optional(), firma: z.string().max(1000).optional() }),
  invoke_pause_xi: z.object({ reason: z.string().min(1).max(1000), question: z.string().max(1000).optional() }),
  write_field_journal: z.object({ note: z.string().trim().min(1).max(2000), status: z.enum(["abierto", "confirmado", "refutado", "bifurcado"]).optional(), signature: z.string().max(2000).optional() }),
};
export const SEED_TOOL_NAMES = Object.keys(schemas);
export function executeCocreatorTool(name: string, args: Record<string, unknown>, session: CocreatorSession, actor: "nik" | "companion" = "companion"): ToolExecutionResult {
  const schema = schemas[name];
  if (!schema) throw new Error(`Herramienta no disponible: ${name}`);
  const validated = schema.parse(args) as Record<string, unknown>;
  return executeUncheckedTool(name, validated, session, actor);
}
