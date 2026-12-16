// Read-only geometry from the desktop project-canvas-gesture model. Keep the
// world transform and Bézier control points identical across viewers.
export interface Point { x: number; y: number }
export interface Rect extends Point { width: number; height: number }
export interface CanvasViewport extends Point { zoom: number }
export type CanvasEdge = "top" | "right" | "bottom" | "left";
export const MIN_ZOOM = 0.000001;
export const MAX_ZOOM = 4;
const FIT_PADDING = 48;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function toWorld(point: Point, view: CanvasViewport): Point {
  return { x: (point.x - view.x) / view.zoom, y: (point.y - view.y) / view.zoom };
}

export function zoomAt(view: CanvasViewport, anchor: Point, requested: number): CanvasViewport {
  const zoom = clamp(requested, MIN_ZOOM, MAX_ZOOM);
  const point = toWorld(anchor, view);
  return { x: anchor.x - point.x * zoom, y: anchor.y - point.y * zoom, zoom };
}

export function fitViewport(rects: Iterable<Rect>, width: number, height: number): CanvasViewport | undefined {
  const bounds = rectBounds(rects);
  if (!bounds || !width || !height) return;
  const zoom = clamp(Math.min((Math.max(1, width - 2 * FIT_PADDING)) / bounds.width, (Math.max(1, height - 2 * FIT_PADDING)) / bounds.height, 1), MIN_ZOOM, 1);
  return centerViewport(bounds, width, height, zoom);
}

export function centerViewport(rect: Rect, width: number, height: number, zoom: number): CanvasViewport {
  return { x: width / 2 - (rect.x + rect.width / 2) * zoom, y: height / 2 - (rect.y + rect.height / 2) * zoom, zoom };
}

export function rectBounds(rects: Iterable<Rect>): Rect | undefined {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const rect of rects) {
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  if (!Number.isFinite(left)) return;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function edgePoint(rect: Rect, edge: CanvasEdge): Point {
  return {
    x: rect.x + rect.width * (edge === "left" ? 0 : edge === "right" ? 1 : 0.5),
    y: rect.y + rect.height * (edge === "top" ? 0 : edge === "bottom" ? 1 : 0.5),
  };
}

export function facingEdges(from: Rect, to: Rect): [CanvasEdge, CanvasEdge] {
  const dx = to.x + to.width / 2 - (from.x + from.width / 2);
  const dy = to.y + to.height / 2 - (from.y + from.height / 2);
  const horizontal = Math.abs(dx) - (from.width + to.width) / 2;
  const vertical = Math.abs(dy) - (from.height + to.height) / 2;
  if ((horizontal >= vertical && horizontal >= 0) || (horizontal < 0 && vertical < 0 && Math.abs(dx) >= Math.abs(dy))) {
    return dx < 0 ? ["left", "right"] : ["right", "left"];
  }
  return dy < 0 ? ["top", "bottom"] : ["bottom", "top"];
}

function extend(point: Point, edge: CanvasEdge, length: number): Point {
  return {
    x: point.x + (edge === "left" ? -length : edge === "right" ? length : 0),
    y: point.y + (edge === "top" ? -length : edge === "bottom" ? length : 0),
  };
}

export function connectionCurve(start: Point, end: Point, source: CanvasEdge, target?: CanvasEdge) {
  const distance = Math.min(128, Math.hypot(end.x - start.x, end.y - start.y) * 0.42);
  const a = extend(start, source, distance);
  const b = target ? extend(end, target, distance) : end;
  return {
    path: `M${start.x},${start.y} C${a.x},${a.y} ${b.x},${b.y} ${end.x},${end.y}`,
    midpoint: { x: (start.x + 3 * a.x + 3 * b.x + end.x) / 8, y: (start.y + 3 * a.y + 3 * b.y + end.y) / 8 },
  };
}
