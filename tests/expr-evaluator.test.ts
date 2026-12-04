import { describe, expect, it } from 'vitest';
import { evaluateSource, formatValue, literalOf, roundTo, type Variables } from '../src/engine';

function value(source: string, variables: Variables = {}): unknown {
  const result = evaluateSource(source, variables);
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

function failure(source: string, variables: Variables = {}): { message: string; start: number; end: number } {
  const result = evaluateSource(source, variables);
  if (result.ok) throw new Error(`Se esperaba un error en «${source}»`);
  return result.error;
}

describe('evaluate: aritmética', () => {
  it('calcula con precedencia y variables', () => {
    expect(value('precio * cantidad + 5', { precio: 36.9, cantidad: 2 })).toBe(78.8);
  });

  it('quita el ruido de coma flotante en precios', () => {
    expect(value('19.90 * 3')).toBe(59.7);
    expect(value('0.1 + 0.2')).toBe(0.3);
  });

  it('calcula con precisión completa y compara a 15 cifras, como una hoja de cálculo', () => {
    expect(value('1 / 3 * 3 == 1')).toBe(true);
    expect(value('0.1 + 0.2 == 0.3')).toBe(true);
    expect(value('19.90 * 3 < 59.7')).toBe(false);
  });

  it('no deja dividir entre cero y señala el divisor', () => {
    expect(failure('total / (cantidad - 2)', { total: 10, cantidad: 2 })).toMatchObject({
      message: 'No se puede dividir entre cero',
      start: 8,
      end: 22,
    });
  });

  it('concatena textos con números usando el formato de soles', () => {
    expect(value("'S/ ' + total", { total: 73.8 })).toBe('S/ 73.80');
    expect(value("nombre + ' ' + apellido", { nombre: 'Rosa', apellido: 'Quispe' })).toBe('Rosa Quispe');
  });

  it('rechaza operar un texto como número', () => {
    expect(failure("cantidad * 2", { cantidad: 'dos' })).toMatchObject({ start: 0, end: 8, message: expect.stringMatching(/necesita números/) });
    expect(failure('verdadero + 1').message).toMatch(/No se puede sumar/);
    expect(failure("-'a'").message).toMatch(/signo «-»/);
  });
});

describe('evaluate: comparaciones y lógica', () => {
  it('compara números y textos', () => {
    expect(value('total >= 60', { total: 59.7 })).toBe(false);
    expect(value("producto == '1/2 pollo'", { producto: '1/2 pollo' })).toBe(true);
    expect(value("'arroz' < 'pollo'")).toBe(true);
  });

  it('no compara tipos distintos', () => {
    expect(failure("cantidad == '2'", { cantidad: 2 }).message).toMatch(/No se puede comparar un número con un texto/);
    expect(failure('verdadero < falso').message).toMatch(/compara dos números o dos textos/);
  });

  it('usa cortocircuito para no evaluar lo que no hace falta', () => {
    expect(value('falso y noExiste > 1')).toBe(false);
    expect(value('verdadero o noExiste > 1')).toBe(true);
  });

  it('exige valores sí/no en y, o, no', () => {
    expect(failure('1 y verdadero')).toMatchObject({ start: 0, end: 1, message: expect.stringMatching(/«y» trabaja con verdadero o falso/) });
    expect(failure('no 5').message).toMatch(/«no» trabaja/);
  });

  it('niega con no y con !', () => {
    expect(value('no (1 > 2)')).toBe(true);
    expect(value('!verdadero')).toBe(false);
  });
});

describe('evaluate: variables', () => {
  it('avisa qué variable falta y dónde está', () => {
    expect(failure('precio * cantidad', { precio: 19.9 })).toEqual({
      message: 'La variable «cantidad» todavía no tiene valor',
      start: 9,
      end: 17,
    });
  });

  it('no confunde propiedades heredadas con variables', () => {
    expect(failure('toString').message).toMatch(/todavía no tiene valor/);
  });
});

describe('funciones', () => {
  it('minusculas y contiene sirven para respuestas libres', () => {
    expect(value("contiene(minusculas(texto), 'delivery')", { texto: 'Quiero DELIVERY' })).toBe(true);
    expect(value("contiene('Surquillo', 'Miraflores')")).toBe(false);
  });

  it('longitud cuenta caracteres, también con tildes', () => {
    expect(value("longitud('Ñuñoa')")).toBe(5);
  });

  it('redondear usa redondeo de caja', () => {
    expect(value('redondear(2.5)')).toBe(3);
    expect(value('redondear(-2.5)')).toBe(-3);
    expect(value('redondear(1.005, 2)')).toBe(1.01);
    expect(value('redondear(total * 1.18, 2)', { total: 41.9 })).toBe(49.44);
  });

  it('señala el argumento con el tipo equivocado', () => {
    expect(failure("longitud(cantidad)", { cantidad: 3 })).toMatchObject({ start: 9, end: 17, message: expect.stringMatching(/espera un texto/) });
    expect(failure("redondear('a')").message).toMatch(/espera un número/);
    expect(failure('redondear(1.5, 9)')).toMatchObject({ start: 15, message: expect.stringMatching(/entre 0 y 6/) });
    expect(failure("contiene('a', 2)").message).toMatch(/contiene espera un texto/);
    expect(failure('minusculas(1)').message).toMatch(/minusculas espera un texto/);
  });

  it('no devuelve infinito al redondear números enormes', () => {
    expect(failure(`redondear(${'9'.repeat(305)}, 6)`).message).toMatch(/demasiado grande/);
  });

  it('roundTo maneja decimales y negativos', () => {
    expect(roundTo(36.899999, 2)).toBe(36.9);
    expect(roundTo(-1.235, 2)).toBe(-1.24);
    expect(roundTo(0, 3)).toBe(0);
  });
});

describe('formato de valores', () => {
  it('muestra enteros tal cual y decimales con dos cifras como mínimo', () => {
    expect(formatValue(5)).toBe('5');
    expect(formatValue(73.8)).toBe('73.80');
    expect(formatValue(0.125)).toBe('0.125');
    expect(formatValue(true)).toBe('sí');
    expect(formatValue(false)).toBe('no');
  });

  it('escribe literales como en una expresión', () => {
    expect(literalOf("D'Onofrio")).toBe("'D\\'Onofrio'");
    expect(literalOf(true)).toBe('verdadero');
    expect(literalOf(59.7)).toBe('59.7');
  });
});
