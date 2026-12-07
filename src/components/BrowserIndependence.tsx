import { useEffect } from "react";

/**
 * Suppresses browser-owned context menus and drag previews inside MIZAKI.
 * Normal click/tap navigation remains enabled. Editable fields retain native
 * text editing menus, and app components can still handle contextmenu events
 * to show their own MIZAKI interaction UI.
 */
export function BrowserIndependence() {
  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof Element)) return false;
      return Boolean(
        target.closest(
          'input, textarea, select, [contenteditable="true"], [data-native-context-menu="true"]',
        ),
      );
    };

    const preventBrowserContextMenu = (event: MouseEvent) => {
      if (isEditableTarget(event.target)) return;
      // Do not stop propagation: message components may open MIZAKI's own menu.
      event.preventDefault();
    };

    const preventNativeDrag = (event: DragEvent) => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest('a, img, picture, svg, [draggable="true"]')) {
        event.preventDefault();
      }
    };

    document.addEventListener("contextmenu", preventBrowserContextMenu, true);
    document.addEventListener("dragstart", preventNativeDrag, true);

    return () => {
      document.removeEventListener("contextmenu", preventBrowserContextMenu, true);
      document.removeEventListener("dragstart", preventNativeDrag, true);
    };
  }, []);

  return null;
}
