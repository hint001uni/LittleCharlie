import { useEffect, useRef } from 'react';

type CloseHandler = () => void;

const overlayStack: Array<{ id: number; close: CloseHandler }> = [];
let nextId = 1;
let programmaticPopCount = 0;

/**
 * Registers an open modal/drawer/sheet so the phone's hardware Back button
 * or edge-swipe gesture closes it instead of leaving the app.
 */
export function useBackClose(open: boolean, onClose: CloseHandler): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const id = nextId++;
    let closedByBack = false;

    const entry = {
      id,
      close: () => {
        closedByBack = true;
        onCloseRef.current();
      }
    };
    overlayStack.push(entry);

    try {
      window.history.pushState({ lc: 'overlay', id }, '');
    } catch {
      // Ignore in restricted history contexts
    }

    return () => {
      const idx = overlayStack.findIndex((e) => e.id === id);
      if (idx !== -1) {
        overlayStack.splice(idx, 1);
      }
      // If user closed via X / Save button (not via phone Back), unwind the pushed history entry
      if (!closedByBack && window.history.state?.lc === 'overlay' && window.history.state?.id === id) {
        programmaticPopCount++;
        window.history.back();
      }
    };
  }, [open]);
}

export function consumeProgrammaticPop(): boolean {
  if (programmaticPopCount > 0) {
    programmaticPopCount--;
    return true;
  }
  return false;
}

export function popTopOverlay(): boolean {
  const top = overlayStack.pop();
  if (!top) return false;
  top.close();
  return true;
}

export function hasOpenOverlay(): boolean {
  return overlayStack.length > 0;
}
