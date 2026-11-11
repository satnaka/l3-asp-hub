"use client";

import { useEffect, useState } from "react";

/**
 * Counts up every `intervalMs` while `active` is true. Tiles use it to drive
 * their scripted demos, so loops stop when the grid leaves the viewport or
 * reduced motion is on, and resume from the same step.
 */
export function useLoopTick(active: boolean, intervalMs: number) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setTick((t) => t + 1), intervalMs);
    return () => window.clearInterval(id);
  }, [active, intervalMs]);

  return tick;
}

