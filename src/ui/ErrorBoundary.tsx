import { Component, type ReactNode } from 'react';
import { serializeFlow } from '../engine';
import { SAMPLE_FLOW } from '../core/sample-flow';
import { saveFlow, type KeyValueStore } from '../core/storage';
import { currentFlow } from '../store/editor-store';

interface ErrorBoundaryProps {
  readonly store: KeyValueStore | null;
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly message: string | null;
}

/**
 * Si algo revienta al dibujar, el flujo autoguardado volvería a romper la página en
 * cada recarga. Aquí se ofrece descargarlo y volver al ejemplo.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { message: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  private download = (): void => {
    const blob = new Blob([serializeFlow(currentFlow())], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'flujo-recuperado.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  private reset = (): void => {
    if (this.props.store !== null) saveFlow(this.props.store, SAMPLE_FLOW);
    window.location.reload();
  };

  override render(): ReactNode {
    if (this.state.message === null) return this.props.children;
    return (
      <main className="crash">
        <h1 className="crash__title">El editor se detuvo</h1>
        <p>Algo falló al dibujar el flujo ({this.state.message}). Descárgalo antes de seguir para no perder cambios.</p>
        <div className="crash__actions">
          <button type="button" className="btn btn--primary" onClick={this.download}>
            Descargar el flujo
          </button>
          <button type="button" className="btn btn--secondary" onClick={this.reset}>
            Volver al ejemplo
          </button>
        </div>
      </main>
    );
  }
}
