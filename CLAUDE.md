# Study Dice Tree – 開発ルール

iOS向け学習アプリ。元は単一HTML（`study-dice-tree.html`、**バックアップとして保持・編集しない**）で、
Vite + React + TypeScript + Tailwind CSS + Capacitor へ移植したもの。

- アプリID: `com.personal.studydicetree` / アプリ名: `Study Dice Tree`
- 保存データ: `localStorage` のキー `sdt`（状態）と `sdf`（当日発火済みリマインダー）。**キー名とデータ形式は元HTMLと互換を保つこと**（既存ユーザーのデータが消えるため）。

## プロジェクト構成

```
index.html                     Viteのエントリ（#root）。フォントは @fontsource で同梱（main.tsx で読み込み）
src/main.tsx                   Reactの起動（StrictModeは使わない：エンジンを二重マウントしないため）
src/App.tsx                    エンジンのマウント先 + Reactモーダル
src/legacy/engine.ts           元HTMLの<script>を型付きTSに移植した本体（全タブの描画・ロジック）
src/legacy/types.ts            保存データ(AppState)などの型
src/legacy/data.ts             問題データ・定数（元HTMLからそのまま。編集しない）
src/legacy/extraQuestions.ts   アプリ版で追加した問題（簿記3級・2級／基本情報／AI／統計学）。問題の追加はここへ
src/features/stateGuard.ts     保存データを取り込む前の検査（`cleanState`）：__proto__ 等の除去、型の違う項目の破棄、onclick に入る id の検査。
                               読み込み・復元・予備コピー・同期はすべてエンジンの `adopt()` を通す（検査→fix() が失敗したら元の状態のまま）
src/features/day.ts            1日の区切り（4:00〜27:59）。日付キーは必ずここの関数で作る
src/legacy/claude.d.ts         claude.ai上でのみ存在する `claude` ランタイムの型（アプリでは undefined）
src/native/timerNotifications.ts  タイマー終了のローカル通知（iOS）/ Web通知+音のフォールバック
src/native/studyReminderNotifications.ts  学習リマインダーを毎週の通知として登録
src/native/haptics.ts          振動（iOSは navigator.vibrate 非対応のため Capacitor Haptics で再現）
src/native/backup.ts           データのバックアップ（iOS: 共有シート / Web: ダウンロード）と復元時の検証
src/native/durable.ts          データの二重化（Preferences への複製と復旧）と「ファイル」Appへの毎日の自動保存（7日分）
src/features/review.ts         全問題の復習スケジュール（1→3→7→14→30→60→120→240日、卒業なし）。純粋関数
src/features/importQuestions.ts  問題の一括取り込み（CSV／TSV／Ankiのプレーンテキスト書き出し）。純粋関数
src/features/physics.ts        バネ・重力の物理演出（面積保存のつぶれ、`.squish` ボタン、結果の落下）
src/features/xpFx.ts           経験値バーに吸い込まれる光の粒（パーティクル）
src/features/focus.ts          集中セッションの純粋ロジック（離脱の数え方・無傷ボーナス・週のまとめ）
src/features/ambient.ts        環境音（WebAudioで合成。アプリ表示中のみ）
src/features/shareCard.ts      勉強記録カード（1080x1920のcanvas画像）
src/features/treeArt.ts        成長の木（SVG、純粋関数）。切り絵風の平塗り：樹冠は葉のかたまり（CLUMPS）を重ね、各かたまりを左上から照らす（影・中間・明部）。輪郭線なし。
                               奥行きは半透明の遠い丘と太陽のやわらかい光で出す。集めた葉（S.lf）は樹冠の黄色い葉で表示し、12枚ごとに樹冠の下に吊るす金色の実1つにまとめて葉は数え直す（`leafShow()`。実は最大 GOLD_MAX=5、それ以降は葉12枚のまま。小さい木は少なく）。黄色で木が埋まらないため。
                               Lv.1〜8で形が変わり、以降は10レベルごとに小物（MARKS）が1つずつ増えて残る。置き場所は固定
                               （左の空き：ちょう・ブランコ／右の空き：遠くの若木・ランタン／手前の地面：花・うさぎ・小鳥のつがい）。重ねない。
                               小物も木と同じ描き方：左上から光、影は青紫寄り（shadeOf）・明部は暖色寄り（lightOf）を一番大きい形だけに、輪郭線なし、
                               地面の物には小さな接地影、目は点（夜は閉じた線）。生き物は頭を大きく・ほっぺ1つ。1つの小物は10図形程度まで。
                               小物の色は桃・金・青・橙だけ。Lv.50で明部が温かく、Lv.100で一番上のかたまりが金色。
                               手前の地面（`groundDetail()`）は紙を重ねた作り：左ほど明るい上の縁・手前の一段濃い帯・下端の青紫寄りの陰。
                               小物はまとめて置く（草むら Lv.4〜／石 Lv.5〜／木へ続く小道 Lv.6〜（雪の日はなし）／飛び石とつぶ Lv.20／小さな池 Lv.40／
                               縁が温かく Lv.50／季節の地面 Lv.60：秋の落ち葉・春の花びら（夜はなし））。色は地面と同じ系統の明暗だけ。
                               置き場所は小物（花 x22–51・うさぎ x114–134・小鳥 x140–180）と重ならない所に固定。
                               背景は「切り絵の谷」：空3段＋地平線の光＋（Lv.20〜）遠い山並み＋もや＋中景の丘＋地面。遠いものほど空の色に寄せる。
                               太陽・月は左上（樹冠の光の向きとそろえる）。背景の解放は SKY_UNLOCKS（Lv.10 星と流れ星／20 山並み／30 天の川／
                               40 月のかさ・光の筋／50 温かい光／60 季節の空）。空と遠景だけで、地面は小物に任せる。
                               動き（index.css の mk-*・.ss）はホームの #hxTree の中だけ。動かす <g> には transform 属性を付けない
                               （CSS の transform が上書きするため。位置は外側の <g> で決め、原点は style の transform-origin に px で書く）。
                               流れ星は opacity 0 で描き、アニメ中だけ見える（記録カードの静止画には出ない）。
                               空は実際の時刻（朝焼け4–6時／昼／夕焼け17–19時／夜）、季節は月。色はhexで書く（記録カード画像でも同じに出すため var() は使わない）
src/features/yearTree.ts       年度の木（4月始まり、純粋関数）。S.dm から描くので過去の年度も再現できる。枝12本＝月、勉強した日ごとに葉1枚、
                               離脱なしの集中の日に花、週の目標達成の週に実。勉強しなかった日は何も描かない（枯れない）
tree-preview.html + src/dev/treePreview.ts  開発用の木のプレビュー（npm run dev → /tree-preview.html。アプリのビルドには入らない）
src/native/appEvents.ts        studydicetree:// のURL・通知タップの受け取り、離脱時の通知（ID 1021）
src/components/StoryOverlay.tsx   週のまとめ（ストーリー形式。STORY_EVENT）
src/components/PullBackGuideModal.tsx  「SNSを開いたらこのアプリに戻す」オートメーションの手順
src/components/LevelUpOverlay.tsx  レベルアップ演出（React。エンジンから LEVEL_UP_EVENT で呼ぶ）
src/native/reminders.ts        iOSリマインダー連携（ショートカット StudyDiceAddReminder のURL起動）
src/components/ReminderGuideModal.tsx  ショートカット作成手順のガイド（React + Tailwind）
src/styles/legacy.css          元HTMLのCSSをそのままコピー（見た目の基準）
src/styles/index.css           Tailwind（preflightなし）+ legacy.css を base レイヤーで読み込み
tests/smoke.test.ts            jsdomで全タブ描画・主要操作を確認するスモークテスト
tests/native.test.ts           Capacitorをモックした通知まわりのテスト
tests/features.test.ts         復習・物理・振動・バックアップ形式の単体テスト
capacitor.config.ts            Capacitor設定
ios/                           Xcodeプロジェクト（Swift Package Manager）。`npx cap add ios` で生成済み
public/alarm.wav               タイマー終了の通知音（scripts/make-alarm-sound.py で生成）
resources/icon-source.jpg      アプリアイコンの元画像。iOSアイコンは
                               ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png
                               （1024x1024・RGB・透過なしのPNG）に変換して配置する
.github/workflows/ios-build.yml  手動実行で未署名 .ipa をビルド
```

### エンジンの仕組み（重要）
- 各タブは HTML 文字列で描画され、ボタンは `onclick="go('home')"` のようなインライン属性で動く。
  そのため `engine.ts` の `exposeOn()` が関数と状態（`S` `D` `Z` `W` `tab`）を `window` に公開している。
  **インラインから呼ぶ関数を追加したら必ず `exposeOn()` の一覧に追加する。** 追加漏れはスモークテストで
  `ReferenceError` として検出される（テスト対象の操作がある場合）。
- 文字列に埋め込むユーザー入力は必ず `esc()` を通す（XSS対策）。
- アプリ版で追加した箇所には `// [app]` コメントを付けている。
- 新しいUIはReactコンポーネント（`src/components/`）+ Tailwindで作り、エンジンとは
  `window` の CustomEvent（例: `REMINDER_GUIDE_EVENT`）で連携する。
- 段階的にタブをReactへ置き換える場合は、1タブずつ・保存データ互換を保ったまま行う。

### ネイティブ機能
- **タイマー通知**: 集中（ポモドーロ/時間指定）の開始とサイコロ（時間モード）の開始で
  `scheduleTimer()` により終了時刻のローカル通知を予約。音は `public/alarm.wav`（約28秒。iOSの上限は30秒。
  `python scripts/make-alarm-sound.py` で再生成）で、30秒おきに3回（ID: pomo 1001–1003 / dice 1011–1013）。
  一時停止・スキップ・リセット・終了・中止で `cancelTimer()`、アプリに戻ったら `silenceDueTimers()` で残りを止める。
  処理はキューで直列化しているので、連打しても古い通知が残らない。
  Web（Windowsでの確認）では setTimeout + Web Notification + アプリ内アラーム音で代替。
  プラグインは通知音ファイルを web アセットの `public/` 直下から探すので、音声ファイルは `public/` 直下に置く。
- **学習リマインダー（ホーム）**: `src/native/studyReminderNotifications.ts` の `syncStudyReminders()` が、
  有効なリマインダーの曜日ごとに毎週繰り返す通知（ID 2000–2999、最大52件。iOSは1アプリ64件まで）を登録する。
  リマインダーを変更する関数（remF / remDay / remDel / remAdd）は必ず `syncRem()` を呼ぶ。Web では何もしない
  （元のアプリ内チェック `chkRem()` のみ）。
- **振動**: エンジンの `vib()` は `src/native/haptics.ts` の `vibrate()` を呼ぶ。新しく振動させるときもこれを使う。
- **復習の通知**: 次に復習がある日と、その3日後の念押しの2件だけ（ID 3000・3001、`reviewNoticePlan()` → `syncReviewNotification()`）。
  アプリを開かない日が続いても通知が止まらず、増えすぎない。回答後とバックグラウンド移行時に再計算。
- **通知IDの予算（iOSは64件まで）**: タイマー 1001–1003・1011–1013、離脱 1021、リマインダー 2000–（最大52）、復習 3000–3001（合計61）。
  新しく通知を増やすときは、この合計が64を超えないようにする。
- **URLスキーム**: `studydicetree://focus|start|quiz`（Info.plist の CFBundleURLTypes、`@capacitor/app` の appUrlOpen）。

### アプリ版で追加した画面の動き
- **1日の区切りは朝4時**: `day()` は `appDay()`（4時間前の日付）。深夜0〜4時の学習は前日扱い。
  日付の計算（n日前・週の初め）は `appNow()` を起点にして `ymd()` で文字列にする。`new Date()` から直接
  日付キーを作らないこと。時刻指定の通知（復習）は `appDayTime()` で、4時前の時刻を翌暦日に置く。
- **Claude専用機能**: 問題生成・計画の相談/作成・ノート採点は `hasAI()`（claude.ai 上のときだけ true）が偽なら表示しない。
  「ノート」タブは記録がなければナビからも隠す。
- **今日の教材の質問**: 1日1回（`S.tdq`）、起動時/復帰時に表示。「決まっていない」で教材タブのルーレットを自動で回す。
- **経験値バー**: `S.hx`＝ホームのバーに表示済みの経験値。ホーム表示時に `S.hx < S.xp` なら、光の粒がバーの先端へ
  吸い込まれ、増えた分（`#hxHi`）が黄色で滑らかに伸びてから本来の色に馴染む。レベルをまたぐたびに `LevelUpOverlay` を表示。学習の記録（ふり返り・「続ける？」）が開いている間は演出を止め（`xpHold`）、閉じてホームに戻ったときに流す。ポモドーロは記録のあと休憩タイマーへ戻るが、設定 `S.pmHome` がオンならホームで経験値を見せる（休憩は自動で始まる）。学習（サイコロ終了・集中の記録）後は自動でホームへ戻る。
- **物理演出**: `class="squish"` を付けたボタンは押すと面積を保ったままつぶれ、離すとバネで揺れて戻る。
  サイコロ本体と結果（`#dtot`）は**つぶさない**（ユーザー要望）。結果は重力で落ちてきて跳ね返り、葉が舞う。`prefers-reduced-motion` では無効。
- **バックアップ**: 「記録」タブ。復元では `parseBackup()` で検証し、確認してから上書きする。
- **集中セッション（`S.fr`）**: 集中の開始（ポモドーロの集中フェーズ／サイコロ／2分だけ）で作り、記録時に `endFocus()` で
  ログ（`in` `lv` `h`）へ移して消す。記録されない終了（リセット・中止）は `dropFocus()`。開始前に10秒の準備（`openRitual`。
  `S.rtOff` で省略）、終了後に30秒ふり返り（`showReflection`。`S.rfOff` で省略）。集中中は `body.focusing` でナビを隠す。
- **離脱検知は罰にしない**: 画面ロックとアプリ切替は区別できないため、10秒以内は数えず、「調べ物だった」で取り消せる。
  離れなかったら葉（`S.lf`）とボーナス経験値を与えるだけ。木を枯らす・経験値を減らすなどの罰は入れない。
- **自信度**: 回答前の「確実／たぶん／勘」（任意）。確実で不正解→当日もう一度、勘で正解→翌日（`applyReview` の第4引数）。
- **週のまとめ**: 新しい週の最初の起動時に先週分を表示（`S.wk`）。他人との比較・ランキングは入れない。共有は本人の操作でのみ。
- **データの安全**: `store()` は Preferences にも複製する（`mirrorState`）。起動時に localStorage が空・破損なら
  `recoverState()` で複製から戻す。複製への書き込みは復旧チェックが終わるまで保留する（空の状態で上書きしないため）。
  毎日1回 Documents/StudyDiceTree に自動保存（Info.plist の UIFileSharingEnabled で「ファイル」Appから見える）。
  どちらもアプリ削除では消えるので、14日バックアップしていなければホームで知らせる（`S.bk`）。
- **ポップアップは起動1回につき1つ**: `launchPop()` が 初回設定 → おかえりなさい（3日以上あいたとき、`backCheck`）→
  試験後のふり返り（`examCheck`）→ 先週のまとめ の順に1つだけ出す。「今日の教材」はポップアップではなく「次にやること」カードで聞く。
  入力中のポップアップ（ふり返りなど）は他のもので置き換えない（リマインダーはトーストにする）。
- **ホーム**: 最上部に「次にやること」を1つだけ（`nextStep()`：集中中 → 復習 → 前回の続き（`S.nx`）→ 今日の教材の質問 →
  今日の教材 → 2分だけ → 1問だけ）。統計は「今週 n / 目標日」が主役（達成で木に実）。連続日数は「目標と設定」の中。
  起動時は必ずホーム。
  勉強したあとはカードの強さを下げる（`NextStep.lv`：main／soft／done）。大きいボタンは勉強前・復習・集中中だけ。
  30分・今日のミッション全部・今日で週の目標達成のどれかで「今日はここまでで十分です」。「今日はここまで」「今日は休む」で
  その日はカードを1行にたたむ（`S.hd`。0分なら「今日はお休み」）。復習と集中中はたたまない。勧めの強さは設定 `S.nudge`
  （''／soft／off）。2分だけ・1問だけの終わりは「ここでおわる」を続けると同じかそれ以上の強さにする。
  ほかのカードは `hSec()` で折りたたむ。新規ユーザーは3ステップの初回設定（`S.ob`。既存ユーザーは自動で完了扱い）。
- **思い出す練習**: 4択は選択肢を隠し、答えを思い浮かべてから表示（`S.rcOff` で無効）。カード問題（`k: 'card'`、`back`）は
  「答えを見る」→ 覚えていた／あやふや（=勘、翌日）／忘れていた。間違えたら1行の自己説明（`S.q[id].x`）を任意で書ける。
- **復習の数**: ホームの数と出題は同じ問題集合（`qPool()`：選んだ分野）。1日の上限 `S.rvMax`（既定20）、
  復帰した日は5問（`S.rvd.lim`）。上限を超えた分は翌日以降に回る（予定日はそのまま）。通知の件数も上限に合わせる。
  上限まで終えたら「今日の復習はおわりです」と区切りを見せる。「おかえりなさい」は最後に開いた日（`S.lo`）から3日以上。
- **ホームの「集中タイムで始める」はそのまま10秒の準備を開く**（`goStartPomo()`。動いている・一時停止中・休憩待ちなら表示するだけ）。
  集中を始めたあとの「スキップ」は記録されるので「終了して記録」と表示（休憩中・開始前は「スキップ」）。復習の通知は問題タブを開く（1問だけではない）。
- **休憩の自動開始はポモドーロのときだけ**（`showReflection(…, true)` の `refPomo`）。「次はここから」は集中を始めたら使い切る。
- **問題画面は問題だけ**: 設定・取り込み・マイ問題は `<details id="qset">`。自信度（`S.cfOn`）と1行説明（`S.sxOn`）は任意でオン。
- **集中のあと**: ポモドーロの集中が終わったら、ふり返りのあとタイマーに戻って休憩を自動で始める（`afterReflection`）。
  2分だけの開始（5分未満）はふり返りの代わりに「続ける？」だけ。ふり返りで「次はここから」を書ける（`S.nx`。準備の入力にも入る）。
- **復習は全問題**: 初回正解は3日後（確実なら7日後）。最長240日で止まり、卒業しない。古い記録は `scheduleLegacy()` で日付を分散して付与。
- **取り込み**: 問題タブ「問題をまとめて取り込む」。取り込んだ問題は `S.custom`（id は `i` + ハッシュで重複しない）。
  Anki の .apkg は読まない（Ankiで「ノートをプレーンテキストで」書き出した .txt を使う）。1回3000問まで。
- **年度の木**: 「記録」タブの最上部（年度の切り替え・月ごとの日の一覧・画像にする）。ホームの木の下に1行のリンク。
  新しい年度の最初の起動で前年度の木を1回だけ見せる（`yearCheck`、`S.yr`。launchPop の おかえりなさい の次）。
  花・実は一度ついたら `S.yfl` `S.yfr` に残す（ログの上限や週の目標の変更で消さない）。葉は月ごとに勉強した順に詰める（休んだ日を隙間にしない）。
  成長の木（レベル）はリセットしない。年度の判定は必ず `fiscalYear(day())`（朝4時区切りの日付キー）で行う。
- **木の背景**: 設定 `S.sky`（''=時刻に合わせた空／'off'=なし）。記録カードはカードの種類で空を固定（白=昼、ダーク=夜、手帳=夕焼け）。
- **タブ**: 「計画」は claude.ai 上か計画があるときだけ表示（アプリではカレンダー連携を「目標」タブに出す）。
- **ToDo**: 「今日やること」は今日の分だけ（「目標」は週の日数と最終目標だけに使う。時間の目標は「勉強時間のめやす」）。前の日の未完了は「持ち越し」（`todoMove` で今日へ）。今日のToDoは「次にやること」に出て、
  始めると準備の「やること」に入る（`S.nx` は使わない。始めたToDoは `S.tdo` で当日はカードに出さない）。
- **タイマーはどのタブでも進む**: `dueCheck()`（1秒ごと）が、集中タブ以外でもポモドーロの終了を処理し、サイコロの時間到達を知らせる。
  ポップアップが開いている間は待つ。
- **タブ（下のバー）は5つで固定**: ホーム・問題・集中・記録・目標（`NAV`）。同じ場所のページは見出しの下の切り替え（`pageSeg()`・`.pgseg`・`pgGo()`）で移る：
  集中＝ポモドーロ｜時間指定（どちらも pomo。`S.pm.mode` を切り替え、二段の切り替えにしない）｜サイコロ（dice）、記録＝記録｜ノート、目標＝目標｜教材｜計画（計画・ノートは claude.ai 上か中身があるときだけ。バーのタブは増減しない）。
  内部のページID（`TabId`）と `go()` はそのまま。バーのタブは `goNav()`：集中は動いているセッションを優先、ほかは前回切り替えで選んだページ（`lastPage`。自動で開いたページは覚えない）。
  既存ユーザーには移動を1回だけトーストで知らせる（`S.nv`）。再描画後も押したタブ・切り替えにフォーカスを戻す（`data-nav` / `data-pg`）。
  アイコンは切り絵風（24px、輪郭線なし、evenodd で穴、選択中だけ左上の明部 `.hl`）。選択中は薄い緑の丸（`aria-current="page"`）。
  今日の復習があると「問題」に数字なしの小さな点（赤は使わない）。
- **言葉**: 問題の状態は「克服／未克服」（前に間違えた問題）。経験値の増加は「経験値 +N」。
- **初回設定**: 選んだ分野は教材にも登録する（記録が「未設定」にならない）。きっかけを選ぶと通知時刻の初期値も変わる（TRIG_TIME）。
- **ふり返り**: 思い出しの1欄と「次はここから」（`nxField()`）はいつも表示。集中できた度合いだけ「もっと書く」の中。
  「続ける？」（2分だけ）にも「次はここから」を出し、「ここでおわる」で保存する。「次はここから」は集中を始めると使われるが、
  記録されずに終わったら（10秒以内のリセット・中止 = `dropFocus`）戻す（`nxUsed`）。復習がある日はホームの復習カードに「そのあと：…」で出す。
- **取り込み**: 正解の列は 1〜4 か A〜D。範囲外の4択の行はカードにせず飛ばす。消すのは既知の HTML タグだけ（`x < 5` は残す）。
- **リマインダー**: 当日の発火記録は暦日（`ymd`）で持つ。iPhone ではアプリ内の音を鳴らさない（通知が鳴るため）。
- **ダークモードの文字色など新しいCSSで legacy.css を上書きするときは、レイヤー（`@layer base`）に注意**（レイヤー外のルールは詳細度に関係なく勝つ）。
- **連続記録が途切れても木は下げない**（`drop()` はメッセージだけ）。
- **数字は事実だけ**: 「合格予測率」は廃止し、直近20問の正答率（`S.ra`）と解いた問題数を出す。
- **控えめに**: 準備のチェックリストは初回だけ（`S.rtSeen`）。離脱時の通知は設定でオンにした人だけ（`S.awOn`）。
- **新しい保存項目（集中機能）**: `fr` `box` `lf` `wk` `wd` `rtOff` `rfOff` `fsc` `amb` `ob` `awOn` `rtSeen` `ra` `bk` `snap` `rcOff` `cfOn` `sxOn` `rvd` `rvMax` `nx` `wb` `lo` `exd` `exh` `hd` `nudge` `pmHome` `sky` `tdo` `yr` `yfl` `yfr` `nv`、問題記録の `x`、ログの `in` `fc` `lv` `rc` `h`。すべて省略可能。
- **新しい保存項目**: `hx` `tdq` `rvOn` `rvTm`、問題記録の `n` `due`。どれも省略可能で、古いデータもそのまま読める。

### ネイティブ機能（続き）
- **リマインダー連携**: `shortcuts://run-shortcut?name=StudyDiceAddReminder&input=text&text=...` を開く。
  初回タップ時はガイドモーダルを表示（`S.rg` で既読管理）。iPhone以外のブラウザではテキストをコピー。

## 起動方法

```bash
npm install          # 初回のみ
npm run dev          # Windowsのブラウザで確認（http://localhost:5173）
npm run verify       # 型チェック + テスト + 本番ビルド（変更後は必ず実行）
npm run cap:sync     # dist を iOS プロジェクトへ反映（ビルド後）
npm run ios:open     # Mac のみ：Xcode で開く
```

iPhone用 .ipa は GitHub の Actions タブ →「iOS Build (unsigned IPA)」→「Run workflow」で作成し、
Artifacts からダウンロードする（未署名のため、AltStore / Sideloadly 等で自分の Apple ID で署名して入れる）。

## コーディング規約

- TypeScript `strict`。`any` は AI 応答JSONの検証箇所のみ（コメント付き）。新規コードでは使わない。
- 未使用の変数・引数を残さない（`noUnusedLocals` / `noUnusedParameters`）。
- 新しいUIは React 関数コンポーネント + Tailwind ユーティリティ。色は CSS 変数由来の
  `app-bg / app-tx / app-mut / app-ac / app-bd` を使い、ダークモードに追従させる。
- `legacy.css` の既存ルールは見た目の基準なので安易に変えない。Tailwind の preflight は有効にしない。
- ネイティブ API は必ず `src/native/` 経由で呼び、`Capacitor.isNativePlatform()` で分岐して
  Web でもエラーにならないフォールバックを用意する。
- 日本語UI。文言は元アプリのトーン（です・ます、簡潔）に合わせる。
- `ios/App/App/public` と `capacitor.config.json` は生成物（`cap sync` で再生成）なので手で編集しない。

## 変更時の自動ビルド検証ルール（必須）

コードを変更したら、完了報告の前に **必ず** 次を実行し、すべて成功するまで修正を繰り返す:

1. `npm run verify`（`tsc --noEmit` → `vitest run` → `vite build`）
2. ネイティブ設定・プラグイン・`capacitor.config.ts` を変えた場合は `npx cap sync ios` も実行
3. 新しいタブ・操作・インライン関数を追加したら `tests/smoke.test.ts` にテストを追加
4. 失敗を残したまま「完了」と報告しない。実行できなかった検証（例: Windowsでは xcodebuild 不可）は明記する

依存パッケージを追加したら `package-lock.json` も更新・コミットする（CI は `npm ci` を使うため）。
