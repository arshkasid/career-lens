"use client";

import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect } from "react";

export function fitTone(score: number): "good" | "warn" | "bad" {
  return score >= 70 ? "good" : score >= 45 ? "warn" : "bad";
}

/** Animated circular fit score. */
export function FitRing({ score, size = 120, stroke = 9, label = true }: { score: number; size?: number; stroke?: number; label?: boolean }) {
  const clamped = Math.max(0, Math.min(100, score));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const value = useMotionValue(0);
  const offset = useTransform(value, (v) => circumference * (1 - v / 100));
  const shown = useTransform(value, (v) => Math.round(v).toString());
  const color = `var(--${fitTone(clamped)})`;

  useEffect(() => {
    const controls = animate(value, clamped, { duration: 1.1, ease: [0.2, 0.7, 0.2, 1] });
    return () => controls.stop();
  }, [clamped, value]);

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`Fit score ${clamped} out of 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--line)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          style={{ strokeDashoffset: offset }}
        />
      </svg>
      {label && (
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <motion.span className="font-display leading-none" style={{ fontSize: size * 0.36 }}>
            {shown}
          </motion.span>
          {size >= 90 && <span className="mt-0.5 font-mono text-[10px] uppercase tracking-widest text-muted">fit</span>}
        </div>
      )}
    </div>
  );
}
