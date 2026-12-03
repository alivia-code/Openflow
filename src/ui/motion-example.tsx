"use client";

import Link from "next/link";
import { gsap } from "gsap";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CinemaLight } from "./cinema-light";
import { MediaPlayer } from "./media-player";
import { steps } from "./workflow";

const exampleTitle = "Small gains add up";
const apertures = [
  "M10 3 C15 3 21 8 21 12 C21 17 15 21 10 21 C6 21 3 17 3 12 C3 8 6 3 10 3 Z",
  "M5 4 C10 4 16 4 21 4 C21 9 21 15 21 20 C16 20 10 20 5 20 C5 15 5 9 5 4 Z",
  "M12 2 C18 6 22 9 22 12 C18 16 15 20 12 22 C8 19 4 16 2 12 C4 9 8 6 12 2 Z",
  "M7 3 C14 3 19 7 22 12 C19 17 14 21 7 21 C5 20 3 16 3 12 C3 8 5 4 7 3 Z",
];
const demoStages = [
  { name: "Start with a brief", text: "Explain how compound interest works, using a simple example.", notes: ["Topic: Compound interest", "Use a simple example", "Leave one takeaway"] },
  { name: "Shape the scenes", text: "Plan what the viewer hears and what appears on screen.", notes: ["Ask the opening question", "Reveal each year’s balance", "End with the takeaway"] },
  { name: "See the motion", text: "Watch the bars build as the example develops.", notes: [] },
  { name: "Review the result", text: "Check the finished video and download the MP4.", notes: ["Watch the video", "Review the captions", "Export the MP4"] },
];

export function LandingShowcase({ narrated, start, children }: {
  narrated: boolean; start: { text: string; url: string }; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open || !dialog.current) return;
    if (!dialog.current.open) dialog.current.showModal();
  }, [open]);
  function openExample() {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
    setMediaError(false);
  }
  function closed() {
    dialog.current?.querySelector("video")?.pause();
    setOpen(false);
    (opener.current ?? document.querySelector<HTMLElement>(".hero-actions .watch-example"))?.focus({ preventScroll: true });
  }

  function exampleAction(className: string) {
    return <button className={className} type="button" onClick={openExample}><span className="play-icon" aria-hidden /> Watch narrated example</button>;
  }

  return <>
    <section className="hero landing-hero" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="eyebrow hero-kicker"><span className="dot" /> A creative video studio</p>
        <h1 id="hero-title"><span className="word-mask"><span>Make your</span></span>{" "}
          <span className="word-mask second"><span><em>story move.</em></span></span></h1>
        <p className="hero-text">Turn a brief into a vertical video with scene-by-scene editing, narration, and motion timed to the words.</p>
        <div className="actions hero-actions">
          {narrated && exampleAction("button dark watch-example")}
          <Link className="button outline" href={start.url}>{start.text} <span aria-hidden>↗</span></Link>
        </div>
      </div>
      <MotionExample />
    </section>
    {children}
    <section className="marketing-section" id="examples" aria-labelledby="examples-title">
      <div className="section-intro"><div><p className="eyebrow">From the studio</p><h2 id="examples-title">See the story in motion.</h2></div>
        <p className="subtle">Hear the narration and see the captions follow the story.</p></div>
      {narrated ? <article className="example-card narrated" data-reveal>
          <div className="example-still" aria-hidden="true">
            <div className="caption-art"><b>Small gains</b><em>add up over time.</em><span /></div>
          </div>
          <div className="example-info"><p className="eyebrow">Narration and captions</p><h3>{exampleTitle}</h3>
            <p>An 11-second explainer with Indian English narration, animated charts and timed captions.</p>
            {exampleAction("button outline")}</div>
        </article> : <p className="subtle">The example video is unavailable right now.</p>}
    </section>
    <dialog ref={dialog} className="example-dialog" aria-labelledby="example-title" onClose={closed} onClick={event => {
      if (event.target === event.currentTarget) dialog.current?.close();
    }}>
      {open && <div className="example-dialog-body">
        <header className="panel-title"><div><p className="eyebrow">Narration and captions</p><h2 id="example-title">{exampleTitle}</h2></div>
          <button type="button" className="button outline" autoFocus onClick={() => dialog.current?.close()}>Close</button></header>
        {mediaError ? <div className="notice" role="status">
          The video couldn’t load. Close the preview and reopen it to try again.
        </div> : <MediaPlayer kind="video" label={exampleTitle} preload="auto"
          src="/examples/narrated" onError={() => setMediaError(true)} />}
      </div>}
    </dialog>
  </>;
}

export function MotionExample() {
  const [active, setActive] = useState(2);
  const [sequence, setSequence] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [userMotion, setUserMotion] = useState(false);
  const deck = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const aperture = useRef<SVGPathElement>(null);
  const stage = demoStages[active];
  const title = active === 2 ? "How interest compounds" : stage.name;

  useEffect(() => {
    const node = deck.current;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    if (!node || reduced.matches || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.intersectionRatio >= .55)) return;
      setSequence(value => value + 1);
      setActive(0);
      setPlaying(true);
      observer.disconnect();
    }, { threshold: .55 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const panel = frame.current;
    if (!panel) return;
    const media = gsap.matchMedia();
    const move = () => {
      panel.dataset.gsapFrame = "true";
      const phase = gsap.timeline();
      phase.fromTo(panel.querySelectorAll(".deck-word"), { yPercent: 108, scaleY: .86 }, {
        yPercent: 0, scaleY: 1, duration: .56, stagger: .065, ease: "power4.out",
      }, 0);
      const bars = panel.querySelectorAll(".deck-bar i");
      const beats = bars.length ? bars : panel.querySelectorAll(".deck-notes li");
      phase.fromTo(beats, bars.length ? { scaleY: 0 } : { x: -15, clipPath: "inset(0 100% 0 0)" },
        { ...(bars.length ? { scaleY: 1 } : { x: 0, clipPath: "inset(0 0% 0 0)" }),
          duration: .58, ease: "power3.out", stagger: .1, clearProps: "transform,clipPath" }, .22);
      return () => { delete panel.dataset.gsapFrame; };
    };
    media.add(userMotion ? "all" : "(prefers-reduced-motion: no-preference)", move);
    return () => media.revert();
  }, [active, sequence, userMotion]);

  useEffect(() => {
    const mark = aperture.current;
    if (!mark) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    if (!userMotion && reduced.matches) { mark.setAttribute("d", apertures[active]); return; }
    const morph = gsap.to(mark, { attr: { d: apertures[active] }, duration: .58, ease: "power3.inOut" });
    const snap = () => { if (reduced.matches && !userMotion) morph.progress(1).kill(); };
    reduced.addEventListener("change", snap);
    return () => { reduced.removeEventListener("change", snap); morph.kill(); };
  }, [active, userMotion]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (active === steps.length - 1) { setPlaying(false); setUserMotion(false); }
      else { setActive(active + 1); setSequence(value => value + 1); }
    }, active === 2 ? 2400 : 1700);
    return () => window.clearTimeout(timer);
  }, [active, playing, sequence]);

  return <div ref={deck} className="motion-deck" aria-label="Interactive studio walkthrough" data-user-motion={userMotion}>
    <div className="deck-head"><span><b className="deck-dot" /> Studio walkthrough</span>
      <button type="button" className="replay" onClick={() => {
        setPlaying(!playing);
        setUserMotion(!playing);
        if (!playing) { setActive(0); setSequence(value => value + 1); }
      }}>{playing ? "Stop demo" : "Play motion demo"}</button></div>
    <div className="deck-stage" onPointerMove={event => {
      if (event.pointerType !== "mouse" || !matchMedia("(min-width: 820px) and (prefers-reduced-motion: no-preference)").matches) return;
      const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
      event.currentTarget.style.setProperty("--camera-y", `${((event.clientX - left) / width - .5) * 14}deg`);
      event.currentTarget.style.setProperty("--camera-x", `${(.5 - (event.clientY - top) / height) * 12}deg`);
    }} onPointerLeave={event => {
      event.currentTarget.style.removeProperty("--camera-x");
      event.currentTarget.style.removeProperty("--camera-y");
    }}>
      <CinemaLight />
      <div className="deck-axis" aria-hidden="true" />
      <div className="shot-label mono" aria-hidden="true"><span>Preview</span><span>9:16</span></div>
      <div className="deck-volume">
        <div className="deck-slate deck-slate-back" aria-hidden="true" />
        <div className="deck-slate deck-slate-front" aria-hidden="true" />
        <div className="deck-frame">
        <div className="deck-frame-head"><p className="eyebrow">{steps[active]}</p>
          <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true"><path ref={aperture} d={apertures[2]} /></svg>
        </div>
        <div className="deck-frame-body" ref={frame} key={sequence}>
        <div className="deck-work">
          <h2 className="deck-mask" aria-label={title}>{title.split(" ").map((word, index) =>
            <span className="deck-word-mask" aria-hidden="true" key={index}><span className="deck-word">{word}</span></span>)}</h2>
          {active === 2 ? <div className="deck-chart" role="img" aria-label="Balance rises from 100 to 133 over three years">
            {[100, 110, 121, 133].map((value, index) => <div className="deck-bar" style={{ "--bar": `${100 * value / 133}%`, "--beat": `${180 + 135 * index}ms` } as CSSProperties} key={value}>
              <i /><span aria-hidden="true">{value}</span></div>)}
          </div> : <ul className="deck-notes">{stage.notes.map((note, index) => <li key={note} style={{ "--beat": `${140 + index * 125}ms` } as CSSProperties}><i />{note}</li>)}</ul>}
          <p className="deck-caption">{stage.text}</p>
        </div>
        <div className="deck-timeline" aria-hidden><span /><span /><span /><i /></div>
        </div>
        </div>
      </div>
    </div>
    <div className="deck-controls" aria-label="Walkthrough steps">{steps.map((step, index) =>
      <button type="button" key={step} onClick={() => {
        setPlaying(false); setUserMotion(false); setActive(index); setSequence(value => value + 1);
      }} aria-pressed={active === index}>{step}</button>)}</div>
  </div>;
}
