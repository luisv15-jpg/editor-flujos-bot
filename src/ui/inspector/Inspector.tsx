import { ArrowRight, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { definedVariables, findNode, LIMITS, portLabel, type Flow, type FlowNode, type Problem } from '../../engine';
import { removeNodeAndFocusCanvas, removeSelection, renameCurrentFlow, revealNode } from '../../store/actions';
import { setEditor, useEditor, useFlow, useProblems } from '../../store/editor-store';
import { KIND_META } from '../node-kinds';
import { Field, ProblemLines } from './fields';
import { NodeForm, TitleField } from './NodeForm';

export function Inspector() {
  const flow = useFlow();
  const problems = useProblems();
  const selection = useEditor((state) => state.selection);
  const focusRequest = useEditor((state) => state.focusRequest);
  const ref = useRef<HTMLDivElement>(null);
  const node = selection?.kind === 'node' ? findNode(flow, selection.id) : undefined;

  useEffect(() => {
    if (focusRequest === null || node?.id !== focusRequest.nodeId) return;
    const field = focusRequest.field ?? 'title';
    const target =
      ref.current?.querySelector<HTMLElement>(`[data-field="${CSS.escape(field)}"]`) ?? ref.current?.querySelector<HTMLElement>('[data-field]');
    target?.focus();
    setEditor({ focusRequest: null });
  }, [focusRequest, node?.id]);

  return (
    <div ref={ref} className="inspector">
      {node !== undefined ? (
        <NodeInspector key={node.id} node={node} flow={flow} problems={problems.filter((problem) => problem.nodeId === node.id)} />
      ) : selection?.kind === 'edge' ? (
        <EdgeSummary flow={flow} source={selection.source} port={selection.port} />
      ) : (
        <FlowSummary flow={flow} problems={problems} />
      )}
    </div>
  );
}

function NodeInspector({ node, flow, problems }: { readonly node: FlowNode; readonly flow: Flow; readonly problems: readonly Problem[] }) {
  const meta = KIND_META[node.kind];
  const Icon = meta.icon;
  const general = problems.filter((problem) => problem.field === null);
  return (
    <section aria-labelledby="inspector-titulo">
      <header className="inspector__head">
        <span className={`kind-tag kind-tag--${node.kind}`}>
          <Icon size={14} aria-hidden="true" />
          {meta.label}
        </span>
        <code className="inspector__id" title="Id del nodo en el JSON">
          {node.id}
        </code>
      </header>
      <h2 id="inspector-titulo" className="sr-only">
        Editar {meta.label.toLowerCase()} «{node.title}»
      </h2>
      {general.length > 0 && <ProblemLines problems={general} />}
      <TitleField node={node} />
      {node.kind === 'start' && <p className="inspector__note">El flujo empieza aquí cuando el cliente escribe. Es único y no se elimina.</p>}
      <NodeForm node={node} flow={flow} problems={problems} />
      {node.kind !== 'start' && (
        <div className="inspector__footer">
          <button type="button" className="btn btn--danger" onClick={() => removeNodeAndFocusCanvas(node.id)}>
            <Trash2 size={16} aria-hidden="true" />
            Eliminar nodo
          </button>
          <span className="inspector__shortcut">
            o <kbd>Supr</kbd> en el lienzo
          </span>
        </div>
      )}
    </section>
  );
}

function EdgeSummary({ flow, source, port }: { readonly flow: Flow; readonly source: string; readonly port: string }) {
  const from = findNode(flow, source);
  const target = findNode(flow, flow.edges.find((edge) => edge.source === source && edge.sourcePort === port)?.target ?? null);
  if (from === undefined || target === undefined) return null;
  return (
    <section className="inspector__edge" aria-labelledby="conexion-titulo">
      <h2 id="conexion-titulo" className="inspector__title">
        Conexión
      </h2>
      <p className="edge-summary">
        <span>
          «{from.title}» · salida <strong>{portLabel(from, port)}</strong>
        </span>
        <ArrowRight size={16} aria-hidden="true" />
        <span className="sr-only">lleva a</span>
        <span>«{target.title}»</span>
      </p>
      <div className="inspector__actions">
        <button
          type="button"
          className="btn btn--danger"
          onClick={() => {
            removeSelection();
            document.getElementById('lienzo')?.focus({ preventScroll: true });
          }}
        >
          <Trash2 size={16} aria-hidden="true" />
          Quitar conexión
        </button>
        <button type="button" className="btn btn--secondary" onClick={() => revealNode(from.id, `port:${port}`)}>
          Cambiar destino
        </button>
      </div>
      <p className="field__hint">
        También se quita con <kbd>Supr</kbd>. Para cambiar el destino, arrastra de nuevo desde la salida o elígelo en la lista del nodo.
      </p>
    </section>
  );
}

function FlowSummary({ flow, problems }: { readonly flow: Flow; readonly problems: readonly Problem[] }) {
  const variables = useMemo(() => Array.from(definedVariables(flow)).sort((a, b) => a.localeCompare(b, 'es')), [flow]);
  const errors = problems.filter((problem) => problem.severity === 'error').length;
  return (
    <section aria-labelledby="flujo-titulo">
      <h2 id="flujo-titulo" className="inspector__title">
        Flujo
      </h2>
      <Field label="Nombre del flujo" fieldKey="flow-name" problems={[]} hint="Se usa como nombre del archivo al exportar.">
        {(control) => (
          <input {...control} className="input" value={flow.name} maxLength={LIMITS.name} onChange={(event) => renameCurrentFlow(event.target.value)} />
        )}
      </Field>
      <dl className="stats">
        <div>
          <dt>Nodos</dt>
          <dd>{flow.nodes.length}</dd>
        </div>
        <div>
          <dt>Conexiones</dt>
          <dd>{flow.edges.length}</dd>
        </div>
        <div>
          <dt>Errores</dt>
          <dd>{errors}</dd>
        </div>
      </dl>
      <h3 className="inspector__subtitle">Variables que define el flujo</h3>
      {variables.length === 0 ? (
        <p className="inspector__note">Ninguna todavía. Las crean los nodos Capturar dato y Asignar variable.</p>
      ) : (
        <ul className="var-list">
          {variables.map((name) => (
            <li key={name}>
              <code>{name}</code>
            </li>
          ))}
        </ul>
      )}
      <h3 className="inspector__subtitle">Teclado</h3>
      <dl className="shortcuts">
        <div>
          <dt>
            <kbd>Tab</kbd>
          </dt>
          <dd>Recorre los nodos del lienzo</dd>
        </div>
        <div>
          <dt>
            <kbd>Enter</kbd>
          </dt>
          <dd>Edita el nodo en este panel</dd>
        </div>
        <div>
          <dt>
            <kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd>
          </dt>
          <dd>Mueven el nodo 16 px; con Mayús, 64 px</dd>
        </div>
        <div>
          <dt>
            <kbd>Supr</kbd>
          </dt>
          <dd>Elimina el nodo o la conexión elegida</dd>
        </div>
        <div>
          <dt>
            <kbd>Ctrl</kbd> <kbd>Z</kbd>
          </dt>
          <dd>Deshace</dd>
        </div>
        <div>
          <dt>
            <kbd>Ctrl</kbd> <kbd>Y</kbd>
          </dt>
          <dd>Rehace (también Ctrl + Mayús + Z)</dd>
        </div>
      </dl>
      <p className="inspector__note">Elige un nodo en el lienzo para editarlo. Las salidas también se conectan desde aquí, sin arrastrar.</p>
    </section>
  );
}
