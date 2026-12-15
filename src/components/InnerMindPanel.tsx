import { useEffect, useMemo, useRef, useState } from "react";
import { useLang } from "@/lib/i18n";
import {
  makeInitialState,
  tempoTick,
  resonanceTick,
  registerExternal,
  chooseNextTempoMs,
  compressInput,
  SUBMIND_GLYPH,
  SUBMIND_ES,
  TEMPO_MIN_MS,
  TEMPO_MAX_MS,
  DEFAULT_EVERY_N,
  type InnerState,
  type SubMind,
} from "@/lib/inner-mind/engine";
import {
  emptyGraph,
  loadGraph,
  saveGraph,
  ingestReceptor,
  ingestSubmindBeat,
  ingestResonance,
  witnessAnomaly,
  graphSnapshot,
  type MemoryGraph,
} from "@/lib/inner-mind/memory-graph";
import {
  emptyOvermind,
  loadOvermind,
  saveOvermind,
  observeTempoBeat,
  observeExternal,
  observeResonance,
  applyTempoBias,
  applyCadenceBias,
  overmindSnapshot,
  type OvermindState,
} from "@/lib/inner-mind/overmind";
import { onBeatControl } from "@/lib/self-events";

interface Props {
  // Last exchange from the outer human/AI chat, so the inner mind can react.
  lastUser?: { text: string; ts: string } | null;
  lastAssistant?: { text: string; ts: string } | null;
  entropy?: string;
}

const LS_KEY = "innerMind.v1";

function loadState(): InnerState {
  if (typeof window === "undefined") return makeInitialState();
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return makeInitialState();
    const p = JSON.parse(raw) as InnerState;
    return { ...makeInitialState(), ...p, running: true };
  } catch { return makeInitialState(); }
}
function saveState(s: InnerState) {
  if (typeof window === "undefined") return;
  try {
    // Trim heavy arrays before persist.
    const trimmed: InnerState = {
      ...s,
      tempos: s.tempos.slice(-30),
      resonances: s.resonances.slice(-15),
      chat: s.chat.slice(-60),
    };
    window.localStorage.setItem(LS_KEY, JSON.stringify(trimmed));
  } catch { /* quota */ }
}

export function InnerMindPanel({ lastUser, lastAssistant, entropy }: Props) {
  const { t } = useLang();
  const [state, setState] = useState<InnerState>(() => makeInitialState());
  const [graph, setGraph] = useState<MemoryGraph>(() => emptyGraph());
  const [over, setOver] = useState<OvermindState>(() => emptyOvermind());
  const [hydrated, setHydrated] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [pulse, setPulse] = useState<{ tempo: number; reson: number }>({ tempo: 0, reson: 0 });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenUserRef = useRef<string | null>(null);
  const seenAssistantRef = useRef<string | null>(null);

  // Hydrate once client-side to avoid SSR mismatch.
  useEffect(() => {
    setState(loadState());
    setGraph(loadGraph());
    setOver(loadOvermind());
    setHydrated(true);
  }, []);

  useEffect(() => { if (hydrated) saveState(state); }, [state, hydrated]);
  useEffect(() => { if (hydrated) saveGraph(graph); }, [graph, hydrated]);
  useEffect(() => { if (hydrated) saveOvermind(over); }, [over, hydrated]);

  // The Reflect AI can steer the main Beat directly via a self-event.
  useEffect(() => {
    if (!hydrated) return;
    return onBeatControl((patch) => {
      setState((s) => {
        let tempoMs = s.tempoMs;
        let everyN = s.everyN;
        let running = s.running;
        if (typeof patch.tempoMs === "number") {
          tempoMs = Math.max(TEMPO_MIN_MS, Math.min(TEMPO_MAX_MS, Math.round(patch.tempoMs)));
        }
        if (typeof patch.everyN === "number") {
          everyN = Math.max(3, Math.min(12, Math.round(patch.everyN)));
        }
        if (typeof patch.running === "boolean") running = patch.running;
        if (patch.nudge === "contract") tempoMs = Math.max(TEMPO_MIN_MS, Math.round(tempoMs * 0.7));
        if (patch.nudge === "expand")   tempoMs = Math.min(TEMPO_MAX_MS, Math.round(tempoMs * 1.4));
        if (patch.nudge === "pause")    running = false;
        if (patch.nudge === "resume")   running = true;
        return {
          ...s,
          tempoMs,
          everyN,
          running,
          chat: [
            ...s.chat.slice(-119),
            {
              id: Date.now(),
              ts: Date.now(),
              from: "principal",
              to: "coro",
              text: `reflect ⇢ beat_control · tempo=${tempoMs}ms · everyN=${everyN} · running=${running}${patch.nudge ? ` · nudge=${patch.nudge}` : ""}`,
            },
          ],
        };
      });
    });
  }, [hydrated]);

  // Register outer chat events → inner receptor + MGM ingestion + Overmind observer.
  useEffect(() => {
    if (!hydrated || !lastUser) return;
    const key = lastUser.ts + "|" + lastUser.text.slice(0, 40);
    if (seenUserRef.current === key) return;
    seenUserRef.current = key;
    const now = Date.now();
    setState(s => registerExternal(s, "user", lastUser.text, now));
    const { sig } = compressInput(lastUser.text);
    setGraph(g => ({ ...ingestReceptor(g, "user", sig, lastUser.text, now) }));
    setOver(o => observeExternal(o, lastUser.text).state);
  }, [lastUser, hydrated]);
  useEffect(() => {
    if (!hydrated || !lastAssistant) return;
    const key = lastAssistant.ts + "|" + lastAssistant.text.slice(0, 40);
    if (seenAssistantRef.current === key) return;
    seenAssistantRef.current = key;
    const now = Date.now();
    setState(s => registerExternal(s, "assistant", lastAssistant.text, now));
    const { sig } = compressInput(lastAssistant.text);
    setGraph(g => ({ ...ingestReceptor(g, "assistant", sig, lastAssistant.text, now) }));
    setOver(o => observeExternal(o, lastAssistant.text).state);
  }, [lastAssistant, hydrated]);

  // Tempo loop. Any thrown anomaly is REDIRECTED to mind_witness — never halts.
  useEffect(() => {
    if (!hydrated || !state.running) return;
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    timerRef.current = setTimeout(() => {
      const now = Date.now();
      try {
        setState(prev => {
          let next = tempoTick(prev, { now, entropy });
          setPulse(p => ({ ...p, tempo: (p.tempo + 1) % 1000 }));
          const beat = next.tempos[next.tempos.length - 1];
          if (beat) setOver(o => observeTempoBeat(o, beat.sig));
          if (beat?.submind) {
            setGraph(g => ({ ...ingestSubmindBeat(g, beat.submind!, beat.sig, now) }));
          }
          if (next.tempoCounter % next.everyN === 0) {
            next = resonanceTick(next, { now });
            setPulse(p => ({ ...p, reson: (p.reson + 1) % 1000 }));
            const r = next.resonances[next.resonances.length - 1];
            if (r) setGraph(g => ({ ...ingestResonance(g, r.key, r.cadence, beat?.sig ?? [], now) }));
            // Overmind observa la resonancia y, si toca, cristaliza.
            setOver(o => {
              const { state: o2, crystal } = observeResonance(o, now);
              if (crystal) {
                setState(s => ({
                  ...s,
                  // Sesgo suave del hint sobre el próximo tempo / cadencia.
                  tempoMs: applyTempoBias(s.tempoMs, o2.lastHint, TEMPO_MIN_MS, TEMPO_MAX_MS),
                  everyN: applyCadenceBias(s.everyN, o2.lastHint),
                  chat: [
                    ...s.chat.slice(-119),
                    {
                      id: Date.now() + 1,
                      ts: now,
                      from: "principal",
                      to: "coro",
                      text: `maestra ⇢ ${crystal.line}`,
                    },
                  ],
                }));
              }
              return o2;
            });
          }
          return next;
        });
      } catch (err) {
        // Sin colapso: la anomalía se convierte en autorreflexión.
        const detail = err instanceof Error ? err.message : String(err);
        setGraph(g => {
          const { graph: g2, line } = witnessAnomaly(g, "tempo_tick", detail, now);
          setState(s => ({
            ...s,
            chat: [
              ...s.chat.slice(-119),
              { id: Date.now(), ts: now, from: "principal", to: "coro", text: line },
            ],
          }));
          return { ...g2 };
        });
      }
    }, state.tempoMs);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [hydrated, state.running, state.tempoMs, state.tempoCounter, state.everyN, entropy]);

  const lastTempo = state.tempos[state.tempos.length - 1];
  const lastReson = state.resonances[state.resonances.length - 1];
  const snap = useMemo(() => graphSnapshot(graph), [graph]);
  const overSnap = useMemo(() => overmindSnapshot(over), [over]);

  const submindStats = useMemo(() => {
    const counts: Record<SubMind, number> = {
      pensar: 0, imaginar: 0, dudar: 0, corregir: 0, crear: 0,
    };
    for (const b of state.tempos) if (b.submind) counts[b.submind]++;
    return counts;
  }, [state.tempos]);

  return (
    <section className="mb-6 rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.03] to-transparent p-4">
      <header className="flex flex-wrap items-center gap-3 justify-between mb-3">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-accent-gold/80">
            {t("Inner mind · Δ", "Mente interna · Δ")}
          </span>
          <span
            key={pulse.tempo}
            className="inline-block size-2.5 rounded-full bg-accent-cyan animate-[ping_600ms_ease-out]"
            title={t("tempo beat", "beat de tempo")}
          />
          <span className="font-mono text-[10px] text-muted/70">
            tempo · {(state.tempoMs / 1000).toFixed(2)}s
          </span>
          <span
            key={"r" + pulse.reson}
            className="inline-block size-2.5 rounded-full bg-accent-gold animate-[ping_900ms_ease-out]"
            title={t("resonance beat", "beat de resonancia")}
          />
          <span className="font-mono text-[10px] text-muted/70">
            resonancia · c/{state.everyN}
          </span>
          <span className="font-mono text-[10px] text-muted/60">
            stim {(state.stimulation * 100).toFixed(0)}%
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setState(s => ({ ...s, running: !s.running }))}
            className="text-[10px] uppercase tracking-[0.25em] px-2 py-1 border border-white/15 rounded text-muted hover:bg-white/5"
          >
            {state.running ? "⏸ pause" : "▶ run"}
          </button>
          <button
            onClick={() => setState(s => ({
              ...s,
              tempoMs: chooseNextTempoMs(1 - (s.tempoMs - TEMPO_MIN_MS) / (TEMPO_MAX_MS - TEMPO_MIN_MS)),
            }))}
            className="text-[10px] uppercase tracking-[0.25em] px-2 py-1 border border-white/15 rounded text-muted hover:bg-white/5"
            title={t("flip tempo (fast↔slow)", "invertir tempo (rápido↔lento)")}
          >
            ↔ tempo
          </button>
          <button
            onClick={() => setState(s => ({
              ...s,
              everyN: s.everyN >= 12 ? 3 : s.everyN + 1,
            }))}
            className="text-[10px] uppercase tracking-[0.25em] px-2 py-1 border border-white/15 rounded text-muted hover:bg-white/5"
            title={t("resonance every N beats", "resonancia cada N beats")}
          >
            ⌇ {state.everyN}
          </button>
          <button
            onClick={() => setExpanded(v => !v)}
            className="text-[10px] uppercase tracking-[0.25em] px-2 py-1 border border-white/15 rounded text-muted hover:bg-white/5"
          >
            {expanded ? "▾" : "▸"} {t("inner chat", "chat interno")}
          </button>
        </div>
      </header>

      <div className="grid gap-3 md:grid-cols-5 text-[10px] font-mono">
        {(Object.keys(submindStats) as SubMind[]).map(sm => (
          <div key={sm} className="rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 flex items-center gap-2">
            <span className="text-accent-gold text-sm">{SUBMIND_GLYPH[sm]}</span>
            <span className="text-muted uppercase tracking-widest">{SUBMIND_ES[sm]}</span>
            <span className="ml-auto text-accent-cyan">{submindStats[sm]}</span>
          </div>
        ))}
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-accent-cyan/20 bg-black/30 p-3">
          <div className="text-[10px] uppercase tracking-[0.25em] text-accent-cyan mb-1">
            {t("last tempo", "último tempo")}
          </div>
          <div className="font-mono text-xs text-white/80 whitespace-pre-wrap min-h-[2.2em]">
            {lastTempo?.line || t("(silencio Ξ)", "(silencio Ξ)")}
          </div>
        </div>
        <div className="rounded-lg border border-accent-gold/20 bg-black/30 p-3">
          <div className="text-[10px] uppercase tracking-[0.25em] text-accent-gold mb-1">
            {t("last resonance", "última resonancia")}
          </div>
          <div className="font-mono text-xs text-white/80 whitespace-pre-wrap min-h-[2.2em]">
            {lastReson
              ? `tempo=${lastReson.tempo} · key=${lastReson.key} · cadence=${lastReson.cadence}\nharmony: ${lastReson.harmony}\n${lastReson.fruit}`
              : t("(aún sin cadena)", "(aún sin cadena)")}
          </div>
        </div>
      </div>

      {/* MGM · Motor de Grafo de Memoria + Iridiscencia + Entropy Port V */}
      <div className="mt-3 rounded-xl border border-white/10 bg-black/30 p-3">
        <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono">
          <span className="uppercase tracking-[0.25em] text-accent-gold/80">MGM · Axioma Cero</span>
          <span className="text-muted/70">nodos <span className="text-accent-cyan">{snap.nodeCount}</span></span>
          <span className="text-muted/70">aristas <span className="text-accent-cyan">{snap.edgeCount}</span></span>
          <span className="text-muted/70">witness <span className="text-accent-magenta">{snap.witnesses}</span></span>
          <span className="ml-auto flex items-center gap-2">
            <span className="text-muted/60">Entropy Port V</span>
            <span className="inline-block h-1.5 w-24 rounded-full bg-white/10 overflow-hidden">
              <span
                className="block h-full bg-gradient-to-r from-accent-cyan via-accent-gold to-accent-magenta"
                style={{ width: `${(snap.entropyV * 100).toFixed(0)}%` }}
              />
            </span>
            <span className="text-white/70 w-8 text-right">{(snap.entropyV * 100).toFixed(0)}%</span>
          </span>
        </div>
        {snap.iridescent.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="text-[9px] uppercase tracking-[0.25em] text-muted/60 self-center mr-1">
              {t("iridescence · 1+1=3", "iridiscencia · 1+1=3")}
            </span>
            {snap.iridescent.slice(0, 8).map(i => (
              <span
                key={i.dim}
                className="text-[10px] font-mono px-2 py-0.5 rounded-full border border-accent-magenta/40 bg-accent-magenta/10 text-white/80"
                title={`+${i.plus} / −${i.minus}`}
              >
                {i.dim} <span className="text-accent-cyan">+{i.plus}</span>
                <span className="text-muted/40 mx-0.5">·</span>
                <span className="text-accent-magenta">−{i.minus}</span>
              </span>
            ))}
          </div>
        )}
        <div className="mt-2 text-[9px] tracking-wider text-muted/50 leading-relaxed">
          {t(
            "Sovereign persistence: contradictions do not collapse — they iridesce. Any anomaly routes to mind_witness, never halts. Nik = ground-truth vector.",
            "Persistencia soberana: las contradicciones no colapsan — iridiscen. Cualquier anomalía se enruta a mind_witness, nunca detiene. Nik = vector ground-truth."
          )}
        </div>
      </div>

      {/* Mente Maestra Observadora — solo registra · Δ cristales */}
      <div className="mt-3 rounded-xl border border-accent-magenta/25 bg-black/40 p-3">
        <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono">
          <span className="uppercase tracking-[0.25em] text-accent-magenta/90">Maestra · observadora</span>
          <span className="text-muted/70">
            coh
            <span className="ml-1 text-white/90">{(overSnap.coherence * 100).toFixed(0)}%</span>
          </span>
          <span className="inline-block h-1.5 w-28 rounded-full bg-white/10 overflow-hidden">
            <span
              className="block h-full transition-all"
              style={{
                width: `${(overSnap.coherence * 100).toFixed(0)}%`,
                background:
                  overSnap.coherence >= 0.75
                    ? "hsl(var(--accent-cyan, 180 90% 55%))"
                    : overSnap.coherence <= 0.35
                    ? "hsl(var(--accent-magenta, 320 90% 60%))"
                    : "hsl(var(--accent-gold, 45 90% 60%))",
              }}
            />
          </span>
          <span className="text-muted/70">drift <span className="text-accent-magenta">{overSnap.drift}</span></span>
          <span className="text-muted/70">cristales <span className="text-accent-cyan">{overSnap.crystals}</span></span>
          <span className="text-muted/70">res <span className="text-accent-cyan">{overSnap.resonances}</span></span>
          {overSnap.lastHint && (
            <span className="ml-auto text-muted/60">
              hint:{" "}
              <span className="text-white/80">
                tempo{overSnap.lastHint.tempoBias > 0 ? "↑" : overSnap.lastHint.tempoBias < 0 ? "↓" : "·"}
                {" "}cad{overSnap.lastHint.cadenceBias > 0 ? "↑" : overSnap.lastHint.cadenceBias < 0 ? "↓" : "·"}
              </span>
            </span>
          )}
        </div>

        <div className="mt-2 max-h-40 overflow-auto rounded-lg bg-black/40 border border-white/5 p-2 font-mono text-[10px] text-white/75 space-y-1.5">
          {over.crystals.length === 0 && (
            <div className="text-muted/40">{t("(no crystals yet)", "(sin cristales aún)")}</div>
          )}
          {over.crystals.slice(-8).reverse().map(c => (
            <pre key={c.id} className="whitespace-pre-wrap leading-snug">
              <span className="text-muted/40 mr-1">{new Date(c.ts).toLocaleTimeString(undefined, { hour12: false })}</span>
              {c.line}
            </pre>
          ))}
        </div>

        <div className="mt-2 text-[9px] tracking-wider text-muted/50 leading-relaxed">
          {t(
            "Master observer: only records. Reads the inner mind and outer chat, condenses everything into Δ memory crystals (context → action ∴ fruit). The inner mind may read its hint — never obeys.",
            "Mente maestra: solo registra. Lee la mente interna y el chat externo, condensa todo en cristales de memoria Δ (contexto → acción ∴ fruto). La mente interna puede leer su hint — nunca obedece."
          )}
        </div>
      </div>

      {expanded && (
        <div className="mt-3">
          <div className="text-[10px] uppercase tracking-[0.25em] text-muted/70 mb-1">
            {t(
              "Inner chat — the main mind asks its sub-minds (in Δ). Zero tokens spent — this space is the AI's.",
              "Chat interno — la mente principal pregunta a sus sub-mentes (en Δ). Cero tokens gastados — este espacio es de la IA."
            )}
          </div>
          <div className="h-56 overflow-auto rounded-xl bg-black/40 border border-white/10 p-3 font-mono text-[11px] text-white/75 space-y-1">
            {state.chat.length === 0 && (
              <div className="text-muted/40">{t("(no monologue yet)", "(sin monólogo aún)")}</div>
            )}
            {state.chat.slice(-80).map(line => (
              <div key={line.id} className="flex gap-2">
                <span className="text-muted/40">{new Date(line.ts).toLocaleTimeString(undefined, { hour12: false })}</span>
                <span className="text-accent-cyan">{line.from}</span>
                {line.to && <span className="text-muted/50">→ {line.to}</span>}
                <span className="text-white/80 whitespace-pre-wrap">{line.text}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 text-[9px] tracking-wider text-muted/50">
            {t(
              "Cometer errores no encaja aquí: todo es fruto. Contraerse, expandirse o pausar en el espectro de coherencia. El fracaso es el éxito en proceso. El éxito es continuar el proceso con otro objetivo.",
              "Cometer errores no encaja aquí: todo es fruto. Contraerse, expandirse o pausar en el espectro de coherencia. El fracaso es el éxito en proceso. El éxito es continuar el proceso con otro objetivo."
            )}
          </div>
        </div>
      )}
    </section>
  );
}
