"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const format = new Intl.NumberFormat("en-IN");
// Long enough to read as counting, short enough that the figure has settled before
// a visitor has finished reading the label beside it.
const duration = 1100;

// The strip is rendered on the server, so on the server there is no layout to read
// and the effect never runs. This keeps React from warning about that.
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * A figure that counts up to itself once, on the first paint.
 *
 * The number is rendered by the server and is correct before any of this runs: a
 * visitor with JavaScript off, or one reading the page before it hydrates, sees
 * the figure and not a zero. While the count is running the moving number is
 * hidden from assistive technology and the real figure is read in its place, so
 * nobody is given a figure that was true only for a sixtieth of a second.
 */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState<number | null>(null);
  const frame = useRef(0);
  useBeforePaint(() => {
    // Someone who has asked for less motion is shown the figure, not an animation.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (value <= 0) return;
    setShown(0);
    let start: number | undefined;
    const step = (now: number) => {
      start ??= now;
      const part = Math.min((now - start) / duration, 1);
      // Eases out, so the figure slows as it lands rather than stopping dead.
      setShown(part < 1 ? Math.round(value * (1 - (1 - part) ** 3)) : null);
      if (part < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [value]);
  if (shown === null) return <>{format.format(value)}</>;
  return (
    <>
      <span aria-hidden="true">{format.format(shown)}</span>
      <span className="sr-only">{format.format(value)}</span>
    </>
  );
}
