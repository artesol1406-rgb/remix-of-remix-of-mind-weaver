// Private laboratory sessions: the Reflect interpreter's whole inner state
// (conversation, journal, memory, beats, self-talk, genome) stored per user in
// the cloud, so a session survives a browser change instead of living only in
// localStorage. Every access goes through requireSupabaseAuth, and the table's
// RLS policies already scope each row to its owner.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";

export interface LabSessionPayload {
  messages: Array<{ role: "user" | "assistant"; content: string; ts: string }>;
  journal: string;
  memory: string;
  beats: Array<{
    ts: string;
    elapsed: string;
    sigma: string;
    state: string;
    nextBeatIn: string;
    action: string;
    idle: boolean;
  }>;
  selfTalk: string;
  memoryHistory: string;
  nextBeatIn: string;
  voiceMode: string;
  genome: Json;
  fsLog: Array<{
    ts: string;
    op: "list" | "read" | "write" | "delete";
    path: string;
    ok: boolean;
    detail: string;
  }>;
  seeded: boolean;
  crystallizedCount?: number;
}

// The portable session ceiling is 4 MB; keep a margin below it.
const MAX_SESSION_BYTES = 3_500_000;

function utf8Bytes(s: string): number {
  return new TextEncoder().encode(s).length;
}

const MsgSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(20_000),
  ts: z.string().max(64),
});

const BeatSchema = z.object({
  ts: z.string().max(64),
  elapsed: z.string().max(64),
  sigma: z.string().max(64),
  state: z.string().max(200),
  nextBeatIn: z.string().max(64),
  action: z.string().max(500),
  idle: z.boolean(),
});

const FsLogSchema = z.object({
  ts: z.string().max(64),
  op: z.enum(["list", "read", "write", "delete"]),
  path: z.string().max(400),
  ok: z.boolean(),
  detail: z.string().max(2000),
});

const PayloadSchema = z.object({
  messages: z.array(MsgSchema).max(400),
  journal: z.string().max(200_000),
  memory: z.string().max(200_000),
  beats: z.array(BeatSchema).max(200),
  selfTalk: z.string().max(200_000),
  memoryHistory: z.string().max(200_000),
  nextBeatIn: z.string().max(64),
  voiceMode: z.string().max(32),
  // The self-genome is free-form AI-authored config, so it is carried as plain
  // JSON rather than a fixed shape.
  genome: z.unknown(),
  fsLog: z.array(FsLogSchema).max(200),
  seeded: z.boolean(),
  crystallizedCount: z.number().int().min(0).default(0),
}).transform((v) => ({ ...v, genome: v.genome as Json }));

export const loadLabSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data, error } = await supabase
      .from("reflect_lab_sessions")
      .select("payload, updated_at")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return {
      payload: (data?.payload ?? null) as LabSessionPayload | null,
      updatedAt: data?.updated_at ?? null,
    };
  });

export const saveLabSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const parsed = PayloadSchema.parse(input);
    const bytes = utf8Bytes(JSON.stringify(parsed));
    if (bytes > MAX_SESSION_BYTES) {
      throw new Error(
        `La sesión excede el límite portátil de 4 MB (${(bytes / (1024 * 1024)).toFixed(2)} MB).`
      );
    }
    return parsed;
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase.from("reflect_lab_sessions").upsert(
      {
        user_id: userId,
        payload: data,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
    if (error) throw new Error(error.message);
    return { ok: true, savedAt: new Date().toISOString() };
  });

export const clearLabSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("reflect_lab_sessions")
      .delete()
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
