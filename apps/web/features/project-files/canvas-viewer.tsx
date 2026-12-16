import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@multica/ui/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@multica/ui/components/ui/dialog";
import { FileImage, FileText, Folder, Link2, Minus, Plus, Scan } from "@multica/ui/icons";
import { useLocale, useT } from "@multica/views/i18n";
import { fitViewport, zoomAt, type CanvasViewport, type Rect } from "./canvas-geometry";
import { cardColor, normalizeCanvasUrl, parseCanvas, type Card } from "./canvas-model";
import { basename, canvasLimit, readEntry, type Entry, type indexManifest, type Snapshot } from "./snapshot";
import { Status } from "./status";

type CanvasProps = {
  snapshot: Snapshot;
  index: ReturnType<typeof indexManifest>;
  title: string;
  open: (entry: Entry) => void;
};

export function CanvasViewer({ snapshot, index, title, open }: CanvasProps) {
  const { t } = useT("projects");
  const entry = index.canvas;
  const canvas = useQuery({
    queryKey: ["project-canvas", snapshot, entry?.id],
    enabled: !!entry && entry.size <= canvasLimit,
    queryFn: async ({ signal }) => {
      if (!entry) throw new Error("Missing canvas");
      const bytes = await readEntry(snapshot, entry, signal, canvasLimit);
      return parseCanvas(JSON.parse(new TextDecoder().decode(bytes)));
    },
    staleTime: Infinity,
    gcTime: 30_000,
    retry: false,
  });
  if (!entry) return <Status>{t(($) => $.file_canvas.canvas_view.empty_canvas)}</Status>;
  if (entry.size > canvasLimit) return <Status>{t(($) => $.file_canvas.preview_status.too_large)}</Status>;
  if (canvas.isError) return <Status retry={canvas.refetch}>{t(($) => $.file_canvas.submitted.canvas_error)}</Status>;
  if (canvas.isPending) return <Status>{t(($) => $.file_canvas.submitted.canvas_loading)}</Status>;
  const { cards, rects, lines } = canvas.data;
  if (!cards.length) return <Status>{t(($) => $.file_canvas.canvas_view.empty_canvas)}</Status>;

  return <Viewport rects={rects}>
    <svg aria-hidden="true" className="pointer-events-none absolute overflow-visible" width="1" height="1">
      {lines.map((line) => <path key={line.id} d={line.path} vectorEffect="non-scaling-stroke" fill="none"
        className="stroke-muted-foreground/70" strokeWidth={1.5} strokeDasharray={line.style === "dashed" ? "7 5" : undefined} />)}
    </svg>
    {lines.map(({ id, label, midpoint }) => label && <span key={id} style={{ left: midpoint.x, top: midpoint.y }}
      className="absolute max-w-48 -translate-x-1/2 -translate-y-1/2 truncate rounded-md border bg-background px-2 py-0.5 text-caption text-muted-foreground" title={label}>{label}</span>)}
    {cards.map((card) => {
      const rect = rects.get(card.id)!;
      const color = cardColor(card.color);
      return <div key={card.id} className="absolute overflow-hidden rounded-lg border bg-card text-card-foreground shadow-sm focus-within:ring-2 focus-within:ring-ring"
        style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height, borderColor: color,
          backgroundColor: color ? `color-mix(in srgb, ${color} 14%, var(--card))` : undefined }}>
        <CardBody card={card} title={title} open={open} byId={index.byId} />
      </div>;
    })}
  </Viewport>;
}

const tile = "flex size-full min-w-0 items-center gap-2 px-3 text-left font-medium hover:bg-muted/50";

function CardBody({ card, title, open, byId }: { card: Card; title: string; open: CanvasProps["open"]; byId: Map<string, Entry> }) {
  const { t } = useT("projects");
  switch (card.kind) {
    case "project-title":
      return <div className="grid size-full place-items-center px-3 text-center text-title font-semibold break-words">{title}</div>;
    case "note":
    case "sticky-note": {
      const heading = card.kind === "sticky-note" && card.title;
      return <Dialog>
        <DialogTrigger className="size-full overflow-hidden px-3 py-1 text-left whitespace-pre-wrap break-words hover:bg-muted/50">
          {heading && <strong className="block truncate">{heading}</strong>}
          {card.text || (!heading && t(($) => $.file_canvas.submitted.empty_note))}
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>{heading || title}</DialogTitle>
          <div className="max-h-[60dvh] overflow-auto whitespace-pre-wrap break-words">{card.text}</div>
        </DialogContent>
      </Dialog>;
    }
    case "url": {
      const url = normalizeCanvasUrl(card.url);
      const label = <><Link2 className="size-4 shrink-0" /><span className="truncate">{card.title || card.url}</span></>;
      return url ? <a className={tile} title={url} href={url} target="_blank" rel="noopener noreferrer" draggable={false}>{label}</a>
        : <div className={tile}>{label}</div>;
    }
    case "external-file":
    case "external-folder":
      return <div className={tile} title={card.name}><span className="truncate">{card.name}</span>
        <span className="shrink-0 text-caption text-muted-foreground">{t(($) => $.file_canvas.submitted.external)}</span></div>;
    case "file":
    case "folder": {
      const entry = byId.get(card.fileId);
      if (!entry || entry.directory !== (card.kind === "folder")) return <div className={tile} title={card.path}>
        <span className="truncate">{basename(card.path)}</span><span className="shrink-0 text-caption text-muted-foreground">{t(($) => $.file_canvas.submitted.missing)}</span>
      </div>;
      const Icon = entry.directory ? Folder : card.fileKind === "image" ? FileImage : FileText;
      return <button type="button" className={tile} title={entry.path} onClick={() => open(entry)}>
        <Icon className="size-4 shrink-0 text-brand" /><span className="truncate">{basename(entry.path)}</span>
      </button>;
    }
  }
}

function Viewport({ rects, children }: { rects: Map<string, Rect>; children: ReactNode }) {
  const { t } = useT("projects");
  const locale = useLocale();
  const surface = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; view: CanvasViewport } | null>(null);
  const [view, setView] = useState<CanvasViewport>({ x: 0, y: 0, zoom: 1 });
  const fit = () => {
    const node = surface.current;
    if (!node) return;
    const next = fitViewport(rects.values(), node.clientWidth, node.clientHeight);
    if (next) setView(next);
  };
  useLayoutEffect(() => {
    const node = surface.current!;
    function resize() {
      const next = fitViewport(rects.values(), node.clientWidth, node.clientHeight);
      if (next) setView(next);
    }
    function wheel(event: WheelEvent) {
      event.preventDefault();
      const box = node.getBoundingClientRect();
      const anchor = { x: event.clientX - box.left, y: event.clientY - box.top };
      setView((prev) => zoomAt(prev, anchor, prev.zoom * Math.exp(-event.deltaY * 0.002)));
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    node.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      node.removeEventListener("wheel", wheel);
    };
  }, [rects]);
  function zoom(factor: number) {
    const node = surface.current!;
    setView(zoomAt(view, { x: node.clientWidth / 2, y: node.clientHeight / 2 }, view.zoom * factor));
  }

  return <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-muted/20">
    <div ref={surface} className="relative min-h-0 flex-1 cursor-grab touch-none overflow-hidden select-none active:cursor-grabbing"
      role="region" tabIndex={0} aria-label={t(($) => $.file_canvas.canvas)}
      style={{ backgroundImage: "radial-gradient(var(--border) 1px, transparent 1px)", backgroundSize: "20px 20px", backgroundPosition: `${view.x}px ${view.y}px` }}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary || (event.target instanceof Element && event.target.closest("a,button"))) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, view };
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start || event.pointerId !== start.id) return;
        setView({ ...start.view, x: start.view.x + event.clientX - start.x, y: start.view.y + event.clientY - start.y });
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={(event) => {
        if (!event.key.startsWith("Arrow")) return;
        event.preventDefault();
        setView({ ...view, x: view.x + (event.key === "ArrowLeft" ? 60 : event.key === "ArrowRight" ? -60 : 0),
          y: view.y + (event.key === "ArrowUp" ? 60 : event.key === "ArrowDown" ? -60 : 0) });
      }}>
      <div className="absolute origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>{children}</div>
    </div>
    <div className="flex shrink-0 items-center justify-center gap-1 border-t bg-background p-1">
      <Button size="icon-sm" variant="ghost" onClick={() => zoom(0.8)} aria-label={t(($) => $.file_canvas.zoom_out)}><Minus /></Button>
      <Button size="sm" variant="ghost" className="tabular-nums" aria-label={t(($) => $.file_canvas.reset_zoom)} onClick={() => zoom(1 / view.zoom)}>
        {view.zoom.toLocaleString(locale, { style: "percent", maximumSignificantDigits: 3 })}
      </Button>
      <Button size="icon-sm" variant="ghost" onClick={() => zoom(1.25)} aria-label={t(($) => $.file_canvas.zoom_in)}><Plus /></Button>
      <Button size="sm" variant="ghost" onClick={fit}><Scan />{t(($) => $.file_canvas.fit_canvas)}</Button>
    </div>
  </div>;
}
