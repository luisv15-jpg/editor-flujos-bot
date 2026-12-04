import { describe, expect, it } from 'vitest';
import { parseFlow, parseFlowJson, serializeFlow } from '../src/engine';
import { SAMPLE_FLOW } from '../src/core/sample-flow';

function errorsOf(data: unknown): string[] {
  const result = parseFlow(data);
  if (result.ok) throw new Error('Se esperaba un error de validación');
  return result.error;
}

const sampleCopy = (): Record<string, unknown> => JSON.parse(serializeFlow(SAMPLE_FLOW)) as Record<string, unknown>;

describe('importar flujo', () => {
  it('acepta lo que el editor exporta', () => {
    const result = parseFlowJson(serializeFlow(SAMPLE_FLOW));
    expect(result).toEqual({ ok: true, value: SAMPLE_FLOW });
  });

  it('descarta campos extra que no conoce', () => {
    const result = parseFlow({ ...sampleCopy(), autor: 'otro editor' });
    expect(result.ok && 'autor' in result.value).toBe(false);
  });

  it('explica si el archivo no es JSON', () => {
    expect(parseFlowJson('{ nodos: [')).toMatchObject({ ok: false, error: [expect.stringMatching(/^El archivo no es JSON válido/)] });
  });

  it('indica la ruta del campo con el problema', () => {
    const data = sampleCopy();
    const nodes = data['nodes'] as Record<string, unknown>[];
    nodes[1] = { ...nodes[1], text: 42 };
    expect(errorsOf(data)[0]).toMatch(/^nodes\[1\]\.text: /);
  });

  it('rechaza tipos de nodo desconocidos y versiones distintas', () => {
    expect(errorsOf({ ...sampleCopy(), version: 2 })[0]).toMatch(/^version: /);
    const data = sampleCopy();
    const nodes = data['nodes'] as Record<string, unknown>[];
    nodes[2] = { ...nodes[2], kind: 'video' };
    expect(errorsOf(data)[0]).toMatch(/^nodes\[2\]\.kind: /);
  });

  it('rechaza más de 3 opciones y reintentos fuera de rango', () => {
    const data = sampleCopy();
    const nodes = data['nodes'] as Record<string, unknown>[];
    nodes[2] = { ...nodes[2], options: [1, 2, 3, 4].map((n) => ({ id: `op-${n}`, label: `Opción ${n}` })) };
    nodes[5] = { ...nodes[5], maxRetries: 9 };
    const errors = errorsOf(data);
    expect(errors.some((message) => message.startsWith('nodes[2].options'))).toBe(true);
    expect(errors.some((message) => message.startsWith('nodes[5].maxRetries'))).toBe(true);
  });

  it('exige exactamente un nodo de inicio', () => {
    const data = sampleCopy();
    const nodes = data['nodes'] as Record<string, unknown>[];
    data['nodes'] = [...nodes, { id: 'inicio-2', kind: 'start', title: 'Otro', position: { x: 0, y: 0 } }];
    expect(errorsOf(data)).toContain('Debe haber exactamente un nodo de inicio y hay 2.');
  });

  it('rechaza ids repetidos y conexiones rotas', () => {
    const data = sampleCopy();
    const nodes = data['nodes'] as Record<string, unknown>[];
    data['nodes'] = [...nodes, { ...nodes[1] }];
    data['edges'] = [
      { source: 'inicio', sourcePort: 'next', target: 'fantasma' },
      { source: 'menu', sourcePort: 'op-9', target: 'carta' },
      { source: 'saludo', sourcePort: 'next', target: 'inicio' },
      { source: 'carta', sourcePort: 'next', target: 'carta' },
      { source: 'menu', sourcePort: 'op-1', target: 'nombre' },
      { source: 'menu', sourcePort: 'op-1', target: 'carta' },
      { source: 'fantasma', sourcePort: 'next', target: 'menu' },
    ];
    expect(errorsOf(data)).toEqual([
      'El id «saludo» está repetido.',
      'Conexión 1 (inicio → fantasma): no existe el nodo «fantasma».',
      'Conexión 2 (menu → carta): «menu» no tiene la salida «op-9».',
      'Conexión 3 (saludo → inicio): el nodo de inicio no recibe conexiones.',
      'Conexión 4 (carta → carta): un nodo no puede conectarse a sí mismo.',
      'Conexión 6 (menu → carta): la salida «op-1» ya tiene otra conexión.',
      'Conexión 7 (fantasma → menu): no existe el nodo «fantasma».',
    ]);
  });

  it('rechaza ids de opción repetidos dentro de un nodo', () => {
    const data = sampleCopy();
    const nodes = data['nodes'] as Record<string, unknown>[];
    nodes[2] = { ...nodes[2], options: [{ id: 'op-1', label: 'A' }, { id: 'op-1', label: 'B' }] };
    data['edges'] = [];
    expect(errorsOf(data)).toEqual(['«menu» tiene opciones con el mismo id.']);
  });

  it('rechaza un archivo vacío o sin nodos', () => {
    expect(errorsOf(null)[0]).toMatch(/^Archivo: /);
    expect(errorsOf({ version: 1, name: 'x', nodes: [], edges: [] })[0]).toMatch(/^nodes: /);
  });
});
