import { describe, expect, it } from 'vitest';
import { isValidDni, isValidRuc, normalizeMobile, parseNumberInput, rucCheckDigit, validateCapture } from '../src/engine';

describe('RUC', () => {
  it.each(['20600123450', '10456789019', '20543210987', '10723456784', '20600000081'])('acepta %s', (ruc) => {
    expect(isValidRuc(ruc)).toBe(true);
  });

  it('calcula el dígito verificador con módulo 11, incluidos los casos 10 → 0 y 11 → 1', () => {
    expect(rucCheckDigit('2054321098')).toBe(7);
    expect(rucCheckDigit('2060012345')).toBe(0);
    expect(rucCheckDigit('2060000008')).toBe(1);
  });

  it('rechaza un dígito verificador equivocado', () => {
    expect(isValidRuc('20543210986')).toBe(false);
  });

  it('rechaza prefijos que SUNAT no usa', () => {
    const base = '3054321098';
    expect(isValidRuc(`${base}${rucCheckDigit(base)}`)).toBe(false);
  });

  it('rechaza largos distintos de 11 y acepta espacios', () => {
    expect(isValidRuc('2054321098')).toBe(false);
    expect(isValidRuc('205432109877')).toBe(false);
    expect(isValidRuc('20543 210987')).toBe(true);
  });
});

describe('DNI', () => {
  it('acepta 8 dígitos, también con puntos o espacios', () => {
    expect(isValidDni('45678912')).toBe(true);
    expect(isValidDni('45.678.912')).toBe(true);
    expect(isValidDni('04567891')).toBe(true);
  });

  it('rechaza otros largos y letras', () => {
    expect(isValidDni('4567891')).toBe(false);
    expect(isValidDni('456789123')).toBe(false);
    expect(isValidDni('4567891A')).toBe(false);
  });
});

describe('celular', () => {
  it('normaliza a 9 dígitos que empiezan con 9', () => {
    expect(normalizeMobile('987 654 321')).toBe('987654321');
    expect(normalizeMobile('+51 987-654-321')).toBe('987654321');
    expect(normalizeMobile('51987654321')).toBe('987654321');
  });

  it('rechaza fijos y números cortos', () => {
    expect(normalizeMobile('014567890')).toBeNull();
    expect(normalizeMobile('98765432')).toBeNull();
    expect(normalizeMobile('887654321')).toBeNull();
  });
});

describe('validateCapture', () => {
  it('guarda el valor normalizado según el tipo', () => {
    expect(validateCapture('number', ' 2,5 ')).toEqual({ ok: true, value: 2.5 });
    expect(validateCapture('dni', '45.678.912')).toEqual({ ok: true, value: '45678912' });
    expect(validateCapture('mobile', '+51 912 345 678')).toEqual({ ok: true, value: '912345678' });
    expect(validateCapture('email', ' Rosa.Q@Correo.pe ')).toEqual({ ok: true, value: 'rosa.q@correo.pe' });
    expect(validateCapture('text', '  Av. Angamos 1520  ')).toEqual({ ok: true, value: 'Av. Angamos 1520' });
    expect(validateCapture('ruc', '20543210987')).toEqual({ ok: true, value: '20543210987' });
  });

  it('devuelve el mensaje para el cliente cuando no valida', () => {
    expect(validateCapture('number', 'dos')).toEqual({ ok: false, error: 'Escribe solo el número, por ejemplo 2.' });
    expect(validateCapture('email', 'rosa@correo')).toMatchObject({ ok: false });
    expect(validateCapture('text', '   ')).toMatchObject({ ok: false });
    expect(validateCapture('ruc', '20543210986')).toMatchObject({ ok: false, error: expect.stringMatching(/RUC/) });
  });

  it('parseNumberInput no acepta texto mezclado', () => {
    expect(parseNumberInput('2 pollos')).toBeNull();
    expect(parseNumberInput('-3')).toBe(-3);
  });

  it('no confunde separadores de miles con decimales: vuelve a preguntar', () => {
    expect(parseNumberInput('1,500')).toBeNull();
    expect(parseNumberInput('1.500')).toBeNull();
    expect(parseNumberInput('19,90')).toBe(19.9);
    expect(parseNumberInput('9'.repeat(400))).toBeNull();
  });
});
