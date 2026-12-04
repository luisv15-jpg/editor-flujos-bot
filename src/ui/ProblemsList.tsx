import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { findNode } from '../engine';
import { revealNode } from '../store/actions';
import { useFlow, useProblems } from '../store/editor-store';
import { KIND_META } from './node-kinds';

export function ProblemsList() {
  const flow = useFlow();
  const problems = useProblems();
  if (problems.length === 0) {
    return (
      <div className="problems problems--empty">
        <CircleCheck size={20} aria-hidden="true" />
        <p>Sin problemas. Cada salida está conectada y las expresiones se leen bien.</p>
      </div>
    );
  }
  const errors = problems.filter((problem) => problem.severity === 'error').length;
  const warnings = problems.length - errors;
  return (
    <div className="problems">
      <p className="problems__summary">
        {errors} {errors === 1 ? 'error' : 'errores'} · {warnings} {warnings === 1 ? 'advertencia' : 'advertencias'}
        <span className="problems__tip">Elige uno para ir al nodo.</span>
      </p>
      <ul className="problems__list">
        {problems.map((problem) => {
          const node = findNode(flow, problem.nodeId);
          const Icon = problem.severity === 'error' ? CircleAlert : TriangleAlert;
          return (
            <li key={problem.id}>
              <button
                type="button"
                className={`problem problem--${problem.severity}`}
                disabled={node === undefined}
                onClick={() => {
                  if (node !== undefined) revealNode(node.id, problem.field);
                }}
              >
                <Icon className="problem__icon" size={16} aria-hidden="true" />
                <span className="problem__text">
                  <span className="problem__where">
                    <span className="sr-only">{problem.severity === 'error' ? 'Error en ' : 'Advertencia en '}</span>
                    {node === undefined ? 'Flujo' : `${node.title} · ${KIND_META[node.kind].label}`}
                  </span>
                  <span className="problem__message">{problem.message}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
