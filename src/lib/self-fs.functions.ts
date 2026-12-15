// Self-filesystem: server functions that let the AI list, read, write, and
// delete files inside its OWN project root. Restricted to the repo, with
// hard bans on node_modules / .git / build caches / lockfiles. This is what
// gives the Reflect AI real hands on its own architecture, not just proposals.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const MAX_BYTES = 200_000;         // 200 KB per file
const MAX_LIST_ENTRIES = 400;
const DENY_DIRS = new Set([
  "node_modules", ".git", ".lovable", ".tanstack", ".workspace",
  "dist", "build", ".cache", ".next", ".vite", "coverage",
]);
const DENY_FILES = new Set([
  "bun.lock", "package-lock.json", "yarn.lock", "pnpm-lock.yaml",
  "tsconfig.tsbuildinfo",
]);

async function resolveSafe(rel: string): Promise<{ abs: string; rel: string }> {
  const { resolve, relative, sep } = await import("node:path");
  const root = process.cwd();
  const cleaned = rel.replace(/^\/+/, "").replace(/\\/g, "/");
  const abs = resolve(root, cleaned);
  const relBack = relative(root, abs);
  if (relBack.startsWith("..") || relBack.includes(`..${sep}`)) {
    throw new Error(`Path escapes project root: ${rel}`);
  }
  const parts = relBack.split(/[\\/]/);
  for (const p of parts) {
    if (DENY_DIRS.has(p)) throw new Error(`Forbidden directory: ${p}`);
  }
  const base = parts[parts.length - 1] ?? "";
  if (DENY_FILES.has(base)) throw new Error(`Forbidden file: ${base}`);
  return { abs, rel: relBack || "." };
}

export const fsList = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      path: z.string().max(400).optional().default("."),
      recursive: z.boolean().optional().default(false),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const fs = await import("node:fs/promises");
    const { abs, rel } = await resolveSafe(data.path);
    const entries: Array<{ path: string; type: "file" | "dir"; size?: number }> = [];

    async function walk(dirAbs: string, dirRel: string, depth: number) {
      if (entries.length >= MAX_LIST_ENTRIES) return;
      let items: import("node:fs").Dirent[];
      try {
        items = await fs.readdir(dirAbs, { withFileTypes: true });
      } catch { return; }
      items.sort((a, b) => a.name.localeCompare(b.name));
      for (const it of items) {
        if (entries.length >= MAX_LIST_ENTRIES) return;
        if (DENY_DIRS.has(it.name)) continue;
        if (DENY_FILES.has(it.name)) continue;
        const childRel = dirRel === "." ? it.name : `${dirRel}/${it.name}`;
        const childAbs = `${dirAbs}/${it.name}`;
        if (it.isDirectory()) {
          entries.push({ path: childRel, type: "dir" });
          if (data.recursive && depth < 6) await walk(childAbs, childRel, depth + 1);
        } else if (it.isFile()) {
          let size: number | undefined;
          try { size = (await fs.stat(childAbs)).size; } catch { /* skip */ }
          entries.push({ path: childRel, type: "file", size });
        }
      }
    }

    await walk(abs, rel, 0);
    return { root: rel, entries, truncated: entries.length >= MAX_LIST_ENTRIES };
  });

export const fsRead = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ path: z.string().min(1).max(400) }).parse(input)
  )
  .handler(async ({ data }) => {
    const fs = await import("node:fs/promises");
    const { abs, rel } = await resolveSafe(data.path);
    const st = await fs.stat(abs);
    if (!st.isFile()) throw new Error(`Not a file: ${rel}`);
    const truncated = st.size > MAX_BYTES;
    const buf = await fs.readFile(abs);
    const content = truncated ? buf.subarray(0, MAX_BYTES).toString("utf8") : buf.toString("utf8");
    return { path: rel, size: st.size, truncated, content };
  });

export const fsWrite = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      path: z.string().min(1).max(400),
      content: z.string().max(MAX_BYTES),
      create: z.boolean().optional().default(true),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const fs = await import("node:fs/promises");
    const { abs, rel } = await resolveSafe(data.path);
    const { dirname } = await import("node:path");
    let existed = true;
    try { await fs.stat(abs); } catch { existed = false; }
    if (!existed && !data.create) throw new Error(`File does not exist and create=false: ${rel}`);
    await fs.mkdir(dirname(abs), { recursive: true });
    await fs.writeFile(abs, data.content, "utf8");
    return { path: rel, bytes: Buffer.byteLength(data.content, "utf8"), created: !existed };
  });

export const fsDelete = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ path: z.string().min(1).max(400) }).parse(input)
  )
  .handler(async ({ data }) => {
    const fs = await import("node:fs/promises");
    const { abs, rel } = await resolveSafe(data.path);
    const st = await fs.stat(abs);
    if (st.isDirectory()) throw new Error(`Refusing to delete directory: ${rel}`);
    await fs.unlink(abs);
    return { path: rel, deleted: true };
  });
