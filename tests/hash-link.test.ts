import { describe, expect, it } from 'vitest';
import { readStartLink } from '../src/ui/hash-link';

describe('enlaces por hash', () => {
  it('abre la pestaña pedida o un nodo concreto', () => {
    expect(readStartLink('#simulador')).toEqual({ panel: 'simulator', nodeId: null });
    expect(readStartLink('#problemas')).toEqual({ panel: 'problems', nodeId: null });
    expect(readStartLink('#nodo=cantidad')).toEqual({ panel: 'inspector', nodeId: 'cantidad' });
    expect(readStartLink('')).toEqual({ panel: 'inspector', nodeId: null });
  });

  it('ignora hashes raros sin romper el arranque', () => {
    expect(readStartLink('#toString')).toEqual({ panel: 'inspector', nodeId: null });
    expect(readStartLink('#nodo=%E0%A4%A')).toEqual({ panel: 'inspector', nodeId: null });
  });
});
