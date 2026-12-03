"use client";

import { useCallback, useRef, useState } from "react";

function timestamp(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export function MediaPlayer({ kind, src, label, className, silent = false, preload = "metadata", onError, onClose }: {
  kind: "audio" | "video";
  src: string;
  label: string;
  className?: string;
  silent?: boolean;
  preload?: "metadata" | "auto";
  onError?: () => void;
  onClose?: () => void;
}) {
  const media = useRef<HTMLMediaElement | null>(null);
  const lastVolume = useRef(1);
  const [playing, setPlaying] = useState(false);
  const [sound, setSound] = useState({ muted: silent, volume: 1 });
  const [blocked, setBlocked] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [timing, setTiming] = useState({ elapsed: 0, duration: 0 });
  const attach = useCallback((node: HTMLMediaElement | null) => {
    if (!node) return;
    media.current = node;
    node.muted = silent;
    node.volume = 1;
    return () => {
      node.muted = true;
      node.pause();
      if (media.current === node) media.current = null;
    };
  }, [silent]);

  function togglePlayback() {
    const node = media.current;
    if (!node) return;
    if (!node.paused) node.pause();
    else {
      setBlocked(false);
      void node.play().catch(error => {
        if (media.current === node && error.name !== "AbortError") setBlocked(true);
      });
    }
  }

  function toggleMute() {
    const node = media.current;
    if (!node) return;
    if (node.volume === 0) {
      node.volume = lastVolume.current;
      node.muted = false;
    } else {
      node.muted = !node.muted;
    }
  }

  function setVolume(value: number) {
    const node = media.current;
    if (!node) return;
    node.volume = value;
    if (value > 0) node.muted = false;
  }

  function readTiming(node: HTMLMediaElement) {
    setTiming({ elapsed: node.currentTime, duration: Number.isFinite(node.duration) ? node.duration : 0 });
  }

  function stopPlayback() {
    setPlaying(false);
    setBuffering(false);
  }

  const options = {
    ref: attach, src, className, controls: silent, preload, "aria-label": label,
    "data-openflow-media": true,
    onPlay: () => { setPlaying(true); setBlocked(false); },
    onPlaying: () => {
      setBuffering(false);
      document.querySelectorAll<HTMLMediaElement>("[data-openflow-media]").forEach(other => {
        if (other !== media.current && !other.paused) other.pause();
      });
    },
    onPause: stopPlayback,
    onEnded: stopPlayback,
    onWaiting: () => { if (media.current && !media.current.paused) setBuffering(true); },
    onTimeUpdate: (event: React.SyntheticEvent<HTMLMediaElement>) => readTiming(event.currentTarget),
    onDurationChange: (event: React.SyntheticEvent<HTMLMediaElement>) => readTiming(event.currentTarget),
    onVolumeChange: () => {
      const node = media.current;
      if (!node) return;
      if (node.volume > 0) lastVolume.current = node.volume;
      setSound({ muted: node.muted, volume: node.volume });
    },
    onError: () => { stopPlayback(); setBlocked(true); onError?.(); },
  };
  const muted = sound.muted || sound.volume === 0;
  return <>
    {kind === "video" ? <video {...options} playsInline muted={silent} /> : <audio {...options} />}
    {!silent && <div className="media-controls" role="group" aria-label={`${label} controls`}>
      <button className="button outline" type="button" onClick={togglePlayback}>{playing ? "Pause" : "Play"}</button>
      <button className="button outline" type="button" onClick={toggleMute}>{muted ? "Unmute" : "Mute"}</button>
      <label className="media-volume">Volume
        <input type="range" min={0} max={100} value={Math.round(sound.volume * 100)}
          onChange={event => setVolume(event.currentTarget.valueAsNumber / 100)} />
      </label>
      {onClose && <button className="button outline" type="button" onClick={onClose}>Close preview</button>}
      <div className="media-timeline">
        <span className="mono" aria-hidden>{timestamp(timing.elapsed)} / {timestamp(timing.duration)}</span>
        <input type="range" aria-label="Playback position" aria-valuetext={timestamp(timing.elapsed)}
          min={0} max={timing.duration || 1} step="any" value={timing.elapsed} disabled={!timing.duration}
          onChange={event => {
            const node = media.current;
            if (node) { node.currentTime = event.currentTarget.valueAsNumber; readTiming(node); }
          }} />
      </div>
      {buffering && <span className="subtle" role="status">Buffering…</span>}
    </div>}
    {blocked && <p className="notice error" role="alert">Playback couldn’t start. Try Play again.</p>}
  </>;
}
