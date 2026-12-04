import { describe, expect, it } from 'vitest';
import { canRedo, canUndo, commit, createHistory, HISTORY_LIMIT, redo, sealHistory, undo } from '../src/core/history';

describe('historial', () => {
  it('deshace y rehace en orden', () => {
    const history = commit(commit(createHistory('a'), 'b'), 'c');
    const back = undo(history);
    expect(back.present).toBe('b');
    expect(undo(back).present).toBe('a');
    expect(redo(back).present).toBe('c');
    expect(canUndo(undo(back))).toBe(false);
    expect(canRedo(back)).toBe(true);
  });

  it('un cambio nuevo borra lo que se podía rehacer', () => {
    const history = commit(undo(commit(createHistory(1), 2)), 3);
    expect(history.future).toEqual([]);
    expect(history.past).toEqual([1]);
  });

  it('no apila un estado idéntico', () => {
    const history = createHistory({ n: 1 });
    expect(commit(history, history.present)).toBe(history);
  });

  it('fusiona cambios seguidos con la misma clave', () => {
    let history = createHistory('');
    for (const text of ['H', 'Ho', 'Hol', 'Hola']) history = commit(history, text, 'texto:saludo');
    expect(history.present).toBe('Hola');
    expect(history.past).toEqual(['']);
    expect(undo(history).present).toBe('');
  });

  it('abre un paso nuevo si cambia la clave o se sella el historial', () => {
    const typed = commit(createHistory('a'), 'ab', 'campo-1');
    expect(commit(typed, 'abc', 'campo-2').past).toEqual(['a', 'ab']);
    expect(commit(sealHistory(typed), 'abc', 'campo-1').past).toEqual(['a', 'ab']);
    expect(sealHistory(createHistory('x')).lastKey).toBeNull();
  });

  it(`guarda como máximo ${HISTORY_LIMIT} pasos`, () => {
    let history = createHistory(0);
    for (let n = 1; n <= 150; n += 1) history = commit(history, n);
    expect(history.past).toHaveLength(HISTORY_LIMIT);
    expect(history.past[0]).toBe(50);
  });

  it('deshacer o rehacer sin pasos no cambia nada', () => {
    const history = createHistory('a');
    expect(undo(history)).toBe(history);
    expect(redo(history)).toBe(history);
  });

  it('no modifica el historial original', () => {
    const original = commit(createHistory('a'), 'b');
    const snapshot = JSON.stringify(original);
    undo(original);
    redo(undo(original));
    commit(original, 'c');
    expect(JSON.stringify(original)).toBe(snapshot);
  });
});
