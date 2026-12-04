import { useEffect, useState } from 'react';

/** Engine → React: open the guide for the 「SNSを開いたらこのアプリに戻す」 automation. */
export const PULLBACK_GUIDE_EVENT = 'sdt:pullback-guide';
export const PULLBACK_URL = 'studydicetree://focus';

interface Props {
  onClose: () => void;
}

const STEPS: { title: string; body: string }[] = [
  { title: '「ショートカット」Appの「オートメーション」を開く', body: '画面下の「オートメーション」タブで「＋」（または「新規オートメーション」）をタップします。' },
  { title: '「App」を選ぶ', body: '一覧から「App」を選び、「Appを選択」で Instagram・TikTok・X・YouTube など、ついつい開いてしまうアプリを選びます。「開いている」にチェックを入れます。' },
  { title: '「すぐに実行」にする', body: '「すぐに実行」を選ぶと、確認なしで動きます（「実行の前に確認」でも使えます）。「次へ」をタップします。' },
  { title: '「URLを開く」アクションを追加', body: '「新規の空のショートカット」→「アクションを追加」で「URLを開く」を検索して追加し、URLに下のアドレスを貼り付けます。' },
  { title: '試す', body: '選んだアプリを開くと、このアプリに戻ってきます。集中タイム中なら残り時間が、それ以外なら「2分だけ」のスタートが表示されます。やめたいときは、オートメーションをオフにするだけです。' },
];

const FOCUS_STEPS =
  'ショートカットAppで新しいショートカットを作り、「集中モードを設定」アクションを追加して「オン」「集中モード（例：仕事、おやすみモード）」を選びます。「オフにするまで」は「1時間」などにしておくと、自動で戻ります。作ったショートカットの名前を、アプリの「集中」タブの設定に入力してください。';

export default function PullBackGuideModal({ onClose }: Props) {
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(PULLBACK_URL);
      setMsg('アドレスをコピーしました。');
    } catch {
      setMsg('コピーできませんでした。アドレスを手入力してください。');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pb-title"
        className="max-h-[88%] w-full max-w-[560px] overflow-auto border-t-[3px] border-solid border-app-ac bg-app-bg px-5 pt-7 pb-[calc(28px+env(safe-area-inset-bottom,0px))] text-app-tx"
      >
        <div className="text-[13px] text-app-mut">SNSからこのアプリに戻す</div>
        <h2 id="pb-title" className="mt-1 mb-2 text-lg font-bold">
          SNSを開いたら、勉強に戻ってくる設定
        </h2>
        <p className="my-2 text-sm leading-relaxed">
          他のアプリをブロックすることはできませんが、iPhoneの「ショートカット」のオートメーションを使うと、SNSを開いた瞬間にこのアプリへ戻すことができます。ルールを決めるのはあなた自身なので、いつでもオフにできます。
        </p>
        <ol className="m-0 list-none p-0">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3 border-0 border-t border-solid border-app-bd py-3">
              <span className="flex size-6 shrink-0 items-center justify-center bg-app-ac text-xs font-bold text-white">{i + 1}</span>
              <div>
                <div className="font-bold">{s.title}</div>
                <div className="text-sm leading-relaxed text-app-mut">{s.body}</div>
              </div>
            </li>
          ))}
        </ol>
        <div className="my-2 flex flex-wrap items-center gap-3">
          <code className="bg-app-bd px-2 py-1 text-sm">{PULLBACK_URL}</code>
          <button type="button" className="alt" onClick={copy}>
            アドレスをコピー
          </button>
        </div>
        <details className="mt-4 border-0 border-t border-solid border-app-bd pt-3">
          <summary className="font-bold">（任意）集中モードも自動でオンにする</summary>
          <p className="text-sm leading-relaxed text-app-mut">{FOCUS_STEPS}</p>
        </details>
        {msg && (
          <p className="mt-3 text-sm text-app-ac" role="status">
            {msg}
          </p>
        )}
        <div className="mt-4 flex justify-end">
          <button type="button" className="alt" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
