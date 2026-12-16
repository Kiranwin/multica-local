// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { api } from "@multica/core/api";
import { fitViewport, toWorld, zoomAt } from "./canvas-geometry";
import { normalizeCanvasUrl, parseCanvas } from "./canvas-model";
import { canvasLimit, canvasPath, indexManifest, readEntry } from "./snapshot";

vi.mock("@multica/core/api", async (original) => ({
  ...await original<typeof import("@multica/core/api")>(),
  api: { getProjectVersionFile: vi.fn() },
}));
const snapshot = { wsId: "ws", projectId: "project", userId: "user", commit: "abc" };
const file = { id: "file", path: "test.txt", directory: false, size: 4, object: "foo" };
const signal = new AbortController().signal;

describe("submitted files", () => {
  it("keeps user files next to internal canvas data and preserves empty folders", () => {
    const index = indexManifest({ entries: [
      { ...file, id: "p", path: "pairoar", directory: true },
      { ...file, id: "c", path: "pairoar/canvas", directory: true },
      { ...file, id: "json", path: canvasPath },
      { ...file, id: "user", path: "pairoar/other.txt" },
      { ...file, id: "empty", path: "empty", directory: true },
    ] }, "en");
    expect(index.children.get("")?.map((e) => e.id)).toEqual(["empty", "p"]);
    expect(index.children.get("pairoar")?.map((e) => e.id)).toEqual(["user"]);
    expect(index.searchable.map((e) => e.id)).toEqual(["user"]);
    expect(index.canvas?.id).toBe("json");
  });

  it("does not start oversized or directory previews", async () => {
    await expect(readEntry(snapshot, { ...file, size: canvasLimit + 1 }, signal, canvasLimit)).rejects.toThrow();
    await expect(readEntry(snapshot, { ...file, directory: true }, signal, 10)).rejects.toThrow();
    expect(api.getProjectVersionFile).not.toHaveBeenCalled();
  });

  it("reads only the requested prefix and cancels the rest", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream({ start(c) { c.enqueue(Uint8Array.of(1, 2, 3, 4)); }, cancel });
    vi.mocked(api.getProjectVersionFile).mockResolvedValueOnce(new Response(stream));
    expect(await readEntry(snapshot, file, signal, 2, true)).toEqual(Uint8Array.of(1, 2));
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each(["abc", "abcde"])("does not trust inconsistent response lengths", async (body) => {
    vi.mocked(api.getProjectVersionFile).mockResolvedValueOnce(new Response(body));
    await expect(readEntry(snapshot, file, signal, 8)).rejects.toThrow();
  });
});

describe("desktop v2 snapshot", () => {
  const cards = [
    { id: "title", kind: "project-title", position: { x: -2000, y: 120 } },
    { id: "memo", kind: "sticky-note", title: "todo", text: "Review", color: "amber", position: { x: 1200, y: -70 }, size: { width: 420, height: 190 } },
  ];
  const line = { id: "l", sourceId: "title", targetId: "memo", style: "dashed", label: "Next" };
  it("uses saved sizes, edge anchors, labels and dashed connections", () => {
    const view = parseCanvas({ version: 2, cards, lines: [line, { ...line, id: "orphan", targetId: "missing" }] });
    expect(view.lines).toHaveLength(1);
    expect(view.lines[0]).toMatchObject({ ...line, path: expect.stringMatching(/^M-1728,162 C.*1200,25$/) });
    expect(view.rects.get("memo")).toMatchObject(cards[1]!.size!);
    const fit = fitViewport(view.rects.values(), 360, 500)!;
    for (const rect of view.rects.values()) {
      expect(rect.x * fit.zoom + fit.x).toBeGreaterThan(0);
      expect((rect.x + rect.width) * fit.zoom + fit.x).toBeLessThan(360);
    }
    const anchor = { x: 20, y: 150 };
    const zoomed = zoomAt(fit, anchor, 2);
    expect(toWorld(anchor, zoomed)).toEqual(toWorld(anchor, fit));
  });
  it("rejects malformed or unsupported documents", () => {
    expect(() => parseCanvas({ version: 1, cards, lines: [] })).toThrow();
    expect(() => parseCanvas({ version: 2, cards: [{ id: "bad" }], lines: [] })).toThrow();
  });
  it("only opens web URLs without embedded credentials", () => {
    expect(normalizeCanvasUrl("https://example.test")).toBe("https://example.test/");
    for (const url of ["file:///tmp/foo", "javascript:void(0)", "https://someone@example.test"]) expect(normalizeCanvasUrl(url)).toBeNull();
  });
});
