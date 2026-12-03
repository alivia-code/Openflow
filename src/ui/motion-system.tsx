"use client";

import { gsap } from "gsap";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

const controls = ".button.primary, .button.dark, .replay";
const mouseMotion = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";

export function MotionSystem() {
  const pathname = usePathname();

  useEffect(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const heading = document.querySelector<HTMLElement>(pathname === "/" ? ".landing-hero h1" : "main.studio h1");
      if (heading && pathname !== "/") {
        gsap.fromTo(heading, { clipPath: "inset(0 0 100% 0)", y: 9 }, {
          clipPath: "inset(0 -5% -20% -5%)", y: 0, duration: .48, ease: "power3.out", clearProps: "clipPath,transform",
        });
      }
    });
    media.add(mouseMotion, () => {
      type Magnet = { x: gsap.QuickToFunc; y: gsap.QuickToFunc };
      const instances = new Map<HTMLElement, Magnet>();
      let active: HTMLElement | null = null;
      function move(event: PointerEvent) {
        if (event.pointerType !== "mouse") return;
        const control = event.target instanceof Element ? event.target.closest<HTMLElement>(controls) : null;
        if (active !== control) reset();
        if (!control || control.matches(":disabled,[aria-disabled=true]")) return;
        active = control;
        let magnet = instances.get(control);
        if (!magnet) {
          magnet = {
            x: gsap.quickTo(control, "--magnet-x", { duration: .35, ease: "power3.out" }),
            y: gsap.quickTo(control, "--magnet-y", { duration: .35, ease: "power3.out" }),
          };
          instances.set(control, magnet);
        }
        const rect = control.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width - .5) * 12;
        const y = ((event.clientY - rect.top) / rect.height - .5) * 8;
        magnet.x(gsap.utils.clamp(-5, 5, x));
        magnet.y(gsap.utils.clamp(-3, 3, y));
      }
      function reset() {
        const magnet = active ? instances.get(active) : undefined;
        magnet?.x(0);
        magnet?.y(0);
        if (active && !active.isConnected) {
          magnet?.x.tween.kill();
          magnet?.y.tween.kill();
          instances.delete(active);
        }
        active = null;
      }
      document.addEventListener("pointermove", move, { passive: true });
      document.addEventListener("pointerleave", reset);
      window.addEventListener("blur", reset);
      return () => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerleave", reset);
        window.removeEventListener("blur", reset);
        for (const [node, magnet] of instances) {
          magnet.x.tween.kill();
          magnet.y.tween.kill();
          node.style.removeProperty("--magnet-x");
          node.style.removeProperty("--magnet-y");
        }
      };
    });
    return () => media.revert();
  }, [pathname]);

  return null;
}
