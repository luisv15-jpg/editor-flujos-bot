import { ChevronDown, ChevronUp } from 'lucide-react';
import { useRef, type KeyboardEvent } from 'react';
import { setPanel, togglePanelCollapsed } from '../store/actions';
import { useEditor, useProblems, type PanelTab } from '../store/editor-store';
import { Inspector } from './inspector/Inspector';
import { ProblemsList } from './ProblemsList';
import { Simulator } from './simulator/Simulator';

const TABS: ReadonlyArray<{ readonly id: PanelTab; readonly label: string }> = [
  { id: 'inspector', label: 'Inspector' },
  { id: 'simulator', label: 'Simulador' },
  { id: 'problems', label: 'Problemas' },
];

function nextTabIndex(key: string, index: number): number | null {
  if (key === 'ArrowRight') return (index + 1) % TABS.length;
  if (key === 'ArrowLeft') return (index - 1 + TABS.length) % TABS.length;
  if (key === 'Home') return 0;
  if (key === 'End') return TABS.length - 1;
  return null;
}

export function SidePanel() {
  const panel = useEditor((state) => state.panel);
  const collapsed = useEditor((state) => state.panelCollapsed);
  const problems = useProblems();
  const errors = problems.filter((problem) => problem.severity === 'error').length;
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Patrón de pestañas de WAI-ARIA: flechas para moverse, la pestaña con foco se activa.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const index = TABS.findIndex((tab) => tab.id === panel);
    const next = nextTabIndex(event.key, index);
    if (next === null) return;
    event.preventDefault();
    const tab = TABS[next];
    if (tab === undefined) return;
    setPanel(tab.id);
    tabRefs.current[next]?.focus();
  };

  return (
    <aside className={`panel${collapsed ? ' is-collapsed' : ''}`} aria-label="Panel de edición y prueba">
      <div className="panel__tabs">
        <div className="panel__tablist" role="tablist" aria-label="Paneles" onKeyDown={onKeyDown}>
          {TABS.map((tab, index) => {
            const selected = tab.id === panel;
            return (
              <button
                key={tab.id}
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={`pestana-${tab.id}`}
                aria-selected={selected}
                aria-controls={selected ? 'panel-activo' : undefined}
                tabIndex={selected ? 0 : -1}
                className="tab"
                onClick={() => setPanel(tab.id)}
              >
                {tab.label}
                {tab.id === 'problems' && problems.length > 0 && (
                  <span className={`tab__badge${errors > 0 ? ' tab__badge--error' : ''}`}>
                    <span className="sr-only">: </span>
                    {problems.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="btn btn--icon panel__toggle"
          aria-expanded={!collapsed}
          aria-controls="panel-activo"
          aria-label={collapsed ? 'Mostrar panel' : 'Ocultar panel'}
          title={collapsed ? 'Mostrar panel' : 'Ocultar panel'}
          onClick={togglePanelCollapsed}
        >
          {collapsed ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
        </button>
      </div>
      <div id="panel-activo" role="tabpanel" tabIndex={0} aria-labelledby={`pestana-${panel}`} className={`panel__body panel__body--${panel}`}>
        {panel === 'inspector' && <Inspector />}
        {panel === 'simulator' && <Simulator />}
        {panel === 'problems' && <ProblemsList />}
      </div>
    </aside>
  );
}
