import { Plus, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import {
  CAPTURE_TYPE_LABELS,
  CAPTURE_TYPES,
  DEFAULT_RETRY_MESSAGES,
  definedVariables,
  LIMITS,
  MAX_BUTTON_OPTIONS,
  MAX_RETRIES,
  outputPorts,
  type Flow,
  type FlowNode,
  type NodeOfKind,
  type Problem,
} from '../../engine';
import { addOption, removeOption, updateOption } from '../../core/operations';
import { updateNode } from '../../store/actions';
import { ExpressionField } from './ExpressionField';
import { Field, ProblemLines, problemsFor } from './fields';
import { OutputSelect } from './OutputSelect';
import { VariableInsert } from './VariableInsert';

interface FormProps<N extends FlowNode> {
  readonly node: N;
  readonly flow: Flow;
  readonly problems: readonly Problem[];
  readonly variables: readonly string[];
}

type Patch<N extends FlowNode> = Partial<Omit<N, 'id' | 'kind'>>;

/** Cada campo tiene su clave de historial: lo que se escribe seguido en él es un solo deshacer. */
function updater<N extends FlowNode>(node: N): (patch: Patch<N>, field: string) => void {
  return (patch, field) => updateNode({ ...node, ...patch }, `${field}:${node.id}`);
}

export function NodeForm({ node, flow, problems }: { readonly node: FlowNode; readonly flow: Flow; readonly problems: readonly Problem[] }) {
  const variables = useMemo(() => Array.from(definedVariables(flow)).sort((a, b) => a.localeCompare(b, 'es')), [flow]);
  const common = { flow, problems, variables };
  switch (node.kind) {
    case 'start':
      return <Outputs node={node} {...common} />;
    case 'message':
      return <MessageForm node={node} {...common} />;
    case 'buttons':
      return <ButtonsForm node={node} {...common} />;
    case 'capture':
      return <CaptureForm node={node} {...common} />;
    case 'condition':
      return <ConditionForm node={node} {...common} />;
    case 'assign':
      return <AssignForm node={node} {...common} />;
    case 'handoff':
      return <ClosingForm node={node} label="Mensaje al cliente" hint="Después de este mensaje la conversación pasa a una persona." {...common} />;
    case 'end':
      return <ClosingForm node={node} label="Mensaje de despedida" hint="Si lo dejas vacío, la conversación termina sin mensaje." optional {...common} />;
  }
}

export function TitleField({ node }: { readonly node: FlowNode }) {
  const update = updater(node);
  return (
    <Field label="Título" fieldKey="title" hint="Solo se ve en el editor.">
      {(control) => (
        <input {...control} className="input" value={node.title} maxLength={LIMITS.title} onChange={(event) => update({ title: event.target.value }, 'title')} />
      )}
    </Field>
  );
}

interface TextAreaFieldProps {
  readonly label: string;
  readonly fieldKey: string;
  readonly value: string;
  readonly problems: readonly Problem[];
  readonly variables: readonly string[];
  readonly onChange: (value: string) => void;
  readonly hint?: string;
  readonly optional?: boolean;
  readonly placeholder?: string;
  readonly rows?: number;
}

function TextAreaField({ label, fieldKey, value, problems, variables, onChange, hint, optional, placeholder, rows = 3 }: TextAreaFieldProps) {
  return (
    <Field label={label} fieldKey={fieldKey} problems={problemsFor(problems, fieldKey)} hint={hint} optional={optional}>
      {(control) => (
        <>
          <textarea
            {...control}
            className="input input--area"
            value={value}
            rows={rows}
            maxLength={LIMITS.text}
            placeholder={placeholder}
            onChange={(event) => onChange(event.target.value)}
          />
          <VariableInsert names={variables} targetId={control.id} value={value} onInsert={onChange} />
        </>
      )}
    </Field>
  );
}

interface VariableFieldProps {
  readonly label: string;
  readonly value: string;
  readonly problems: readonly Problem[];
  readonly onChange: (value: string) => void;
  readonly hint?: string;
  readonly optional?: boolean;
  readonly suggestions?: readonly string[];
}

function VariableField({ label, value, problems, onChange, hint, optional, suggestions = [] }: VariableFieldProps) {
  const listId = suggestions.length > 0 ? 'variables-definidas' : undefined;
  return (
    <Field label={label} fieldKey="variable" problems={problemsFor(problems, 'variable')} hint={hint} optional={optional}>
      {(control) => (
        <>
          <input
            {...control}
            className="input input--code"
            value={value}
            maxLength={LIMITS.variable}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            list={listId}
            onChange={(event) => onChange(event.target.value)}
          />
          {listId !== undefined && (
            <datalist id={listId}>
              {suggestions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          )}
        </>
      )}
    </Field>
  );
}

function Outputs({ node, flow, problems }: FormProps<FlowNode>) {
  const ports = outputPorts(node);
  if (ports.length === 0) return null;
  return (
    <section className="inspector__section" aria-labelledby={`salidas-${node.id}`}>
      <h3 id={`salidas-${node.id}`} className="inspector__subtitle">
        {ports.length === 1 ? 'Salida' : 'Salidas'}
      </h3>
      {ports.map((port) => (
        <OutputSelect
          key={port.id}
          flow={flow}
          node={node}
          portId={port.id}
          label={ports.length === 1 ? 'Lleva a' : `${port.label}: lleva a`}
          problems={problemsFor(problems, `port:${port.id}`)}
        />
      ))}
    </section>
  );
}

function MessageForm(props: FormProps<NodeOfKind<'message'>>) {
  const update = updater(props.node);
  return (
    <>
      <TextAreaField
        label="Texto"
        fieldKey="text"
        value={props.node.text}
        rows={5}
        problems={props.problems}
        variables={props.variables}
        hint="Usa {variable} para insertar un valor guardado."
        onChange={(text) => update({ text }, 'text')}
      />
      <Outputs {...props} />
    </>
  );
}

function ButtonsForm({ node, flow, problems, variables }: FormProps<NodeOfKind<'buttons'>>) {
  const update = updater(node);
  const commitOptions = (next: NodeOfKind<'buttons'>, field: string | null): void =>
    updateNode(next, field === null ? null : `${field}:${node.id}`);
  // Agregar o quitar es un paso propio de deshacer, y el foco pasa a algo que sigue en pantalla.
  const addAndFocus = (): void => {
    const next = addOption(node);
    commitOptions(next, null);
    focusSoon(`[data-field="option:${next.options.at(-1)?.id ?? ''}"]`);
  };
  const removeAndFocus = (optionId: string): void => {
    commitOptions(removeOption(node, optionId), null);
    focusSoon('[data-field="options"]');
  };
  return (
    <>
      <TextAreaField
        label="Pregunta"
        fieldKey="text"
        value={node.text}
        problems={problems}
        variables={variables}
        onChange={(text) => update({ text }, 'text')}
      />
      <VariableField
        label="Guardar la opción elegida en"
        value={node.variable}
        problems={problems}
        optional
        hint="Guarda el texto del botón, por ejemplo producto = '1/2 pollo'."
        onChange={(variable) => update({ variable }, 'variable')}
      />
      <fieldset className="options">
        <legend className="inspector__subtitle">
          Opciones{' '}
          <span className="options__count">
            {node.options.length} de {MAX_BUTTON_OPTIONS}
          </span>
        </legend>
        {node.options.map((option, index) => (
          <div key={option.id} className="option">
            <div className="option__row">
              <Field label={`Opción ${index + 1}`} fieldKey={`option:${option.id}`} problems={problemsFor(problems, `option:${option.id}`)}>
                {(control) => (
                  <input
                    {...control}
                    className="input"
                    value={option.label}
                    maxLength={LIMITS.label}
                    onChange={(event) => commitOptions(updateOption(node, option.id, event.target.value), `option:${option.id}`)}
                  />
                )}
              </Field>
              <button
                type="button"
                className="btn btn--icon btn--quiet option__remove"
                aria-label={`Quitar la opción ${index + 1}`}
                title="Quitar opción"
                onClick={() => removeAndFocus(option.id)}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
            <OutputSelect flow={flow} node={node} portId={option.id} label="Lleva a" problems={problemsFor(problems, `port:${option.id}`)} />
          </div>
        ))}
        <ProblemLines problems={problemsFor(problems, 'options')} />
        <button
          type="button"
          className="btn btn--secondary"
          data-field="options"
          disabled={node.options.length >= MAX_BUTTON_OPTIONS}
          onClick={addAndFocus}
        >
          <Plus size={16} aria-hidden="true" />
          Agregar opción
        </button>
      </fieldset>
    </>
  );
}

function focusSoon(selector: string): void {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`.inspector ${selector}`)?.focus());
}

const RETRY_CHOICES = Array.from({ length: MAX_RETRIES + 1 }, (_, count) => count);

function CaptureForm(props: FormProps<NodeOfKind<'capture'>>) {
  const { node, problems, variables } = props;
  const update = updater(node);
  return (
    <>
      <TextAreaField label="Pregunta" fieldKey="prompt" value={node.prompt} problems={problems} variables={variables} onChange={(prompt) => update({ prompt }, 'prompt')} />
      <VariableField label="Guardar en la variable" value={node.variable} problems={problems} onChange={(variable) => update({ variable }, 'variable')} />
      <div className="field-pair">
        <Field label="Tipo de dato" fieldKey="inputType">
          {(control) => (
            <select
              {...control}
              className="input"
              value={node.inputType}
              onChange={(event) => {
                const inputType = CAPTURE_TYPES.find((type) => type === event.target.value);
                if (inputType !== undefined) update({ inputType }, 'inputType');
              }}
            >
              {CAPTURE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {CAPTURE_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Reintentos" fieldKey="maxRetries">
          {(control) => (
            <select {...control} className="input" value={node.maxRetries} onChange={(event) => update({ maxRetries: Number(event.target.value) }, 'maxRetries')}>
              {RETRY_CHOICES.map((count) => (
                <option key={count} value={count}>
                  {count === 0 ? 'Ninguno' : count}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <TextAreaField
        label="Mensaje al reintentar"
        fieldKey="retryMessage"
        value={node.retryMessage}
        problems={problems}
        variables={variables}
        optional
        rows={2}
        placeholder={DEFAULT_RETRY_MESSAGES[node.inputType]}
        hint="Vacío usa el mensaje del tipo de dato. Al agotar los reintentos sale por «Sin respuesta válida»."
        onChange={(retryMessage) => update({ retryMessage }, 'retryMessage')}
      />
      <Outputs {...props} />
    </>
  );
}

function ConditionForm(props: FormProps<NodeOfKind<'condition'>>) {
  const update = updater(props.node);
  return (
    <>
      <ExpressionField
        label="Condición"
        value={props.node.expression}
        problems={problemsFor(props.problems, 'expression')}
        example="total >= 60 y contiene(minusculas(distrito), 'surquillo')"
        onChange={(expression) => update({ expression }, 'expression')}
      />
      <Outputs {...props} />
    </>
  );
}

function AssignForm(props: FormProps<NodeOfKind<'assign'>>) {
  const update = updater(props.node);
  return (
    <>
      <VariableField
        label="Variable"
        value={props.node.variable}
        problems={props.problems}
        suggestions={props.variables}
        hint="Si ya existe, se reemplaza su valor."
        onChange={(variable) => update({ variable }, 'variable')}
      />
      <ExpressionField
        label="Valor (expresión)"
        value={props.node.expression}
        problems={problemsFor(props.problems, 'expression')}
        example="redondear(precio * cantidad, 2)"
        onChange={(expression) => update({ expression }, 'expression')}
      />
      <Outputs {...props} />
    </>
  );
}

interface ClosingFormProps extends FormProps<NodeOfKind<'handoff'> | NodeOfKind<'end'>> {
  readonly label: string;
  readonly hint: string;
  readonly optional?: boolean;
}

function ClosingForm({ node, problems, variables, label, hint, optional }: ClosingFormProps) {
  return (
    <TextAreaField
      label={label}
      fieldKey="text"
      value={node.text}
      problems={problems}
      variables={variables}
      hint={hint}
      optional={optional}
      onChange={(text) => updateNode({ ...node, text }, `text:${node.id}`)}
    />
  );
}
