import type { KeyValueStore } from '../core/storage';
import { Canvas } from './canvas/Canvas';
import { useHashSync } from './hash-link';
import { useAutosave, useShortcuts } from './hooks';
import { SidePanel } from './SidePanel';
import { Topbar } from './Topbar';

export function App({ store }: { readonly store: KeyValueStore | null }) {
  useShortcuts();
  useAutosave(store);
  useHashSync();
  return (
    <div className="app">
      <a className="skip-link" href="#lienzo">
        Ir al lienzo
      </a>
      <Topbar />
      <main className="workspace">
        <Canvas />
        <SidePanel />
      </main>
    </div>
  );
}
