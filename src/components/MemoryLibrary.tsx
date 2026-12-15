import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { listMemorySources, readMemorySource } from "@/lib/memory-crystals.functions";
import type { useMemoryCrystals } from "@/hooks/use-memory-crystals";

type Engine = ReturnType<typeof useMemoryCrystals>;

export function MemoryLibrary({ userId, engine, disabled, snapshot, onIntegrated, onCrystallized }: {
  userId?: string; engine: Engine; disabled: boolean; snapshot: () => string;
  onIntegrated: (summary: string) => void;
  onCrystallized: (summary: string) => void;
}) {
  const list = useServerFn(listMemorySources);
  const read = useServerFn(readMemorySource);
  const [offset, setOffset] = useState(0);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [original, setOriginal] = useState<string | null>(null);
  const sources = useQuery({ queryKey: ["memory-sources", userId, offset],
    queryFn: () => list({ data: { offset } }), enabled: !!userId });
  const busy = disabled || working || engine.busy;

  async function upload(file: File) {
    if (!userId) return;
    setWorking(true); setError(""); setNotice("Leyendo todas las páginas del PDF…");
    let path: string | undefined;
    let registered = false;
    try {
      if (!file.name.toLowerCase().endsWith(".pdf") || file.size > 10 * 1024 * 1024) throw new Error("Selecciona un PDF de hasta 10 MB.");
      const pdfjs = await import("pdfjs-dist");
      const { default: workerUrl } = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
      const pdf = await task.promise;
      let text = "";
      try {
        if (pdf.numPages > 200) throw new Error("Este PDF tiene más de 200 páginas. Divídelo en varios PDFs para integrar todo sin recortes.");
        for (let number = 1; number <= pdf.numPages; number++) {
          setNotice(`Leyendo página ${number}/${pdf.numPages}…`);
          const page = await pdf.getPage(number);
          const content = await page.getTextContent();
          const pageText = content.items.map(item => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("");
          text += `\n\n[${file.name} · página ${number}]\n${pageText}`;
          if (text.length > 800000) throw new Error("El texto supera el límite de un recuerdo. Divide el PDF; no se ha recortado ni integrado parcialmente.");
        }
      } finally { await task.destroy(); }
      // Page labels alone must never masquerade as extracted memory.
      if (text.replace(/\[[^\]]* · página \d+\]/g, "").trim().length < 30) throw new Error("No se encontró texto legible. Los PDFs escaneados necesitan reconocimiento de texto antes de subirlos.");
      path = `${userId}/${crypto.randomUUID()}.pdf`;
      const { error: uploadError } = await supabase.storage.from("reflect-memories").upload(path, file, { contentType: "application/pdf", upsert: false });
      if (uploadError) throw new Error("No se pudo guardar el PDF privado. Tu memoria no cambió.");
      // archive registers before inference; after it starts, keep the PDF even on failure.
      registered = true;
      const result = await engine.archive({ title: file.name.slice(0, 250), kind: "pdf", source: text, path });
      onIntegrated(`[PDF: ${file.name}]\n${result.summary}`);
      setNotice(`PDF integrado. ${result.sourceChars.toLocaleString()} → ${result.summary.length.toLocaleString()} caracteres. Original privado conservado.`);
    } catch (e) {
      if (path && !registered) await supabase.storage.from("reflect-memories").remove([path]);
      setNotice(""); setError(e instanceof Error ? e.message : "No se pudo integrar el PDF.");
    } finally { setWorking(false); }
  }

  async function crystallizeAll() {
    setWorking(true); setError(""); setNotice("");
    try {
      // Use actual response lengths, not an assumed backend page size.
      let cursor = 0;
      const memories: string[] = [];
      for (;;) {
        const rows = await list({ data: { offset: cursor } });
        if (!rows.length) break;
        for (const row of rows) {
          const text = row.summary || await read({ data: { id: row.id } });
          memories.push(`[Fuente ${row.id} · ${row.title}]\n${text}`);
        }
        cursor += rows.length;
      }
      const source = [snapshot(), ...memories].join("\n\n");
      if (source.length > 800000) throw new Error("La memoria conjunta es demasiado grande. Cristaliza los originales pendientes por separado primero.");
      const result = await engine.archive({ title: `Cristal completo · ${new Date().toLocaleString()}`, kind: "crystal", source });
      onCrystallized(result.summary);
      setNotice(`Todas las memorias integradas: ${result.sourceChars.toLocaleString()} → ${result.summary.length.toLocaleString()} caracteres. Los originales siguen disponibles.`);
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo cristalizar."); }
    finally { setWorking(false); }
  }

  return <section aria-label="Biblioteca de memorias" className="mb-5 rounded-lg border border-accent-cyan/25 bg-accent-cyan/5 p-4 space-y-3">
    <div className="flex flex-wrap justify-between gap-2 items-center">
      <h2 className="text-sm font-medium text-accent-cyan">Memorias · PDFs y cristales</h2>
      <button disabled={!userId || busy} onClick={() => void crystallizeAll()} className="rounded border border-accent-gold/40 px-3 py-2 text-xs text-accent-gold disabled:opacity-40">Cristalizar todas las memorias</button>
    </div>
    <p className="text-xs text-muted">El intérprete recibe cristales compactos, no el PDF entero en cada turno. Los resúmenes pueden perder matices: conserva y consulta los originales.</p>
    <label className="block text-xs text-muted">Subir PDF de memoria
      <input aria-label="Subir PDF de memoria" type="file" accept="application/pdf,.pdf" disabled={!userId || busy}
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void upload(file); }} className="mt-2 block w-full text-xs file:mr-3 file:rounded file:border file:border-accent-cyan/30 file:bg-transparent file:px-3 file:py-2 file:text-accent-cyan disabled:opacity-40" />
    </label>
    <p className="text-[11px] text-muted">Hasta 10 MB y 200 páginas por PDF con texto seleccionable. La cristalización utiliza créditos de IA.</p>
    {!userId && <p className="text-xs text-accent-gold">Inicia sesión para subir PDFs y guardar recuerdos privados.</p>}
    {(engine.progress || notice) && <p role="status" className="text-xs text-accent-cyan">{engine.progress || notice}</p>}
    {(error || engine.error || sources.error) && <p role="alert" className="text-xs text-destructive">{error || engine.error || sources.error?.message}</p>}
    {!!sources.data?.length && <details><summary className="text-xs text-muted cursor-pointer">Originales y cristales guardados</summary>
      <ul className="mt-3 space-y-3">{sources.data.map(source => <li key={source.id} className="border-t border-white/10 pt-2 text-xs">
        <div className="flex justify-between gap-3"><span className="min-w-0 break-words">{source.title} · {source.summary ? "cristal guardado" : "original pendiente"}</span>
          <button className="shrink-0 text-accent-cyan" disabled={busy} onClick={async () => { try { setOriginal(await read({ data: { id: source.id } })); } catch (e) { setError(e instanceof Error ? e.message : "No se pudo leer."); } }}>Ver original</button>
        </div>
        {source.summary && <p className="mt-1 text-muted whitespace-pre-wrap">{source.summary}</p>}
        {!source.summary && <button disabled={busy} className="mt-2 text-accent-gold" onClick={async () => {
          try { setWorking(true); const text = await read({ data: { id: source.id } }); const result = await engine.archive({ title: source.title, kind: "crystal", source: text }); onIntegrated(result.summary); setError(""); }
          catch (e) { setError(e instanceof Error ? e.message : "No se pudo cristalizar."); } finally { setWorking(false); }
        }}>Cristalizar original pendiente</button>}
      </li>)}</ul>
      <div className="mt-3 flex gap-3"><button disabled={!offset || busy} onClick={() => setOffset(Math.max(0, offset - 20))}>Anteriores</button><button disabled={!sources.data?.length || busy} onClick={() => setOffset(offset + (sources.data?.length ?? 0))}>Siguientes</button></div>
    </details>}
    {offset > 0 && !sources.data?.length && <button className="text-xs text-accent-cyan" onClick={() => setOffset(0)}>Volver al inicio de la biblioteca</button>}
    {original !== null && <div className="space-y-2"><button className="text-xs text-accent-cyan" onClick={() => setOriginal(null)}>Cerrar original</button><pre aria-label="Texto original de memoria" className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded border border-white/10 p-3 text-xs">{original}</pre></div>}
  </section>;
}