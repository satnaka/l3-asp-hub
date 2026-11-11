"use client";

/*
 * Storyboard: the headline metric rolls to its next value each step while the
 * twelve bars below grow (scaleY from the baseline, 20ms apart) to the new
 * week. Delta rows stay put. Reduced motion: values swap without the roll and
 * the bars jump to their height.
 */

import { motion, useReducedMotion } from "motion/react";
import { NumberTicker } from "@/components/beui/motion/number-ticker";
import { EASE_OUT } from "@/components/beui/lib/ease";
import { cn } from "@/components/beui/lib/utils";

export type LiveInsightsTileProps = {
  metricLabel: string;
  values: number[];
  bars: number[][];
  rows: { label: string; delta: string; positive: boolean }[];
  step: number;
  barClassName?: string;
};

export function LiveInsightsTile({
  metricLabel,
  values,
  bars,
  rows,
  step,
  barClassName = "bg-blue-500",
}: LiveInsightsTileProps) {
  const reduce = useReducedMotion();
  const value = values[step % values.length] ?? 0;
  const heights = bars[step % bars.length] ?? [];
  const last = heights.length - 1;

  return (
    <div className="flex h-full flex-col p-5">
      <p className="text-muted-foreground text-xs">{metricLabel}</p>
      <p
        className="mt-1 font-medium text-3xl text-foreground tabular-nums tracking-tight"
        aria-live="polite"
      >
        <NumberTicker value={value} locale animateOnMount={false} />
      </p>

      <div
        aria-hidden
        className="mt-6 flex h-36 min-h-28 flex-1 items-end gap-1.5"
      >
        {heights.map((h, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: bars are fixed weekly slots.
            key={i}
            className="relative h-full flex-1"
          >
            <motion.div
              className={cn(
                "absolute inset-0 origin-bottom rounded-md",
                barClassName,
                i === last ? "opacity-100" : "opacity-40",
              )}
              initial={false}
              animate={{ scaleY: h }}
              transition={
                reduce
                  ? { duration: 0 }
                  : { duration: 0.6, ease: EASE_OUT, delay: i * 0.02 }
              }
            />
          </div>
        ))}
      </div>

      <ul className="mt-5 divide-y divide-border border-border border-t">
        {rows.map((row) => (
          <li
            key={row.label}
            className="flex items-center justify-between py-2 text-sm"
          >
            <span className="text-muted-foreground">{row.label}</span>
            <span
              className={cn(
                "font-mono text-xs tabular-nums",
                row.positive
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-rose-700 dark:text-rose-300",
              )}
            >
              {row.delta}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

