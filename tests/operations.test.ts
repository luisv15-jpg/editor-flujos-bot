import { describe, expect, it } from 'vitest';
import {
  addNode,
  addOption,
  connect,
  createNode,
  deleteNode,
  disconnect,
  findFreePosition,
  moveNode,
  nextNodeId,
  removeOption,
  renameFlow,
  replaceNode,
  updateOption,
} from '../src/core/operations';
import { SAMPLE_FLOW } from '../src/core/sample-flow';
import type { ButtonsNode, Flow } from '../src/engine';
import { edge, flowOf, node } from './helpers';

const menu = SAMPLE_FLOW.nodes.find((candidate): candidate is ButtonsNode => candidate.id === 'menu');
if (menu === undefined) throw new Error('El ejemplo debe tener el menú');

describe('operaciones sobre el flujo', () => {
  it('genera ids legibles sin repetir', () => {
    const flow = flowOf([node.start(), node.message('mensaje-1'), node.message('mensaje-3')], []);
    expect(nextNodeId(flow, 'message')).toBe('mensaje-2');
    expect(nextNodeId(flow, 'capture')).toBe('dato-1');
  });

  it('crea cada tipo de nodo con valores de partida', () => {
    const buttons = createNode('buttons', 'botones-1', { x: 0, y: 0 });
    expect(buttons).toMatchObject({ kind: 'buttons', title: 'Pregunta con botones', options: [{ id: 'op-1' }, { id: 'op-2' }] });
    expect(createNode('capture', 'dato-1', { x: 0, y: 0 })).toMatchObject({ inputType: 'text', maxRetries: 2 });
    expect(createNode('handoff', 'asesor-1', { x: 0, y: 0 })).toMatchObject({ text: expect.stringMatching(/asesor/) });
    for (const kind of ['message', 'condition', 'assign', 'end'] as const) {
      expect(createNode(kind, 'x', { x: 0, y: 0 }).kind).toBe(kind);
    }
  });

  it('agrega, mueve y renombra sin tocar el original', () => {
    const before = JSON.stringify(SAMPLE_FLOW);
    const added = addNode(SAMPLE_FLOW, createNode('end', 'fin-1', { x: 0, y: 0 }));
    const moved = moveNode(added, 'fin-1', { x: 32, y: 64 });
    expect(moved.nodes.at(-1)?.position).toEqual({ x: 32, y: 64 });
    expect(renameFlow(moved, 'Reservas').name).toBe('Reservas');
    expect(JSON.stringify(SAMPLE_FLOW)).toBe(before);
  });

  it('mover a la misma posición o un nodo que no existe devuelve el mismo flujo', () => {
    expect(moveNode(SAMPLE_FLOW, 'inicio', { x: 0, y: 0 })).toBe(SAMPLE_FLOW);
    expect(moveNode(SAMPLE_FLOW, 'nadie', { x: 1, y: 1 })).toBe(SAMPLE_FLOW);
  });

  it('elimina un nodo junto con sus conexiones', () => {
    const result = deleteNode(SAMPLE_FLOW, 'carta');
    expect(result.ok).toBe(true);
    const flow = (result as { ok: true; value: Flow }).value;
    expect(flow.nodes.some((candidate) => candidate.id === 'carta')).toBe(false);
    expect(flow.edges.some((link) => link.source === 'carta' || link.target === 'carta')).toBe(false);
  });

  it('no deja eliminar el inicio ni un nodo inexistente', () => {
    expect(deleteNode(SAMPLE_FLOW, 'inicio')).toEqual({ ok: false, error: 'El nodo de inicio no se puede eliminar.' });
    expect(deleteNode(SAMPLE_FLOW, 'nadie').ok).toBe(false);
  });

  it('una salida tiene una sola conexión: conectar de nuevo la reemplaza', () => {
    const result = connect(SAMPLE_FLOW, 'menu', 'op-2', 'asesor');
    const flow = result.ok ? result.value : SAMPLE_FLOW;
    const fromPort = flow.edges.filter((link) => link.source === 'menu' && link.sourcePort === 'op-2');
    expect(fromPort).toEqual([edge('menu', 'op-2', 'asesor')]);
    expect(flow.edges).toHaveLength(SAMPLE_FLOW.edges.length);
  });

  it('valida las conexiones', () => {
    expect(connect(SAMPLE_FLOW, 'menu', 'op-1', 'inicio')).toEqual({ ok: false, error: 'El nodo de inicio no recibe conexiones.' });
    expect(connect(SAMPLE_FLOW, 'menu', 'op-1', 'menu')).toEqual({ ok: false, error: 'Un nodo no puede conectarse a sí mismo.' });
    expect(connect(SAMPLE_FLOW, 'menu', 'op-7', 'carta')).toEqual({ ok: false, error: 'Esa salida ya no existe.' });
    expect(connect(SAMPLE_FLOW, 'nadie', 'next', 'carta').ok).toBe(false);
  });

  it('desconecta una salida', () => {
    const flow = disconnect(SAMPLE_FLOW, 'menu', 'op-1');
    expect(flow.edges).toHaveLength(SAMPLE_FLOW.edges.length - 1);
    expect(disconnect(flow, 'menu', 'op-1')).toBe(flow);
  });

  it('al quitar una opción se borra su conexión', () => {
    const flow = replaceNode(SAMPLE_FLOW, removeOption(menu, 'op-2'));
    expect(flow.edges.some((link) => link.source === 'menu' && link.sourcePort === 'op-2')).toBe(false);
    expect(flow.edges.some((link) => link.source === 'menu' && link.sourcePort === 'op-1')).toBe(true);
  });

  it('replaceNode ignora nodos inexistentes o con otro tipo', () => {
    expect(replaceNode(SAMPLE_FLOW, node.message('nadie'))).toBe(SAMPLE_FLOW);
    expect(replaceNode(SAMPLE_FLOW, { ...node.message('menu'), id: 'menu' })).toBe(SAMPLE_FLOW);
  });

  it('agrega opciones hasta tres y las edita', () => {
    const two = removeOption(menu, 'op-1');
    const three = addOption(two);
    expect(three.options.map((option) => option.id)).toEqual(['op-2', 'op-3', 'op-1']);
    expect(addOption(three)).toBe(three);
    expect(updateOption(three, 'op-1', 'Promociones').options.at(-1)?.label).toBe('Promociones');
  });

  it('al agregar una opción no repite el texto de otra', () => {
    const withoutFirst = removeOption(createNode('buttons', 'b', { x: 0, y: 0 }) as ButtonsNode, 'op-1');
    expect(addOption(withoutFirst).options.map((option) => option.label)).toEqual(['Opción 2', 'Opción 1']);
  });

  it('busca un lugar libre para un nodo nuevo', () => {
    const probe = createNode('message', 'mensaje-1', { x: 0, y: 0 });
    const free = findFreePosition(SAMPLE_FLOW, { x: 300, y: 10 }, probe);
    expect(free.x % 16).toBe(0);
    expect(free.y % 16).toBe(0);
    expect(free).not.toEqual({ x: 304, y: 16 });
    const empty = flowOf([node.start()], []);
    expect(findFreePosition(empty, { x: 600, y: 600 }, probe)).toEqual({ x: 608, y: 608 });
  });
});
