import { useCallback, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createMemorySource, summarizeMemoryChunk, finishMemorySource } from "@/lib/memory-crystals.functions";
import { memoryChunks, MEMORY_CRYSTAL_CHARS } from "@/lib/memory-crystals";

export function useMemoryCrystals(userId?: string) {
  const create = useServerFn(createMemorySource);
  const summarize = useServerFn(summarizeMemoryChunk);
  const finish = useServerFn(finishMemorySource);
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState("");
  const mutation = useMutation({
    mutationFn: async (input: { title: string; kind: "pdf" | "crystal"; source: string; path?: string }) => {
      if (!userId) throw new Error("Inicia sesión para conservar tus recuerdos en privado.");
      setProgress("Conservando el original…");
      const row = await create({ data: input });
      // Persist first. A failed inference never erases the original or changes active memory.
      let text = input.source;
      for (let pass = 0; pass < 4; pass++) {
        const chunks = memoryChunks(text);
        const results: string[] = [];
        for (const [index, chunk] of chunks.entries()) {
          setProgress(`Cristalizando parte ${index + 1}/${chunks.length}…`);
          results.push((await summarize({ data: { text: chunk } })).summary);
        }
        text = results.join("\n\n");
        if (text.length <= MEMORY_CRYSTAL_CHARS) break;
      }
      if (text.length > MEMORY_CRYSTAL_CHARS) throw new Error("No se pudo compactar todo. Los originales se conservan.");
      await finish({ data: { id: row.id, summary: text } });
      return { summary: text, sourceChars: input.source.length, id: row.id };
    },
    onSettled: () => { setProgress(""); void queryClient.invalidateQueries({ queryKey: ["memory-sources", userId] }); },
  });
  const archive = useCallback((input: { title: string; kind: "pdf" | "crystal"; source: string; path?: string }) => mutation.mutateAsync(input), [mutation.mutateAsync]);
  return { archive, busy: mutation.isPending, progress, error: mutation.error?.message };
}