import { api } from "@multica/core/api";
import type { ProjectManifest } from "@multica/core/api/schemas";

export type ProjectScope = { wsId: string; userId: string; projectId: string };
export type Snapshot = ProjectScope & { commit: string };
export type Entry = ProjectManifest["entries"][number];
export const canvasPath = "pairoar/canvas/main.json";
export const textLimit = 256 * 1024;
export const imageLimit = 8 * 1024 * 1024;
export const canvasLimit = 8 * 1024 * 1024;
export const downloadLimit = 32 * 1024 * 1024;

export function basename(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

export function parent(path: string) {
  return path.slice(0, Math.max(0, path.lastIndexOf("/")));
}

export function indexManifest({ entries }: ProjectManifest, locale: string) {
  const byId = new Map<string, Entry>();
  const children = new Map<string, Entry[]>();
  const files: Entry[] = [];
  let canvas: Entry | undefined;
  for (const entry of entries) {
    if (entry.path === canvasPath && !entry.directory) {
      canvas = entry;
      continue;
    }
    byId.set(entry.id, entry);
    files.push(entry);
  }
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
  files.sort((a, b) => Number(b.directory) - Number(a.directory) || collator.compare(a.path, b.path));
  for (const entry of files) {
    const path = parent(entry.path);
    const siblings = children.get(path) ?? [];
    siblings.push(entry);
    children.set(path, siblings);
  }
  // Hide only empty scaffolding for the canvas, never user files alongside it.
  for (const path of ["pairoar/canvas", "pairoar"]) {
    if (!canvas || children.get(path)?.length) continue;
    const folder = parent(path);
    children.set(folder, children.get(folder)?.filter((item) => item.path !== path) ?? []);
  }
  return { canvas, byId, children, searchable: files.filter((entry) => !entry.directory) };
}

export function fileSize(size: number, locale: string) {
  const unit = Math.min(3, Math.floor(Math.log2(Math.max(1, size)) / 10));
  return `${(size / 1024 ** unit).toLocaleString(locale, { maximumFractionDigits: 1 })} ${["B", "KiB", "MiB", "GiB"][unit]}`;
}

export function previewType(path: string) {
  const ext = basename(path).toLowerCase().split(".").pop();
  if (ext && ["png", "jpeg", "jpg", "gif", "webp", "avif", "bmp"].includes(ext)) {
    return `image/${ext === "jpg" ? "jpeg" : ext}`;
  }
  if (ext && /^(txt|mdx?|markdown|csv|tsv|log|jsonl?|ya?ml|toml|ini|js|mjs|cjs|jsx|tsx?|css|scss|vue|svelte|html?|xml|svg|go|rs|java|kt|swift|py|php|rb|sql|sh|c|cpp|h|cs|conf|env|gitignore|dockerfile|makefile|license|readme)$/.test(ext)) return "text";
  return null;
}

// Even a stale or incorrect manifest must not turn a preview into an unbounded
// read. Only text allows a prefix, and the stream is cancelled at the limit.
export async function readEntry(snapshot: Snapshot, entry: Entry, signal: AbortSignal, limit: number, prefix = false) {
  if (entry.directory || (!prefix && entry.size > limit)) throw new Error("Invalid preview size");
  const response = await api.getProjectVersionFile(snapshot.projectId, snapshot.commit, entry.id, signal);
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing project file");
  const bytes = new Uint8Array(Math.min(entry.size, limit));
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        if (offset !== bytes.length) throw new Error("Incomplete project file");
        break;
      }
      const remaining = bytes.length - offset;
      if (value.length > remaining && entry.size <= limit) throw new Error("Unexpected project file size");
      bytes.set(value.subarray(0, remaining), offset);
      offset += Math.min(value.length, remaining);
      if (offset === limit && entry.size > limit) break;
    }
    return bytes;
  } finally {
    await reader.cancel();
  }
}
