"use client";
import { useLanguage } from "./locale";
import { useRef, useState, useEffect } from "react";
import { AudioLines, Pause, Play, X } from "lucide-react";
const tracks = [
  "晨霧鋼琴",
  "露台 Bossa",
  "午後爵士",
  "日落 Lounge",
  "林間木吉他",
  "球場自然聲",
];
export default function Sound() {
  const { tr, lang, sample } = useLanguage();

  const refs = useRef<HTMLAudioElement[]>([]);
  const [open, set] = useState(false),
    [index, I] = useState(1),
    [playing, P] = useState(false),
    [volume, V] = useState(0.32),
    [nature, N] = useState(true),
    [error, E] = useState(false);
  const version = useRef(0);
  function pause() {
    version.current++;
    refs.current.forEach((x) => x?.pause());
    P(false);
  }
  async function start(i: number, n = nature) {
    pause();
    const id = version.current;
    I(i);
    E(false);
    try {
      await Promise.all(
        refs.current.map(async (x, k) => {
          x.volume = 0;
          const target = volume * (k === 5 && i !== 5 ? 0.46 : 1);
          let step = 0;
          const fade = setInterval(() => {
            if (version.current !== id || step === 10) {
              clearInterval(fade);
              return;
            }
            x.volume = (target * ++step) / 10;
          }, 35);
          if (k === i || (k === 5 && n)) await x.play();
        }),
      );
      if (version.current === id) P(true);
    } catch {
      if (version.current === id) {
        pause();
        E(true);
      }
    }
  }
  useEffect(() => {
    function hide() {
      if (document.hidden) pause();
    }
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  return (
    <div className="sound">
      {tracks.map((x, i) => (
        <audio
          key={x}
          ref={(el) => {
            if (el) refs.current[i] = el;
          }}
          loop
          preload="none"
          src={"/audio/" + i + ".mp3"}
        />
      ))}
      <button
        aria-label={tr("球場音樂")}
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        {playing ? <AudioLines color="#df6224" /> : <AudioLines />}
      </button>
      {open && (
        <div
          className="mixer"
          onKeyDown={(e) => {
            if (e.key === "Escape") set(false);
          }}
        >
          <div className="row">
            <b>{tr("球場音樂")}</b>
            <button aria-label={tr("收合音樂")} onClick={() => set(false)}>
              <X size={18} />
            </button>
          </div>
          {[1, 2, 0, 3, 4, 5].map((i) => (
            <button
              key={tracks[i]}
              aria-label={tr(tracks[i])}
              className={i === index ? "chosen" : ""}
              onClick={() => (playing && i === index ? pause() : start(i))}
            >
              {playing && index === i ? (
                <Pause size={17} />
              ) : (
                <Play size={17} />
              )}{" "}
              {tr(tracks[i])} {i === 1 && <small>{tr("推薦")}</small>}
            </button>
          ))}
          <label>
            <input
              type="checkbox"
              checked={nature}
              onChange={(e) => {
                N(e.target.checked);
                if (playing) start(index, e.target.checked);
              }}
            />{" "}
            {tr("疊加風聲與鳥鳴")}
          </label>
          <input
            type="range"
            aria-label={tr("音量")}
            min="0"
            max="1"
            step=".01"
            value={volume}
            onChange={(e) => {
              const v = +e.target.value;
              V(v);
              refs.current.forEach(
                (x, i) => (x.volume = v * (i === 5 && index !== 5 ? 0.46 : 1)),
              );
            }}
          />
          {error && tr("音樂載入失敗，請再試一次")}
        </div>
      )}
    </div>
  );
}
