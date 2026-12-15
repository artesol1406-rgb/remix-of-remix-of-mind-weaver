import { z } from 'zod';
import type { CocreatorSession } from './session';
import { executeCocreatorTool } from './tools';
import { stepSimulation, type SimulationState } from '../simulator/lab';
import { MANUAL_V5_SECTIONS } from '../delta/manual-v5';

export const MAX_LAB_OPERATIONS = 6;
export interface LabResult { name: string; ok: boolean; output: unknown }

const invocation = z.object({ name: z.string().max(60), args: z.record(z.string(), z.unknown()).default({}) });

// Runs the ```lab_tool blocks an LLM reply contains against the seed session
// and the 7D simulator. Pure: returns the next states and one result per block.
export function executeLabBlocks(text: string, session: CocreatorSession, simulation: SimulationState) {
  let nextSession = session;
  let nextSimulation = simulation;
  const results: LabResult[] = [];
  const matches = [...text.matchAll(/```lab_tool\s*\n([\s\S]*?)```/g)];
  for (const match of matches.slice(0, MAX_LAB_OPERATIONS)) {
    let name = 'invalid';
    try {
      const call = invocation.parse(JSON.parse(match[1] ?? ''));
      name = call.name;
      let output: unknown;
      if (name === 'manual_read') {
        const args = z.object({ section: z.string().max(80), offset: z.number().int().min(0).max(20000).default(0) }).parse(call.args);
        const section = MANUAL_V5_SECTIONS.find(s => s.id === args.section || s.title === args.section);
        if (!section) throw new Error('Sección inexistente. Usa un identificador del índice.');
        output = { title: section.title, text: section.text.slice(args.offset, args.offset + 5000), offset: args.offset, hasMore: section.text.length > args.offset + 5000 };
      } else if (name === 'simulator_step') {
        const args = z.object({ count: z.number().int().min(1).max(100).default(1) }).parse(call.args);
        if (nextSession.pausedByXi) throw new Error('El simulador está en pausa Ξ. Usa breathe con e1, e3 o eG para reanudar.');
        nextSimulation = stepSimulation(nextSimulation, args.count);
        output = nextSimulation;
      } else if (name === 'simulator_configure') {
        const args = z.object({ alpha: z.number().min(0).max(2).optional(), lambda: z.number().min(0).max(2).optional() }).parse(call.args);
        nextSimulation = { ...nextSimulation, ...(args.alpha !== undefined ? { alpha: args.alpha } : {}), ...(args.lambda !== undefined ? { lambda: args.lambda } : {}) };
        output = nextSimulation;
      } else {
        const result = executeCocreatorTool(name, call.args, nextSession);
        nextSession = result.session;
        output = result.output;
      }
      results.push({ name, ok: true, output });
    } catch (error) {
      results.push({ name, ok: false, output: error instanceof Error ? error.message : 'Operación inválida' });
    }
  }
  if (matches.length > MAX_LAB_OPERATIONS) results.push({ name: 'limit', ok: false, output: `Máximo ${MAX_LAB_OPERATIONS} operaciones por turno; las restantes no se ejecutaron.` });
  return { session: nextSession, simulation: nextSimulation, results };
}
