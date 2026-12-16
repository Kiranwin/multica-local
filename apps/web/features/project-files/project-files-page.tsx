"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@multica/core/api";
import { useAuthStore } from "@multica/core/auth";
import { useWorkspaceId } from "@multica/core/hooks";
import { useWorkspacePaths } from "@multica/core/paths";
import { isProjectArchived, projectListOptions } from "@multica/core/projects";
import { Button } from "@multica/ui/components/ui/button";
import { ArrowUpRight, ChevronRight, History, PanelLeft, RefreshCw } from "@multica/ui/icons";
import { useLocale, useT } from "@multica/views/i18n";
import { useAppShell } from "@multica/views/layout";
import { AppLink } from "@multica/views/navigation";
import { SnapshotBrowser } from "./snapshot-browser";
import { Status } from "./status";
import type { ProjectScope } from "./snapshot";

export function ProjectFilesPage({ projectId }: { projectId?: string }) {
  const wsId = useWorkspaceId();
  const userId = useAuthStore((state) => state.user?.id);
  const paths = useWorkspacePaths();
  const shell = useAppShell();
  const { t } = useT("projects");
  const projects = useQuery({ ...projectListOptions(wsId), enabled: Boolean(wsId && userId) });
  const project = projectId
    ? projects.data?.find((item) => item.id === projectId)
    : projects.data?.find((item) => !isProjectArchived(item)) ?? projects.data?.[0];

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background text-body">
      <header className="flex min-h-12 shrink-0 items-center gap-2 border-b px-3">
        {shell && <Button variant="ghost" size="icon-sm" onClick={shell.toggleNav} aria-expanded={shell.panelOpen}
          aria-label={t(($) => $.file_canvas.sidebar.toggle)}><PanelLeft /></Button>}
        <AppLink href={paths.projectFiles()} className="shrink-0 rounded-md font-medium text-muted-foreground hover:text-foreground">
          {t(($) => $.file_canvas.title)}
        </AppLink>
        {project && !projects.isError && <>
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
          <h1 className="min-w-0 truncate font-semibold"><AppLink href={paths.projectFiles(project.id)}>{project.title}</AppLink></h1>
          <AppLink className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted"
            href={paths.projectDetail(project.id)} aria-label={t(($) => $.file_canvas.project_details)}><ArrowUpRight className="size-4" /></AppLink>
        </>}
      </header>
      {projects.isPending || !userId || !wsId ? <Status>{t(($) => $.file_canvas.loading_projects)}</Status>
        : projects.isError ? <Status retry={projects.refetch}>{t(($) => $.file_canvas.retry_projects)}</Status>
        : !project ? <Status>{projectId ? <>{t(($) => $.file_canvas.project_unavailable)}
          <AppLink className="block underline" href={paths.projectFiles()}>{t(($) => $.file_canvas.workspace_projects)}</AppLink></>
          : t(($) => $.file_canvas.no_projects)}</Status>
        : <SubmittedVersions key={`${wsId}:${userId}:${project.id}`} scope={{ wsId, userId, projectId: project.id }} title={project.title} />}
    </div>
  );
}

function SubmittedVersions({ scope, title }: { scope: ProjectScope; title: string }) {
  const { t } = useT("projects");
  const locale = useLocale();
  const [pinned, setPinned] = useState("");
  const history = useQuery({
    queryKey: ["project-versions", scope],
    queryFn: ({ signal }) => api.listProjectVersions(scope.projectId, undefined, signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
    retry: 1,
  });
  const versions = history.data?.versions ?? [];
  const latest = versions[0]?.commit;
  const commit = versions.find((v) => v.commit === pinned)?.commit || latest;
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const label = t(($) => $.file_canvas.sidebar.project_versions);
  const refresh = t(($) => $.file_canvas.refresh);

  return <>
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b bg-muted/20 px-3 py-2">
      <div className="flex min-w-0 flex-1 basis-72 items-center gap-2">
        <History className="size-4 shrink-0 text-muted-foreground" />
        {commit && !history.isError ? <select aria-label={label} value={commit}
          className="h-8 min-w-0 flex-1 truncate rounded-md border bg-background px-2 font-medium"
          onChange={(event) => setPinned(event.target.value === latest ? "" : event.target.value)}>
          {versions.map((version, index) => {
            const time = Date.parse(version.created_at);
            return <option key={version.commit} value={version.commit}>
              {[index === 0 ? t(($) => $.file_canvas.submitted.latest) : t(($) => $.file_canvas.submitted.history),
                version.commit.slice(0, 8), Number.isFinite(time) && dates.format(time), version.message].filter(Boolean).join(" · ")}
            </option>;
          })}
        </select> : <span className="flex-1 font-medium">{label}</span>}
        <Button variant="ghost" size="icon-sm" aria-label={refresh} title={refresh} disabled={history.isFetching}
          onClick={() => void history.refetch()}><RefreshCw /></Button>
      </div>
      <p className="text-caption text-muted-foreground">{t(($) => $.file_canvas.submitted.notice)}</p>
    </div>
    {history.isPending ? <Status>{t(($) => $.file_canvas.sidebar.loading_versions)}</Status>
      : history.isError ? <Status retry={history.refetch}>{t(($) => $.file_canvas.submitted.versions_error)}</Status>
      : !commit ? <Status>{t(($) => $.file_canvas.submitted.no_version)}</Status>
      : <SnapshotBrowser key={commit} snapshot={{ ...scope, commit }} title={title} />}
  </>;
}
