import { describe, expect, it } from 'vitest';
import { collectVariables, parseExpression } from '../src/engine';
import { parsed } from './helpers';

function parseError(source: string): { message: string; start: number; end: number } {
  const result = parseExpression(source);
  if (result.ok) throw new Error(`Se esperaba un error en «${source}»`);
  return result.error;
}

describe('parseExpression: precedencia', () => {
  it('multiplica antes de sumar', () => {
    expect(parsed('1 + 2 * 3')).toBe('(+ 1 (* 2 3))');
  });

  it('respeta los paréntesis', () => {
    expect(parsed('(1 + 2) * 3')).toBe('(* (+ 1 2) 3)');
  });

  it('compara después de la aritmética', () => {
    expect(parsed('precio * cantidad >= 60')).toBe('(>= (* precio cantidad) 60)');
  });

  it('agrupa y antes que o', () => {
    expect(parsed('a o b y c')).toBe('(o a (y b c))');
  });

  it('aplica no a toda la comparación, como not en Python', () => {
    expect(parsed('no total > 60')).toBe('(no (> total 60))');
    expect(parsed('!a == b')).toBe('(no (== a b))');
  });

  it('el menos unario se pega al número', () => {
    expect(parsed('-2 * 3')).toBe('(* (- 2) 3)');
    expect(parsed('5 - -2')).toBe('(- 5 (- 2))');
  });
});

describe('parseExpression: asociatividad', () => {
  it('resta y divide de izquierda a derecha', () => {
    expect(parsed('10 - 3 - 2')).toBe('(- (- 10 3) 2)');
    expect(parsed('8 / 4 / 2')).toBe('(/ (/ 8 4) 2)');
  });

  it('encadena y de izquierda a derecha', () => {
    expect(parsed('a y b y c')).toBe('(y (y a b) c)');
  });

  it('no permite encadenar comparaciones y señala el segundo operador', () => {
    expect(parseError('1 < x < 5')).toMatchObject({ start: 6, end: 7, message: expect.stringMatching(/encadenar/) });
  });

  it('sí permite comparar una comparación entre paréntesis', () => {
    expect(parsed('(a < b) == verdadero')).toBe('(== (< a b) true)');
  });
});

describe('parseExpression: funciones', () => {
  it('lee llamadas con varios argumentos', () => {
    expect(parsed("contiene(minusculas(respuesta), 'si')")).toBe("(contiene (minusculas respuesta) 'si')");
    expect(parsed('redondear(total * 1.18, 2)')).toBe('(redondear (* total 1.18) 2)');
  });

  it('rechaza funciones que no existen, señalando el nombre', () => {
    expect(parseError('mayusculas(x)')).toMatchObject({ start: 0, end: 10, message: expect.stringMatching(/No existe la función/) });
  });

  it('revisa la cantidad de argumentos', () => {
    expect(parseError("contiene('a')").message).toMatch(/contiene recibe 2 valores/);
    expect(parseError('redondear(1, 2, 3)').message).toMatch(/de 1 a 2 valores/);
  });

  it('pide coma o paréntesis entre argumentos', () => {
    expect(parseError('redondear(1 2)')).toMatchObject({ start: 12, message: expect.stringMatching(/«,» o «\)»/) });
  });
});

describe('parseExpression: errores con posición', () => {
  it('avisa si la expresión está vacía', () => {
    expect(parseError('   ')).toMatchObject({ message: 'La expresión está vacía', start: 3 });
  });

  it('señala el paréntesis que quedó abierto', () => {
    expect(parseError('(total + 5')).toMatchObject({ start: 0, end: 1, message: expect.stringMatching(/Falta cerrar/) });
  });

  it('señala lo que sobra al final', () => {
    expect(parseError('total 60')).toMatchObject({ start: 6, end: 8, message: expect.stringMatching(/Sobra «60»/) });
  });

  it('señala el operador sin valor a la izquierda', () => {
    expect(parseError('* 3')).toMatchObject({ start: 0, message: 'Falta un valor antes de «*»' });
  });

  it('avisa cuando falta el último valor', () => {
    expect(parseError('total >=')).toMatchObject({ start: 8, message: expect.stringMatching(/incompleta/) });
  });

  it('corta el anidamiento excesivo en vez de desbordar la pila', () => {
    const deep = `${'('.repeat(500)}1${')'.repeat(500)}`;
    expect(parseError(deep).message).toBe('La expresión tiene demasiados niveles anidados');
    expect(parsed(`${'('.repeat(20)}1${')'.repeat(20)}`)).toBe('1');
  });

  it('señala un paréntesis de cierre suelto', () => {
    expect(parseError('1 + )')).toMatchObject({ start: 4, message: 'Falta un valor antes de «)»' });
  });
});

describe('collectVariables', () => {
  it('lista las variables una vez y en orden', () => {
    const result = parseExpression('redondear(precio * cantidad, 2) + precio - delivery');
    expect(result.ok && collectVariables(result.value)).toEqual(['precio', 'cantidad', 'delivery']);
  });
});
