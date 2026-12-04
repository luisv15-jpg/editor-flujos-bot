import { outputPorts, type FlowNode, type Position } from '../engine';

export const GRID = 16;
export const NODE_WIDTH = 240;
export const HEADER_HEIGHT = 32;
export const BODY_HEIGHT = 64;
export const PORT_ROW_HEIGHT = 32;
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 2;

/** Holgura de las conexiones que vuelven hacia atrás: cuánto salen del nodo antes de girar. */
const ROUTE_OFFSET = 24;
const ROUTE_RADIUS = 12;
const LANE_CLEARANCE = 16;
const MIN_HANDLE = 40;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect extends Point, Size {}

/** Transformación pantalla = mundo × zoom + (x, y). */
export interface Viewport {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export function snap(value: number, grid: number = GRID): number {
  return Math.round(value / grid) * grid;
}

export function snapPosition(position: Position): Position {
  return { x: snap(position.x), y: snap(position.y) };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * El tamaño sale de los datos y no del DOM: así las conexiones se calculan sin medir
 * nada y la geometría se prueba en Node. Las salidas con nombre ocupan una fila cada una.
 */
export function nodeSize(node: FlowNode): Size {
  return { width: NODE_WIDTH, height: HEADER_HEIGHT + BODY_HEIGHT + labeledPortCount(node) * PORT_ROW_HEIGHT };
}

export function nodeRect(node: FlowNode): Rect {
  return { ...node.position, ...nodeSize(node) };
}

/** Salidas que se dibujan como filas. "Siguiente" va en la cabecera, alineada con la entrada. */
export function labeledPortCount(node: FlowNode): number {
  const ports = outputPorts(node);
  return ports.length === 1 && ports[0]?.id === 'next' ? 0 : ports.length;
}

export function inputAnchor(node: FlowNode): Point {
  return { x: node.position.x, y: node.position.y + HEADER_HEIGHT / 2 };
}

export function outputAnchor(node: FlowNode, portId: string): Point | null {
  const ports = outputPorts(node);
  const index = ports.findIndex((port) => port.id === portId);
  if (index === -1) return null;
  const right = node.position.x + NODE_WIDTH;
  if (labeledPortCount(node) === 0) return { x: right, y: node.position.y + HEADER_HEIGHT / 2 };
  const rowTop = node.position.y + HEADER_HEIGHT + BODY_HEIGHT + index * PORT_ROW_HEIGHT;
  return { x: right, y: rowTop + PORT_ROW_HEIGHT / 2 };
}

/** Curva Bézier cúbica con tiradores horizontales, para conexiones que avanzan. */
export function forwardPath(from: Point, to: Point): string {
  const handle = Math.max(MIN_HANDLE, Math.abs(to.x - from.x) / 2);
  return `M ${from.x} ${from.y} C ${from.x + handle} ${from.y}, ${to.x - handle} ${to.y}, ${to.x} ${to.y}`;
}

export interface EdgeRouteInput {
  readonly from: Point;
  readonly to: Point;
  readonly source: Rect;
  readonly target: Rect;
  readonly obstacles: readonly Rect[];
}

/**
 * Si el destino queda a la derecha (aunque sea poco), una curva simple. Si queda atrás, la curva
 * cruzaría los nodos: se rutea en tramos rectos con esquinas curvas por un carril libre.
 */
export function edgePath(input: EdgeRouteInput): string {
  const { from, to } = input;
  if (to.x >= from.x) return forwardPath(from, to);
  const lane = backwardLane(input.source, input.target, input.obstacles);
  const outX = from.x + ROUTE_OFFSET;
  const inX = to.x - ROUTE_OFFSET;
  return [
    `M ${from.x} ${from.y}`,
    corner({ x: outX, y: from.y }, from, { x: outX, y: lane }),
    corner({ x: outX, y: lane }, { x: outX, y: from.y }, { x: inX, y: lane }),
    corner({ x: inX, y: lane }, { x: outX, y: lane }, { x: inX, y: to.y }),
    corner({ x: inX, y: to.y }, { x: inX, y: lane }, to),
    `L ${to.x} ${to.y}`,
  ].join(' ');
}

/** Punto medio visual de la conexión: ahí va el botón para quitarla. */
export function edgeMidpoint(input: EdgeRouteInput): Point {
  const { from, to } = input;
  if (to.x >= from.x) return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const lane = backwardLane(input.source, input.target, input.obstacles);
  return { x: (from.x + ROUTE_OFFSET + to.x - ROUTE_OFFSET) / 2, y: lane };
}

/** Esquina redondeada con una Bézier cuadrática, recortando el radio si el tramo es corto. */
function corner(at: Point, previous: Point, next: Point): string {
  const radius = Math.min(ROUTE_RADIUS, distance(at, previous) / 2, distance(at, next) / 2);
  const enter = towards(at, previous, radius);
  const exit = towards(at, next, radius);
  return `L ${enter.x} ${enter.y} Q ${at.x} ${at.y} ${exit.x} ${exit.y}`;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function towards(from: Point, to: Point, length: number): Point {
  const total = distance(from, to);
  if (total === 0) return from;
  return { x: from.x + ((to.x - from.x) * length) / total, y: from.y + ((to.y - from.y) * length) / total };
}

/**
 * Altura del carril horizontal de una conexión hacia atrás. Si el destino está más
 * abajo y hay un hueco libre encima de él, va por ese hueco; si no, por debajo de todo.
 */
export function backwardLane(source: Rect, target: Rect, obstacles: readonly Rect[]): number {
  const left = target.x - ROUTE_OFFSET;
  const right = source.x + source.width + ROUTE_OFFSET;
  const inSpan = obstacles.filter((rect) => rect.x < right && rect.x + rect.width > left);
  const sourceBottom = source.y + source.height;
  if (target.y > sourceBottom) {
    const above = inSpan.filter((rect) => rect.y + rect.height <= target.y);
    const floor = Math.max(sourceBottom, ...above.map((rect) => rect.y + rect.height));
    if (target.y - floor >= 2 * LANE_CLEARANCE) return (floor + target.y) / 2;
  }
  const top = Math.min(source.y, target.y);
  const bottom = Math.max(sourceBottom, target.y + target.height);
  const blocking = inSpan.filter((rect) => rect.y < bottom && rect.y + rect.height > top);
  return Math.max(bottom, ...blocking.map((rect) => rect.y + rect.height)) + LANE_CLEARANCE * 2;
}

export function boundsOf(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.width));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function screenToWorld(viewport: Viewport, point: Point): Point {
  return { x: (point.x - viewport.x) / viewport.zoom, y: (point.y - viewport.y) / viewport.zoom };
}

/** Zoom manteniendo fijo el punto de la pantalla que está bajo el cursor. */
export function zoomAt(viewport: Viewport, zoom: number, anchor: Point): Viewport {
  const next = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const world = screenToWorld(viewport, anchor);
  return { zoom: next, x: anchor.x - world.x * next, y: anchor.y - world.y * next };
}

export function fitView(bounds: Rect, size: Size, padding: number, maxZoom = 1): Viewport {
  const availableWidth = Math.max(1, size.width - padding * 2);
  const availableHeight = Math.max(1, size.height - padding * 2);
  const zoom = clamp(Math.min(availableWidth / bounds.width, availableHeight / bounds.height), MIN_ZOOM, maxZoom);
  return {
    zoom,
    x: (size.width - bounds.width * zoom) / 2 - bounds.x * zoom,
    y: (size.height - bounds.height * zoom) / 2 - bounds.y * zoom,
  };
}

/**
 * Vista al abrir: si todo el flujo entra legible se ajusta; si no, se muestra el
 * comienzo a un zoom cómodo. Un flujo entero a 30 % no se puede leer.
 */
export function initialViewport(bounds: Rect, size: Size, padding: number, readableZoom: number): Viewport {
  const fitted = fitView(bounds, size, padding);
  if (fitted.zoom >= readableZoom) return fitted;
  return { zoom: readableZoom, x: padding - bounds.x * readableZoom, y: padding - bounds.y * readableZoom };
}

export function centerOn(viewport: Viewport, point: Point, size: Size): Viewport {
  return { ...viewport, x: size.width / 2 - point.x * viewport.zoom, y: size.height / 2 - point.y * viewport.zoom };
}

export function rectsOverlap(a: Rect, b: Rect, gap = 0): boolean {
  return a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
}
