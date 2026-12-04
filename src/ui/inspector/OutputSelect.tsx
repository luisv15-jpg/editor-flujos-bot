import { findEdge, hasInput, type Flow, type FlowNode, type Problem } from '../../engine';
import { linkPorts, unlinkPort } from '../../store/actions';
import { KIND_META } from '../node-kinds';
import { Field } from './fields';

interface OutputSelectProps {
  readonly flow: Flow;
  readonly node: FlowNode;
  readonly portId: string;
  readonly label: string;
  readonly problems: readonly Problem[];
}

/** Alternativa al arrastre (WCAG 2.5.7): conectar una salida eligiendo el destino de una lista. */
export function OutputSelect({ flow, node, portId, label, problems }: OutputSelectProps) {
  const current = findEdge(flow, node.id, portId)?.target ?? '';
  const targets = flow.nodes.filter((candidate) => candidate.id !== node.id && hasInput(candidate));
  return (
    <Field label={label} fieldKey={`port:${portId}`} problems={problems}>
      {(control) => (
        <select
          {...control}
          className="input"
          value={current}
          onChange={(event) => {
            const target = event.target.value;
            if (target === '') unlinkPort(node.id, portId);
            else linkPorts(node.id, portId, target);
          }}
        >
          <option value="">Sin conectar</option>
          {targets.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.title} · {KIND_META[candidate.kind].label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
