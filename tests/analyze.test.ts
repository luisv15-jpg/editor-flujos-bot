import { describe, expect, it } from 'vitest';
import { analyzeFlow, definedVariables, stronglyConnected, type Problem } from '../src/engine';
import { SAMPLE_FLOW } from '../src/core/sample-flow';
import { edge, flowOf, node } from './helpers';

const kindsOf = (problems: readonly Problem[]): string[] => problems.map((item) => item.kind);

describe('analyzeFlow', () => {
  it('no encuentra problemas en el ejemplo', () => {
    expect(analyzeFlow(SAMPLE_FLOW)).toEqual([]);
  });

  it('detecta nodos a los que no se llega desde Inicio', () => {
    const flow = flowOf(
      [node.start(), node.end('fin'), node.message('suelto'), node.end('otro')],
      [edge('inicio', 'next', 'fin'), edge('suelto', 'next', 'otro')],
    );
    const unreachable = analyzeFlow(flow).filter((item) => item.kind === 'unreachable');
    expect(unreachable.map((item) => item.nodeId)).toEqual(['suelto', 'otro']);
    expect(unreachable[0]?.severity).toBe('warning');
  });

  it('detecta cada salida sin conectar y apunta al campo de esa salida', () => {
    const flow = flowOf([node.start(), node.condition('cond', 'verdadero'), node.end('fin')], [
      edge('inicio', 'next', 'cond'),
      edge('cond', 'yes', 'fin'),
    ]);
    expect(analyzeFlow(flow)).toEqual([
      expect.objectContaining({ kind: 'unconnected-output', nodeId: 'cond', field: 'port:no', message: 'La salida «No» no está conectada.' }),
    ]);
  });

  it('detecta variables que ningún nodo define, en textos y expresiones, y sugiere la parecida', () => {
    const flow = flowOf(
      [node.start(), node.assign('calc', 'total', '10'), node.message('msg', 'Total {totl} para {cliente}'), node.condition('cond', 'precio > 5'), node.end('a'), node.end('b')],
      [edge('inicio', 'next', 'calc'), edge('calc', 'next', 'msg'), edge('msg', 'next', 'cond'), edge('cond', 'yes', 'a'), edge('cond', 'no', 'b')],
    );
    const messages = analyzeFlow(flow)
      .filter((item) => item.kind === 'undefined-variable')
      .map((item) => [item.nodeId, item.field, item.message]);
    expect(messages).toEqual([
      ['msg', 'text', 'La variable «totl» no la define ningún nodo. ¿Quisiste decir «total»?'],
      ['msg', 'text', 'La variable «cliente» no la define ningún nodo.'],
      ['cond', 'expression', 'La variable «precio» no la define ningún nodo.'],
    ]);
  });

  it('cuenta como definidas las variables de capturas, asignaciones y botones', () => {
    const flow = flowOf(
      [node.start(), node.capture('c', 'nombre'), node.assign('a', 'total', '1'), node.buttons('b', ['Sí'], 'respuesta'), node.buttons('n', ['No'])],
      [],
    );
    expect(Array.from(definedVariables(flow)).sort()).toEqual(['nombre', 'respuesta', 'total']);
  });

  it('detecta expresiones inválidas con la columna del error', () => {
    const flow = flowOf([node.start(), node.assign('calc', 'total', '(1 + 2'), node.end('fin')], [
      edge('inicio', 'next', 'calc'),
      edge('calc', 'next', 'fin'),
    ]);
    expect(analyzeFlow(flow)).toEqual([
      expect.objectContaining({
        kind: 'invalid-expression',
        field: 'expression',
        message: 'Expresión con error. Columna 1: Falta cerrar este paréntesis',
      }),
    ]);
  });

  it('detecta nombres de variable inválidos o reservados', () => {
    const flow = flowOf(
      [node.start(), node.assign('a', '2total', '1'), node.assign('b', 'no', '1'), node.capture('c', ''), node.end('fin')],
      [edge('inicio', 'next', 'a'), edge('a', 'next', 'b'), edge('b', 'next', 'c'), edge('c', 'valid', 'fin'), edge('c', 'invalid', 'fin')],
    );
    expect(analyzeFlow(flow).map((item) => item.message)).toEqual([
      '«2total» no sirve como nombre: usa letras, números y _, sin espacios ni empezar con número.',
      '«no» es una palabra reservada; elige otro nombre.',
      'Falta el nombre de la variable.',
    ]);
  });

  it('marca como error un bucle sin pausas ni condiciones', () => {
    const flow = flowOf(
      [node.start(), node.message('a'), node.assign('b', 'n', '1')],
      [edge('inicio', 'next', 'a'), edge('a', 'next', 'b'), edge('b', 'next', 'a')],
    );
    const loop = analyzeFlow(flow).find((item) => item.kind === 'loop-without-wait');
    expect(loop).toMatchObject({ severity: 'error', nodeId: 'a', relatedNodeIds: ['a', 'b'] });
    expect(loop?.message).toMatch(/^Bucle infinito: «a» → «b»/);
  });

  it('marca como advertencia un bucle que pasa por una condición', () => {
    const flow = flowOf(
      [node.start(), node.assign('init', 'n', '0'), node.assign('inc', 'n', 'n + 1'), node.condition('cond', 'n < 3'), node.end('fin')],
      [edge('inicio', 'next', 'init'), edge('init', 'next', 'inc'), edge('inc', 'next', 'cond'), edge('cond', 'yes', 'inc'), edge('cond', 'no', 'fin')],
    );
    expect(analyzeFlow(flow)).toEqual([expect.objectContaining({ kind: 'loop-without-wait', severity: 'warning' })]);
  });

  it('no marca un ciclo que pasa por una pregunta al cliente', () => {
    const flow = flowOf(
      [node.start(), node.buttons('menu', ['Carta']), node.message('carta')],
      [edge('inicio', 'next', 'menu'), edge('menu', 'op-1', 'carta'), edge('carta', 'next', 'menu')],
    );
    expect(kindsOf(analyzeFlow(flow))).not.toContain('loop-without-wait');
  });

  it('avisa contenido vacío y opciones repetidas', () => {
    const flow = flowOf(
      [node.start(), node.message('vacio', '  '), { ...node.buttons('menu', ['Sí', 'sí', '']), text: '' }, node.handoff('h', '')],
      [edge('inicio', 'next', 'vacio'), edge('vacio', 'next', 'menu'), edge('menu', 'op-1', 'h'), edge('menu', 'op-2', 'h'), edge('menu', 'op-3', 'h')],
    );
    expect(analyzeFlow(flow).map((item) => [item.severity, item.field, item.message])).toEqual([
      ['error', 'option:op-3', 'La opción 3 no tiene texto.'],
      ['warning', 'text', 'El mensaje está vacío.'],
      ['warning', 'text', 'La pregunta está vacía.'],
      ['warning', 'option:op-2', 'La opción «sí» está repetida.'],
      ['warning', 'text', 'Conviene avisar al cliente que lo atenderá una persona.'],
    ]);
  });

  it('pide al menos una opción en una pregunta con botones', () => {
    const flow = flowOf([node.start(), node.buttons('menu', [])], [edge('inicio', 'next', 'menu')]);
    expect(analyzeFlow(flow)).toEqual([expect.objectContaining({ field: 'options', message: 'Agrega al menos una opción.' })]);
  });

  it('avisa si falta el nodo de inicio', () => {
    expect(kindsOf(analyzeFlow(flowOf([node.end('fin')], [])))).toEqual(['missing-start']);
  });

  it('ordena primero los errores', () => {
    const flow = flowOf([node.start(), node.message('suelto'), node.condition('cond', '')], [edge('inicio', 'next', 'cond')]);
    const severities = analyzeFlow(flow).map((item) => item.severity);
    expect(severities.indexOf('warning')).toBeGreaterThan(severities.lastIndexOf('error'));
  });
});

describe('stronglyConnected', () => {
  it('agrupa nodos que se alcanzan entre sí', () => {
    const components = stronglyConnected(['a', 'b', 'c', 'd'], [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'a' },
      { source: 'b', target: 'c' },
      { source: 'd', target: 'd' },
    ]);
    expect(components.map((component) => [...component].sort())).toEqual(expect.arrayContaining([['a', 'b'], ['c'], ['d']]));
  });
});
