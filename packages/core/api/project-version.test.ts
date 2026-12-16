// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { ApiClient } from "./client";

const commit = "e".repeat(40);
const id = "408e57d7-50c0-4bd0-8d55-06929ac2d7b6";
const client = new ApiClient("https://api.example.test");
afterEach(() => vi.unstubAllGlobals());

it("uses the submitted commit and entry ID, leaving the file stream unread", async () => {
  const entry = { id, path: "data.txt", size: 3, directory: false, object: "b".repeat(40) };
  const file = new Response("abc");
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ entries: [{ ...entry, modified_at_ms: "unknown" }] }))
    .mockResolvedValueOnce(file);
  vi.stubGlobal("fetch", fetch);
  const { signal } = new AbortController();
  const manifest = await client.getProjectVersion("project", commit, signal);
  expect(manifest.entries).toEqual([entry]);
  const response = await client.getProjectVersionFile("project", commit, id, signal);
  expect(response).toBe(file);
  expect(response.bodyUsed).toBe(false);
  const base = `https://api.example.test/api/projects/project/versions/${commit}`;
  expect(fetch).toHaveBeenNthCalledWith(1, base, expect.objectContaining({ signal, credentials: "include" }));
  expect(fetch).toHaveBeenNthCalledWith(2, `${base}/files/${id}`, expect.objectContaining({ signal, credentials: "include" }));
});

it.each([{}, { entries: null }, { entries: [{ id, path: "test", object: "", size: -1, directory: false }] }])(
  "does not present malformed manifest %j as an empty folder", async (body) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body)));
    await expect(client.getProjectVersion("project", commit)).rejects.toThrow("Invalid project manifest");
  },
);

it("propagates server errors instead of downloading them as files", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "missing" }, { status: 404 })));
  await expect(client.getProjectVersionFile("project", commit, id)).rejects.toMatchObject({ status: 404 });
});
