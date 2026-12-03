"use client";

import { gsap } from "gsap";
import { useEffect, useRef, useState, type CSSProperties } from "react";

export function SceneMotion({ label, heading, caption, values = [] }: {
  label: string; heading: string; caption: string; values?: number[];
}) {
  const [replay, setReplay] = useState(0);
  const picture = useRef<HTMLDivElement>(null);
  const scale = Math.max(...values);

  useEffect(() => {
    const target = picture.current;
    if (!target) return;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      target.dataset.gsapScene = "true";
      const scene = gsap.timeline();
      scene.fromTo(target.querySelector(".scene-mask span"), { yPercent: 110 }, {
        yPercent: 0, duration: .53, ease: "power4.out",
      });
      const bars = target.querySelectorAll(".chart-lines i");
      if (bars.length) scene.fromTo(bars, { scaleY: 0 }, {
        scaleY: 1, duration: .54, stagger: .095, ease: "back.out(1.22)",
      }, .18);
      scene.fromTo(target.querySelector(".scene-caption"), { clipPath: "inset(0 100% 0 0)", y: 7 }, {
        clipPath: "inset(0 0% 0 0)", y: 0, duration: .48, ease: "power3.out",
      }, .39);
      return () => { delete target.dataset.gsapScene; };
    });
    return () => media.revert();
  }, [replay]);

  return <>
    <div className="phone preview" aria-label={label}>
      <div className="frame-meta"><span>{label}</span><span className="dot" /></div>
      <div className="stack scene-picture" ref={picture} key={replay}>
        <h2 className="scene-mask"><span>{heading}</span></h2>
        {values.length > 0 && <div className="chart-lines" role="img" aria-label={`Bar chart values: ${values.join(", ")}`}>
          {values.map((value, index) => <i title={String(value)} key={index} style={{
            height: `${Math.max(2, value / scale * 100)}%`, "--beat": `${170 + index * 95}ms`,
          } as CSSProperties} />)}
        </div>}
        <p className="scene-caption">{caption}</p>
      </div>
    </div>
    <div className="scene-replay"><button className="button outline motion-replay" type="button" onClick={() => setReplay(value => value + 1)}>
      <span aria-hidden>↻</span> Replay scene
    </button></div>
  </>;
}
