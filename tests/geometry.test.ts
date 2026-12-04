import { describe, expect, it } from 'vitest';
import {
  backwardLane,
  boundsOf,
  centerOn,
  edgeMidpoint,
  edgePath,
  fitView,
  initialViewport,
  inputAnchor,
  MAX_ZOOM,
  MIN_ZOOM,
  nodeRect,
  nodeSize,
  outputAnchor,
  screenToWorld,
  snap,
  zoomAt,
} from '../src/core/geometry';
import { SAMPLE_FLOW } from '../src/core/sample-flow';
import { node } from './helpers';

const byId = (id: string) => {
  const found = SAMPLE_FLOW.nodes.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(id);
  return found;
};

describe('geometría de nodos', () => {
  it('ajusta a la cuadrícula de 16 px', () => {
    expect(snap(7)).toBe(0);
    expect(snap(8)).toBe(16);
    expect(snap(-25)).toBe(-32);
  });

  it('calcula la altura según las salidas con nombre', () => {
    expect(nodeSize(node.message('m')).height).toBe(96);
    expect(nodeSize(node.capture('c', 'x')).height).toBe(160);
    expect(nodeSize(node.buttons('b', ['a', 'b', 'c'])).height).toBe(192);
    expect(nodeSize(node.end('f')).height).toBe(96);
  });

  it('pone "Siguiente" a la altura de la entrada para que las cadenas salgan rectas', () => {
    expect(outputAnchor(byId('saludo'), 'next')).toEqual({ x: 544, y: 16 });
    expect(inputAnchor(byId('menu'))).toEqual({ x: 608, y: 16 });
  });

  it('alinea cada botón del menú con el nodo al que lleva', () => {
    expect(outputAnchor(byId('menu'), 'op-1')?.y).toBe(inputAnchor(byId('nombre')).y);
    expect(outputAnchor(byId('nombre'), 'valid')?.y).toBe(inputAnchor(byId('producto')).y);
    expect(outputAnchor(byId('menu'), 'op-9')).toBeNull();
  });
});

describe('conexiones', () => {
  it('usa una Bézier cúbica cuando el destino está adelante', () => {
    const path = edgePath({ from: { x: 0, y: 0 }, to: { x: 200, y: 100 }, source: nodeRect(node.message('a')), target: nodeRect(node.message('b')), obstacles: [] });
    expect(path).toBe('M 0 0 C 100 0, 100 100, 200 100');
  });

  it('sigue con curva simple si el destino está apenas a la derecha', () => {
    const rect = { x: 0, y: 0, width: 240, height: 96 };
    expect(edgePath({ from: { x: 240, y: 16 }, to: { x: 250, y: 200 }, source: rect, target: rect, obstacles: [] })).toMatch(/^M 240 16 C/);
  });

  it('rutea por un carril cuando el destino está atrás', () => {
    const source = { x: 400, y: 0, width: 240, height: 96 };
    const target = { x: 0, y: 300, width: 240, height: 96 };
    const path = edgePath({ from: { x: 640, y: 16 }, to: { x: 0, y: 316 }, source, target, obstacles: [source, target] });
    expect(path.startsWith('M 640 16')).toBe(true);
    expect(path).toContain('Q');
    expect(path.endsWith('L 0 316')).toBe(true);
    expect(path).toContain(' 198');
  });

  it('pasa por el hueco entre franjas, por debajo de lo que haya encima', () => {
    const source = { x: 2432, y: 416, width: 240, height: 96 };
    const target = { x: 0, y: 768, width: 240, height: 160 };
    const blocker = { x: 1000, y: 500, width: 240, height: 140 };
    expect(backwardLane(source, target, [source, target, blocker])).toBe(704);
  });

  it('pasa por debajo de todo si no hay hueco', () => {
    const source = { x: 400, y: 0, width: 240, height: 160 };
    const target = { x: 0, y: 32, width: 240, height: 96 };
    expect(backwardLane(source, target, [source, target, { x: 200, y: 100, width: 100, height: 200 }])).toBe(332);
  });
});

describe('vista', () => {
  it('hace zoom sin mover el punto bajo el cursor', () => {
    const viewport = { x: 100, y: 50, zoom: 1 };
    const anchor = { x: 400, y: 300 };
    const zoomed = zoomAt(viewport, 2, anchor);
    expect(screenToWorld(zoomed, anchor)).toEqual(screenToWorld(viewport, anchor));
    expect(zoomAt(viewport, 10, anchor).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(viewport, 0.01, anchor).zoom).toBe(MIN_ZOOM);
  });

  it('ajusta el contenido a la vista sin pasar del 100 %', () => {
    const bounds = { x: 0, y: 0, width: 1000, height: 500 };
    expect(fitView(bounds, { width: 600, height: 400 }, 50, 1)).toEqual({ zoom: 0.5, x: 50, y: 75 });
    expect(fitView({ x: 0, y: 0, width: 100, height: 100 }, { width: 600, height: 400 }, 0).zoom).toBe(1);
  });

  it('al abrir muestra el comienzo si el flujo entero no se leería', () => {
    const bounds = { x: 0, y: 0, width: 2672, height: 1376 };
    expect(initialViewport(bounds, { width: 1080, height: 840 }, 32, 0.8)).toEqual({ zoom: 0.8, x: 32, y: 32 });
    expect(initialViewport({ x: 0, y: 0, width: 400, height: 300 }, { width: 1080, height: 840 }, 32, 0.8).zoom).toBe(1);
  });

  it('centra un punto del mundo', () => {
    expect(centerOn({ x: 0, y: 0, zoom: 2 }, { x: 100, y: 50 }, { width: 800, height: 600 })).toEqual({ x: 200, y: 200, zoom: 2 });
  });

  it('calcula los límites de varios rectángulos', () => {
    expect(boundsOf([])).toBeNull();
    expect(boundsOf([{ x: 10, y: 20, width: 5, height: 5 }, { x: -5, y: 0, width: 10, height: 100 }])).toEqual({ x: -5, y: 0, width: 20, height: 100 });
  });
});

describe('punto medio de una conexión', () => {
  it('en una curva hacia adelante es el centro entre los extremos', () => {
    const rect = { x: 0, y: 0, width: 240, height: 96 };
    expect(edgeMidpoint({ from: { x: 0, y: 0 }, to: { x: 200, y: 100 }, source: rect, target: rect, obstacles: [] })).toEqual({ x: 100, y: 50 });
  });

  it('en una conexión hacia atrás cae sobre el carril', () => {
    const source = { x: 2432, y: 416, width: 240, height: 96 };
    const target = { x: 0, y: 768, width: 240, height: 160 };
    expect(edgeMidpoint({ from: { x: 2672, y: 432 }, to: { x: 0, y: 784 }, source, target, obstacles: [source, target] })).toEqual({ x: 1336, y: 640 });
  });
});
