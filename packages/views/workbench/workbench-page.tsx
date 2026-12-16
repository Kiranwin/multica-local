"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@multica/core/api";
import { useAuthStore } from "@multica/core/auth";
import { useWorkspaceId } from "@multica/core/hooks";
import { issueKeys } from "@multica/core/issues/queries";
import { issueRouteRef, useWorkspacePaths } from "@multica/core/paths";
import { defaultStorage } from "@multica/core/platform";
import { projectListOptions } from "@multica/core/projects/queries";
import type { Issue, Project } from "@multica/core/types";
import { Button } from "@multica/ui/components/ui/button";
import { Calendar } from "@multica/ui/components/ui/calendar";
import { Textarea } from "@multica/ui/components/ui/textarea";
import { ArrowUpRight, CalendarDays, FolderKanban, ListTodo, SquarePen, TriangleAlert, type IconComponent } from "@multica/ui/icons";
import { cn } from "@multica/ui/lib/utils";
import { useLocale, useT } from "../i18n";
import { CollapsedNavTrigger, PAGE_GUTTER } from "../layout/page-header";
import { AppLink } from "../navigation";
import { workbenchDateKey, workbenchNoteKey, workbenchOverview } from "./workbench-model";

const PANEL = "min-w-0 overflow-hidden rounded-xl bg-card text-card-foreground shadow-surface ring-1 ring-surface-border";
const ROW = "flex min-w-0 items-center gap-2 px-4 py-3 text-body transition-colors hover:bg-muted focus-visible:outline-ring focus-visible:-outline-offset-2";
const PREVIEW_ROWS = 5;

function Section({ id, title, icon: Icon, action, children }: {
  id: string;
  title: string;
  icon: IconComponent;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={PANEL}>
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
        <h2 id={id} className="flex items-center gap-2 text-body font-semibold">
          <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /> {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function SectionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <AppLink href={href} className="inline-flex shrink-0 items-center gap-1 rounded-sm text-label text-muted-foreground hover:text-foreground focus-visible:outline-ring">
      {children}<ArrowUpRight aria-hidden="true" className="size-3.5" />
    </AppLink>
  );
}

function Metric({ icon: Icon, label, count, detail, alert }: {
  icon: IconComponent;
  label: string;
  count: string;
  detail: string;
  alert?: boolean;
}) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-4 py-3 @xl:block @xl:p-5">
      <dt className="flex items-center gap-2 text-label font-medium">
        <span className={cn("grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground", alert && "bg-destructive/10 text-destructive")}>
          <Icon aria-hidden="true" className="size-4" />
        </span>
        {label}
      </dt>
      <dd className={cn("text-display-sm font-semibold tabular-nums @xl:mt-2", alert && "text-destructive")}>{count}</dd>
      <dd className="sr-only text-caption text-muted-foreground @xl:not-sr-only">{detail}</dd>
    </div>
  );
}

function StatusMessage({ children, retry, retryLabel }: { children: ReactNode; retry?: () => void; retryLabel?: string }) {
  return (
    <div className={cn("flex min-h-20 flex-wrap items-center justify-center gap-2 px-4 py-5 text-center text-label text-muted-foreground", retry && "text-destructive")} role="status">
      {children}
      {retry && <Button size="sm" variant="outline" onClick={retry}>{retryLabel}</Button>}
    </div>
  );
}

function IssueRow({ issue, today }: { issue: Issue; today?: string }) {
  const paths = useWorkspacePaths();
  const locale = useLocale();
  const { t } = useT("layout");
  const overdue = today && issue.due_date && issue.due_date < today;
  return (
    <li><AppLink href={paths.issueDetail(issueRouteRef(issue))} title={issue.title} className={ROW}>
      <span className="max-w-1/4 truncate text-caption text-muted-foreground">{issue.identifier}</span>
      <span className="min-w-0 flex-1 truncate">{issue.title}</span>
      {today && issue.due_date && (
        <time dateTime={issue.due_date} className={cn("shrink-0 text-caption tabular-nums text-muted-foreground", overdue && "font-medium text-destructive")}>
          {overdue && <span className="sr-only">{t(($) => $.workbench.overdue)} </span>}
          {new Date(`${issue.due_date}T12:00:00`).toLocaleDateString(locale, { month: "short", day: "numeric" })}
        </time>
      )}
    </AppLink></li>
  );
}

function ProjectRow({ project, showStatus }: { project: Project; showStatus?: boolean }) {
  const paths = useWorkspacePaths();
  const { t } = useT("projects");
  return (
    <li><AppLink href={paths.projectDetail(project.id)} title={project.title} className={ROW}>
      <FolderKanban aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{project.title}</span>
      {showStatus && <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-caption text-muted-foreground">{t(($) => $.status[project.status])}</span>}
    </AppLink></li>
  );
}

function LocalNote({ storageKey }: { storageKey: string }) {
  const { t } = useT("layout");
  const [note, setNote] = useState(() => {
    try { return defaultStorage.getItem(storageKey) ?? ""; } catch { return ""; }
  });
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    function syncNote(event: StorageEvent) {
      if (event.key !== storageKey && event.key !== null) return;
      if (event.storageArea === window.sessionStorage) return;
      setNote(event.newValue ?? "");
      setSaveFailed(false);
    }
    window.addEventListener("storage", syncNote);
    return () => window.removeEventListener("storage", syncNote);
  }, [storageKey]);

  return (
    <Section id="wb-note" title={t(($) => $.workbench.note)} icon={SquarePen} action={
      <span className="rounded-md bg-muted px-2 py-1 text-caption text-muted-foreground">{t(($) => $.workbench.local)}</span>
    }>
      <div className="space-y-2 p-4">
        <Textarea
          aria-labelledby="wb-note"
          aria-describedby="wb-note-help"
          className="min-h-32 resize-y text-body"
          value={note}
          placeholder={t(($) => $.workbench.note_placeholder)}
          onChange={(event) => {
            const value = event.target.value;
            setNote(value);
            try {
              if (value) defaultStorage.setItem(storageKey, value);
              else defaultStorage.removeItem(storageKey);
              setSaveFailed(false);
            } catch {
              setSaveFailed(true);
            }
          }}
        />
        <p id="wb-note-help" className="text-caption text-muted-foreground">{t(($) => $.workbench.note_help)}</p>
        {saveFailed && <p role="alert" className="text-caption text-destructive">{t(($) => $.workbench.note_failed)}</p>}
      </div>
    </Section>
  );
}

export function WorkbenchPage() {
  const { t } = useT("layout");
  const locale = useLocale();
  const paths = useWorkspacePaths();
  const wsId = useWorkspaceId();
  const user = useAuthStore((state) => state.user);
  const [now, setNow] = useState(() => new Date());
  const [picked, setPicked] = useState<Date>();
  const [month, setMonth] = useState<Date>();
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const selected = picked ?? now;
  const today = workbenchDateKey(now);
  const selectedKey = workbenchDateKey(selected);
  const issues = useQuery({
    queryKey: [...issueKeys.all(wsId), "workbench-assigned", user?.id],
    enabled: !!user && !!wsId,
    queryFn: async () => {
      const { issues } = await api.listIssues({ workspace_id: wsId, assignee_id: user?.id, open_only: true });
      return issues.filter((issue) => issue.assignee_type === "member" && issue.assignee_id === user?.id);
    },
    refetchInterval: 60_000,
  });
  const projects = useQuery(projectListOptions(wsId));
  const overview = useMemo(
    () => workbenchOverview(issues.data ?? [], projects.data ?? [], today),
    [issues.data, projects.data, today],
  );
  const issueDates = overview.assigned.filter((issue) => issue.due_date === selectedKey);
  const projectDates = overview.projects.filter((project) => project.due_date === selectedKey);
  const deadlineKeys = new Set([
    ...overview.assigned.map((issue) => issue.due_date),
    ...overview.projects.map((project) => project.due_date),
  ]);
  const displayDate = (date: Date) => date.toLocaleDateString(locale, { dateStyle: "full" });
  const formatCount = (count: number, ready: boolean) => ready ? count.toLocaleString(locale) : "—";
  const hour = now.getHours();
  const greeting = hour < 12 ? t(($) => $.workbench.morning) : hour < 18 ? t(($) => $.workbench.afternoon) : t(($) => $.workbench.evening);
  const loading = t(($) => $.workbench.loading);
  const retry = t(($) => $.workbench.retry);
  const issueError = t(($) => $.workbench.issue_error);
  const projectError = t(($) => $.workbench.project_error);

  return (
    <div data-tab-scroll-root="workbench" className="@container min-h-0 min-w-0 flex-1 overflow-y-auto bg-muted/30">
      <div className={cn(PAGE_GUTTER, "mx-auto flex max-w-6xl flex-col gap-4 py-4 @xl:gap-5 @xl:py-7")}>
        <header>
          <div className="flex items-center gap-2 text-label font-medium text-muted-foreground">
            <div className="md:hidden"><CollapsedNavTrigger /></div>
            {t(($) => $.nav.workbench)}
          </div>
          <h1 className="mt-1 wrap-anywhere text-display-sm font-semibold tracking-tight">
            {user?.name ? t(($) => $.workbench.greeting_with_name, { greeting, name: user.name }) : greeting}
          </h1>
          <time dateTime={today} className="mt-1 block text-body text-muted-foreground">{displayDate(now)}</time>
        </header>

        <dl aria-label={t(($) => $.workbench.overview)} className={cn(PANEL, "grid divide-y @xl:grid-cols-3 @xl:divide-x @xl:divide-y-0")}>
          <Metric icon={ListTodo} label={t(($) => $.workbench.assigned)} count={formatCount(overview.assigned.length, issues.data !== undefined)} detail={t(($) => $.workbench.assigned_detail)} />
          <Metric alert={overview.overdue > 0} icon={TriangleAlert} label={t(($) => $.workbench.overdue)} count={formatCount(overview.overdue, issues.data !== undefined)} detail={t(($) => $.workbench.overdue_detail)} />
          <Metric icon={FolderKanban} label={t(($) => $.workbench.active_projects)} count={formatCount(overview.activeProjects, projects.data !== undefined)} detail={t(($) => $.workbench.active_projects_detail)} />
        </dl>

        <div className="grid grid-cols-1 items-start gap-4 @3xl:grid-cols-[minmax(0,1fr)_minmax(18rem,0.64fr)] @3xl:gap-5">
          <div className="grid min-w-0 grid-cols-1 gap-4 @3xl:gap-5">
            <Section id="wb-issues" title={t(($) => $.workbench.todo)} icon={ListTodo} action={<SectionLink href={paths.myIssues()}>{t(($) => $.nav.my_issues)}</SectionLink>}>
              {issues.isError && <StatusMessage retry={() => void issues.refetch()} retryLabel={retry}>{issueError}</StatusMessage>}
              {issues.isPending ? <StatusMessage>{loading}</StatusMessage> :
                overview.assigned.length ? (
                  <ul className="divide-y">
                    {overview.assigned.slice(0, PREVIEW_ROWS).map((issue) => <IssueRow key={issue.id} issue={issue} today={today} />)}
                  </ul>
                ) : issues.isError ? null : <StatusMessage>{t(($) => $.workbench.no_issues)}</StatusMessage>}
            </Section>

            <Section id="wb-projects" title={t(($) => $.nav.projects)} icon={FolderKanban} action={<SectionLink href={paths.projects()}>{t(($) => $.workbench.all_projects)}</SectionLink>}>
              {projects.isError && <StatusMessage retry={() => void projects.refetch()} retryLabel={retry}>{projectError}</StatusMessage>}
              {projects.isPending ? <StatusMessage>{loading}</StatusMessage> :
                overview.projects.length ? (
                  <ul className="divide-y">
                    {overview.projects.slice(0, PREVIEW_ROWS).map((project) => <ProjectRow key={project.id} project={project} showStatus />)}
                  </ul>
                ) : projects.isError ? null : <StatusMessage>{t(($) => $.workbench.no_projects)}</StatusMessage>}
            </Section>
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-4 @3xl:gap-5">
            <Section id="wb-calendar" title={t(($) => $.workbench.calendar)} icon={CalendarDays} action={
              <Button variant="ghost" size="sm" onClick={() => { setPicked(undefined); setMonth(undefined); }}>{t(($) => $.workbench.today)}</Button>
            }>
              <div className="@container grid grid-cols-1 justify-items-center p-2">
                <Calendar
                  aria-labelledby="wb-calendar"
                  className="max-w-full bg-transparent [--cell-size:min(12cqw,2.5rem)]"
                  mode="single"
                  required
                  showOutsideDays={false}
                  selected={selected}
                  today={now}
                  month={month ?? now}
                  onMonthChange={setMonth}
                  onSelect={setPicked}
                  modifiers={{ deadline: (date) => deadlineKeys.has(workbenchDateKey(date)) }}
                  modifiersClassNames={{ deadline: "[&>button]:underline [&>button]:underline-offset-4" }}
                  formatters={{
                    formatCaption: (date) => date.toLocaleDateString(locale, { year: "numeric", month: "long" }),
                    formatWeekdayName: (date) => date.toLocaleDateString(locale, { weekday: "short" }),
                  }}
                  labels={{
                    labelPrevious: () => t(($) => $.workbench.previous_month),
                    labelNext: () => t(($) => $.workbench.next_month),
                    labelWeekday: (date) => date.toLocaleDateString(locale, { weekday: "long" }),
                    labelDayButton: (date, modifiers) => modifiers.deadline
                      ? t(($) => $.workbench.date_with_deadlines, { date: displayDate(date) })
                      : displayDate(date),
                  }}
                />
              </div>
              <div className="border-t bg-muted/30 px-4 py-3" aria-live="polite">
                <h3 className="text-label font-medium">{displayDate(selected)}</h3>
                <p className="text-caption text-muted-foreground">{t(($) => $.workbench.deadlines)}</p>
              </div>
              {(issueDates.length > 0 || projectDates.length > 0) && (
                <ul className="divide-y border-t">
                  {issueDates.map((issue) => <IssueRow key={`issue-${issue.id}`} issue={issue} />)}
                  {projectDates.map((project) => <ProjectRow key={`project-${project.id}`} project={project} />)}
                </ul>
              )}
              {issues.isPending || projects.isPending ? <StatusMessage>{loading}</StatusMessage> :
                issues.isError || projects.isError ? <StatusMessage>{t(($) => $.workbench.partial_calendar)}</StatusMessage> :
                !issueDates.length && !projectDates.length ? <StatusMessage>{t(($) => $.workbench.no_deadlines)}</StatusMessage> : null}
            </Section>
            {user && <LocalNote key={workbenchNoteKey(wsId, user.id)} storageKey={workbenchNoteKey(wsId, user.id)} />}
          </div>
        </div>
      </div>
    </div>
  );
}
