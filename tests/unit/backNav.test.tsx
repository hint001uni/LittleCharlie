import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { hasOpenOverlay, popTopOverlay, useBackClose } from '@/app/backNav';

function OverlayHarness({ open, onClose }: { open: boolean; onClose: () => void }) {
  useBackClose(open, onClose);
  return null;
}

describe('mobile back navigation stack', () => {
  it('closes nested overlays in LIFO order when Back is pressed', () => {
    const closeSleep = vi.fn();
    const closeTog = vi.fn();

    const { rerender } = render(
      <>
        <OverlayHarness open={true} onClose={closeSleep} />
        <OverlayHarness open={true} onClose={closeTog} />
      </>
    );

    expect(hasOpenOverlay()).toBe(true);
    expect(popTopOverlay()).toBe(true);
    expect(closeTog).toHaveBeenCalledTimes(1);
    expect(closeSleep).not.toHaveBeenCalled();

    rerender(
      <>
        <OverlayHarness open={true} onClose={closeSleep} />
        <OverlayHarness open={false} onClose={closeTog} />
      </>
    );

    expect(popTopOverlay()).toBe(true);
    expect(closeSleep).toHaveBeenCalledTimes(1);
    expect(hasOpenOverlay()).toBe(false);
  });
});
