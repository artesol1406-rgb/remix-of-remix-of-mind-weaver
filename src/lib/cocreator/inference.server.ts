import { streamChatCompletion } from '@lovable.dev/ai-gateway';
import { LOCAL_MODEL } from './local-endpoint';

export type WireMessage = { role: 'user' | 'assistant'; content: string };

// Lovable AI. Streamed and read to the end so long generations do not hit a buffered timeout.
export async function completeCloud(system: string | null, messages: WireMessage[]): Promise<string> {
  const stream = await streamChatCompletion({
    model: 'google/gemini-3-flash-preview',
    messages: [...(system ? [{ role: 'system' as const, content: system }] : []), ...messages],
  });
  let text = '';
  for await (const event of stream) {
    if ('choices' in event) for (const choice of event.choices) text += choice.delta.content ?? '';
  }
  if (!text.trim()) throw new Error('La IA no devolvió texto. Tu conversación se conserva.');
  return text;
}

// The human's own Ollama model behind a tunnel. Throws when the tunnel is down
// or the model answers nothing, so the caller can fall back to Lovable AI.
export async function completeLocal(endpoint: string, system: string, messages: WireMessage[]): Promise<string> {
  // Liveness probe only: a dead tunnel must fail fast. Generation itself is never timed out.
  const probe = await fetch(`${endpoint}/api/tags`, { signal: AbortSignal.timeout(6000) });
  if (!probe.ok) throw new Error(`modelo local no disponible (${probe.status})`);
  const res = await fetch(`${endpoint}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: LOCAL_MODEL,
      stream: false,
      options: { num_ctx: 8192 },
      messages: [{ role: 'system', content: system }, ...messages],
    }),
  });
  if (!res.ok) throw new Error(`modelo local respondió ${res.status}`);
  const body: unknown = await res.json().catch(() => null);
  const content = (body as { message?: { content?: unknown } } | null)?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('modelo local sin texto');
  return content;
}
