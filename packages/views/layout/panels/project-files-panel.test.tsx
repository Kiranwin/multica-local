import type { ComponentProps } from "react";
import { fireEvent, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithI18n } from "../../test/i18n";
import { ProjectFilesPanel } from "./project-files-panel";

const fixture = vi.hoisted(() => ({ guest: false, listProjects: vi.fn() }));
vi.mock("@multica/core/api", () => ({ api: { listProjects: fixture.listProjects } }));
vi.mock("@multica/core/permissions", () => ({ useIsGuest: () => fixture.guest }));
vi.mock("@multica/core/paths", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@multica/core/paths")>();
  return {
    ...actual,
    useCurrentWorkspace: () => ({ id: "ws-1" }),
    useWorkspacePaths: () => actual.paths.workspace("acme"),
  };
});
vi.mock("../../navigation", () => ({
  useNavigation: () => ({ pathname: "/acme/project-files/current" }),
  AppLink: (props: ComponentProps<"a">) => <a {...props} />,
}));

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  renderWithI18n(
    <QueryClientProvider client={client}>
      <ProjectFilesPanel />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fixture.guest = false;
  fixture.listProjects.mockReset().mockResolvedValue({ projects: [] });
});

describe("ProjectFilesPanel", () => {
  it("separates archived projects and links to files rather than project details", async () => {
    fixture.listProjects.mockResolvedValue({ projects: [
      { id: "past", title: "Past", archived_at: "2026-01-01" },
      { id: "current", title: "Current", archived_at: null },
    ] });
    mount();
    const panel = within(screen.getByRole("navigation", { name: "Project files" }));
    const current = await panel.findByRole("link", { name: "Current" });
    expect(current).toHaveAttribute("href", "/acme/project-files/current");
    expect(current).toHaveAttribute("aria-current", "page");
    const archived = within(panel.getByText("Archived projects").parentElement!);
    expect(archived.getByRole("link", { name: "Past" })).toHaveAttribute("href", "/acme/project-files/past");
    expect(archived.queryByText("Current")).toBeNull();
  });

  it("distinguishes loading, retry and an empty workspace", async () => {
    fixture.listProjects.mockRejectedValueOnce(new Error("Offline"));
    mount();
    expect(screen.getByRole("status")).toHaveTextContent("Loading projects");
    fireEvent.click(await screen.findByRole("button", { name: "Retry loading projects" }));
    expect(await screen.findByText("No projects in this workspace.")).toBeInTheDocument();
  });

  it("does not list files for guests even on a restored route", () => {
    fixture.guest = true;
    mount();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(fixture.listProjects).not.toHaveBeenCalled();
  });
});
