import { describe, expect, it } from 'vitest';
import {
  advance,
  chooseOption,
  createSession,
  MAX_AUTO_STEPS,
  startSession,
  step,
  submitText,
  type ChatEntry,
  type Flow,
  type Session,
} from '../src/engine';
import { SAMPLE_FLOW } from '../src/core/sample-flow';
import { edge, flowOf, node } from './helpers';

type Reply = { text: string } | { option: string };

/** Corre el flujo respondiendo con un guion, como lo haría un cliente. */
function play(flow: Flow, replies: readonly Reply[]): Session {
  return replies.reduce((session, reply) => {
    const answered = 'text' in reply ? submitText(flow, session, reply.text) : chooseByLabel(flow, session, reply.option);
    return advance(flow, answered);
  }, startSession(flow));
}

function chooseByLabel(flow: Flow, session: Session, label: string): Session {
  const last = [...session.transcript].reverse().find((entry) => entry.from === 'bot' && entry.options.length > 0);
  const option = last?.from === 'bot' ? last.options.find((candidate) => candidate.label === label) : undefined;
  if (option === undefined) throw new Error(`No hay botón «${label}» en pantalla`);
  return chooseOption(flow, session, option.id);
}

const botLines = (session: Session): string[] =>
  session.transcript.flatMap((entry: ChatEntry) => (entry.from === 'bot' ? [entry.text] : []));

describe('motor con el ejemplo de la pollería', () => {
  it('saluda y se detiene en el menú esperando un botón', () => {
    const session = startSession(SAMPLE_FLOW);
    expect(session.status).toBe('waiting');
    expect(session.currentNodeId).toBe('menu');
    expect(botLines(session)[0]).toMatch(/^Hola, gracias por escribir/);
    expect(session.trail).toEqual(['inicio', 'saludo', 'menu']);
  });

  it('recorre un pedido completo con delivery gratis', () => {
    const session = play(SAMPLE_FLOW, [
      { option: 'Hacer pedido' },
      { text: 'Rosa Quispe' },
      { option: '1/2 pollo' },
      { text: 'dos' },
      { text: '2' },
      { text: '987 654 321' },
      { text: 'Av. Angamos Este 1520, Surquillo. Frente al parque.' },
      { option: 'Confirmar pedido' },
    ]);
    expect(session.status).toBe('ended');
    expect(session.variables).toEqual({
      nombre: 'Rosa Quispe',
      producto: '1/2 pollo',
      precio: 36.9,
      cantidad: 2,
      total: 73.8,
      delivery: 0,
      celular: '987654321',
      direccion: 'Av. Angamos Este 1520, Surquillo. Frente al parque.',
    });
    const lines = botLines(session);
    expect(lines).toContain('Escribe solo el número, por ejemplo 2.');
    expect(lines).toContain(
      'Revisa tu pedido, Rosa Quispe:\n2 × 1/2 pollo a S/ 36.90\nDelivery: S/ 0\nTotal: S/ 73.80\nDirección: Av. Angamos Este 1520, Surquillo. Frente al parque.\nCelular: 987654321',
    );
    expect(session.transcript.at(-1)).toMatchObject({ from: 'system', text: 'Fin de la conversación.' });
  });

  it('cobra S/ 5 de delivery cuando el pedido no llega a S/ 60', () => {
    const session = play(SAMPLE_FLOW, [
      { option: 'Hacer pedido' },
      { text: 'Luis' },
      { option: '1/4 de pollo' },
      { text: '3' },
    ]);
    expect(session.variables).toMatchObject({ precio: 19.9, cantidad: 3, delivery: 5, total: 64.7 });
    const changed = session.transcript.flatMap((entry) => (entry.from === 'trace' && entry.variable !== null ? [entry.variable] : []));
    expect(changed).toEqual(['nombre', 'producto', 'precio', 'cantidad', 'total', 'delivery', 'total']);
    expect(session.currentNodeId).toBe('celular');
  });

  it('acepta el texto del botón escrito a mano, sin importar tildes ni mayúsculas', () => {
    const session = play(SAMPLE_FLOW, [{ text: 'ver LA carta' }]);
    expect(botLines(session).some((line) => line.startsWith('Carta de hoy'))).toBe(true);
    expect(session.currentNodeId).toBe('nombre');
  });

  it('acepta el número de la opción', () => {
    expect(play(SAMPLE_FLOW, [{ text: '3' }]).status).toBe('handoff');
  });

  it('repite las opciones si la respuesta no coincide con ningún botón', () => {
    const session = play(SAMPLE_FLOW, [{ text: 'quiero un chaufa' }]);
    expect(session.status).toBe('waiting');
    expect(botLines(session).at(-1)).toBe('Elige una de las opciones: Hacer pedido, Ver la carta, Hablar con un asesor.');
  });

  it('deriva a un asesor cuando se agotan los reintentos', () => {
    const session = play(SAMPLE_FLOW, [
      { option: 'Hacer pedido' },
      { text: 'Rosa' },
      { option: 'Pollo entero' },
      { text: 'uno' },
      { text: 'un pollo' },
      { text: 'muchos' },
    ]);
    expect(session.status).toBe('handoff');
    expect(session.currentNodeId).toBe('asesor-cantidad');
    expect(session.transcript.some((entry) => entry.from === 'trace' && entry.text === 'Se agotaron los reintentos')).toBe(true);
    expect(session.variables).not.toHaveProperty('cantidad');
  });

  it('usa el mensaje por defecto del tipo de dato si el nodo no trae uno', () => {
    const session = play(SAMPLE_FLOW, [
      { option: 'Hacer pedido' },
      { text: 'Rosa' },
      { option: 'Pollo entero' },
      { text: '1' },
      { text: '01 4567890' },
    ]);
    expect(botLines(session).at(-1)).toBe('El celular debe tener 9 dígitos y empezar con 9.');
    expect(session.retriesUsed).toBe(1);
  });

  it('ignora un toque en un botón de un paso anterior', () => {
    const atName = play(SAMPLE_FLOW, [{ option: 'Hacer pedido' }]);
    expect(chooseOption(SAMPLE_FLOW, atName, 'op-2')).toBe(atName);
  });
});

describe('motor: paso a paso y errores del flujo', () => {
  it('step ejecuta un nodo a la vez', () => {
    const created = createSession(SAMPLE_FLOW);
    const first = step(SAMPLE_FLOW, created);
    expect(first).toMatchObject({ status: 'running', currentNodeId: 'saludo' });
    const second = step(SAMPLE_FLOW, first);
    expect(second.currentNodeId).toBe('menu');
    expect(second.transcript).toHaveLength(1);
  });

  it('se detiene con un mensaje claro si una salida no está conectada', () => {
    const flow = flowOf([node.start(), node.message('hola')], [edge('inicio', 'next', 'hola')]);
    const session = startSession(flow);
    expect(session.status).toBe('error');
    expect(session.transcript.at(-1)).toMatchObject({ tone: 'error', text: 'La salida «Siguiente» de «hola» no está conectada.' });
  });

  it('informa errores de expresión con la columna', () => {
    const flow = flowOf(
      [node.start(), node.assign('calc', 'total', 'precio * 2'), node.end('fin')],
      [edge('inicio', 'next', 'calc'), edge('calc', 'next', 'fin')],
    );
    const last = startSession(flow).transcript.at(-1);
    expect(last).toMatchObject({ from: 'system', tone: 'error' });
    expect(last?.text).toMatch(/Columna 1: La variable «precio» todavía no tiene valor/);
  });

  it('exige que la condición dé verdadero o falso', () => {
    const flow = flowOf(
      [node.start(), node.condition('cond', '1 + 1'), node.end('a'), node.end('b')],
      [edge('inicio', 'next', 'cond'), edge('cond', 'yes', 'a'), edge('cond', 'no', 'b')],
    );
    expect(startSession(flow).transcript.at(-1)?.text).toMatch(/dio un número \(2\)/);
  });

  it('corta un bucle sin pausas', () => {
    const flow = flowOf(
      [node.start(), node.assign('a', 'n', '1'), node.assign('b', 'n', 'n + 1')],
      [edge('inicio', 'next', 'a'), edge('a', 'next', 'b'), edge('b', 'next', 'a')],
    );
    const session = startSession(flow);
    expect(session.status).toBe('error');
    expect(session.transcript.at(-1)?.text).toMatch(new RegExp(`${MAX_AUTO_STEPS} pasos`));
  });

  it('falla si el flujo no tiene inicio', () => {
    expect(createSession(flowOf([node.end('fin')], []))).toMatchObject({ status: 'error', currentNodeId: null });
  });

  it('falla si el nodo en espera desaparece del flujo', () => {
    const waiting = startSession(SAMPLE_FLOW);
    const withoutMenu = { ...SAMPLE_FLOW, nodes: SAMPLE_FLOW.nodes.filter((candidate) => candidate.id !== 'menu') };
    expect(submitText(withoutMenu, waiting, 'hola').status).toBe('error');
    expect(step(withoutMenu, { ...waiting, status: 'running' }).status).toBe('error');
  });

  it('no hace nada si recibe texto cuando no espera respuesta', () => {
    const ended = play(SAMPLE_FLOW, [{ text: '3' }]);
    expect(submitText(SAMPLE_FLOW, ended, 'hola')).toBe(ended);
  });

  it('guarda el dato y sigue aunque el texto de fin esté vacío', () => {
    const flow = flowOf(
      [node.start(), node.capture('dni', 'dni', 'dni'), node.end('fin', ''), node.handoff('mal')],
      [edge('inicio', 'next', 'dni'), edge('dni', 'valid', 'fin'), edge('dni', 'invalid', 'mal')],
    );
    const session = advance(flow, submitText(flow, startSession(flow), '45.678.912'));
    expect(session).toMatchObject({ status: 'ended', variables: { dni: '45678912' } });
    expect(session.transcript.filter((entry) => entry.from === 'bot')).toHaveLength(1);
  });
});
