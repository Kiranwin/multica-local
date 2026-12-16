import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@multica/core/api";
import { Button } from "@multica/ui/components/ui/button";
import { Input } from "@multica/ui/components/ui/input";
import { ArrowUp, FileText, Folder, LayoutGrid, X } from "@multica/ui/icons";
import { cn } from "@multica/ui/lib/utils";
import { useLocale, useT } from "@multica/views/i18n";
import { CanvasViewer } from "./canvas-viewer";
import { FilePreview } from "./file-preview";
import { basename, fileSize, indexManifest, parent, type Entry, type Snapshot } from "./snapshot";
import { Status } from "./status";

export function SnapshotBrowser({ snapshot, title }: { snapshot: Snapshot; title: string }) {
  const { t } = useT("projects");
  const locale = useLocale();
  const manifest = useQuery({
    queryKey: ["project-manifest", snapshot],
    queryFn: ({ signal }) => api.getProjectVersion(snapshot.projectId, snapshot.commit, signal),
    staleTime: Infinity,
    gcTime: 0,
    retry: 1,
  });
  const index = useMemo(() => manifest.data && indexManifest(manifest.data, locale), [manifest.data, locale]);
  const [folder, setFolder] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string>();
  const [showFiles, setShowFiles] = useState(false);
  const query = search.trim().toLowerCase();
  const entries = useMemo(() => query ? index?.searchable.filter((entry) => entry.path.toLowerCase().includes(query))
    : index?.children.get(folder), [query, index, folder]);
  if (manifest.isError) return <Status retry={manifest.refetch}>{t(($) => $.file_canvas.submitted.manifest_error)}</Status>;
  if (!index) return <Status>{t(($) => $.file_canvas.loading_files)}</Status>;
  const file = selected && index.byId.get(selected);

  function openFolder(path: string) {
    setSearch("");
    setFolder(path);
    setShowFiles(true);
    setSelected(undefined);
  }
  function open(entry: Entry) {
    if (entry.directory) return openFolder(entry.path);
    setSelected(entry.id);
    setShowFiles(false);
    if (!query) setFolder(parent(entry.path));
  }
  function showCanvas() {
    setSelected(undefined);
    setShowFiles(false);
  }

  return <div className="@container flex min-h-0 flex-1 flex-col">
    <div className="flex items-center gap-1 border-b p-1.5 @2xl:hidden">
      <Button variant={showFiles ? "secondary" : "ghost"} size="sm" onClick={() => setShowFiles(true)}>
        <Folder />{t(($) => $.file_canvas.sidebar.files)}
      </Button>
      <Button variant={!showFiles && !file ? "secondary" : "ghost"} size="sm" onClick={showCanvas}>
        <LayoutGrid />{t(($) => $.file_canvas.canvas)}
      </Button>
      {file && <Button className="min-w-0 shrink" variant={showFiles ? "ghost" : "secondary"} size="sm" onClick={() => setShowFiles(false)}>
        <FileText /><span className="truncate">{basename(file.path)}</span>
      </Button>}
    </div>
    <div className="flex min-h-0 flex-1">
      <section className={cn("min-w-0 flex-1 flex-col @2xl:flex @2xl:w-72 @2xl:flex-none @2xl:border-r", showFiles ? "flex" : "hidden")}>
        <div className="flex flex-col gap-2 p-3 pb-1">
          <Input type="search" aria-label={t(($) => $.file_canvas.search)} placeholder={t(($) => $.file_canvas.search)}
            value={search} onChange={(event) => setSearch(event.target.value)} />
          <div className="flex items-center gap-1 text-caption text-muted-foreground">
            {folder && !query && <Button variant="ghost" size="icon-sm" aria-label={t(($) => $.file_canvas.submitted.parent)}
              onClick={() => openFolder(parent(folder))}><ArrowUp /></Button>}
            <button type="button" onClick={() => openFolder("")} className="shrink-0 rounded-sm py-1.5 hover:text-foreground">
              {t(($) => $.file_canvas.submitted.root)}
            </button>
            {folder && !query && <span dir="auto" title={folder} className="truncate">/ {folder}</span>}
            {query && <Button className="ml-auto" variant="ghost" size="icon-sm" aria-label={t(($) => $.file_canvas.submitted.cancel)} onClick={() => setSearch("")}><X /></Button>}
          </div>
        </div>
        {entries?.length ? <FileRows key={`${folder}:${query}`} entries={entries} search={!!query} open={open} selected={selected} />
          : <Status>{query ? t(($) => $.file_canvas.no_results) : t(($) => $.file_canvas.empty_folder)}</Status>}
      </section>
      <section className={cn("min-h-0 min-w-0 flex-1 flex-col @2xl:flex", showFiles ? "hidden" : "flex")}>
        {file ? <FilePreview key={file.id} entry={file} snapshot={snapshot} close={showCanvas} />
          : <CanvasViewer snapshot={snapshot} index={index} title={title} open={open} />}
      </section>
    </div>
  </div>;
}

function FileRows({ entries, selected, search, open }: {
  entries: Entry[]; selected?: string; search: boolean; open: (entry: Entry) => void;
}) {
  const [limit, setLimit] = useState(100);
  const { t } = useT("projects");
  const locale = useLocale();
  return <div className="min-h-0 overflow-auto px-2 pb-3">
    {entries.slice(0, limit).map((entry) => {
      const Icon = entry.directory ? Folder : FileText;
      return <button type="button" key={entry.id} title={entry.path} onClick={() => open(entry)} aria-current={entry.id === selected}
        className="flex min-h-10 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted aria-current:bg-accent">
        <Icon className={cn("size-4 shrink-0", entry.directory ? "text-brand" : "text-muted-foreground")} />
        <span className="min-w-0 flex-1">
          <span dir="auto" className="block truncate">{basename(entry.path)}</span>
          {search && <span className="block truncate text-caption text-muted-foreground">{parent(entry.path)}</span>}
        </span>
        {!entry.directory && <span className="text-caption tabular-nums text-muted-foreground">{fileSize(entry.size, locale)}</span>}
      </button>;
    })}
    {limit < entries.length && <Button className="w-full" variant="ghost" onClick={() => setLimit(limit + 100)}>{t(($) => $.file_canvas.submitted.more)}</Button>}
  </div>;
}
