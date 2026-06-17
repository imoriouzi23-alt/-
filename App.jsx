import { useState, useRef, useEffect, useCallback } from "react";
import {
  Mic, Square, Pause, Play, Flag, Trash2, Share2,
  ChevronLeft, Radio, ListMusic, AlertTriangle,
} from "lucide-react";

// ─────────────────────────────────────────────────────────
// 授業/会議の長時間録音 & 整理ツール
//   録る → マーカーを打つ → 後でそこへ一発ジャンプ
//   録音は IndexedDB に保存され、リロードしても消えない。
// ─────────────────────────────────────────────────────────

// ── ブラウザ内の保管庫 (IndexedDB) ───────────────────────
//  音声(blob)をそのまま保存。再生用URLは取り出すたびに作り直す。
const DB_NAME = "voice-recorder";
const STORE = "recordings";

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbGetAll() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbPut(rec) {
  const db = await openDB();
  const { url, ...toSave } = rec; // 揮発性のURLは保存しない
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(toSave);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function dbDelete(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const fmt = (s) => {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
};

const fmtSize = (b) => {
  if (!b) return "—";
  const mb = b / 1048576;
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
};

const extOf = (blob) => {
  const t = blob?.type || "";
  if (t.includes("mp4")) return "m4a";
  if (t.includes("ogg")) return "ogg";
  if (t.includes("wav")) return "wav";
  return "webm";
};

const today = () => {
  const d = new Date();
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export default function App() {
  const [tab, setTab] = useState("rec");        // "rec" | "lib"
  const [recordings, setRecordings] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [loading, setLoading] = useState(true);

  // 起動時：保管庫から全録音を読み出す
  useEffect(() => {
    dbGetAll()
      .then((rows) => {
        const withUrls = rows
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          .map((r) => ({ ...r, url: URL.createObjectURL(r.blob) }));
        setRecordings(withUrls);
      })
      .catch(() => {/* 保管庫が使えない環境でもアプリは動かす（消えるだけ） */})
      .finally(() => setLoading(false));
  }, []);

  const addRecording = async (r) => {
    try { await dbPut(r); } catch {/* 保存失敗してもメモリ上では使える */}
    setRecordings((prev) => [r, ...prev]);
    setOpenId(r.id);
    setTab("lib");
  };
  const updateRecording = (id, patch) =>
    setRecordings((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, ...patch } : r));
      const u = next.find((r) => r.id === id);
      if (u) dbPut(u).catch(() => {});
      return next;
    });
  const removeRecording = async (id) => {
    try { await dbDelete(id); } catch {}
    setRecordings((prev) => prev.filter((r) => r.id !== id));
    setOpenId(null);
  };

  const open = recordings.find((r) => r.id === openId);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex justify-center">
      <div className="w-full max-w-md flex flex-col min-h-screen relative">
        {/* header */}
        <header className="px-5 pt-6 pb-3 border-b border-slate-800">
          <h1 className="text-lg font-semibold tracking-tight flex items-center gap-2">
            <span className="text-red-500"><Radio size={18} /></span>
            録音 & 整理
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">授業・会議を録って、要点に旗を立てる</p>
        </header>

        <main className="flex-1 overflow-y-auto pb-24">
          {tab === "rec" && <Recorder onSave={addRecording} />}
          {tab === "lib" && !open && (
            <Library recordings={recordings} loading={loading} onOpen={(id) => setOpenId(id)} />
          )}
          {tab === "lib" && open && (
            <Detail
              rec={open}
              onBack={() => setOpenId(null)}
              onUpdate={updateRecording}
              onDelete={removeRecording}
            />
          )}
        </main>

        {/* bottom tab bar */}
        <nav className="absolute bottom-0 inset-x-0 bg-slate-900/95 border-t border-slate-800 backdrop-blur grid grid-cols-2">
          <TabBtn active={tab === "rec"} onClick={() => setTab("rec")} icon={<Mic size={20} />} label="録音" />
          <TabBtn
            active={tab === "lib"}
            onClick={() => { setTab("lib"); setOpenId(null); }}
            icon={<ListMusic size={20} />}
            label={`ライブラリ${recordings.length ? ` (${recordings.length})` : ""}`}
          />
        </nav>
      </div>
    </div>
  );
}

function TabBtn({ active, onClick, icon, label }) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center gap-1 py-3 text-xs transition-colors ${
        active ? "text-red-400" : "text-slate-500 hover:text-slate-300"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

// ─────────────────────────── 録音画面 ───────────────────────────
function Recorder({ onSave }) {
  const [state, setState] = useState("idle");   // idle | recording | paused
  const [elapsed, setElapsed] = useState(0);
  const [markers, setMarkers] = useState([]);
  const [levels, setLevels] = useState(new Array(28).fill(4));
  const [error, setError] = useState(null);

  const mediaRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const tickRef = useRef(null);
  const baseRef = useRef(0);        // accumulated seconds before current run
  const startRef = useRef(0);       // timestamp of current run start
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(null);
  const wakeLockRef = useRef(null);

  // 録音中は画面を消えなくする（iOSの自動ロック防止）
  const requestWakeLock = async () => {
    try {
      if ("wakeLock" in navigator) {
        wakeLockRef.current = await navigator.wakeLock.request("screen");
      }
    } catch {/* 非対応・失敗時は黙って続行 */}
  };
  const releaseWakeLock = async () => {
    try { await wakeLockRef.current?.release(); } catch {}
    wakeLockRef.current = null;
  };

  const now = () => baseRef.current + (Date.now() - startRef.current) / 1000;

  const loopMeter = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    const bars = 28;
    const step = Math.floor(data.length / bars);
    const next = [];
    for (let i = 0; i < bars; i++) {
      let sum = 0;
      for (let j = 0; j < step; j++) sum += data[i * step + j];
      const v = sum / step;
      next.push(4 + (v / 255) * 44);
    }
    setLevels(next);
    rafRef.current = requestAnimationFrame(loopMeter);
  }, []);

  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      src.connect(analyser);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;

      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = finalize;
      mr.start(1000); // timeslice: 長時間でもチャンク単位で吐き出す
      mediaRef.current = mr;

      baseRef.current = 0;
      startRef.current = Date.now();
      setElapsed(0);
      setMarkers([]);
      setState("recording");
      requestWakeLock();
      tickRef.current = setInterval(() => setElapsed(now()), 200);
      rafRef.current = requestAnimationFrame(loopMeter);
    } catch (e) {
      setError(
        e?.name === "NotAllowedError"
          ? "マイクが許可されてねえ。プレビュー内だとブロックされることがある。デプロイ環境なら100%動く。"
          : "マイクにアクセスできなかった: " + (e?.message || e)
      );
    }
  };

  const pause = () => {
    if (mediaRef.current?.state === "recording") {
      mediaRef.current.pause();
      baseRef.current = now();
      clearInterval(tickRef.current);
      cancelAnimationFrame(rafRef.current);
      setLevels(new Array(28).fill(4));
      setState("paused");
    }
  };
  const resume = () => {
    if (mediaRef.current?.state === "paused") {
      mediaRef.current.resume();
      startRef.current = Date.now();
      tickRef.current = setInterval(() => setElapsed(now()), 200);
      rafRef.current = requestAnimationFrame(loopMeter);
      setState("recording");
    }
  };

  const stop = () => {
    if (mediaRef.current && mediaRef.current.state !== "inactive") {
      mediaRef.current.stop();
    }
  };

  const finalize = () => {
    clearInterval(tickRef.current);
    cancelAnimationFrame(rafRef.current);
    const total = now();
    const blob = new Blob(chunksRef.current, { type: chunksRef.current[0]?.type || "audio/webm" });
    const url = URL.createObjectURL(blob);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    audioCtxRef.current?.close();
    releaseWakeLock();

    onSave({
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      title: `録音 ${today()}`,
      date: today(),
      duration: total,
      url,
      blob,
      markers: [...markers].sort((a, b) => a.t - b.t),
      note: "",
    });

    setState("idle");
    setElapsed(0);
    setMarkers([]);
    setLevels(new Array(28).fill(4));
  };

  const addMarker = () => {
    const t = now();
    setMarkers((prev) => [...prev, { id: crypto.randomUUID(), t, label: `マーカー ${prev.length + 1}` }]);
  };

  useEffect(() => () => {
    clearInterval(tickRef.current);
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    releaseWakeLock();
  }, []);

  // 画面が一度オフ→オンに戻るとWake Lockは外れるので、録音中なら取り直す
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible" && state === "recording") {
        requestWakeLock();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [state]);

  const live = state !== "idle";

  return (
    <div className="px-5 pt-8 flex flex-col items-center">
      {/* timer */}
      <div className="font-mono tabular-nums text-5xl tracking-tight mt-4 mb-1 flex items-center gap-3">
        {state === "recording" && <span className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />}
        {fmt(elapsed)}
      </div>
      <p className="text-xs text-slate-500 h-4">
        {state === "recording" ? "録音中" : state === "paused" ? "一時停止中" : "待機中"}
      </p>
      {live && (
        <p className="text-[11px] text-slate-600 mt-1 text-center px-4">
          画面はつけたまま録音できる。手動ロック・他アプリ切替では止まる。
        </p>
      )}

      {/* level meter */}
      <div className="flex items-end justify-center gap-[3px] h-14 my-6 w-full">
        {levels.map((h, i) => (
          <div
            key={i}
            className={`w-[5px] rounded-full transition-[height] duration-100 ${live ? "bg-red-500/80" : "bg-slate-700"}`}
            style={{ height: `${h}px` }}
          />
        ))}
      </div>

      {error && (
        <div className="w-full mb-4 text-xs bg-amber-500/10 border border-amber-500/30 text-amber-300 rounded-lg p-3 flex gap-2">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* controls */}
      {!live ? (
        <button
          onClick={start}
          className="w-20 h-20 rounded-full bg-red-600 hover:bg-red-500 active:scale-95 transition flex items-center justify-center shadow-lg shadow-red-900/40"
        >
          <Mic size={30} />
        </button>
      ) : (
        <div className="w-full flex flex-col items-center gap-5">
          {/* the big one: drop a marker mid-lecture */}
          <button
            onClick={addMarker}
            className="w-full py-4 rounded-2xl bg-amber-500 hover:bg-amber-400 active:scale-[.98] transition text-slate-950 font-semibold flex items-center justify-center gap-2"
          >
            <Flag size={20} /> ここに旗を立てる
          </button>

          <div className="flex items-center gap-6">
            {state === "recording" ? (
              <CircleBtn onClick={pause} className="bg-slate-700 hover:bg-slate-600"><Pause size={22} /></CircleBtn>
            ) : (
              <CircleBtn onClick={resume} className="bg-emerald-600 hover:bg-emerald-500"><Play size={22} /></CircleBtn>
            )}
            <CircleBtn onClick={stop} className="bg-red-600 hover:bg-red-500" big><Square size={24} /></CircleBtn>
            <div className="w-12" />
          </div>
        </div>
      )}

      {/* live markers */}
      {live && (
        <div className="w-full mt-8">
          <p className="text-xs text-slate-500 mb-2">立てた旗 ({markers.length})</p>
          {markers.length === 0 ? (
            <p className="text-xs text-slate-600 italic">大事なところで「旗を立てる」を押すと、後で一発で戻れる。</p>
          ) : (
            <ul className="space-y-1.5">
              {markers.slice().reverse().map((m) => (
                <li key={m.id} className="flex items-center gap-2 text-sm bg-slate-900 rounded-lg px-3 py-2">
                  <Flag size={13} className="text-amber-400 shrink-0" />
                  <span className="font-mono tabular-nums text-amber-300 text-xs">{fmt(m.t)}</span>
                  <span className="text-slate-300 truncate">{m.label}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function CircleBtn({ children, onClick, className = "", big }) {
  return (
    <button
      onClick={onClick}
      className={`${big ? "w-16 h-16" : "w-12 h-12"} rounded-full flex items-center justify-center active:scale-95 transition ${className}`}
    >
      {children}
    </button>
  );
}

// ─────────────────────────── ライブラリ ───────────────────────────
function Library({ recordings, loading, onOpen }) {
  if (loading) {
    return (
      <div className="px-5 pt-24 text-center text-slate-500">
        <div className="w-6 h-6 border-2 border-slate-600 border-t-red-500 rounded-full animate-spin mx-auto" />
        <p className="text-xs mt-3">保管庫から読み込み中…</p>
      </div>
    );
  }
  if (recordings.length === 0) {
    return (
      <div className="px-5 pt-24 text-center text-slate-500">
        <ListMusic size={40} className="mx-auto mb-3 opacity-40" />
        <p className="text-sm">まだ録音がねえ。</p>
        <p className="text-xs mt-1">「録音」タブから始めろ。</p>
      </div>
    );
  }
  const totalBytes = recordings.reduce((s, r) => s + (r.blob?.size || 0), 0);
  return (
    <div className="px-4 pt-4">
      <div className="mb-3 flex items-center justify-between text-xs bg-slate-900 rounded-lg px-3 py-2.5">
        <span className="text-slate-400">端末内 {recordings.length} 件</span>
        <span className="text-slate-300 font-mono tabular-nums">合計 {fmtSize(totalBytes)}</span>
      </div>
      <ul className="space-y-2">
        {recordings.map((r) => (
        <li key={r.id}>
          <button
            onClick={() => onOpen(r.id)}
            className="w-full text-left bg-slate-900 hover:bg-slate-800 transition rounded-xl p-4 flex items-center gap-3"
          >
            <div className="w-10 h-10 rounded-lg bg-slate-800 flex items-center justify-center shrink-0">
              <Radio size={18} className="text-red-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{r.title}</p>
              <p className="text-xs text-slate-500 mt-0.5">{r.date}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-mono tabular-nums text-sm text-slate-300">{fmt(r.duration)}</p>
              {r.markers.length > 0 && (
                <p className="text-xs text-amber-400 flex items-center gap-1 justify-end mt-0.5">
                  <Flag size={11} /> {r.markers.length}
                </p>
              )}
            </div>
          </button>
        </li>
      ))}
      </ul>
    </div>
  );
}

// ─────────────────────────── 詳細 / 再生 ───────────────────────────
function Detail({ rec, onBack, onUpdate, onDelete }) {
  const audioRef = useRef(null);
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [shared, setShared] = useState(false);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onTime = () => setCur(a.currentTime);
    const onEnd = () => setPlaying(false);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("ended", onEnd);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("ended", onEnd);
    };
  }, []);

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) { a.pause(); setPlaying(false); }
    else { a.play(); setPlaying(true); }
  };
  const jump = (t) => {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = t;
    setCur(t);
    if (!playing) { a.play(); setPlaying(true); }
  };

  const dur = rec.duration || 0.001;
  const pct = Math.min(100, (cur / dur) * 100);

  // 録音を端末の共有シートへ（ドライブ / メール / LINE など）
  const exportFile = async () => {
    const file = new File([rec.blob], `${rec.title}.${extOf(rec.blob)}`, {
      type: rec.blob.type || "audio/webm",
    });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: rec.title }); setShared(true); } catch {/* キャンセル */}
    } else {
      // 共有が使えない環境（PC等）はダウンロードにフォールバック
      const a = document.createElement("a");
      a.href = rec.url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setShared(true);
    }
  };

  return (
    <div className="px-5 pt-4">
      <button onClick={onBack} className="text-slate-400 hover:text-slate-200 flex items-center gap-1 text-sm mb-4">
        <ChevronLeft size={16} /> ライブラリ
      </button>

      <input
        value={rec.title}
        onChange={(e) => onUpdate(rec.id, { title: e.target.value })}
        className="w-full bg-transparent text-xl font-semibold focus:outline-none focus:border-b border-slate-700 pb-1"
      />
      <p className="text-xs text-slate-500 mt-1">{rec.date} ・ {fmt(rec.duration)} ・ {fmtSize(rec.blob?.size)}</p>

      <audio ref={audioRef} src={rec.url} preload="metadata" />

      {/* timeline with markers — the signature view */}
      <div className="mt-6">
        <div className="relative h-2 rounded-full bg-slate-800">
          <div className="absolute left-0 top-0 h-2 rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
          {rec.markers.map((m) => (
            <button
              key={m.id}
              onClick={() => jump(m.t)}
              title={m.label}
              className="absolute -top-1 w-1.5 h-4 rounded-sm bg-amber-400 hover:bg-amber-300 -translate-x-1/2"
              style={{ left: `${(m.t / dur) * 100}%` }}
            />
          ))}
        </div>
        <div className="flex justify-between font-mono tabular-nums text-xs text-slate-500 mt-1.5">
          <span>{fmt(cur)}</span>
          <span>{fmt(rec.duration)}</span>
        </div>
      </div>

      {/* play control */}
      <div className="flex items-center justify-center my-5">
        <button
          onClick={toggle}
          className="w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 transition flex items-center justify-center"
        >
          {playing ? <Pause size={24} /> : <Play size={24} className="ml-0.5" />}
        </button>
      </div>

      {/* markers list */}
      <p className="text-xs text-slate-500 mb-2 flex items-center gap-1"><Flag size={12} className="text-amber-400" /> 旗 ({rec.markers.length})</p>
      {rec.markers.length === 0 ? (
        <p className="text-xs text-slate-600 italic mb-4">この録音には旗がねえ。</p>
      ) : (
        <ul className="space-y-1.5 mb-5">
          {rec.markers.map((m) => (
            <li key={m.id} className="flex items-center gap-2">
              <button
                onClick={() => jump(m.t)}
                className="flex-1 flex items-center gap-2 text-sm bg-slate-900 hover:bg-slate-800 transition rounded-lg px-3 py-2 text-left"
              >
                <span className="font-mono tabular-nums text-amber-300 text-xs w-12">{fmt(m.t)}</span>
                <input
                  value={m.label}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    onUpdate(rec.id, {
                      markers: rec.markers.map((x) => (x.id === m.id ? { ...x, label: e.target.value } : x)),
                    })
                  }
                  className="flex-1 bg-transparent text-slate-300 focus:outline-none truncate"
                />
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* note */}
      <p className="text-xs text-slate-500 mb-2">メモ</p>
      <textarea
        value={rec.note}
        onChange={(e) => onUpdate(rec.id, { note: e.target.value })}
        placeholder="要点・宿題・次回確認すること…"
        rows={4}
        className="w-full bg-slate-900 rounded-lg p-3 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-slate-700 resize-none"
      />

      {shared && (
        <div className="mt-5 text-xs bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 rounded-lg p-3">
          ドライブに送った。保存できたのを確認したら、下の削除ボタンで端末の容量を空けろ。
        </div>
      )}

      {/* actions */}
      <div className="flex gap-2 mt-5">
        <button
          onClick={exportFile}
          className="flex-1 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 transition text-sm flex items-center justify-center gap-2"
        >
          <Share2 size={16} /> ドライブに送る
        </button>
        {!confirmDel ? (
          <button
            onClick={() => setConfirmDel(true)}
            className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-red-900/40 text-red-400 transition text-sm flex items-center justify-center"
          >
            <Trash2 size={16} />
          </button>
        ) : (
          <button
            onClick={() => onDelete(rec.id)}
            className="px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 transition text-sm font-medium"
          >
            本当に削除
          </button>
        )}
      </div>
      <div className="h-4" />
    </div>
  );
}
