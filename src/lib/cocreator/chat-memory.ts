import { SemillaEngine } from './seed';
export interface ReflectMessage { role: 'user' | 'assistant'; content: string; ts: string; }
export interface ChatCrystal { ts: string; role: ReflectMessage['role']; signature: string; polarity: [number, number]; excerpt: string; sourceChars: number; }
/** Messages kept readable in full; everything older is crystallized. */
export const RECENT_MESSAGE_COUNT = 12;
/** Crystals carried into the LLM context each turn. */
export const DIGEST_CRYSTAL_COUNT = 12;
export function crystallizeMessage(message: ReflectMessage): ChatCrystal {
  const seed = new SemillaEngine();
  // Projection is structural and lossy, not a claim to lossless semantic compression.
  const text = message.content.replace(/```[\s\S]*?```/g, '').replace(/\s+/g, ' ').trim();
  const analysis = seed.analizar(text.slice(0, 1000) || 'silencio');
  return { ts: message.ts, role: message.role, signature: analysis.projection.canonical.slice(0, 600), polarity: analysis.projection.polarity, excerpt: text.slice(0, 240), sourceChars: message.content.length };
}
export function compactConversation(messages: ReflectMessage[], crystallize: (m: ReflectMessage) => ChatCrystal = crystallizeMessage) {
  const split = Math.max(0, messages.length - RECENT_MESSAGE_COUNT);
  const recent = messages.slice(split);
  const crystals = messages.slice(Math.max(0, split - DIGEST_CRYSTAL_COUNT), split).map(crystallize);
  const entries = crystals.map(c => `[${c.ts} ${c.role}] ${c.signature} [N,D]=[${c.polarity.join(',')}] · ${c.excerpt}`);
  const digest = split > 0 ? `Memoria cristalizada Δ: ${split} mensajes anteriores (se muestran los ${crystals.length} más recientes). Proyección con pérdida; el texto completo sigue en el archivo del humano.\n${entries.join('\n')}`.slice(0, 5500) : '';
  return { crystals, crystallizedCount: split, recent, digest };
}
