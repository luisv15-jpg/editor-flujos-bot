import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/fonts.css';
import './styles/base.css';
import './styles/overlays.css';
import './styles/layout.css';
import './styles/canvas.css';
import './styles/inspector.css';
import './styles/simulator.css';
import { SAMPLE_FLOW } from './core/sample-flow';
import { loadFlow, type KeyValueStore } from './core/storage';
import { initEditor } from './store/actions';
import { App } from './ui/App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { readStartLink } from './ui/hash-link';

/** localStorage puede no existir o lanzar al tocarlo (modo privado, cookies bloqueadas). */
function browserStore(): KeyValueStore | null {
  try {
    const storage = window.localStorage;
    return storage;
  } catch {
    return null;
  }
}

const store = browserStore();
const saved = store === null ? null : loadFlow(store);
const notice =
  saved?.status === 'invalid'
    ? `No se pudo abrir el flujo guardado (${saved.reason}). Se cargó el ejemplo${saved.backedUp ? '; el anterior quedó respaldado en este navegador' : ''}.`
    : null;
initEditor(saved?.status === 'loaded' ? saved.flow : SAMPLE_FLOW, notice, readStartLink(window.location.hash));

const root = document.getElementById('root');
if (root === null) throw new Error('Falta el elemento #root en index.html');

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary store={store}>
      <App store={store} />
    </ErrorBoundary>
  </StrictMode>,
);
