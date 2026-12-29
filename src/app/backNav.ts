import { useEffect, useRef } from 'react';

type CloseHandler = () => void;

const overlayStack: Array<{ id: number; close: CloseHandler }> = [];
const emptyListeners = new Set<() => void>();
let nextId = 1;
let programmaticPopCount = 0;

function notifyIfEmpty() {
  if (overlayStack.length === 0) {
    for (const fn of emptyListeners) fn();
  }
}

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
      if (window.history.state?.lc === 'root') {
        window.history.pushState({ lc: 'guard' }, '');
      }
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
      notifyIfEmpty();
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

export function subscribeOverlayStackEmpty(cb: () => void): () => void {
  emptyListeners.add(cb);
  return () => {
    emptyListeners.delete(cb);
  };
}
