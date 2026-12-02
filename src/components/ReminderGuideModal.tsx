import { useEffect, useState } from 'react';
import { REMINDER_SHORTCUT, addToReminders } from '../native/reminders';

interface Props {
  /** Task text waiting to be registered (when opened from a 「リマインダー」 button). */
  pendingText?: string;
  /** Called once the user has seen the guide (so later taps register directly). */
  onRead: () => void;
  onClose: () => void;
}

const STEPS: { title: string; body: string }[] = [
  { title: '「ショートカット」Appを開く', body: 'iPhoneに最初から入っている「ショートカット」Appを開き、右上の「＋」で新しいショートカットを作ります。' },
  { title: `名前を「${REMINDER_SHORTCUT}」にする`, body: '画面上部の名前をタップして「名称変更」。大文字・小文字も含めて完全に同じ名前にしてください（下のボタンでコピーできます）。' },
  { title: '「リマインダーを追加」アクションを追加', body: '「アクションを追加」の検索欄に「リマインダー」と入力し、「リマインダーを追加」（iOSのバージョンによっては「新規リマインダーを追加」）をタップします。' },
  { title: 'タイトルに「ショートカットの入力」を設定', body: 'アクション内の「リマインダー」（タイトル）部分をタップし、変数の「ショートカットの入力」を選びます。上部に「受け取る入力」が表示されたら「テキスト」にします。' },
  { title: '（任意）リストや通知日時を設定', body: '「リスト」で登録先（例：勉強）を選べます。「通知」をオンにして日時を決めると、その時刻にiPhoneが通知します。' },
  { title: '完了して試す', body: '右上の「完了」で保存し、下の「テスト送信」を押します。初回は「ショートカット」から実行の許可を求められるので「許可」してください。登録後は左上の「◀ Study Dice Tree」でアプリに戻れます。' },
];

export default function ReminderGuideModal({ pendingText, onRead, onClose }: Props) {
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const send = async (text: string) => {
    onRead();
    const r = await addToReminders(text);
    setMsg(r === 'unsupported' ? 'この端末では開けません。iPhoneで操作してください（テキストはコピーしました）。' : 'ショートカットを起動しました。');
    if (r === 'opened' && pendingText) onClose();
  };

  const copyName = async () => {
    try {
      await navigator.clipboard.writeText(REMINDER_SHORTCUT);
      setMsg(`「${REMINDER_SHORTCUT}」をコピーしました。`);
    } catch {
      setMsg('コピーできませんでした。名前を手入力してください。');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rg-title"
        className="max-h-[88%] w-full max-w-[560px] overflow-auto border-t-[3px] border-solid border-app-ac bg-app-bg px-5 pt-7 pb-[calc(28px+env(safe-area-inset-bottom,0px))] text-app-tx"
      >
        <div className="text-[13px] text-app-mut">iOSリマインダー連携</div>
        <h2 id="rg-title" className="mt-1 mb-2 text-lg font-bold">
          ワンタップで「リマインダー」に登録する
        </h2>
        <p className="my-2 text-sm leading-relaxed">
          アプリの「リマインダー」ボタンは、iPhoneのショートカット「{REMINDER_SHORTCUT}」にタスクの文章を渡して実行します。最初に一度だけ、次の手順でショートカットを作ってください。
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

        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button type="button" className="alt" onClick={copyName}>
            ショートカット名をコピー
          </button>
          <button type="button" className="alt" onClick={() => send('Study Dice Tree からのテスト')}>
            テスト送信
          </button>
        </div>

        {pendingText && (
          <div className="mt-4 border-0 border-t border-solid border-app-bd pt-4">
            <div className="text-[13px] text-app-mut">登録するタスク</div>
            <div className="my-1 font-bold break-words">{pendingText}</div>
            <button type="button" onClick={() => send(pendingText)}>
              ショートカットを作成済み・登録する
            </button>
          </div>
        )}

        {msg && <p className="mt-3 text-sm text-app-ac" role="status">{msg}</p>}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            className="alt"
            onClick={() => {
              onRead();
              onClose();
            }}
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
