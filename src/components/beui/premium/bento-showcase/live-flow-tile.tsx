"use client";

/*
 * Storyboard: sources on the left feed a hub, which fans out to destinations.
 * While visible, a short dash travels each inbound curve (staggered 0.45s),
 * then the outbound curves pick it up 0.8s later, so data appears to pass
 * through the hub. Off-screen or reduced motion: only the resting curves draw.
 */

import { motion } from "motion/react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/components/beui/lib/utils";
import type { LiveFlowNode } from "./bento-showcase-data";

const ROW = 36; // h-9 pill
const GAP = 12; // gap-3

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.round(entry.contentRect.width)),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export type LiveFlowTileProps = {
  hubLabel: ReactNode;
  active: boolean;
  inClassName?: string;
  outClassName?: string;
} & (
  | { paired?: false; sources: LiveFlowNode[]; destinations: LiveFlowNode[] }
  | { paired: true; sources: [LiveFlowNode, LiveFlowNode]; destinations?: never }
);

export function LiveFlowTile({
  sources,
  destinations = [],
  hubLabel,
  active,
  paired = false,
  inClassName = "stroke-blue-500",
  outClassName = "stroke-teal-500",
}: LiveFlowTileProps) {
  // In the compact paired layout both sides feed the same hub.
  const left = paired ? [sources[0]] : sources;
  const right = paired ? [sources[1]] : destinations;
  const rows = Math.max(left.length, right.length, 1);
  const height = rows * ROW + (rows - 1) * GAP;

  return (
    <div className={cn("grid grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center", paired ? "live-flow-pair" : "px-4 py-6 sm:px-8")}>
      <NodeColumn nodes={left} compact={paired} />
      <Connectors
        count={left.length}
        height={height}
        active={active}
        pulseClassName={inClassName}
        delay={0}
        dotted={paired}
      />
      <div className={paired ? "live-flow-hub" : "flex h-11 items-center gap-2 rounded-full border border-border bg-background px-4 font-medium text-foreground text-sm"}>
        {!paired && <span className="relative flex size-2">
          {active ? (
            <span className="absolute inset-0 animate-ping rounded-full bg-emerald-500 opacity-60" />
          ) : null}
          <span className="relative size-2 rounded-full bg-emerald-500" />
        </span>}
        {hubLabel}
      </div>
      <Connectors
        count={right.length}
        height={height}
        active={active}
        pulseClassName={outClassName}
        delay={0.8}
        dotted={paired}
        mirrored
      />
      <NodeColumn nodes={right} compact={paired} />
    </div>
  );
}

function NodeColumn({ nodes, compact }: { nodes: LiveFlowNode[]; compact?: boolean }) {
  return (
    <ul className="flex flex-col gap-3">
      {nodes.map(({ id, label, icon: Icon }) => (
        <li
          key={id}
          className={compact ? "live-flow-source" : "flex h-9 items-center gap-2 rounded-full border border-border bg-background p-1 sm:pr-3.5"}
        >
          <span className={compact ? "flex" : "flex size-7 items-center justify-center rounded-full bg-muted"}>
            <Icon className="size-3.5 text-muted-foreground" aria-hidden />
          </span>
          <span className={compact ? undefined : "sr-only text-foreground text-sm sm:not-sr-only"}>
            {label}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Connectors({
  count,
  height,
  active,
  pulseClassName,
  delay,
  mirrored,
  dotted,
}: {
  count: number;
  height: number;
  active: boolean;
  pulseClassName: string;
  delay: number;
  mirrored?: boolean;
  dotted?: boolean;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const gradient = useId();
  const mid = height / 2;
  const blockHeight = count * ROW + (count - 1) * GAP;
  const top = (height - blockHeight) / 2;

  const paths = Array.from({ length: count }, (_, i) => {
    const y = top + i * (ROW + GAP) + ROW / 2;
    const [y0, y1] = mirrored ? [mid, y] : [y, mid];
    const c = width / 2;
    return `M0 ${y0} C${c} ${y0} ${c} ${y1} ${width} ${y1}`;
  });

  return (
    <div ref={ref} className={dotted ? "min-w-0" : "h-full min-w-6"} style={{ height }}>
      {width > 0 ? (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className="block overflow-visible"
          aria-hidden="true"
        >
          {dotted ? (
            <g transform={mirrored ? `translate(${width} 0) scale(-1 1)` : undefined}>
              <defs>
                <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x2={width}>
                  <stop stopColor="var(--control-warning)" />
                  <stop offset="1" stopColor="var(--control-danger)" />
                </linearGradient>
              </defs>
              <motion.path
                d={paths[0]} fill="none" stroke={`url(#${gradient})`}
                strokeWidth={2.5} strokeLinecap="round" strokeDasharray="0.1 6.9"
                animate={{ strokeDashoffset: active ? [0, -7] : 0 }}
                transition={active ? { duration: 0.55, ease: "linear", repeat: Infinity } : { duration: 0 }}
              />
            </g>
          ) : paths.map((d) => (
            <path
              key={d}
              d={d}
              fill="none"
              className="stroke-border"
              strokeWidth={1.5}
            />
          ))}
          {active && !dotted
            ? paths.map((d, i) => (
                <motion.path
                  key={`pulse-${d}`}
                  d={d}
                  fill="none"
                  strokeLinecap="round"
                  strokeWidth={2}
                  className={cn(pulseClassName)}
                  // Motion's normalized path props: a 16% dash slides along.
                  initial={{ pathLength: 0.16, pathOffset: -0.16 }}
                  animate={{ pathOffset: 1 }}
                  transition={{
                    duration: 1.4,
                    ease: "linear",
                    repeat: Number.POSITIVE_INFINITY,
                    repeatDelay: 1.2,
                    delay: delay + i * 0.45,
                  }}
                />
              ))
            : null}
        </svg>
      ) : null}
    </div>
  );
}

