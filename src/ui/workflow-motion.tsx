"use client";

import { gsap } from "gsap";
import { useEffect, useRef, type ReactNode } from "react";

export function WorkflowMotion({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = frame.current;
    if (!root) return;
    const media = gsap.matchMedia();
    let cancelled = false;
    // Only the marketing chapter needs ScrollTrigger.
    void import("gsap/ScrollTrigger").then(({ ScrollTrigger }) => {
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      media.add("(prefers-reduced-motion: no-preference)", () => {
        const beam = root.querySelector(".workflow-beam");
        const cues = root.querySelectorAll(".workflow-grid li");
        const sequence = gsap.timeline({
          scrollTrigger: { trigger: root, start: "top 82%", end: "bottom 48%", scrub: .45 },
        });
        sequence.fromTo(beam, { scaleX: 0 }, { scaleX: 1, duration: 4, ease: "none" }, 0);
        cues.forEach((cue, index) => {
          sequence.to(cue, { "--cue-fill": 1, duration: .76, ease: "power2.out" }, index + .1);
        });
      });
    });
    return () => { cancelled = true; media.revert(); };
  }, []);

  return <div className="workflow-motion" ref={frame}>
    <div className="workflow-track" aria-hidden="true"><div className="workflow-beam" /></div>
    {children}
  </div>;
}
