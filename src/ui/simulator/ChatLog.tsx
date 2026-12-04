import { CircleAlert } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { findNode, type ChatEntry, type Flow, type Session } from '../../engine';
import { chooseCustomerOption } from '../../store/actions';

interface ChatLogProps {
  readonly session: Session;
  readonly flow: Flow;
  readonly showTrace: boolean;
}

export function ChatLog({ session, flow, showTrace }: ChatLogProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const entries = showTrace ? session.transcript : session.transcript.filter((entry) => entry.from !== 'trace');
  const lastBotId = [...session.transcript].reverse().find((entry) => entry.from === 'bot')?.id;
  const waitingOnButtons = session.status === 'waiting' && findNode(flow, session.currentNodeId)?.kind === 'buttons';

  useEffect(() => {
    const list = listRef.current;
    if (list === null) return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({ top: list.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, [entries.length]);

  // La lista viva existe siempre, aunque esté vacía: así los primeros mensajes también se anuncian.
  return (
    <ol ref={listRef} className={`chat${entries.length === 0 ? ' chat--empty' : ''}`} aria-live="polite" aria-relevant="additions" aria-label="Conversación de prueba">
      {entries.length === 0 && (
        <li className="chat__empty">
          {session.status === 'running' ? 'Pulsa «Siguiente paso» para ejecutar el primer nodo.' : 'Sin mensajes todavía.'}
        </li>
      )}
      {entries.map((entry) => (
        <li key={entry.id} className={entryClass(entry)}>
          <EntryContent entry={entry} showReplies={waitingOnButtons && entry.id === lastBotId} />
        </li>
      ))}
    </ol>
  );
}

function entryClass(entry: ChatEntry): string {
  if (entry.from === 'system') return `msg msg--system msg--${entry.tone}`;
  return `msg msg--${entry.from}`;
}

function EntryContent({ entry, showReplies }: { readonly entry: ChatEntry; readonly showReplies: boolean }) {
  switch (entry.from) {
    case 'bot':
      return (
        <>
          <span className="sr-only">Bot: </span>
          {entry.text !== '' && <p className="msg__text">{entry.text}</p>}
          {showReplies && entry.options.length > 0 && (
            <div className="replies" role="group" aria-label="Opciones">
              {entry.options.map((option) => (
                <button key={option.id} type="button" className="reply" onClick={() => chooseCustomerOption(option.id)}>
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </>
      );
    case 'user':
      return (
        <p className="msg__text">
          <span className="sr-only">Cliente: </span>
          {entry.text === '' ? '(vacío)' : entry.text}
        </p>
      );
    case 'trace':
      return (
        <p className="msg__text">
          <span className="sr-only">Paso interno: </span>
          {entry.text}
        </p>
      );
    case 'system':
      return (
        <p className="msg__text">
          {entry.tone === 'error' && <CircleAlert size={14} aria-hidden="true" />}
          {entry.text}
        </p>
      );
  }
}
