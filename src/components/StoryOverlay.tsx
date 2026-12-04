import { useEffect, useState } from 'react';

/** Engine → React: show the weekly summary as story slides. */
export const STORY_EVENT = 'sdt:story';

export interface StorySlide {
  kicker: string;
  big: string;
  sub: string;
}

export interface StoryDetail {
  slides: StorySlide[];
  /** last slide: make and share the record card */
  onShare?: () => void;
}

interface Props {
  detail: StoryDetail;
  onClose: () => void;
}

/** 「先週のまとめ」: tap the right side to go on, the left side to go back. */
export default function StoryOverlay({ detail, onClose }: Props) {
  const [i, setI] = useState(0);
  const n = detail.slides.length,
    s = detail.slides[i],
    last = i === n - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') setI((x) => Math.min(n - 1, x + 1));
      else if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [n, onClose]);

  if (!s) return null;
  const tap = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientX - r.left < r.width * 0.3) setI((x) => Math.max(0, x - 1));
    else if (!last) setI((x) => x + 1);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="先週のまとめ"
      className="fixed inset-0 z-50 flex flex-col bg-app-bg px-6 pt-[calc(16px+env(safe-area-inset-top,0px))] pb-[calc(24px+env(safe-area-inset-bottom,0px))] text-app-tx"
    >
      <div className="flex gap-1" aria-hidden="true">
        {detail.slides.map((x, k) => (
          <div key={x.kicker + k} className={`h-1 flex-1 rounded ${k <= i ? 'bg-app-ac' : 'bg-app-bd'}`} />
        ))}
      </div>
      <div className="mt-2 flex justify-end">
        <button type="button" className="x" onClick={onClose}>
          閉じる
        </button>
      </div>
      <div className="flex flex-1 cursor-pointer flex-col items-center justify-center text-center" onClick={tap}>
        <div className="text-base text-app-mut">{s.kicker}</div>
        <div className="my-4 text-5xl leading-tight font-black text-app-ac" aria-live="polite">
          {s.big}
        </div>
        <div className="max-w-[440px] text-lg leading-relaxed whitespace-pre-line">{s.sub}</div>
        {!last && <div className="mt-10 text-sm text-app-mut">タップで次へ（{i + 1}/{n}）</div>}
      </div>
      {last && (
        <div className="flex flex-wrap justify-center gap-3">
          {detail.onShare && (
            <button type="button" onClick={detail.onShare}>
              記録カードを作って共有
            </button>
          )}
          <button type="button" className="alt" onClick={onClose}>
            今週もがんばる
          </button>
        </div>
      )}
    </div>
  );
}
