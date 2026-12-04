import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export interface MenuItem {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly icon?: ReactNode;
  readonly onSelect: () => void;
}

interface MenuProps {
  readonly label: string;
  readonly icon: ReactNode;
  readonly items: readonly MenuItem[];
  readonly variant?: 'primary' | 'secondary' | 'ghost';
  readonly align?: 'start' | 'end';
  /** Oculta el texto del botón en pantallas chicas (queda como aria-label). */
  readonly compactLabel?: boolean;
  readonly triggerId?: string;
}

/** Menú desplegable con el patrón de teclado de WAI-ARIA: flechas, Inicio, Fin y Escape. */
export function Menu({ label, icon, items, variant = 'secondary', align = 'start', compactLabel = false, triggerId }: MenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    itemRefs.current[0]?.focus();
    const closeOnOutside = (event: PointerEvent): void => {
      if (!(event.target instanceof Node) || !wrapperRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutside);
    return () => document.removeEventListener('pointerdown', closeOnOutside);
  }, [open]);

  const close = (): void => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const moveFocus = (event: KeyboardEvent<HTMLDivElement>): void => {
    const buttons = itemRefs.current.filter((item): item is HTMLButtonElement => item !== null);
    const index = buttons.findIndex((button) => button === document.activeElement);
    const target = nextIndex(event.key, index, buttons.length);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') {
      setOpen(false);
    } else if (target !== null) {
      event.preventDefault();
      buttons[target]?.focus();
    }
  };

  return (
    <div className="menu" ref={wrapperRef}>
      <button
        ref={buttonRef}
        id={triggerId}
        type="button"
        className={`btn btn--${variant}${compactLabel ? ' btn--compact' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={compactLabel ? label : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        {icon}
        <span className="btn__text">{label}</span>
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label={label} className={`menu__list menu__list--${align}`} onKeyDown={moveFocus}>
          {items.map((item, index) => (
            <button
              key={item.id}
              ref={(element) => {
                itemRefs.current[index] = element;
              }}
              type="button"
              role="menuitem"
              className="menu__item"
              onClick={() => {
                close();
                item.onSelect();
              }}
            >
              {item.icon}
              <span className="menu__text">
                <span className="menu__label">{item.label}</span>
                {item.hint !== undefined && <span className="menu__hint">{item.hint}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function nextIndex(key: string, index: number, count: number): number | null {
  if (count === 0) return null;
  if (key === 'ArrowDown') return (index + 1) % count;
  if (key === 'ArrowUp') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}
