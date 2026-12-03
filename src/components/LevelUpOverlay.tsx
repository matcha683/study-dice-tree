import { useEffect, useMemo, useRef } from 'react';

/** Event the page engine dispatches when the home XP bar crosses a level. */
export const LEVEL_UP_EVENT = 'sdt:levelup';
export interface LevelUpDetail {
  /** level as shown to the user (Lv.N) */
  level: number;
  /** stage name, e.g. 若木 */
  name: string;
  /** tree SVG markup produced by the engine (no user input inside) */
  svg: string;
  /** call when the overlay closes so the bar animation continues */
  done: () => void;
}

interface Props {
  detail: LevelUpDetail;
  onClose: () => void;
}

const AUTO_CLOSE_MS = 4200;
const LEAVES = 18;

export default function LevelUpOverlay({ detail, onClose }: Props) {
  const closed = useRef(false);
  const close = () => {
    if (closed.current) return;
    closed.current = true;
    onClose();
    detail.done();
  };

  useEffect(() => {
    const t = setTimeout(close, AUTO_CLOSE_MS);
    const onKey = (e: KeyboardEvent) => (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') && close();
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per level-up
  }, []);

  // Falling leaves: random but stable for this overlay.
  const leaves = useMemo(
    () =>
      Array.from({ length: LEAVES }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 1.2,
        dur: 2.2 + Math.random() * 1.6,
        size: 8 + Math.random() * 8,
        color: ['#4aa872', '#2f8d57', '#e58aae', '#c58a1f'][i % 4],
      })),
    [],
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`レベルアップ Lv.${detail.level}`}
      className="fixed inset-0 z-[60] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-black/55 animate-[lv-fade_.25s_ease-out_both]"
      onClick={close}
    >
      {leaves.map((l, i) => (
        <span
          key={i}
          aria-hidden
          className="pointer-events-none absolute -top-6 rounded-full animate-[lv-leaf_linear_both]"
          style={{
            left: `${l.left}%`,
            width: l.size,
            height: l.size * 0.6,
            background: l.color,
            animationDuration: `${l.dur}s`,
            animationDelay: `${l.delay}s`,
          }}
        />
      ))}

      <div className="relative flex size-64 items-center justify-center">
        {/* light rays behind the tree */}
        <div
          aria-hidden
          className="absolute inset-0 rounded-full opacity-70 animate-[lv-spin_9s_linear_infinite]"
          style={{
            background:
              'repeating-conic-gradient(from 0deg, rgba(255,230,140,.55) 0deg 10deg, transparent 10deg 30deg)',
            maskImage: 'radial-gradient(circle, #000 35%, transparent 70%)',
            WebkitMaskImage: 'radial-gradient(circle, #000 35%, transparent 70%)',
          }}
        />
        <div
          className="relative w-44 origin-bottom animate-[lv-grow_.9s_cubic-bezier(.2,1.7,.45,1)_both] [&_svg]:size-44"
          dangerouslySetInnerHTML={{ __html: detail.svg }}
        />
      </div>

      <div className="mt-2 text-center text-white animate-[lv-pop_.6s_.35s_cubic-bezier(.2,1.8,.4,1)_both]">
        <div className="text-sm font-bold tracking-[.3em] text-[#ffe48a]">LEVEL UP</div>
        <div className="text-4xl font-black leading-tight">Lv.{detail.level}</div>
        <div className="text-lg font-bold">木が「{detail.name}」に育ちました</div>
      </div>
      <div className="mt-6 text-xs text-white/70">タップして続ける</div>
    </div>
  );
}
