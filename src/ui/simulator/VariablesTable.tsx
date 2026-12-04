import { literalOf, typeName, type Session } from '../../engine';

/** Variables tocadas desde la última respuesta del cliente, leídas del registro del motor. */
function recentlyChanged(session: Session): ReadonlySet<string> {
  const lastUser = session.transcript.findLastIndex((entry) => entry.from === 'user');
  const names = session.transcript
    .slice(lastUser + 1)
    .flatMap((entry) => (entry.from === 'trace' && entry.variable !== null ? [entry.variable] : []));
  return new Set(names);
}

export function VariablesTable({ session }: { readonly session: Session }) {
  const entries = Object.entries(session.variables);
  const changed = recentlyChanged(session);
  return (
    <section className="vars" aria-labelledby="variables-titulo">
      <h3 id="variables-titulo" className="vars__title">
        Variables <span className="vars__count">{entries.length}</span>
      </h3>
      {entries.length === 0 ? (
        <p className="vars__empty">Todavía no hay valores guardados.</p>
      ) : (
        <table className="vars__table">
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Valor</th>
            </tr>
          </thead>
          <tbody>
            {entries.map(([name, value]) => (
              <tr key={name} className={changed.has(name) ? 'is-changed' : undefined}>
                <th scope="row">
                  {name}
                  {changed.has(name) && <span className="sr-only"> (cambió en este paso)</span>}
                </th>
                <td>
                  {literalOf(value)}
                  <span className="sr-only"> ({typeName(value)})</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
