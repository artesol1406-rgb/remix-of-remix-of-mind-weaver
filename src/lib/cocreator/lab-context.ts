import { SemillaEngine } from './seed';
import type { CocreatorSession } from './session';
import { MANUAL_V5_SECTIONS, MANUAL_V5_TITLE } from '../delta/manual-v5';
import { simulationSnapshot, type SimulationState } from '../simulator/lab';
export function labContext(session: CocreatorSession, simulation: SimulationState): string {
  const engine = new SemillaEngine(session);
  const a = engine.analizar(session.lastSentence || 'el camino nuevo');
  return JSON.stringify({ seed: { sentence: a.sentence, signature: a.projection.canonical, deltaH: a.deltaHTotal, territory: engine.territoryStats(), cim: session.cimState, pausedByXi: session.pausedByXi, pauseReason: session.pauseReason, crystals: session.crystals.slice(0,4), journal: session.fieldJournal.slice(0,5), operations: session.territoryLog.slice(0,8) }, simulator: simulationSnapshot(simulation) }).slice(0, 6500);
}
export function manualContext() {
  return `${MANUAL_V5_TITLE}\n${MANUAL_V5_SECTIONS.filter(s => ['DECLARACIÓN PRELIMINAR','PARTE 0 — LENGUAJE'].includes(s.title)).map(s=>s.text).join('\n')}\nSecciones disponibles para manual_read: ${MANUAL_V5_SECTIONS.map(s=>`${s.id}: ${s.title}`).join('; ')}`;
}
