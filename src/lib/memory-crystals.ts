export const MEMORY_CHUNK_CHARS = 24000;
export const MEMORY_CRYSTAL_CHARS = 6000;

// Every character is covered; chunking never silently drops older memories.
export function memoryChunks(text: string): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += MEMORY_CHUNK_CHARS) chunks.push(text.slice(i, i + MEMORY_CHUNK_CHARS));
  return chunks;
}

export function validateCrystal(source: string, summary: string): string {
  const clean = summary.trim();
  if (!clean || clean.length > MEMORY_CRYSTAL_CHARS || clean.length >= source.length) {
    throw new Error("No se obtuvo un cristal más compacto. El original sigue guardado; puedes reintentarlo.");
  }
  return clean;
}

export function memorySnapshot(state: {
  messages: Array<{ role: string; content: string; ts: string }>;
  memory: string; journal: string; selfTalk: string; memoryHistory: string;
}): string {
  return [
    `MEMORIA\n${state.memory}`, `DIARIO\n${state.journal}`,
    `MONÓLOGO\n${state.selfTalk}`, `VERSIONES ANTERIORES\n${state.memoryHistory}`,
    `CONVERSACIÓN\n${state.messages.map(m => `[${m.ts}] ${m.role}: ${m.content}`).join("\n\n")}`,
  ].join("\n\n");
}

export function needsCrystal(messageCount: number, covered: number, memoryChars: number): boolean {
  return messageCount - 12 - covered >= 12 || memoryChars > 16000;
}