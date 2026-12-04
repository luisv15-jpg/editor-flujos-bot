import { FUNCTIONS, LIMITS, parseExpression, type Problem } from '../../engine';
import { Field } from './fields';

interface ExpressionFieldProps {
  readonly value: string;
  readonly label: string;
  readonly problems: readonly Problem[];
  readonly example: string;
  readonly onChange: (value: string) => void;
}

export function ExpressionField({ value, label, problems, example, onChange }: ExpressionFieldProps) {
  const parsed = value.trim() === '' ? null : parseExpression(value);
  const error = parsed !== null && !parsed.ok ? parsed.error : null;
  return (
    <div className="expression">
      <Field
        label={label}
        fieldKey="expression"
        problems={problems}
        hint={
          <>
            Ej.: <code>{example}</code>
          </>
        }
      >
        {(control) => (
          <input
            {...control}
            className="input input--code"
            value={value}
            maxLength={LIMITS.text}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            onChange={(event) => onChange(event.target.value)}
          />
        )}
      </Field>
      {error !== null && (
        <p className="expression__mark" aria-hidden="true">
          {value.slice(0, error.start)}
          <mark>{value.slice(error.start, Math.max(error.end, error.start + 1)) || ' '}</mark>
          {value.slice(Math.max(error.end, error.start + 1))}
        </p>
      )}
      <details className="expression__help">
        <summary>Operadores y funciones</summary>
        <p>
          <code>+ - * /</code> · <code>== != &lt; &lt;= &gt; &gt;=</code> · <code>y o no</code> (o <code>&amp;&amp; || !</code>) ·
          textos entre comillas simples: <code>'Surquillo'</code>
        </p>
        <dl>
          {Array.from(FUNCTIONS.values()).map((spec) => (
            <div key={spec.name} className="expression__fn">
              <dt>
                <code>{spec.signature}</code>
              </dt>
              <dd>{spec.description}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
