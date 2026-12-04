import { describe, expect, it } from 'vitest';
import { findPlaceholders, interpolate } from '../src/engine';

describe('interpolate', () => {
  it('reemplaza variables con formato para el cliente', () => {
    expect(interpolate('Total: S/ {total} para { nombre }', { total: 73.8, nombre: 'Rosa' })).toBe('Total: S/ 73.80 para Rosa');
  });

  it('deja el marcador si la variable no existe', () => {
    expect(interpolate('Hola {nombre}', {})).toBe('Hola {nombre}');
  });

  it('no toma llaves que no encierran un nombre', () => {
    expect(interpolate('{ } {1x} {total}', { total: 5 })).toBe('{ } {1x} 5');
  });

  it('ubica cada marcador en el texto', () => {
    expect(findPlaceholders('Hola {nombre}, {cantidad}')).toEqual([
      { name: 'nombre', start: 5, end: 13 },
      { name: 'cantidad', start: 15, end: 25 },
    ]);
  });
});
