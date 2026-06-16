# 録音 & 整理アプリ

授業・会議を録って、要点に「旗」を立てて、後でそこへ一発ジャンプするためのアプリ。
React + Vite の PWA。録音はブラウザ内の保管庫(IndexedDB)に保存され、
「ドライブに送る」で端末の共有メニューからクラウドへ書き出せる。

---

## 1. 手元で動かす

```bash
npm install
npm run dev
```

表示された `http://localhost:5173` をブラウザで開く。
※ マイクと共有機能は `https` でしか動かない。localhost は例外で動く。

## 2. ネットに公開する（Vercel）

```bash
npm install -g vercel   # 初回のみ
vercel                  # 質問に答えるだけ。フレームワークは Vite を選ぶ
```

または GitHub にプッシュ → Vercel の「Import Project」で選ぶだけ。
公開URL（https）が出たら、スマホのブラウザで開けば本物のマイクで録音できる。

## 3. スマホのホーム画面に追加（任意）

公開URLをスマホで開く → ブラウザのメニューから「ホーム画面に追加」。
アプリのように単体で起動できる（PWA）。

---

## メモ

- 録音形式はブラウザ任せ（Chrome系は webm、iOS Safari は mp4/m4a）。
- アイコンは `public/icon-192.png` / `icon-512.png`。好きな画像に差し替え可。
- 容量を節約したいときは「ドライブに送る」→ 確認 → 削除、で端末を空にできる。
- 音質を下げてファイルを軽くしたい場合は、App.jsx の `new MediaRecorder(stream)` を
  `new MediaRecorder(stream, { audioBitsPerSecond: 64000 })` のように変える。
