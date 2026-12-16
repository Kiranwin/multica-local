import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@multica/core/api";
import { Button } from "@multica/ui/components/ui/button";
import { Download, X } from "@multica/ui/icons";
import { useLocale, useT } from "@multica/views/i18n";
import { basename, downloadLimit, fileSize, imageLimit, previewType, readEntry, textLimit, type Entry, type Snapshot } from "./snapshot";
import { Status } from "./status";

type FileProps = { snapshot: Snapshot; entry: Entry };
type SavePicker = (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;

async function saveFile({ snapshot, entry }: FileProps, signal: AbortSignal) {
  const name = basename(entry.path);
  if (entry.size > downloadLimit) {
    const picker = (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
    if (!picker) return false;
    const handle = await picker.call(window, { suggestedName: name });
    signal.throwIfAborted();
    const response = await api.getProjectVersionFile(snapshot.projectId, snapshot.commit, entry.id, signal);
    if (!response.body) throw new Error("Missing project file");
    const stream = await handle.createWritable();
    await response.body.pipeTo(stream, { signal });
  } else {
    const bytes = await readEntry(snapshot, entry, signal, downloadLimit);
    signal.throwIfAborted();
    const link = document.createElement("a");
    link.download = name;
    link.href = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
  }
  return true;
}

export function FilePreview({ snapshot, entry, close }: FileProps & { close: () => void }) {
  const { t } = useT("projects");
  const locale = useLocale();
  const controller = useRef<AbortController | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<"unsupported" | "failed">();
  useEffect(() => () => controller.current?.abort(), []);
  async function download() {
    const request = new AbortController();
    controller.current = request;
    setSaving(true);
    setError(undefined);
    try {
      if (!await saveFile({ snapshot, entry }, request.signal)) setError("unsupported");
    } catch (reason) {
      if (!request.signal.aborted && !(reason instanceof Error && reason.name === "AbortError")) setError("failed");
      request.abort();
    } finally {
      controller.current = null;
      setSaving(false);
    }
  }
  const type = previewType(entry.path);
  return <>
    <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
      <div className="min-w-0 flex-1">
        <p dir="auto" title={entry.path} className="truncate font-medium">{entry.path}</p>
        <p className="truncate text-caption text-muted-foreground">
          {[fileSize(entry.size, locale), entry.modified_at_ms != null && new Date(entry.modified_at_ms).toLocaleString(locale)].filter(Boolean).join(" · ")}
        </p>
      </div>
      <Button size="sm" variant="outline" onClick={saving ? () => controller.current?.abort() : download}>
        {saving ? <>{t(($) => $.file_canvas.submitted.cancel)}<X /></> : <><Download />{t(($) => $.file_canvas.submitted.download)}</>}
      </Button>
      <Button size="icon-sm" variant="ghost" onClick={close} aria-label={t(($) => $.file_canvas.close_preview)}><X /></Button>
    </div>
    {saving && <p className="p-2 text-caption" role="status">{t(($) => $.file_canvas.submitted.downloading)}</p>}
    {error && <p className="p-2 text-caption text-destructive" role="alert">{error === "failed" ? t(($) => $.file_canvas.submitted.download_failed) : t(($) => $.file_canvas.submitted.large_download)}</p>}
    {!type ? <Status>{t(($) => $.file_canvas.preview_status.unsupported)}</Status>
      : type !== "text" && entry.size > imageLimit ? <Status>{t(($) => $.file_canvas.preview_status.too_large)}</Status>
      : <PreviewBody snapshot={snapshot} entry={entry} type={type} />}
  </>;
}

function PreviewBody({ snapshot, entry, type }: FileProps & { type: string }) {
  const { t } = useT("projects");
  const preview = useQuery({
    queryKey: ["project-preview", snapshot, entry.id],
    queryFn: async ({ signal }) => {
      const text = type === "text";
      const bytes = await readEntry(snapshot, entry, signal, text ? textLimit : imageLimit, text);
      if (!text) return new Blob([bytes], { type });
      if (bytes.includes(0)) return null;
      return new TextDecoder().decode(bytes, { stream: entry.size > textLimit });
    },
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  if (preview.isPending) return <Status>{t(($) => $.file_canvas.loading_preview)}</Status>;
  if (preview.isError) return <Status retry={preview.refetch}>{t(($) => $.file_canvas.preview_status.unavailable)}</Status>;
  if (preview.data === null) return <Status>{t(($) => $.file_canvas.preview_status.unsupported)}</Status>;
  if (typeof preview.data === "string") return <>
    {entry.size > textLimit && <p className="bg-muted p-2 text-caption">{t(($) => $.file_canvas.preview_truncated)}</p>}
    <pre className="min-h-0 flex-1 overflow-auto p-4 font-mono text-body whitespace-pre-wrap break-all">{preview.data}</pre>
  </>;
  return <PreviewImage blob={preview.data} path={entry.path} />;
}

function PreviewImage({ blob, path }: { blob: Blob; path: string }) {
  const { t } = useT("projects");
  const image = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  if (failed) return <Status>{t(($) => $.file_canvas.preview_status.unavailable)}</Status>;
  // Blob URLs are local to the authenticated preview, not Next image sources.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={image} alt={path} onError={() => setFailed(true)} className="min-h-0 flex-1 object-contain p-4" />;
}
