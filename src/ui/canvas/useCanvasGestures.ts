import { useEffect, useRef, type MutableRefObject, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import type { Position } from '../../engine';
import { screenToWorld, snapPosition, zoomAt, MAX_ZOOM, MIN_ZOOM, type Point, type Viewport } from '../../core/geometry';
import { clearSelection, linkPorts, moveNodeTo, selectEdge, selectNode, setViewport } from '../../store/actions';
import { currentFlow, getEditor, setEditor } from '../../store/editor-store';

/** Umbral para no confundir un clic con un arrastre. */
const DRAG_THRESHOLD = 4;
/** En táctil el dedo tiembla más: hace falta moverse más para que cuente. */
const TOUCH_SLOP = 8;
/** En táctil, mantener presionado un nodo para moverlo; deslizar sin esperar mueve el lienzo. */
const LONG_PRESS_MS = 350;
const WHEEL_ZOOM_SPEED = 0.002;
const LINE_HEIGHT_PX = 16;

type Gesture =
  | { kind: 'pan'; pointerId: number; start: Point; viewport: Viewport; moved: boolean }
  | { kind: 'pinch'; distance: number; mid: Point; viewport: Viewport }
  | { kind: 'node-pending'; pointerId: number; nodeId: string; start: Point; viewport: Viewport; timer: number }
  | { kind: 'node-drag'; pointerId: number; nodeId: string; start: Point; origin: Position; moved: boolean }
  | { kind: 'link'; pointerId: number; source: string; port: string; start: Point; moved: boolean };

type SingleGesture = Exclude<Gesture, { kind: 'pinch' }>;
type GestureRef = MutableRefObject<Gesture | null>;

interface ClientPoint {
  readonly clientX: number;
  readonly clientY: number;
}

interface PointerHandlers {
  readonly onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  readonly onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  readonly onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  readonly onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
  readonly onLostPointerCapture: (event: ReactPointerEvent<HTMLDivElement>) => void;
}

/**
 * Todos los gestos del lienzo pasan por el contenedor (delegación): así un solo lugar
 * decide si el puntero arrastra el fondo, un nodo, una conexión nueva o hace zoom.
 */
export function useCanvasGestures(ref: RefObject<HTMLDivElement | null>): PointerHandlers {
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Point>());

  useWheel(ref);

  // Si el lienzo se desmonta con un toque largo en curso, el temporizador no debe quedar vivo.
  useEffect(
    () => () => {
      if (gesture.current?.kind === 'node-pending') window.clearTimeout(gesture.current.timer);
    },
    [],
  );

  const local = (event: ClientPoint): Point => {
    const rect = ref.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 1) return;
    const target = event.target;
    if (!(target instanceof Element) || target.closest('button, input, select, textarea, a')) return;
    // El botón central en Windows activa el autodesplazamiento nativo; aquí arrastra el lienzo.
    if (event.button === 1) event.preventDefault();
    pointers.current.set(event.pointerId, local(event));
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointers.current.size >= 2) {
      gesture.current = startPinch(gesture.current, pointers.current);
      return;
    }
    gesture.current = beginGesture(event, target, local(event), gesture);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!pointers.current.has(event.pointerId)) return;
    const point = local(event);
    pointers.current.set(event.pointerId, point);
    const current = gesture.current;
    if (current === null) return;
    if (current.kind === 'pinch') {
      pinchTo(current, pointers.current);
      return;
    }
    if (current.pointerId === event.pointerId) gesture.current = moveGesture(current, point, event);
  };

  const finish = (event: ReactPointerEvent<HTMLDivElement>, commit: boolean): void => {
    if (!pointers.current.delete(event.pointerId)) return;
    const current = gesture.current;
    if (current === null) return;
    if (current.kind === 'pinch') {
      gesture.current = afterPinch(pointers.current);
      return;
    }
    if (current.pointerId !== event.pointerId) return;
    gesture.current = null;
    if (commit) endGesture(current, document.elementFromPoint(event.clientX, event.clientY));
    else abortGesture(current);
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (event) => finish(event, true),
    onPointerCancel: (event) => finish(event, false),
    onLostPointerCapture: (event) => finish(event, false),
  };
}

/** Al levantar un dedo de una pinza: con dos o más sigue la pinza, con uno pasa a desplazar. */
function afterPinch(pointers: ReadonlyMap<number, Point>): Gesture | null {
  if (pointers.size >= 2) return startPinch(null, pointers);
  const [remainingId, remaining] = Array.from(pointers.entries())[0] ?? [];
  if (remainingId === undefined || remaining === undefined) return null;
  return { kind: 'pan', pointerId: remainingId, start: remaining, viewport: getEditor().viewport, moved: true };
}

function beginGesture(event: ReactPointerEvent<HTMLDivElement>, target: Element, start: Point, gesture: GestureRef): SingleGesture {
  const pointerId = event.pointerId;
  const viewport = getEditor().viewport;
  const nodeId = target.closest<HTMLElement>('[data-node-id]')?.dataset['nodeId'];
  const port = target.closest<HTMLElement>('[data-port]')?.dataset['port'];
  const edge = target.closest<SVGElement>('[data-edge-source]');
  const pan: SingleGesture = { kind: 'pan', pointerId, start, viewport, moved: false };
  if (event.button === 1) return pan;
  if (edge !== null && nodeId === undefined) {
    selectEdge(edge.dataset['edgeSource'] ?? '', edge.dataset['edgePort'] ?? '');
    return { ...pan, moved: true };
  }
  const node = currentFlow().nodes.find((candidate) => candidate.id === nodeId);
  if (node === undefined) return pan;
  if (port !== undefined) {
    setEditor({ linking: { source: node.id, port, pointer: screenToWorld(viewport, start), hoverId: null } });
    return { kind: 'link', pointerId, source: node.id, port, start, moved: false };
  }
  if (event.pointerType !== 'touch') {
    return { kind: 'node-drag', pointerId, nodeId: node.id, start, origin: node.position, moved: false };
  }
  const timer = window.setTimeout(() => liftNode(gesture, node.id, node.position), LONG_PRESS_MS);
  return { kind: 'node-pending', pointerId, nodeId: node.id, start, viewport, timer };
}

/** El dedo se quedó quieto sobre el nodo: queda "levantado" y el siguiente movimiento lo arrastra. */
function liftNode(gesture: GestureRef, nodeId: string, origin: Position): void {
  const current = gesture.current;
  if (current?.kind !== 'node-pending' || current.nodeId !== nodeId) return;
  gesture.current = { kind: 'node-drag', pointerId: current.pointerId, nodeId, start: current.start, origin, moved: false };
  selectNode(nodeId);
  setEditor({ dragPreview: { nodeId, position: origin } });
}

function moveGesture(current: SingleGesture, point: Point, client: ClientPoint): SingleGesture {
  const dx = point.x - current.start.x;
  const dy = point.y - current.start.y;
  const distance = Math.hypot(dx, dy);
  switch (current.kind) {
    case 'pan':
      setViewport({ ...current.viewport, x: current.viewport.x + dx, y: current.viewport.y + dy });
      return current.moved || distance > DRAG_THRESHOLD ? { ...current, moved: true } : current;
    case 'node-pending': {
      if (distance < TOUCH_SLOP) return current;
      window.clearTimeout(current.timer);
      const pan: SingleGesture = { kind: 'pan', pointerId: current.pointerId, start: current.start, viewport: current.viewport, moved: true };
      return moveGesture(pan, point, client);
    }
    case 'node-drag': {
      if (!current.moved && distance < DRAG_THRESHOLD) return current;
      const zoom = getEditor().viewport.zoom;
      const position = snapPosition({ x: current.origin.x + dx / zoom, y: current.origin.y + dy / zoom });
      setEditor({ dragPreview: { nodeId: current.nodeId, position } });
      return current.moved ? current : { ...current, moved: true };
    }
    case 'link':
      return moveLink(current, point, distance, client);
  }
}

function moveLink(current: Extract<Gesture, { kind: 'link' }>, point: Point, distance: number, client: ClientPoint): SingleGesture {
  const linking = getEditor().linking;
  if (linking === null) return current;
  const hovered = nodeIdAt(client);
  const hoverId = hovered !== null && hovered !== current.source ? hovered : null;
  setEditor({ linking: { ...linking, pointer: screenToWorld(getEditor().viewport, point), hoverId } });
  return current.moved || distance > DRAG_THRESHOLD ? { ...current, moved: true } : current;
}

function nodeIdAt(client: ClientPoint): string | null {
  const element = document.elementFromPoint(client.clientX, client.clientY);
  return element?.closest<HTMLElement>('[data-node-id]')?.dataset['nodeId'] ?? null;
}

function endGesture(current: SingleGesture, released: Element | null): void {
  switch (current.kind) {
    case 'pan':
      if (!current.moved) clearSelection();
      return;
    case 'node-pending':
      window.clearTimeout(current.timer);
      selectNode(current.nodeId);
      return;
    case 'node-drag':
      dropNode(current);
      return;
    case 'link':
      dropLink(current, released);
      return;
  }
}

function dropNode(current: Extract<Gesture, { kind: 'node-drag' }>): void {
  const preview = getEditor().dragPreview;
  setEditor({ dragPreview: null });
  if (current.moved && preview !== null && preview.nodeId === current.nodeId) moveNodeTo(current.nodeId, preview.position);
  selectNode(current.nodeId);
  document.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(current.nodeId)}"]`)?.focus({ preventScroll: true });
}

function dropLink(current: Extract<Gesture, { kind: 'link' }>, released: Element | null): void {
  const linking = getEditor().linking;
  setEditor({ linking: null });
  if (linking === null) return;
  const droppedOn = released?.closest<HTMLElement>('[data-node-id]')?.dataset['nodeId'] ?? linking.hoverId;
  if (droppedOn !== undefined && droppedOn !== null && droppedOn !== current.source) {
    linkPorts(current.source, current.port, droppedOn);
    return;
  }
  // Un clic sobre una salida ya conectada selecciona esa conexión.
  const existing = currentFlow().edges.find((edge) => edge.source === current.source && edge.sourcePort === current.port);
  if (!current.moved && existing !== undefined) selectEdge(existing.source, existing.sourcePort);
}

function abortGesture(current: SingleGesture): void {
  if (current.kind === 'node-pending') window.clearTimeout(current.timer);
  setEditor({ dragPreview: null, linking: null });
}

function startPinch(current: Gesture | null, pointers: ReadonlyMap<number, Point>): Gesture | null {
  const [a, b] = Array.from(pointers.values());
  if (a === undefined || b === undefined) return current;
  if (current?.kind === 'node-pending') window.clearTimeout(current.timer);
  setEditor({ dragPreview: null, linking: null });
  return { kind: 'pinch', distance: Math.hypot(a.x - b.x, a.y - b.y), mid: midpoint(a, b), viewport: getEditor().viewport };
}

function pinchTo(current: Extract<Gesture, { kind: 'pinch' }>, pointers: ReadonlyMap<number, Point>): void {
  const [a, b] = Array.from(pointers.values());
  if (a === undefined || b === undefined || current.distance === 0) return;
  const mid = midpoint(a, b);
  const scale = Math.hypot(a.x - b.x, a.y - b.y) / current.distance;
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.viewport.zoom * scale));
  const zoomed = zoomAt(current.viewport, zoom, current.mid);
  setViewport({ ...zoomed, x: zoomed.x + mid.x - current.mid.x, y: zoomed.y + mid.y - current.mid.y });
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** La rueda desplaza; con Ctrl (o el pellizco del trackpad, que llega como Ctrl+rueda) hace zoom. */
function useWheel(ref: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const element = ref.current;
    if (element === null) return undefined;
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE_HEIGHT_PX : 1;
      const { viewport } = getEditor();
      if (event.ctrlKey || event.metaKey) {
        const rect = element.getBoundingClientRect();
        const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        setViewport(zoomAt(viewport, viewport.zoom * Math.exp(-event.deltaY * unit * WHEEL_ZOOM_SPEED), anchor));
        return;
      }
      const horizontal = event.shiftKey && event.deltaX === 0;
      const dx = (horizontal ? event.deltaY : event.deltaX) * unit;
      const dy = (horizontal ? 0 : event.deltaY) * unit;
      setViewport({ ...viewport, x: viewport.x - dx, y: viewport.y - dy });
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [ref]);
}
