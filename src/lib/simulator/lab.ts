import { z } from 'zod';
import { DIMS_7, stepFisherRao7DRK2, projectVector7Dto13D, buildCanonicalSignature13D } from './peceraPhysics7D';
export interface SimulationState { vector: number[]; steps: number; alpha: number; lambda: number; }
export function createSimulation(): SimulationState { return { vector: [0.42, 0.58, 0.51, 0.46, 0.6, 0.55, 0.5], steps: 0, alpha: 0.72, lambda: 0.68 }; }
export const simulationSchema = z.object({ vector: z.array(z.number().finite().min(0.015).max(0.985)).length(7), steps: z.number().int().nonnegative(), alpha: z.number().finite().min(0).max(2), lambda: z.number().finite().min(0).max(2) });
export function stepSimulation(state: SimulationState, count = 1): SimulationState {
  const steps = z.number().int().min(1).max(100).parse(count);
  let vector = [...state.vector];
  for (let i=0;i<steps;i++) vector = stepFisherRao7DRK2(vector, Array(7).fill(0), state.vector, 0, 0, state.vector, { alpha: state.alpha, lambda: state.lambda, noise: 0, useFisherRao: true }, 0.035, true);
  return { ...state, vector, steps: state.steps + steps };
}
export function simulationSnapshot(state: SimulationState) {
  const v13 = projectVector7Dto13D(state.vector, "φs");
  return { ...state, axes: DIMS_7.map((d,i) => `${d.key}=${state.vector[i].toFixed(4)}`).join(' '), signature: buildCanonicalSignature13D(v13), variance: state.vector.reduce((s,v)=>s+(v-0.5)**2,0)/7 };
}
