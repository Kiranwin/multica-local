import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";

const origin = "http://localhost:3147";
test.skip(process.env.MULTICA_VISUAL_DEMO !== "1", "Run only with MULTICA_VISUAL_DEMO=1 against the isolated local demo server.");
const workspaceSlug = "demo-workspace";
const workspaceId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const projectId = "33333333-3333-4333-8333-333333333333";
const commit = "abcdef0123456789abcdef0123456789abcdef01";
const canvasId = "44444444-4444-4444-8444-444444444444";
const docId = "55555555-5555-4555-8555-555555555555";
const previewDir = path.resolve(process.cwd(), "dist/preview");

const project = {
  id: projectId,
  workspace_id: workspaceId,
  title: "中文演示项目：城市花园",
  visibility: "workspace",
  description: "纯演示数据，不包含任何账户或个人信息。",
  icon: null,
  status: "in_progress",
  priority: "medium",
  lead_type: null,
  lead_id: null,
  creator_type: "member",
  creator_id: userId,
  start_date: "2026-01-01",
  due_date: "2026-12-31",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-04-01T00:00:00.000Z",
  issue_count: 2,
  done_count: 1,
  resource_count: 2,
  archived_at: null,
};

const issue = {
  id: "66666666-6666-4666-8666-666666666666",
  workspace_id: workspaceId,
  number: 17,
  identifier: "DEMO-17",
  title: "检查中文工作台与项目文件画布布局",
  description: "演示任务：验证窄屏、空状态与可操作性。",
  status: "in_progress",
  priority: "high",
  assignee_type: "member",
  assignee_id: userId,
  creator_type: "member",
  creator_id: userId,
  parent_issue_id: null,
  project_id: projectId,
  position: 1,
  start_date: null,
  due_date: new Date().toISOString().slice(0, 10),
  metadata: {},
  properties: {},
  created_at: "2026-04-01T00:00:00.000Z",
  updated_at: "2026-04-01T00:00:00.000Z",
};

const canvas = JSON.stringify({
  version: 2,
  cards: [
    { id: "title", kind: "project-title", position: { x: 0, y: 0 }, size: { width: 290, height: 84 }, color: "blue" },
    { id: "note", kind: "sticky-note", title: "中文设计说明", text: "先验证宽屏，再检查手机布局。\n本项目为本地视觉测试专用。", position: { x: 340, y: 0 }, size: { width: 250, height: 130 }, color: "amber" },
    { id: "doc", kind: "file", fileId: docId, path: "项目资料/视觉验收说明.md", fileKind: "text", position: { x: 0, y: 150 }, size: { width: 260, height: 54 }, color: "green" },
  ],
  lines: [{ id: "link", sourceId: "title", targetId: "note", label: "中文验收流程", style: "solid" }],
});

async function json(route: Route, body: unknown) {
  await route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: JSON.stringify(body) });
}

async function installDemoApi(page: Page) {
  await page.route("**/*", async (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin !== origin) {
      await route.abort();
      return;
    }
    if (!requestUrl.pathname.startsWith("/api/") && !requestUrl.pathname.startsWith("/auth/")) {
      await route.continue();
      return;
    }

    const { pathname } = requestUrl;
    if (["/api/agent-task-snapshot", "/api/runtimes", "/api/chat/sessions", "/api/invitations", "/api/inbox/snoozed", "/api/chat/pending-tasks"].includes(pathname)) return json(route, []);
    if (pathname === "/api/config") return json(route, {});
    if (pathname === "/api/me") return json(route, {
      id: userId,
      name: "演示用户",
      email: "demo@example.invalid",
      avatar_url: null,
      onboarded_at: "2026-01-01T00:00:00.000Z",
      onboarding_questionnaire: {},
      language: "zh-Hans",
      profile_description: "",
      timezone: "Asia/Shanghai",
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    });
    if (pathname === "/api/workspaces") return json(route, [{ id: workspaceId, name: "中文演示空间", slug: workspaceSlug, created_at: "2026-01-01T00:00:00.000Z" }]);
    if (pathname.endsWith("/members") || pathname === "/api/agents" || pathname === "/api/squads") return json(route, []);
    if (pathname === "/api/projects") return json(route, { projects: [project], total: 1 });
    if (pathname === "/api/issues") return json(route, { issues: [issue], total: 1 });
    if (pathname === `/api/projects/${projectId}/versions`) return json(route, { versions: [
      { commit, message: "提交：中文项目画布与演示文档", created_at: "2026-04-01T08:30:00.000Z" },
      { commit: "0123456789abcdef0123456789abcdef01234567", message: "历史版本：初始中文画布", created_at: "2026-03-28T03:00:00.000Z" },
    ] });
    if (pathname === `/api/projects/${projectId}/versions/${commit}`) return json(route, { entries: [
      { id: canvasId, path: "pairoar/canvas/main.json", object: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", size: Buffer.byteLength(canvas), directory: false },
      { id: docId, path: "项目资料/视觉验收说明.md", object: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", size: Buffer.byteLength("# 中文演示\n\n本文件由 E2E fixture 提供。"), directory: false },
      { id: "77777777-7777-4777-8777-777777777777", path: "项目资料", object: "", size: 0, directory: true },
    ] });
    if (pathname.endsWith(`/versions/${commit}/files/${canvasId}`)) {
      await route.fulfill({ status: 200, contentType: "application/octet-stream", body: canvas });
      return;
    }
    if (pathname.includes("/versions/") && pathname.includes("/files/")) {
      await route.fulfill({ status: 200, contentType: "text/markdown; charset=utf-8", body: "# 中文演示\n\n本文件由 E2E fixture 提供。" });
      return;
    }
    if (pathname.startsWith("/api/")) return json(route, {});
    await route.fulfill({ status: 404, body: "Not found" });
  });
}

async function prepare(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.routeWebSocket("**/ws**", () => {});
  await installDemoApi(page);
  await page.context().addCookies([{ name: "multica-locale", value: "zh-Hans", url: origin }]);
  await page.addInitScript(() => {
    localStorage.setItem("multica_token", "local-visual-demo-token");
    localStorage.setItem("multica:chat:isOpen", "false");
  });
  page.on("pageerror", (error) => console.error("PAGEERROR", error.message));
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(dimensions.document, `${label}: document horizontal overflow ${JSON.stringify(dimensions)}`).toBeLessThanOrEqual(dimensions.viewport + 1);
  expect(dimensions.body, `${label}: body horizontal overflow ${JSON.stringify(dimensions)}`).toBeLessThanOrEqual(dimensions.viewport + 1);
}

test("Chinese workbench and submitted project canvas — desktop and mobile", async ({ page }) => {
  test.setTimeout(150_000);
  await mkdir(previewDir, { recursive: true });

  // Workbench is inspected first, before opening project files.
  await prepare(page, 1440, 1000);
  await page.goto(`${origin}/${workspaceSlug}/workbench`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /演示用户/ })).toBeVisible({ timeout: 60000 });
  await expect(page.getByText("检查中文工作台与项目文件画布布局").first()).toBeVisible();
  await expect(page.getByText("中文演示项目：城市花园")).toBeVisible();
  await expect(page.getByRole("heading", { name: "待办" })).toBeVisible();
  await assertNoHorizontalOverflow(page, "工作台桌面");
  const note = page.getByRole("textbox", { name: /随手记|记下/ });
  if (await note.count()) {
    await note.fill("中文演示便笺：桌面可编辑");
    await expect(note).toHaveValue("中文演示便笺：桌面可编辑");
  }
  await page.screenshot({ path: path.join(previewDir, "workbench-desktop.png"), fullPage: true });

  // Mobile workbench including the scrollable lower sections and empty-state text.
  await page.setViewportSize({ width: 390, height: 844 });

  await expect(page.getByText("中文演示项目：城市花园")).toBeVisible({ timeout: 60000 });
  await assertNoHorizontalOverflow(page, "工作台手机");
  await page.screenshot({ path: path.join(previewDir, "workbench-mobile.png"), fullPage: true });

  // Navigate only after the workbench inspection; load committed history and its canvas.
  await page.setViewportSize({ width: 1440, height: 1000 });
  const projectsTile = page.locator('[data-space="projectFiles"]');
  await expect(projectsTile).toHaveAccessibleName("项目");
  await expect(projectsTile.locator("svg.icon-folder-kanban")).toBeVisible();
  await projectsTile.click();
  await expect(page.getByRole("region", { name: "画布" })).toBeVisible({ timeout: 60000 });
  await expect(page.getByText("中文设计说明")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "项目版本" })).toBeVisible();
  await assertNoHorizontalOverflow(page, "项目文件画布桌面");
  await page.screenshot({ path: path.join(previewDir, "project-files-canvas-desktop.png"), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });

  await expect(page.getByRole("button", { name: "文件", exact: true })).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole("region", { name: "画布" })).toBeVisible();
  await assertNoHorizontalOverflow(page, "项目文件画布手机");
  await page.screenshot({ path: path.join(previewDir, "project-files-canvas-mobile.png"), fullPage: true });
  await page.getByRole("button", { name: "文件", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "搜索文件" })).toBeVisible();
  await page.getByRole("searchbox", { name: "搜索文件" }).fill("视觉验收说明");
  await expect(page.getByText("视觉验收说明.md").first()).toBeVisible();
  await assertNoHorizontalOverflow(page, "项目文件列表手机");
  await page.getByText("视觉验收说明.md", { exact: true }).first().click();
  await expect(page.getByText(/本文件由 E2E fixture 提供/)).toBeVisible();
});
