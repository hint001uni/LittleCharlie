import { useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { useBackClose } from '@/app/backNav';

interface PhotoLightboxProps {
  src: string;
  caption: string;
  subtitle?: string;
  onClose: () => void;
}

export function PhotoLightbox({ src, caption, subtitle, onClose }: PhotoLightboxProps) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  useBackClose(true, onClose);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ dist: number; scale: number } | null>(null);
  const dragStart = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const lastTapRef = useRef(0);

  function clampScale(s: number) {
    return Math.max(1, Math.min(4, Math.round(s * 100) / 100));
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.current.size === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        if (scale > 1) {
          setScale(1);
          setOffset({ x: 0, y: 0 });
        } else {
          setScale(2.5);
        }
      }
      lastTapRef.current = now;
      dragStart.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
    } else if (pointers.current.size === 2) {
      const pts = Array.from(pointers.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStart.current = { dist: Math.max(1, dist), scale };
      dragStart.current = null;
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.current.size === 2 && pinchStart.current) {
      const pts = Array.from(pointers.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const next = clampScale(pinchStart.current.scale * (dist / pinchStart.current.dist));
      setScale(next);
      if (next === 1) setOffset({ x: 0, y: 0 });
    } else if (pointers.current.size === 1 && dragStart.current && scale > 1) {
      setOffset({
        x: dragStart.current.ox + (e.clientX - dragStart.current.x),
        y: dragStart.current.oy + (e.clientY - dragStart.current.y)
      });
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchStart.current = null;
    if (pointers.current.size === 0) dragStart.current = null;
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-black/95 text-white"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)'
      }}
      role="dialog"
      aria-modal="true"
      aria-label={caption}
    >
      <header className="px-4 py-3 flex items-center justify-between gap-2 border-b border-white/15 shrink-0">
        <div className="min-w-0">
          <div className="text-[15px] font-semibold truncate">{caption}</div>
          {subtitle && <div className="text-[12px] text-white/70">{subtitle}</div>}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => {
              const next = clampScale(scale - 0.75);
              setScale(next);
              if (next === 1) setOffset({ x: 0, y: 0 });
            }}
            className="w-11 h-11 rounded-full flex items-center justify-center bg-white/10"
          >
            <ZoomOut className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setScale((s) => clampScale(s + 0.75))}
            className="w-11 h-11 rounded-full flex items-center justify-center bg-white/10"
          >
            <ZoomIn className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label="Close photo"
            onClick={onClose}
            className="w-11 h-11 rounded-full flex items-center justify-center bg-white/15"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
      </header>

      <div
        className="flex-1 overflow-hidden flex items-center justify-center"
        style={{ touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <img
          src={src}
          alt={caption}
          draggable={false}
          className="max-w-full max-h-full object-contain select-none"
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            transformOrigin: 'center center'
          }}
        />
      </div>

      <footer className="py-2.5 text-center text-[12px] text-white/65 shrink-0">
        Pinch or double-tap to zoom ({Math.round(scale * 100)}%)
      </footer>
    </div>
  );
}
