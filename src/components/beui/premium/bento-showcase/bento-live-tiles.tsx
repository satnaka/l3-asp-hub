"use client";

/*
 * Storyboard: the header words blur in, then five tiles rise in 70ms apart.
 * Once the grid is on screen each tile runs its own short demo (cursors
 * glide, the metric rolls with its bars, a query types itself, data pulses
 * through the hub). Resting the pointer on a tile fades the others back.
 * Everything pauses off-screen; reduced motion shows each tile's first pose.
 */

import { useInView, useReducedMotion } from "motion/react";
import { useId, useRef, useState } from "react";
import { useHoverCapable } from "@/components/beui/lib/hooks/use-hover-capable";
import { cn } from "@/components/beui/lib/utils";
import { BentoHeader } from "./bento-header";
import { DEFAULT_LIVE_TILES, type LiveTilesData } from "./bento-showcase-data";
import { BentoTile } from "./bento-tile";
import { LiveCursorsTile } from "./live-cursors-tile";
import { LiveFlowTile } from "./live-flow-tile";
import { LiveInsightsTile } from "./live-insights-tile";
import { LivePermissionsTile } from "./live-permissions-tile";
import { LiveSearchTile, searchQueryAt } from "./live-search-tile";
import { useLoopTick } from "./use-loop-tick";

export type BentoLiveTilesProps = {
  data?: LiveTilesData;
  /** Summary under the access list, such as "2 of 3 allowed". */
  permissionSummary?: (on: number, total: number) => string;
  /** Milliseconds between demo steps for the cursor and metric tiles. */
  stepMs?: number;
  className?: string;
};

export function BentoLiveTiles({
  data = DEFAULT_LIVE_TILES,
  permissionSummary = (on, total) => `${on} of ${total} allowed`,
  stepMs = 2600,
  className,
}: BentoLiveTilesProps) {
  const titleId = useId();
  const reduce = useReducedMotion();
  const canHover = useHoverCapable();
  const gridRef = useRef<HTMLDivElement>(null);
  const inView = useInView(gridRef, { margin: "-10% 0px" });
  const active = inView && !reduce;

  const step = useLoopTick(active, stepMs);
  const typeStep = useLoopTick(active, 170);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      data.permissions.items.map((item) => [item.id, item.enabled]),
    ),
  );

  const tile = { focusedId, onFocusChange: setFocusedId, canHover };
  const { collaboration, insights, search, permissions, flow } = data;

  return (
    <section
      aria-labelledby={titleId}
      className={cn("w-full px-4 py-20 sm:px-8", className)}
    >
      <div className="mx-auto w-full max-w-6xl">
        <BentoHeader header={data.header} titleId={titleId} />

        <div
          ref={gridRef}
          className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <BentoTile
            {...tile}
            id="collaboration"
            index={0}
            title={collaboration.title}
            description={collaboration.description}
            className="sm:col-span-2"
          >
            <LiveCursorsTile
              docTitle={collaboration.docTitle}
              lines={collaboration.lines}
              people={collaboration.people}
              step={active ? step : 0}
            />
          </BentoTile>

          <BentoTile
            {...tile}
            id="insights"
            index={1}
            title={insights.title}
            description={insights.description}
            className="sm:row-span-2"
          >
            <LiveInsightsTile
              metricLabel={insights.metricLabel}
              values={insights.values}
              bars={insights.bars}
              rows={insights.rows}
              step={active ? step : 0}
            />
          </BentoTile>

          <BentoTile
            {...tile}
            id="search"
            index={2}
            title={search.title}
            description={search.description}
          >
            <LiveSearchTile
              placeholder={search.placeholder}
              typed={searchQueryAt(search.query, typeStep, !!reduce)}
              results={search.results}
            />
          </BentoTile>

          <BentoTile
            {...tile}
            id="permissions"
            index={3}
            title={permissions.title}
            description={permissions.description}
          >
            <LivePermissionsTile
              items={permissions.items}
              enabled={enabled}
              onToggle={(id, next) =>
                setEnabled((prev) => ({ ...prev, [id]: next }))
              }
              summary={permissionSummary}
            />
          </BentoTile>

          <BentoTile
            {...tile}
            id="flow"
            index={4}
            title={flow.title}
            description={flow.description}
            captionFirst
            className="sm:col-span-2 lg:col-span-3"
          >
            <LiveFlowTile
              sources={flow.sources}
              destinations={flow.destinations}
              hubLabel={flow.hubLabel}
              active={active}
            />
          </BentoTile>
        </div>
      </div>
    </section>
  );
}

