import { Scan, ZoomIn, ZoomOut } from 'lucide-react';
import { fitToView, setViewport, zoomBy } from '../../store/actions';
import { getEditor, useEditor } from '../../store/editor-store';
import { zoomAt } from '../../core/geometry';

const ZOOM_STEP = 1.2;

export function CanvasControls() {
  const zoom = useEditor((state) => state.viewport.zoom);
  const resetZoom = (): void => {
    const { viewport, canvasSize } = getEditor();
    setViewport(zoomAt(viewport, 1, { x: canvasSize.width / 2, y: canvasSize.height / 2 }));
  };
  return (
    <div className="canvas-controls" role="group" aria-label="Zoom del lienzo">
      <button type="button" className="btn btn--icon" onClick={() => zoomBy(1 / ZOOM_STEP)} aria-label="Alejar" title="Alejar (Ctrl + rueda)">
        <ZoomOut size={18} aria-hidden="true" />
      </button>
      <button type="button" className="btn btn--zoom" onClick={resetZoom} title="Volver al 100 %">
        <span className="sr-only">Zoom actual: </span>
        {Math.round(zoom * 100)} %
      </button>
      <button type="button" className="btn btn--icon" onClick={() => zoomBy(ZOOM_STEP)} aria-label="Acercar" title="Acercar (Ctrl + rueda)">
        <ZoomIn size={18} aria-hidden="true" />
      </button>
      <button type="button" className="btn btn--icon" onClick={fitToView} aria-label="Ajustar a la vista" title="Ajustar a la vista">
        <Scan size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
