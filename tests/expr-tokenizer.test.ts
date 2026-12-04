import { describe, expect, it } from 'vitest';
import { tokenize, type Token } from '../src/engine';

const kinds = (tokens: readonly Token[]): string[] => tokens.map((token) => token.kind);

describe('tokenize', () => {
  it('reconoce números, textos, variables y operadores con su posición', () => {
    const tokens = tokenize("total >= 19.90 y nombre != 'Ana'");
    expect(kinds(tokens)).toEqual(['identifier', 'operator', 'number', 'operator', 'identifier', 'operator', 'string', 'eof']);
    expect(tokens[2]).toMatchObject({ kind: 'number', value: 19.9, start: 9, end: 14 });
    expect(tokens[6]).toMatchObject({ kind: 'string', value: 'Ana', start: 27, end: 32 });
  });

  it('traduce && || ! a y o no', () => {
    const ops = tokenize('a && b || !c').flatMap((token) => (token.kind === 'operator' ? [token.op] : []));
    expect(ops).toEqual(['y', 'o', 'no']);
  });

  it('lee verdadero y falso como valores sí/no', () => {
    expect(tokenize('verdadero falso').slice(0, 2)).toMatchObject([
      { kind: 'boolean', value: true },
      { kind: 'boolean', value: false },
    ]);
  });

  it('acepta letras con tilde y ñ en los nombres', () => {
    expect(tokenize('año_compra')[0]).toMatchObject({ kind: 'identifier', name: 'año_compra' });
  });

  it('une una tilde descompuesta (NFD) al nombre de la variable', () => {
    expect(tokenize('an\u0303o')[0]).toMatchObject({ kind: 'identifier', name: 'año' });
  });

  it('rechaza un literal numérico que no cabe en un número', () => {
    expect(() => tokenize('9'.repeat(400))).toThrowError(/demasiado grande/);
  });

  it('permite escapar comillas dentro de un texto', () => {
    expect(tokenize("'D\\'Onofrio'")[0]).toMatchObject({ kind: 'string', value: "D'Onofrio" });
  });

  it('marca la columna de un texto sin cerrar', () => {
    expect(() => tokenize("nombre == 'Ana")).toThrowError(/comilla simple/);
    try {
      tokenize("nombre == 'Ana");
    } catch (error) {
      expect(error).toMatchObject({ detail: { start: 10, end: 14 } });
    }
  });

  it.each([
    ['total = 5', /Para comparar usa ==/],
    ['a & b', /&& o \|\|/],
    ['"hola"', /comillas simples/],
    ['precio # 2', /Carácter no válido: «#»/],
    ['12.', /parte decimal/],
  ])('explica el error en «%s»', (source, message) => {
    expect(() => tokenize(source)).toThrowError(message);
  });
});
