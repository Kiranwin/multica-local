import { z } from "zod";
import { parseWithFallback } from "@multica/core/api";
import { PALETTE_PRESETS } from "@multica/core/appearance";
import { connectionCurve, edgePoint, facingEdges, type Rect } from "./canvas-geometry";

// Only the desktop v2 document's persisted presentation fields. Local grants,
// layout constraints and edit history have no meaning in a submitted snapshot.
const coordinate = z.number().min(-10_000_000).max(10_000_000);
const dimension = z.number().min(40).max(4096);
const color = z.enum(["blue", "green", "amber", "orange", "red", "pink", "purple", "indigo", "cyan", "gray"])
  .or(z.string().regex(/^#[0-9a-f]{6}$/i));
const base = z.object({
  id: z.string().min(1),
  position: z.object({ x: coordinate, y: coordinate }),
  size: z.object({ width: dimension, height: dimension }).optional(),
  color: color.nullish().catch(null),
});
const cardSchema = z.discriminatedUnion("kind", [
  base.extend({ kind: z.literal("project-title") }),
  base.extend({ kind: z.literal("note"), text: z.string().max(20_000) }),
  base.extend({ kind: z.literal("sticky-note"), title: z.string().default(""), text: z.string().max(20_000) }),
  base.extend({ kind: z.literal("url"), title: z.string().default(""), url: z.string() }),
  base.extend({ kind: z.enum(["external-file", "external-folder"]), name: z.string() }),
  base.extend({ kind: z.enum(["file", "folder"]), fileId: z.string(), path: z.string(), fileKind: z.string().optional() }),
]);
const documentSchema = z.object({
  version: z.literal(2),
  cards: z.array(cardSchema).max(5000),
  lines: z.array(z.object({
    id: z.string(), sourceId: z.string(), targetId: z.string(), label: z.string().max(120).nullish(),
    style: z.enum(["solid", "dashed"]).catch("solid"),
  })).max(10000),
});
export type Card = z.infer<typeof cardSchema>;

export function cardColor(value: Card["color"]) {
  if (!value) return;
  if (value.startsWith("#")) return value;
  const key = value === "amber" ? "yellow" : value === "cyan" ? "teal" : value;
  const fallback = Object.entries(PALETTE_PRESETS).find(([name]) => key === name)?.[1];
  return `var(--palette-${key}, ${fallback})`;
}

function cardRect(card: Card): Rect {
  const size = card.size ?? (card.kind === "project-title" ? { width: 272, height: 84 }
    : card.kind === "sticky-note" ? { width: 220, height: 120 }
    : card.kind === "file" && card.fileKind === "image" ? { width: 200, height: 176 }
    : { width: 220, height: 40 });
  return { ...card.position, ...size };
}

export function normalizeCanvasUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  const text = value.trim();
  // WHATWG URL repairs missing authorities and backslashes; do not silently open a different target.
  const authority = /^https?:\/\/([^/?#]+)/i.exec(text)?.[1];
  if (!authority || authority.includes("@") || /[\s\\]|%(?![\da-f]{2})/i.test(text)) return null;
  for (const char of value) if (char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) return null;
  try {
    const parsed = new URL(text);
    if (!parsed.hostname || parsed.username || parsed.password || parsed.href.length > 2048) return null;
    return parsed.href;
  } catch {
    return null;
  }
}


export function parseCanvas(raw: unknown) {
  const doc = parseWithFallback<z.infer<typeof documentSchema> | null>(raw, documentSchema, null, {
    endpoint: "project canvas v2",
  });
  if (!doc) throw new Error("Invalid project canvas");
  const rects = new Map(doc.cards.map((card) => [card.id, cardRect(card)]));
  if (rects.size !== doc.cards.length) throw new Error("Duplicate project card");
  const lines = doc.lines.flatMap((line) => {
    const from = rects.get(line.sourceId);
    const to = rects.get(line.targetId);
    if (!from || !to || from === to) return [];
    const [a, b] = facingEdges(from, to);
    return [{ ...line, ...connectionCurve(edgePoint(from, a), edgePoint(to, b), a, b) }];
  });
  return { cards: doc.cards, rects, lines };
}
