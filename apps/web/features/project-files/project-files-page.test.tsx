import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectFilesPage } from "./project-files-page";
import { canvasPath } from "./snapshot";
import translations from "../../../../packages/views/locales/en/projects.json";

const api = vi.hoisted(() => ({
  listProjectVersions: vi.fn(), getProjectVersion: vi.fn(), getProjectVersionFile: vi.fn(),
}));
vi.mock("@multica/core/api", async (original) => ({ ...await original<typeof import("@multica/core/api")>(), api }));
vi.mock("@multica/core/auth", () => ({ useAuthStore: () => "user" }));
vi.mock("@multica/core/hooks", () => ({ useWorkspaceId: () => "ws" }));
vi.mock("@multica/core/paths", () => ({ useWorkspacePaths: () => ({ projectFiles: () => "/files", projectDetail: () => "/project" }) }));
vi.mock("@multica/core/projects", () => ({
  isProjectArchived: (p: { archived: boolean }) => p.archived,
  projectListOptions: () => ({ queryKey: ["projects"], queryFn: () => [{ id: "old", archived: true }, { id: "p", title: "Project" }] }),
}));
vi.mock("@multica/views/layout", () => ({ useAppShell: () => null }));
vi.mock("@multica/views/navigation", () => ({ AppLink: "a" }));
vi.mock("@multica/views/i18n", () => ({
  useLocale: () => "en",
  useT: () => ({ t: (selector: (value: typeof translations) => string) => selector(translations) }),
}));

const strings = translations.file_canvas;
const versions = ["a", "b"].map((letter) => ({ commit: letter.repeat(40), message: letter, created_at: "2026-03-20T01:00:00Z" }));
const canvas = JSON.stringify({ version: 2, cards: [
  { id: "f", kind: "file", fileId: "readme", path: "before.txt", position: { x: -300, y: 0 } },
  { id: "n", kind: "note", text: "Review", position: { x: 30, y: 10 } },
], lines: [{ id: "l", sourceId: "f", targetId: "n", label: "Draft", style: "dashed" }] });

function mount(projectId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><ProjectFilesPage projectId={projectId} /></QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("selects an active project, renders persisted lines and opens a renamed file by ID; switching commits aborts the old preview", async () => {
  api.listProjectVersions.mockResolvedValue({ versions });
  api.getProjectVersion.mockResolvedValueOnce({ entries: [
    { id: "canvas", path: canvasPath, size: canvas.length, directory: false }, { id: "readme", path: "after.txt", size: 12, directory: false },
  ] }).mockResolvedValueOnce({ entries: [{ id: "readme", path: "older.txt", size: 4, directory: false }] });
  api.getProjectVersionFile.mockResolvedValueOnce(new Response(canvas)).mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce(new Response("past"));
  const page = mount();
  expect(await screen.findByText("Draft")).toBeInTheDocument();
  expect(page.container.querySelector('path[stroke-dasharray="7 5"]')).toBeInTheDocument();
  expect(screen.getByText(strings.submitted.notice)).toBeInTheDocument();
  expect(api.getProjectVersionFile).toHaveBeenCalledTimes(1);
  expect(api.getProjectVersionFile).toHaveBeenCalledWith("p", versions[0]!.commit, "canvas", expect.anything());
  fireEvent.click(within(screen.getByRole("region", { name: strings.canvas })).getByTitle("after.txt"));
  await waitFor(() => expect(api.getProjectVersionFile).toHaveBeenCalledTimes(2));
  const signal = api.getProjectVersionFile.mock.calls[1]![3];
  expect(signal.aborted).toBe(false);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: versions[1]!.commit } });
  expect(await screen.findByTitle("older.txt")).toBeInTheDocument();
  expect(signal.aborted).toBe(true);
  expect(screen.queryByText("after.txt")).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "absent" } });
  expect(screen.getByText(strings.no_results)).toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "OLDER" } });
  fireEvent.click(screen.getByTitle("older.txt"));
  expect(await screen.findByText("past")).toBeInTheDocument();
  expect(api.getProjectVersionFile).toHaveBeenLastCalledWith("p", versions[1]!.commit, "readme", expect.anything());
});

it("does not buffer a large image for preview or download without a disk picker", async () => {
  api.listProjectVersions.mockResolvedValue({ versions });
  api.getProjectVersion.mockResolvedValue({ entries: [
    { id: "photo", path: "huge.png", size: 2 ** 30, directory: false },
  ] });
  mount("p");
  fireEvent.click(await screen.findByTitle("huge.png"));
  expect(screen.getByText(strings.preview_status.too_large)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: strings.submitted.download }));
  expect(await screen.findByText(strings.submitted.large_download)).toBeInTheDocument();
  expect(api.getProjectVersionFile).not.toHaveBeenCalled();
});

it("never silently substitutes a different project for an unavailable route", async () => {
  mount("missing");
  expect(await screen.findByText(strings.project_unavailable)).toBeInTheDocument();
  expect(api.listProjectVersions).not.toHaveBeenCalled();
});

it("does not request a manifest before the first desktop submission", async () => {
  api.listProjectVersions.mockResolvedValue({ versions: [] });
  mount("p");
  expect(await screen.findByText(strings.submitted.no_version)).toBeInTheDocument();
  expect(api.getProjectVersion).not.toHaveBeenCalled();
});
