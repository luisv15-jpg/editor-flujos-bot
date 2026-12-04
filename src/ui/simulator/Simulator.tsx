import { RotateCcw, Send, StepForward } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { findNode, type CaptureType, type Flow, type Session } from '../../engine';
import { restartSimulation, runNextStep, sendCustomerText, setShowTrace, setStepMode } from '../../store/actions';
import { useEditor, useFlow } from '../../store/editor-store';
import { ChatLog } from './ChatLog';
import { VariablesTable } from './VariablesTable';

export function Simulator() {
  const flow = useFlow();
  const session = useEditor((state) => state.session);
  const sessionFlow = useEditor((state) => state.sessionFlow);
  const stepMode = useEditor((state) => state.stepMode);
  const showTrace = useEditor((state) => state.showTrace);
  const stale = flow !== sessionFlow;

  return (
    <div className="sim">
      <div className="sim__bar">
        <button type="button" className="btn btn--secondary btn--small" onClick={restartSimulation}>
          <RotateCcw size={15} aria-hidden="true" />
          Reiniciar
        </button>
        <label className="check">
          <input type="checkbox" checked={stepMode} onChange={(event) => setStepMode(event.target.checked)} />
          Paso a paso
        </label>
        <label className="check">
          <input type="checkbox" checked={showTrace} onChange={(event) => setShowTrace(event.target.checked)} />
          Pasos internos
        </label>
      </div>
      {stale && (
        <p className="notice">
          Editaste el flujo durante la prueba. Lo que sigue ya usa los cambios.{' '}
          <button type="button" className="link-button" onClick={restartSimulation}>
            Empezar de nuevo
          </button>
        </p>
      )}
      <ChatLog session={session} flow={flow} showTrace={showTrace} />
      <Composer key={`${session.status}:${session.currentNodeId ?? ''}`} session={session} flow={flow} />
      <VariablesTable session={session} />
    </div>
  );
}

const INPUT_MODES: Readonly<Record<CaptureType, 'text' | 'decimal' | 'numeric' | 'email' | 'tel'>> = {
  text: 'text',
  number: 'decimal',
  dni: 'numeric',
  ruc: 'numeric',
  email: 'email',
  mobile: 'tel',
};

function Composer({ session, flow }: { readonly session: Session; readonly flow: Flow }) {
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const node = findNode(flow, session.currentNodeId);

  // Cada pregunta monta un campo nuevo; si el foco se perdió con el anterior, vuelve aquí.
  useEffect(() => {
    const active = document.activeElement;
    if (active === null || active === document.body || active.closest('.sim') !== null) inputRef.current?.focus({ preventScroll: true });
  }, []);

  if (session.status === 'running') {
    return (
      <div className="composer composer--step">
        <button type="button" className="btn btn--primary" onClick={runNextStep}>
          <StepForward size={16} aria-hidden="true" />
          Siguiente paso
        </button>
        <span className="composer__hint">Ejecuta «{node?.title ?? 'nodo'}»</span>
      </div>
    );
  }

  if (session.status !== 'waiting') {
    return (
      <div className="composer composer--done">
        <span>{session.status === 'error' ? 'La prueba se detuvo por un problema del flujo.' : 'La conversación terminó.'}</span>
        <button type="button" className="btn btn--primary btn--small" onClick={restartSimulation}>
          <RotateCcw size={15} aria-hidden="true" />
          Probar de nuevo
        </button>
      </div>
    );
  }

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (text.trim() === '') return;
    sendCustomerText(text);
    setText('');
  };

  return (
    <form className="composer" onSubmit={submit}>
      <label htmlFor="respuesta-cliente" className="composer__label">
        Responder como cliente
      </label>
      <div className="composer__row">
        <input
          ref={inputRef}
          id="respuesta-cliente"
          className="input"
          value={text}
          autoComplete="off"
          inputMode={node?.kind === 'capture' ? INPUT_MODES[node.inputType] : 'text'}
          placeholder={node?.kind === 'buttons' ? 'Toca un botón o escribe' : 'Escribe la respuesta'}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="btn btn--primary" disabled={text.trim() === ''}>
          <Send size={16} aria-hidden="true" />
          Enviar
        </button>
      </div>
    </form>
  );
}
