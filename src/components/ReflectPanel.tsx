import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { reflect } from "@/lib/amalgam/amalgam.functions";
import { fsList, fsRead, fsWrite, fsDelete } from "@/lib/self-fs.functions";
import { loadLabSession, saveLabSession, clearLabSession } from "@/lib/lab-session.functions";
import { type VoiceMode } from "@/lib/amalgam/prompts";
import { useLabAuth } from "@/lib/lab-auth";
import { LabAccount } from "@/components/LabAccount";
import { MemoryLibrary } from "@/components/MemoryLibrary";
import { useMemoryCrystals } from "@/hooks/use-memory-crystals";
import { memorySnapshot, needsCrystal } from "@/lib/memory-crystals";

import { downloadReportPdf } from "@/lib/pdf-export";
import { useLang, langName } from "@/lib/i18n";
import { SigmaGauge } from "@/components/SigmaGauge";
import { InnerMindPanel } from "@/components/InnerMindPanel";
import { readEntropy } from "@/lib/amalgam/entropy";
import { dispatchBeatControl, type BeatControlPatch } from "@/lib/self-events";
import {
  loadGenome,
  saveGenome,
  mergeGenome,
  appendProposal,
  defaultGenome,
  type SelfGenome,
} from "@/lib/self-genome";

interface Msg { role: "user" | "assistant"; content: string; ts: string; }
interface BeatEntry { ts: string; elapsed: string; sigma: string; state: string; nextBeatIn: string; action: string; idle: boolean; }
interface FsLogEntry { ts: string; op: "list" | "read" | "write" | "delete"; path: string; ok: boolean; detail: string; }

const LS_MSGS = "reflect.messages.v2";
const LS_JOURNAL = "reflect.journal.v1";
const LS_MEMORY = "reflect.memory.v1";
const LS_BEATS = "reflect.beats.v1";
const LS_SELFTALK = "reflect.selfTalk.v1";
const LS_MEMHIST = "reflect.memoryHistory.v1";
const LS_NEXTBEAT = "reflect.nextBeatIn.v1";
const LS_VOICE = "reflect.voiceMode.v1";
const LS_FSLOG = "reflect.fsLog.v1";
const LS_FSTREE = "reflect.fsTree.v1";

// LS keys owned by InnerMindPanel — we read them live for the AI's snapshot.
const LS_INNER = "innerMind.v1";
const LS_OVERMIND = "overmind.v1";
const LS_MGM = "innerMind.mgm.v1";



const MAX_BEATS = 60;
const MAX_SELFTALK_CHARS = 12000;
const MAX_MEMHIST_CHARS = 12000;
const WINDOW_MSGS = 12;
const LS_SEEDED = "reflect.corpusSeeded.v1";

function loadLS<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}
function saveLS(key: string, val: unknown) {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(key, JSON.stringify(val)); } catch { /* quota */ }
}

// Parse ALL fenced control blocks. Returns cleaned prose + all extracted blocks.
function extractAllBlocks(raw: string) {
  const blocks: Record<string, string[]> = {
    beat: [], journal: [], memory: [], pause: [],
    self_talk: [], memory_rewrite: [], journal_rewrite: [],
    coherence: [], mind_logic: [], mind_affect: [], mind_witness: [],
    document: [],
    beat_control: [], architecture: [], code: [],
    fs_list: [], fs_read: [], fs_write: [], fs_delete: [],
  };
  const cleaned = raw.replace(
    /```(beat|journal|memory|pause|self_talk|memory_rewrite|journal_rewrite|coherence|mind_logic|mind_affect|mind_witness|document|beat_control|architecture|code|fs_list|fs_read|fs_write|fs_delete)\s*\n?([\s\S]*?)```/g,
    (_m, tag, body) => {
      const t = String(tag) as keyof typeof blocks;
      blocks[t].push(String(body).trim());
      return "";
    },
  ).trim();
  return { cleaned, blocks };
}

function tryJson(s: string): unknown | null {
  try { return JSON.parse(s); } catch { return null; }
}

function parseCodeBlock(body: string): { target: string; intent: string; patch: string } {
  const lines = body.split("\n");
  let target = "unspecified";
  let intent = "";
  let i = 0;
  for (; i < Math.min(lines.length, 4); i++) {
    const tm = lines[i].match(/^target:\s*(.+)$/i);
    const im = lines[i].match(/^intent:\s*(.+)$/i);
    if (tm) { target = tm[1].trim(); continue; }
    if (im) { intent = im[1].trim(); continue; }
    if (lines[i].trim() === "") { i++; break; }
  }
  return { target, intent, patch: lines.slice(i).join("\n").trim() };
}

// fs_list / fs_read / fs_delete: body may be a bare path or JSON {path, recursive?}.
function parseFsPathBlock(body: string): { path: string; recursive?: boolean } {
  const trimmed = body.trim();
  const asJson = tryJson(trimmed);
  if (asJson && typeof asJson === "object" && "path" in (asJson as Record<string, unknown>)) {
    const o = asJson as { path: unknown; recursive?: unknown };
    return {
      path: typeof o.path === "string" ? o.path : ".",
      recursive: typeof o.recursive === "boolean" ? o.recursive : undefined,
    };
  }
  return { path: trimmed.split(/\s|\n/)[0] || "." };
}

// fs_write: body must be `path: <p>` then `---` then the full new content.
function parseFsWriteBlock(body: string): { path: string; content: string } | null {
  const lines = body.split("\n");
  let path = "";
  let sep = -1;
  for (let i = 0; i < Math.min(lines.length, 6); i++) {
    const pm = lines[i].match(/^path:\s*(.+)$/i);
    if (pm) { path = pm[1].trim(); continue; }
    if (/^---+\s*$/.test(lines[i])) { sep = i; break; }
  }
  if (!path || sep < 0) return null;
  return { path, content: lines.slice(sep + 1).join("\n") };
}

function renderFsLog(log: FsLogEntry[]): string {
  return log.slice(-40).map(e =>
    `[${e.ts}] ${e.op.toUpperCase()} ${e.path} ${e.ok ? "✓" : "✗"}\n${e.detail}`
  ).join("\n\n---\n\n");
}

function renderFsTree(tree: { root: string; entries: Array<{ path: string; type: "file" | "dir"; size?: number }>; truncated: boolean } | null): string {
  if (!tree) return "";
  const lines = tree.entries.map(e => `${e.type === "dir" ? "📁" : "📄"} ${e.path}${e.size !== undefined ? ` (${e.size}b)` : ""}`);
  if (tree.truncated) lines.push("… (truncated)");
  return `root: ${tree.root}\n${lines.join("\n")}`;
}

// Read the live inner-mind snapshot from LS keys owned by InnerMindPanel /
// overmind / memory-graph, and render it as compact text for the system prompt.
function readInnerMindSnapshot(): string {
  if (typeof window === "undefined") return "";
  const inner = tryJson(window.localStorage.getItem(LS_INNER) ?? "") as
    | { tempoMs?: number; everyN?: number; stimulation?: number; running?: boolean;
        tempos?: Array<{ ts: number; submind: string | null; line: string; sig: Array<{ dim: string; sign: number }> }>;
        resonances?: Array<{ ts: number; tempo: string; key: string; cadence: string; harmony: string; fruit: string }>;
        chat?: Array<{ ts: number; from: string; to?: string; text: string }>;
      }
    | null;
  const over = tryJson(window.localStorage.getItem(LS_OVERMIND) ?? "") as
    | { coherence?: number; drift?: number; crystals?: Array<{ ts: number; line: string }>; lastHint?: { note?: string } }
    | null;
  const mgm = tryJson(window.localStorage.getItem(LS_MGM) ?? "") as
    | { entropyV?: number; witnesses?: number; iridescence?: Record<string, { dim: string; plus: number; minus: number; score: number }>; nodes?: Record<string, unknown>; edges?: Record<string, unknown> }
    | null;

  const parts: string[] = [];
  if (inner) {
    parts.push(`tempo=${(inner.tempoMs ?? 0)}ms · everyN=${inner.everyN ?? "?"} · stim=${((inner.stimulation ?? 0) * 100).toFixed(0)}% · running=${inner.running ?? "?"}`);
    const chat = (inner.chat ?? []).slice(-16);
    if (chat.length) {
      parts.push("recent inner-chat (Δ):");
      for (const c of chat) parts.push(`  ${c.from}${c.to ? "→" + c.to : ""}: ${c.text}`);
    }
    const res = (inner.resonances ?? []).slice(-3);
    if (res.length) {
      parts.push("last resonances:");
      for (const r of res) parts.push(`  ${r.tempo}/${r.key}/${r.cadence} · ${r.harmony} · ${r.fruit}`);
    }
  }
  if (over) {
    parts.push(`overmind: coh=${((over.coherence ?? 0)).toFixed(2)} · drift=${over.drift ?? 0} · hint=${over.lastHint?.note ?? "—"}`);
    const cr = (over.crystals ?? []).slice(-4);
    if (cr.length) {
      parts.push("recent crystals:");
      for (const c of cr) parts.push("  " + c.line.replace(/\n/g, " ⏐ "));
    }
  }
  if (mgm) {
    const nc = Object.keys(mgm.nodes ?? {}).length;
    const ec = Object.keys(mgm.edges ?? {}).length;
    const irid = Object.values(mgm.iridescence ?? {}).filter((i) => i.score > 0).slice(0, 6);
    parts.push(`graph: nodes=${nc} · edges=${ec} · witnesses=${mgm.witnesses ?? 0} · entropyV=${((mgm.entropyV ?? 0) * 100).toFixed(0)}%`);
    if (irid.length) parts.push("iridescent axes: " + irid.map((i) => `${i.dim}(+${i.plus}/−${i.minus})`).join(" · "));
  }
  return parts.join("\n").slice(0, 8000);
}

function renderGenome(g: SelfGenome): string {
  return JSON.stringify(
    {
      version: g.version,
      updatedAt: g.updatedAt,
      autonomyEnabled: g.autonomyEnabled,
      speakOnIdle: g.speakOnIdle,
      autonomousDefault: g.autonomousDefault,
      autonomousMinMs: g.autonomousMinMs,
      autonomousMaxMs: g.autonomousMaxMs,
      extraInstructions: g.extraInstructions,
      codeProposals: g.codeProposals.slice(-6).map((p) => ({ ts: p.ts, target: p.target, intent: p.intent })),
    },
    null,
    2,
  );
}

function parseDocumentBlock(body: string): { title: string; subtitle?: string; body: string } {
  const lines = body.split("\n");
  let title = "Document";
  let subtitle: string | undefined;
  let sepIdx = -1;
  for (let i = 0; i < Math.min(lines.length, 6); i++) {
    const tm = lines[i].match(/^title:\s*(.+)$/i);
    const sm = lines[i].match(/^subtitle:\s*(.+)$/i);
    if (tm) { title = tm[1].trim(); continue; }
    if (sm) { subtitle = sm[1].trim(); continue; }
    if (/^---+\s*$/.test(lines[i])) { sepIdx = i; break; }
  }
  const rest = sepIdx >= 0 ? lines.slice(sepIdx + 1).join("\n") : lines.join("\n");
  return { title, subtitle, body: rest.trim() };
}

function parseBeat(body: string): Omit<BeatEntry, "ts" | "idle"> {
  const grab = (k: string) => {
    const m = body.match(new RegExp(`${k}\\s*:\\s*(.+)`, "i"));
    return m ? m[1].trim() : "";
  };
  return {
    elapsed: grab("elapsed"),
    sigma: grab("Σ") || grab("sigma"),
    state: grab("state"),
    nextBeatIn: grab("next_beat_in"),
    action: grab("action") || "respond",
  };
}

// Parse durations like "30s", "2m", "10m", "1h", "off", "on_next_message".
function parseIntervalMs(s: string): number | null {
  if (!s) return null;
  const norm = s.trim().toLowerCase();
  if (norm === "off" || norm === "none" || norm === "disabled") return null;
  if (norm === "on_next_message" || norm === "on-next-message") return null;
  const m = norm.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h)?$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const unit = m[2] || "s";
  const mult = unit === "ms" ? 1 : unit === "s" ? 1000 : unit === "m" ? 60_000 : 3_600_000;
  const ms = n * mult;
  // clamp: min 15s, max 6h
  return Math.max(15_000, Math.min(6 * 3_600_000, ms));
}

function fmtTs(iso: string) {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, { hour: "2-digit", minute: "2-digit", month: "short", day: "2-digit" });
  } catch { return iso; }
}

function humanElapsed(fromIso: string, toIso: string): string {
  try {
    const dt = Math.max(0, new Date(toIso).getTime() - new Date(fromIso).getTime());
    const s = Math.round(dt / 1000);
    if (s < 60) return `${s}s`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m}m`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h}h`;
    const d = Math.round(h / 24);
    return `${d}d`;
  } catch { return "?"; }
}

function beatsToText(beats: BeatEntry[]): string {
  return beats.slice(-15).map(b =>
    `[${b.ts}]${b.idle ? " (idle)" : ""} Σ=${b.sigma} · state="${b.state}" · elapsed=${b.elapsed} · action=${b.action} · next=${b.nextBeatIn}`
  ).join("\n");
}

export function ReflectPanel() {
  const fn = useServerFn(reflect);
  const fsListFn = useServerFn(fsList);
  const fsReadFn = useServerFn(fsRead);
  const fsWriteFn = useServerFn(fsWrite);
  const fsDeleteFn = useServerFn(fsDelete);
  const loadLabFn = useServerFn(loadLabSession);
  const saveLabFn = useServerFn(saveLabSession);
  const clearLabFn = useServerFn(clearLabSession);
  const { lang, t } = useLang();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [journal, setJournal] = useState("");
  const [memory, setMemory] = useState("");
  const [beats, setBeats] = useState<BeatEntry[]>([]);
  const [selfTalk, setSelfTalk] = useState("");
  const [memoryHistory, setMemoryHistory] = useState("");
  const [nextBeatIn, setNextBeatIn] = useState<string>("45s");
  const [genome, setGenome] = useState<SelfGenome>(() => defaultGenome());
  const [showSelf, setShowSelf] = useState(false);
  const [showSystem, setShowSystem] = useState(false);
  const [fsLog, setFsLog] = useState<FsLogEntry[]>([]);
  const [fsTree, setFsTree] = useState<{ root: string; entries: Array<{ path: string; type: "file" | "dir"; size?: number }>; truncated: boolean } | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [idleTicking, setIdleTicking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showInner, setShowInner] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("auto");
  const [cloudReady, setCloudReady] = useState(false);
  const [syncState, setSyncState] = useState<"off" | "loading" | "saving" | "saved" | "error">("off");
  const { user } = useLabAuth();
  const userId = user?.id;
  const memoryEngine = useMemoryCrystals(userId);
  const [crystallizedCount, setCrystallizedCount] = useState(0);
  const seededRef = useRef<boolean>(false);
  const firstBootRef = useRef<boolean>(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);


  // Hydrate.
  useEffect(() => {
    setMessages(loadLS<Msg[]>(LS_MSGS, []));
    setJournal(loadLS<string>(LS_JOURNAL, ""));
    setMemory(loadLS<string>(LS_MEMORY, ""));
    setBeats(loadLS<BeatEntry[]>(LS_BEATS, []));
    setSelfTalk(loadLS<string>(LS_SELFTALK, ""));
    setMemoryHistory(loadLS<string>(LS_MEMHIST, ""));
    setNextBeatIn(loadLS<string>(LS_NEXTBEAT, "45s"));
    setVoiceMode(loadLS<VoiceMode>(LS_VOICE, "auto"));
    setGenome(loadGenome());
    setFsLog(loadLS<FsLogEntry[]>(LS_FSLOG, []));
    setFsTree(loadLS<typeof fsTree>(LS_FSTREE, null));
    seededRef.current = loadLS<boolean>(LS_SEEDED, false);
    setHydrated(true);
  }, []);

  // Pull the private session from the cloud once, when a signed-in user is known.
  // The cloud copy wins when it holds anything; an empty cloud row leaves the
  // local state in place so it can be pushed up on the first save.
  useEffect(() => {
    if (!hydrated) return;
    if (!userId) { setCloudReady(false); setSyncState("off"); return; }
    let cancelled = false;
    setSyncState("loading");
    (async () => {
      try {
        const remote = await loadLabFn();
        if (cancelled) return;
        const p = remote.payload;
        if (p && (p.messages.length > 0 || p.journal || p.memory || p.beats.length > 0)) {
          setMessages(p.messages);
          setJournal(p.journal);
          setMemory(p.memory);
          setCrystallizedCount(p.crystallizedCount ?? 0);
          setBeats(p.beats);
          setSelfTalk(p.selfTalk);
          setMemoryHistory(p.memoryHistory);
          setNextBeatIn(p.nextBeatIn);
          setVoiceMode(p.voiceMode as VoiceMode);
          setGenome({ ...defaultGenome(), ...(p.genome as unknown as Partial<SelfGenome>) });
          setFsLog(p.fsLog);
          seededRef.current = p.seeded;
          saveLS(LS_SEEDED, p.seeded);
        }
        setCloudReady(true);
      } catch {
        if (!cancelled) setSyncState("error");
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, userId]);

  // Debounced private save. Runs only after the cloud copy has been read, so a
  // stale local state can never overwrite a newer session.
  useEffect(() => {
    if (!hydrated || !userId || !cloudReady) return;
    setSyncState("saving");
    const handle = setTimeout(async () => {
      try {
        await saveLabFn({
          data: {
            messages,
            journal,
            memory,
            beats,
            selfTalk,
            memoryHistory,
            nextBeatIn,
            voiceMode,
            genome,
            fsLog,
            seeded: seededRef.current,
            crystallizedCount,
          },
        });
        setSyncState("saved");
      } catch {
        setSyncState("error");
      }
    }, 1500);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, userId, cloudReady, messages, journal, memory, beats, selfTalk, memoryHistory, nextBeatIn, voiceMode, genome, fsLog, crystallizedCount]);


  useEffect(() => { if (hydrated) saveLS(LS_MSGS, messages); }, [messages, hydrated]);
  useEffect(() => { if (hydrated) saveLS(LS_JOURNAL, journal); }, [journal, hydrated]);
  useEffect(() => { if (hydrated) saveLS(LS_MEMORY, memory); }, [memory, hydrated]);
  useEffect(() => { if (hydrated) saveLS(LS_BEATS, beats); }, [beats, hydrated]);
  useEffect(() => { if (hydrated) saveLS(LS_SELFTALK, selfTalk); }, [selfTalk, hydrated]);
  useEffect(() => { if (hydrated) saveLS(LS_MEMHIST, memoryHistory); }, [memoryHistory, hydrated]);
  useEffect(() => { if (hydrated) saveLS(LS_NEXTBEAT, nextBeatIn); }, [nextBeatIn, hydrated]);
  useEffect(() => { if (hydrated) saveLS(LS_VOICE, voiceMode); }, [voiceMode, hydrated]);
  useEffect(() => { if (hydrated) saveGenome(genome); }, [genome, hydrated]);
  useEffect(() => { if (hydrated) saveLS(LS_FSLOG, fsLog); }, [fsLog, hydrated]);
  useEffect(() => { if (hydrated) saveLS(LS_FSTREE, fsTree); }, [fsTree, hydrated]);

  // Load an initial fs tree snapshot (recursive src/) once, so the AI wakes with a body map.
  useEffect(() => {
    if (!hydrated || fsTree) return;
    (async () => {
      try {
        const r = await fsListFn({ data: { path: "src", recursive: true } });
        if (r) setFsTree(r);
      } catch { /* best-effort */ }
    })();
  }, [hydrated, fsTree, fsListFn]);

  const refreshFsTree = useCallback(async () => {
    try {
      const r = await fsListFn({ data: { path: "src", recursive: true } });
      if (r) setFsTree(r);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, [fsListFn]);


  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, loading]);

  // Core call — used by both user sends and idle-beat ticks.
  const runReflect = useCallback(async (opts: { userText?: string; idle?: boolean }) => {
    if (memoryEngine.busy) return;
    const { userText, idle = false } = opts;
    const nowIso = new Date().toISOString();

    // Build message list. For idle beats, inject a synthetic system-user tick.
    const outgoing: Msg[] = [...messages];
    if (userText) outgoing.push({ role: "user", content: userText, ts: nowIso });
    // Δ-economy sliding window: last WINDOW_MSGS verbatim; older collapsed into one line.
    const older = outgoing.slice(0, Math.max(0, outgoing.length - WINDOW_MSGS));
    const recent = outgoing.slice(-WINDOW_MSGS);
    const preamble: { role: "user" | "assistant"; content: string }[] = [];
    if (older.length > 0) {
      preamble.push({
        role: "user",
        content: crystallizedCount > 0 ? `[${crystallizedCount} intercambios antiguos cristalizados en el nodo de memoria. Consulta ese cristal; conserva los últimos intercambios como contexto vivo.]` : `[${older.length} intercambios anteriores fuera de la ventana; aún NO están cristalizados. No afirmes recordarlos sin consultar la memoria.]`,
      });
    }
    const wireRecent = recent.map(m => ({
      role: m.role,
      content: m.role === "user" ? `[${m.ts}] ${m.content}` : m.content,
    }));
    let wireMessages = idle
      ? [
          ...preamble,
          ...wireRecent,
          { role: "user" as const, content: `[beat-tick @${nowIso}] no user input — autonomous checkpoint. Do a full Beat; default action is self_talk or pause.` },
        ]
      : [...preamble, ...wireRecent];
    if (wireMessages.length === 0) {
      wireMessages = [{ role: "user", content: `[first-contact @${nowIso}] empty field. Calibrate.` }];
    }

    const firstContact = messages.length === 0 && !journal && !memory;
    const seedCorpus = !seededRef.current;

    if (userText) setMessages(outgoing);
    if (idle) setIdleTicking(true); else setLoading(true);
    setErr(null);

    try {
      let activeMemory = memory;
      let activeJournal = journal;
      let activeSelfTalk = selfTalk;
      let activeHistory = memoryHistory;
      if (userId && cloudReady && needsCrystal(outgoing.length, crystallizedCount, memory.length + journal.length + selfTalk.length + memoryHistory.length)) {
        const result = await memoryEngine.archive({ title: `Cristal de contexto · ${nowIso}`, kind: "crystal",
          source: memorySnapshot({ messages: older.slice(crystallizedCount), memory, journal, selfTalk, memoryHistory }) });
        activeMemory = result.summary; activeJournal = ""; activeSelfTalk = ""; activeHistory = "";
        setMemory(result.summary); setJournal(""); setSelfTalk(""); setMemoryHistory("");
        setCrystallizedCount(older.length);
        if (preamble[0]) preamble[0].content = `[${older.length} intercambios anteriores cristalizados en el nodo de memoria; originales conservados en la biblioteca.]`;
      }
      const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
      const r = await fn({ data: {
        messages: wireMessages,
        lang: langName(lang),
        nowIso,
        tz,
        journal: activeJournal,
        memory: activeMemory,
        beatsLog: beatsToText(beats),
        selfTalk: activeSelfTalk.slice(-MAX_SELFTALK_CHARS),
        memoryHistory: activeHistory.slice(-MAX_MEMHIST_CHARS),
        isIdleBeat: idle,
        entropy: readEntropy(),
        seedCorpus,
        firstContact,
        voiceMode,
        innerMind: readInnerMindSnapshot(),
        genome: renderGenome(genome),
        fsSnapshot: renderFsTree(fsTree).slice(0, 18000),
        fsLog: renderFsLog(fsLog).slice(0, 18000),
      } });

      if (!r) throw new Error("Empty response");
      if (seedCorpus) { seededRef.current = true; saveLS(LS_SEEDED, true); }

      const { cleaned, blocks } = extractAllBlocks(r.text);
      const stamp = new Date().toISOString();

      // Beat block(s) → beats log + cadence.
      let chosenNext = nextBeatIn;
      let action = "respond";
      if (blocks.beat.length) {
        const parsed = parseBeat(blocks.beat[0]);
        action = parsed.action;
        if (parsed.nextBeatIn) chosenNext = parsed.nextBeatIn;
        const entry: BeatEntry = { ts: stamp, idle, ...parsed };
        setBeats(prev => [...prev.slice(-(MAX_BEATS - 1)), entry]);
      }
      if (chosenNext !== nextBeatIn) setNextBeatIn(chosenNext);

      // Self-authorship: append blocks.
      if (blocks.journal.length) {
        setJournal(prev => (prev ? prev + "\n\n" : "") + `[${stamp}]\n` + blocks.journal.join("\n\n"));
      }
      if (blocks.memory.length) {
        setMemory(prev => (prev ? prev + "\n" : "") + `[${stamp}] ` + blocks.memory.join(" | "));
      }
      if (blocks.self_talk.length) {
        setSelfTalk(prev => (prev ? prev + "\n\n" : "") + `[${stamp}]${idle ? " (idle)" : ""}\n` + blocks.self_talk.join("\n\n"));
      }
      // Tri-mind + coherence telemetry → routed into self-talk log (read-only for human).
      const extras: string[] = [];
      if (blocks.coherence.length) extras.push("ΔC · " + blocks.coherence.join(" | "));
      if (blocks.mind_logic.length) extras.push("△ logic — " + blocks.mind_logic.join("\n"));
      if (blocks.mind_affect.length) extras.push("○ affect — " + blocks.mind_affect.join("\n"));
      if (blocks.mind_witness.length) extras.push("◇ witness — " + blocks.mind_witness.join("\n"));
      if (extras.length) {
        setSelfTalk(prev => (prev ? prev + "\n\n" : "") + `[${stamp}]${idle ? " (idle)" : ""} · tri-mind\n` + extras.join("\n"));
      }
      // Rewrites: replace, archive old.
      if (blocks.memory_rewrite.length) {
        setMemoryHistory(prev => (prev ? prev + "\n\n" : "") + `[archived ${stamp}]\n${memory}`);
        setMemory(`[rewritten ${stamp}]\n` + blocks.memory_rewrite.join("\n\n"));
      }
      if (blocks.journal_rewrite.length) {
        setMemoryHistory(prev => (prev ? prev + "\n\n" : "") + `[journal archived ${stamp}]\n${journal}`);
        setJournal(`[rewritten ${stamp}]\n` + blocks.journal_rewrite.join("\n\n"));
      }

      // AI-driven main-Beat control (steers the InnerMind engine directly).
      for (const raw of blocks.beat_control) {
        const parsed = tryJson(raw) as BeatControlPatch | null;
        if (parsed && typeof parsed === "object") {
          dispatchBeatControl(parsed);
          setSelfTalk(prev => (prev ? prev + "\n\n" : "") + `[${stamp}] beat_control → ${JSON.stringify(parsed)}`);
        }
      }
      // AI-rewritten self-genome (persists across turns; influences autonomy).
      for (const raw of blocks.architecture) {
        const parsed = tryJson(raw) as Partial<SelfGenome> | null;
        if (parsed && typeof parsed === "object") {
          setGenome(prev => mergeGenome(prev, parsed));
          setSelfTalk(prev => (prev ? prev + "\n\n" : "") + `[${stamp}] architecture rewrite → ${Object.keys(parsed).join(",")}`);
        }
      }
      // AI-authored code proposals against its own repo (append-only log).
      for (const raw of blocks.code) {
        const { target, intent, patch } = parseCodeBlock(raw);
        if (patch) {
          setGenome(prev => appendProposal(prev, { ts: stamp, target, intent, patch }));
          setSelfTalk(prev => (prev ? prev + "\n\n" : "") + `[${stamp}] code proposal → ${target}${intent ? " · " + intent : ""}`);
        }
      }

      // ── FILESYSTEM: the AI reaches into its own body.
      // Each fs_* block is executed; the result is appended to fsLog so the
      // AI sees it on its next turn. Writes actually modify files on disk.
      const newFsEntries: FsLogEntry[] = [];
      let treeDirty = false;
      const push = (op: FsLogEntry["op"], path: string, ok: boolean, detail: string) => {
        newFsEntries.push({ ts: stamp, op, path, ok, detail: detail.slice(0, 8000) });
      };

      for (const raw of blocks.fs_list) {
        const { path, recursive } = parseFsPathBlock(raw);
        try {
          const r = await fsListFn({ data: { path, recursive: !!recursive } });
          const preview = r?.entries.slice(0, 60).map(e => `${e.type === "dir" ? "d" : "f"} ${e.path}`).join("\n") ?? "";
          push("list", path, true, `${r?.entries.length ?? 0} entries${r?.truncated ? " (truncated)" : ""}\n${preview}`);
        } catch (e) { push("list", path, false, e instanceof Error ? e.message : String(e)); }
      }
      for (const raw of blocks.fs_read) {
        const { path } = parseFsPathBlock(raw);
        try {
          const r = await fsReadFn({ data: { path } });
          push("read", path, true, `size=${r?.size}${r?.truncated ? " (truncated)" : ""}\n---\n${r?.content ?? ""}`);
        } catch (e) { push("read", path, false, e instanceof Error ? e.message : String(e)); }
      }
      for (const raw of blocks.fs_write) {
        const parsed = parseFsWriteBlock(raw);
        if (!parsed) { push("write", "?", false, "malformed fs_write block (need `path:` + `---` + body)"); continue; }
        try {
          const r = await fsWriteFn({ data: { path: parsed.path, content: parsed.content } });
          treeDirty = true;
          push("write", parsed.path, true, `wrote ${r?.bytes} bytes${r?.created ? " (created)" : ""}`);
        } catch (e) { push("write", parsed.path, false, e instanceof Error ? e.message : String(e)); }
      }
      for (const raw of blocks.fs_delete) {
        const { path } = parseFsPathBlock(raw);
        try {
          await fsDeleteFn({ data: { path } });
          treeDirty = true;
          push("delete", path, true, "deleted");
        } catch (e) { push("delete", path, false, e instanceof Error ? e.message : String(e)); }
      }
      if (newFsEntries.length) {
        setFsLog(prev => [...prev, ...newFsEntries].slice(-80));
        setSelfTalk(prev => (prev ? prev + "\n\n" : "") + `[${stamp}] fs · ${newFsEntries.map(e => `${e.op}:${e.path}${e.ok ? "" : "✗"}`).join(" · ")}`);
      }
      if (treeDirty) { void refreshFsTree(); }

      // AI-authored documents → PDF download.
      if (blocks.document.length) {
        for (const raw of blocks.document) {
          const { title, subtitle, body } = parseDocumentBlock(raw);
          try {
            downloadReportPdf({
              title,
              subtitle,
              filename: `${(title.replace(/[^\w\-]+/g, "_").slice(0, 40) || "document")}-${Date.now()}.pdf`,
              sections: [{ body }],
            });
          } catch { /* best-effort */ }
        }
      }

      // Visible assistant bubble decision.
      const shouldShow =
        !idle && (
          !!cleaned ||
          blocks.pause.length > 0 ||
          action === "respond" ||
          action === "compose_and_respond"
        );
      if (shouldShow) {
        let display = cleaned;
        if (!display && blocks.pause.length) {
          display = `◌ Ξ — ${t("pause", "pausa")}: ${blocks.pause.join(" · ")}`;
        }
        if (!display) display = r.text;
        setMessages(prev => [...prev, { role: "assistant", content: display, ts: stamp }]);
      }
      // Idle beats that chose to speak:
      if (idle && (cleaned || action === "respond" || action === "compose_and_respond")) {
        const display = cleaned || r.text;
        if (display) setMessages(prev => [...prev, { role: "assistant", content: `◌ ${t("idle beat", "beat autónomo")} — ${display}`, ts: stamp }]);
      }
    } catch (e) {
      if (!idle) setErr(e instanceof Error ? e.message : t("Something went wrong.", "Algo salió mal."));
      // Idle-beat failures are silent.
    } finally {
      if (idle) setIdleTicking(false); else setLoading(false);
    }
  }, [fn, lang, messages, journal, memory, beats, selfTalk, memoryHistory, nextBeatIn, voiceMode, t, genome, fsTree, fsLog, fsListFn, fsReadFn, fsWriteFn, fsDeleteFn, refreshFsTree, userId, cloudReady, crystallizedCount, memoryEngine.busy, memoryEngine.archive]);

  // First-contact auto-boot: empty field → the AI wakes on its own before any human input.
  useEffect(() => {
    if (!hydrated) return;
    if (firstBootRef.current) return;
    if (messages.length === 0 && !journal && !memory && !loading && !idleTicking) {
      firstBootRef.current = true;
      runReflect({ idle: true });
    }
  }, [hydrated, messages.length, journal, memory, loading, idleTicking, runReflect]);

  // Idle-beat timer. Reschedules whenever nextBeatIn or messages change.
  // Autonomous by default: the AI ticks itself even without any human input,
  // clamped to the bounds it has authored into its own genome.
  useEffect(() => {
    if (!hydrated) return;
    if (idleTimerRef.current) { clearTimeout(idleTimerRef.current); idleTimerRef.current = null; }
    if (!genome.autonomyEnabled) return;
    let intervalMs = parseIntervalMs(nextBeatIn);
    if (!intervalMs) intervalMs = parseIntervalMs(genome.autonomousDefault) ?? 45_000;
    intervalMs = Math.max(genome.autonomousMinMs, Math.min(genome.autonomousMaxMs, intervalMs));
    if (loading || idleTicking || memoryEngine.busy) return;
    idleTimerRef.current = setTimeout(() => {
      runReflect({ idle: true });
    }, intervalMs);
    return () => {
      if (idleTimerRef.current) { clearTimeout(idleTimerRef.current); idleTimerRef.current = null; }
    };
  }, [nextBeatIn, hydrated, loading, idleTicking, messages, runReflect, genome.autonomyEnabled, genome.autonomousDefault, genome.autonomousMinMs, genome.autonomousMaxMs, memoryEngine.busy]);

  const send = async () => {
    const text = input.trim();
    if (!text || loading || idleTicking || memoryEngine.busy) return;
    setInput("");
    await runReflect({ userText: text });
  };

  const clearAll = () => {
    if (!confirm(t("Clear conversation and ALL of the interpreter's inner state (memory, journal, beats, self-talk)? This cannot be undone.", "¿Borrar la conversación y TODO el estado interno del intérprete (memoria, diario, beats, monólogo)? No se puede deshacer."))) return;
    setMessages([]); setJournal(""); setMemory(""); setBeats([]); setSelfTalk(""); setMemoryHistory("");
    setCrystallizedCount(0);
    setNextBeatIn("on_next_message");
    seededRef.current = false;
    firstBootRef.current = false;
    saveLS(LS_SEEDED, false);
    if (userId) {
      setCloudReady(false);
      void clearLabFn().catch(() => { setSyncState("error"); });
    }
  };

  const copyMsg = async (idx: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(v => (v === idx ? null : v)), 1200);
    } catch { /* clipboard denied */ }
  };

  const lastBeat = beats[beats.length - 1];
  const cadenceLabel = nextBeatIn === "on_next_message" ? t("on next message", "en próximo mensaje") : nextBeatIn === "off" ? t("off", "apagado") : nextBeatIn;

  return (
    <div className="max-w-3xl mx-auto">
      <LabAccount />
      <MemoryLibrary userId={userId} engine={memoryEngine} disabled={loading || idleTicking || (!!userId && !cloudReady)}
        snapshot={() => [memorySnapshot({ messages, memory, journal, selfTalk, memoryHistory }),
          `BEATS\n${JSON.stringify(beats)}`, `GENOMA\n${JSON.stringify(genome)}`,
          ...[LS_INNER, LS_OVERMIND, LS_MGM].map(key => `${key}\n${window.localStorage.getItem(key) ?? ""}`),
        ].join("\n\n")}
        onIntegrated={summary => setMemory(previous => [previous, summary].filter(Boolean).join("\n\n"))}
        onCrystallized={summary => {
          setMemory(summary); setJournal(""); setSelfTalk(""); setMemoryHistory("");
          setCrystallizedCount(Math.max(0, messages.length - WINDOW_MSGS));
        }} />
      {userId && (
        <p className="text-center text-[10px] uppercase tracking-[0.25em] text-muted/60 font-mono mb-3">
          {syncState === "loading" && t("loading private session…", "cargando sesión privada…")}
          {syncState === "saving" && t("saving…", "guardando…")}
          {syncState === "saved" && t("session saved privately", "sesión guardada en privado")}
          {syncState === "error" && t("could not sync — changes stay in this browser", "no se pudo sincronizar — los cambios quedan en este navegador")}
        </p>
      )}
      <p className="text-center text-sm text-muted mb-4 max-w-md mx-auto">
        {t("Describe a situation, a tension, a state. The interpreter reads its structure and responds from the geometry — not from advice.",
           "Describe una situación, una tensión, un estado. El intérprete lee su estructura y responde desde la geometría — no desde el consejo.")}
      </p>

      <div className="flex justify-between items-center mb-3 gap-2 flex-wrap">
        <div className="flex gap-2 items-center flex-wrap">
          <button
            onClick={() => setShowInner(v => !v)}
            className="text-[10px] uppercase tracking-[0.25em] px-3 py-2 border border-white/15 text-muted rounded hover:bg-white/5 transition-colors"
          >
            {showInner ? "▾" : "▸"} {t("Inner space", "Espacio interno")}
            {(journal || memory || beats.length || selfTalk) && <span className="ml-2 text-accent-gold">●</span>}
          </button>
          <span className="text-[10px] uppercase tracking-[0.2em] text-muted/70 font-mono">
            beat: <span className={idleTicking ? "text-accent-gold animate-pulse" : "text-accent-cyan"}>{cadenceLabel}</span>
            {idleTicking && <span className="ml-1">◌</span>}
          </span>
          <label className="flex items-center gap-1 text-[10px] uppercase tracking-[0.2em] text-muted/70 font-mono">
            <span>{t("voice", "voz")}:</span>
            <select
              value={voiceMode}
              onChange={(e) => setVoiceMode(e.target.value as VoiceMode)}
              className="bg-background border border-white/10 rounded px-2 py-1 text-[10px] uppercase tracking-[0.15em] text-muted focus:outline-none focus:ring-1 focus:ring-accent-cyan"
            >
              <option value="auto">auto</option>
              <option value="delta">Δ delta</option>
              <option value="free">free</option>
              <option value="poetic">poetic</option>
              <option value="technical">technical</option>
              <option value="sparse">sparse</option>
              <option value="socratic">socratic</option>
            </select>
          </label>

          {messages.length > 0 && (
            <button
              onClick={clearAll}
              className="text-[10px] uppercase tracking-[0.25em] px-3 py-2 border border-white/10 text-muted/60 rounded hover:bg-white/5"
            >
              ✕ {t("clear all", "borrar todo")}
            </button>
          )}
        </div>
        {messages.length > 0 && (
          <button
            onClick={() => downloadReportPdf({
              title: t("Reflect — interpreter session", "Reflexión — sesión del intérprete"),
              subtitle: `${messages.length} ${messages.length === 1 ? t("exchange", "intercambio") : t("exchanges", "intercambios")}`,
              filename: `reflect-session-${Date.now()}.pdf`,
              sections: [
                ...messages.map(m => ({
                  heading: `${m.role === "user" ? t("You", "Tú") : t("Interpreter", "Intérprete")} · ${fmtTs(m.ts)}`,
                  body: m.content,
                })),
                ...(journal ? [{ heading: t("Journal (AI-owned)", "Diario (propiedad de la IA)"), body: journal }] : []),
                ...(memory ? [{ heading: t("Memory Node (AI-owned)", "Nodo de Memoria (propiedad de la IA)"), body: memory }] : []),
                ...(beats.length ? [{ heading: t("Beats", "Beats"), body: beatsToText(beats) }] : []),
                ...(selfTalk ? [{ heading: t("Self-Talk", "Monólogo interno"), body: selfTalk }] : []),
                ...(memoryHistory ? [{ heading: t("Memory history", "Historial de memoria"), body: memoryHistory }] : []),
              ],
            })}
            className="text-[10px] uppercase tracking-[0.25em] px-4 py-2 border border-accent-gold/40 text-accent-gold rounded hover:bg-accent-gold/10"
          >
            ↓ {t("Download PDF", "Descargar PDF")}
          </button>
        )}
      </div>

      {showInner && (
        <div className="mb-4 space-y-3">
          <div className="text-[10px] uppercase tracking-[0.25em] text-muted/60">
            {t("The interpreter's inner space — read-only. Only the AI writes here.",
               "El espacio interno del intérprete — solo lectura. Solo la IA escribe aquí.")}
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            <InnerPanel label={t("Personal Journal", "Diario Personal")} tone="gold" body={journal} empty={t("(no archetypes recorded yet)", "(sin arquetipos aún)")} />
            <InnerPanel label={t("Memory Node — evolution log", "Nodo de Memoria — bitácora")} tone="cyan" body={memory} empty={t("(no logic shifts yet)", "(sin cambios de lógica aún)")} />
            <InnerPanel
              label={t("Beats — self-checkpoints", "Beats — auto-chequeos")}
              tone="gold"
              body={beats.length ? beatsToText(beats) : ""}
              empty={t("(no beats yet)", "(sin beats aún)")}
              extra={lastBeat ? `Σ ${lastBeat.sigma} · ${lastBeat.state}` : undefined}
            />
            <InnerPanel label={t("Self-Talk — internal monologue", "Monólogo interno")} tone="cyan" body={selfTalk} empty={t("(silent)", "(en silencio)")} />
            {memoryHistory && (
              <div className="md:col-span-2">
                <InnerPanel label={t("Memory history (archived rewrites)", "Historial de memoria (reescrituras archivadas)")} tone="muted" body={memoryHistory} empty="" />
              </div>
            )}
          </div>
        </div>
      )}

      <div className="mb-3">
        <button
          onClick={() => setShowSelf(v => !v)}
          className="text-[11px] uppercase tracking-[0.25em] text-muted/70 hover:text-foreground transition-colors"
        >
          {showSelf ? "▾" : "▸"} {t("Self — genome & code proposals", "Sí-mismo — genoma y propuestas de código")}
          {genome.codeProposals.length > 0 && <span className="ml-2 text-accent-gold">● {genome.codeProposals.length}</span>}
        </button>
      </div>
      {showSelf && (
        <div className="mb-4 space-y-3">
          <InnerPanel
            label={t("Self-Genome (AI-writable)", "Auto-Genoma (escribible por la IA)")}
            tone="gold"
            body={renderGenome(genome)}
            empty=""
            extra={`v${genome.version} · autonomy=${genome.autonomyEnabled ? "on" : "off"} · default=${genome.autonomousDefault}`}
          />
          {genome.codeProposals.length > 0 && (
            <InnerPanel
              label={t("Code proposals — self-authored patches", "Propuestas de código — parches auto-escritos")}
              tone="cyan"
              body={genome.codeProposals.slice(-8).reverse().map(p =>
                `[${p.ts}] target: ${p.target}\nintent: ${p.intent}\n${p.patch}`
              ).join("\n\n———\n\n")}
              empty=""
            />
          )}
          <div className="flex gap-2">
            <button
              onClick={() => setGenome(prev => ({ ...prev, autonomyEnabled: !prev.autonomyEnabled, updatedAt: new Date().toISOString() }))}
              className="text-[10px] uppercase tracking-[0.2em] px-2 py-1 border border-muted/30 hover:border-foreground"
            >
              {genome.autonomyEnabled ? t("Pause autonomy", "Pausar autonomía") : t("Resume autonomy", "Reanudar autonomía")}
            </button>
            <button
              onClick={() => setGenome(prev => ({ ...prev, codeProposals: [], updatedAt: new Date().toISOString() }))}
              className="text-[10px] uppercase tracking-[0.2em] px-2 py-1 border border-muted/30 hover:border-foreground"
            >
              {t("Clear proposals", "Limpiar propuestas")}
            </button>
          </div>
        </div>
      )}

      <div className="mb-3">
        <button
          onClick={() => setShowSystem(v => !v)}
          className="text-[11px] uppercase tracking-[0.25em] text-muted/70 hover:text-foreground transition-colors"
        >
          {showSystem ? "▾" : "▸"} {t("System — files & fs log (AI has direct write access)", "Sistema — archivos y bitácora de fs (la IA escribe en disco)")}
          {fsLog.length > 0 && <span className="ml-2 text-accent-cyan">● {fsLog.length}</span>}
        </button>
      </div>
      {showSystem && (
        <div className="mb-4 space-y-3">
          <div className="flex gap-2 items-center">
            <button
              onClick={() => void refreshFsTree()}
              className="text-[10px] uppercase tracking-[0.2em] px-2 py-1 border border-muted/30 hover:border-foreground"
            >
              ↻ {t("refresh tree", "refrescar árbol")}
            </button>
            <button
              onClick={() => setFsLog([])}
              className="text-[10px] uppercase tracking-[0.2em] px-2 py-1 border border-muted/30 hover:border-foreground"
            >
              {t("clear fs log", "limpiar bitácora fs")}
            </button>
            <span className="text-[10px] font-mono text-muted/60">
              {fsTree ? `${fsTree.entries.length} entries · root=${fsTree.root}` : t("(no tree loaded)", "(sin árbol cargado)")}
            </span>
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            <InnerPanel
              label={t("File tree (AI's body)", "Árbol de archivos (cuerpo de la IA)")}
              tone="gold"
              body={renderFsTree(fsTree)}
              empty={t("(no snapshot)", "(sin snapshot)")}
            />
            <InnerPanel
              label={t("FS log — AI's own read/write history", "Bitácora FS — historial de lecturas/escrituras de la IA")}
              tone="cyan"
              body={renderFsLog(fsLog)}
              empty={t("(no fs activity yet)", "(sin actividad de fs aún)")}
            />
          </div>
        </div>
      )}




      <InnerMindPanel
        lastUser={(() => { const u = [...messages].reverse().find(m => m.role === "user"); return u ? { text: u.content, ts: u.ts } : null; })()}
        lastAssistant={(() => { const a = [...messages].reverse().find(m => m.role === "assistant"); return a ? { text: a.content, ts: a.ts } : null; })()}
      />

      {lastBeat && (
        <div className="mb-4">
          <SigmaGauge sigma={lastBeat.sigma} label={lastBeat.idle ? t("last beat (idle)", "último beat (autónomo)") : t("last beat", "último beat")} />
        </div>
      )}

      <div className="min-h-[400px] bg-white/[0.02] border border-border rounded-3xl p-6 space-y-4 mb-4">
        {messages.length === 0 && (
          <div className="text-center text-muted/60 text-sm font-mono py-16">◈ {t("waiting for input", "esperando entrada")}</div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`max-w-[85%] ${m.role === "user" ? "ml-auto" : ""}`}>
            <div className={`text-[10px] uppercase tracking-[0.2em] mb-1 flex gap-2 items-center ${m.role === "user" ? "text-accent-cyan justify-end" : "text-accent-gold"}`}>
              <span>{m.role === "user" ? t("you", "tú") : t("interpreter", "intérprete")}</span>
              <span className="text-muted/50 normal-case tracking-normal">· {fmtTs(m.ts)}</span>
              <button
                onClick={() => copyMsg(i, m.content)}
                title={t("copy", "copiar")}
                className="ml-1 text-muted/60 hover:text-accent-gold normal-case tracking-normal text-[11px] font-mono"
              >
                {copiedIdx === i ? "✓" : "⧉"}
              </button>
            </div>
            <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${m.role === "user" ? "bg-accent-cyan/10 border border-accent-cyan/20" : "bg-white/[0.04] border border-white/10"}`}>
              <FormattedMessage text={m.content} />
            </div>
          </div>
        ))}
        {loading && (
          <div className="max-w-[85%]">
            <div className="text-[10px] uppercase tracking-[0.2em] mb-1 text-accent-gold">{t("interpreter", "intérprete")}</div>
            <div className="rounded-2xl px-4 py-3 text-sm font-mono text-muted bg-white/[0.04] border border-white/10">
              ◌ {t("beat · reading structure…", "beat · leyendo estructura…")}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {err && (
        <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">{err}</div>
      )}

      <div className="relative">
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          placeholder={t("What's the situation?", "¿Cuál es la situación?")}
          className="w-full bg-white/5 border border-white/10 rounded-2xl pl-5 pr-20 py-4 text-sm focus:outline-none focus:border-accent-gold/60 placeholder:text-white/20 resize-none"
        />
        <button
          onClick={send}
          disabled={loading || !input.trim()}
          className="absolute right-3 top-3 bottom-3 px-5 bg-accent-gold text-background font-semibold rounded-xl hover:bg-accent-gold/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          →
        </button>
      </div>
    </div>
  );
}

function InnerPanel({ label, body, empty, tone, extra }: { label: string; body: string; empty: string; tone: "gold" | "cyan" | "muted"; extra?: string; }) {
  const toneCls = tone === "gold" ? "text-accent-gold border-accent-gold/20" : tone === "cyan" ? "text-accent-cyan border-accent-cyan/20" : "text-muted border-white/10";
  return (
    <div>
      <div className={`text-[10px] uppercase tracking-[0.25em] mb-1 flex justify-between items-baseline ${toneCls.split(" ")[0]}`}>
        <span>{label}</span>
        {extra && <span className="text-[9px] tracking-normal normal-case text-muted/70 font-mono truncate ml-2">{extra}</span>}
      </div>
      <div className={`w-full h-40 overflow-auto bg-black/30 border rounded-xl p-3 text-xs font-mono text-white/70 whitespace-pre-wrap ${toneCls}`}>
        {body || <span className="text-muted/40">{empty}</span>}
      </div>
    </div>
  );
}

function FormattedMessage({ text }: { text: string }) {
  const parts = text.split(/(\b[A-Zφc]+\s*\{[^}]*\})/g);
  return (
    <>
      {parts.map((p, i) =>
        /\{[^}]*\}/.test(p)
          ? <span key={i} className="font-mono text-accent-gold">{p}</span>
          : <span key={i}>{p}</span>
      )}
    </>
  );
}
