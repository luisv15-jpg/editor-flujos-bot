import { describe, expect, it } from 'vitest';
import { BACKUP_KEY, loadFlow, saveFlow, STORAGE_KEY, type KeyValueStore } from '../src/core/storage';
import { SAMPLE_FLOW } from '../src/core/sample-flow';

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('autoguardado', () => {
  it('guarda y vuelve a leer el mismo flujo', () => {
    const store = memoryStore();
    expect(saveFlow(store, SAMPLE_FLOW).ok).toBe(true);
    expect(loadFlow(store)).toEqual({ status: 'loaded', flow: SAMPLE_FLOW });
  });

  it('distingue entre nada guardado y un guardado dañado, y respalda el dañado', () => {
    expect(loadFlow(memoryStore())).toEqual({ status: 'empty' });
    const damaged = memoryStore({ [STORAGE_KEY]: '{"version":1' });
    expect(loadFlow(damaged)).toMatchObject({ status: 'invalid', backedUp: true });
    expect(damaged.data.get(BACKUP_KEY)).toBe('{"version":1');
    expect(loadFlow(memoryStore({ [STORAGE_KEY]: '{"version":7}' }))).toMatchObject({ status: 'invalid', reason: expect.stringMatching(/version/) });
  });

  it('no guarda un flujo que después no se podría abrir', () => {
    const store = memoryStore();
    const broken = { ...SAMPLE_FLOW, nodes: SAMPLE_FLOW.nodes.filter((node) => node.kind !== 'start') };
    expect(saveFlow(store, broken)).toMatchObject({ ok: false, error: expect.stringMatching(/^No se guardó: Debe haber exactamente un nodo de inicio/) });
    expect(store.data.size).toBe(0);
  });

  it('acepta un flujo sin nombre: al exportar se llama "flujo"', () => {
    const store = memoryStore();
    expect(saveFlow(store, { ...SAMPLE_FLOW, name: '' }).ok).toBe(true);
    expect(loadFlow(store)).toMatchObject({ status: 'loaded' });
  });

  it('avisa si el navegador no deja leer', () => {
    const blocked: KeyValueStore = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => undefined,
    };
    expect(loadFlow(blocked)).toMatchObject({ status: 'invalid', reason: expect.stringMatching(/no deja leer/) });
  });

  it('explica si el almacenamiento está lleno', () => {
    const full: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('lleno', 'QuotaExceededError');
      },
    };
    expect(saveFlow(full, SAMPLE_FLOW)).toEqual({ ok: false, error: 'El almacenamiento del navegador está lleno.' });
    const denied: KeyValueStore = { getItem: () => null, setItem: () => { throw new Error('x'); } };
    expect(saveFlow(denied, SAMPLE_FLOW)).toMatchObject({ ok: false, error: expect.stringMatching(/no deja guardar/) });
  });
});
