"use client";

/*
 * Storyboard: a query types itself one letter per step, holds, then clears.
 * Every result stays mounted (no reflow); rows that match keep full strength
 * with the matched letters marked, the rest fade back. A caret blinks in the
 * field while typing. Reduced motion: the full query shows with matches.
 */

import { Search } from "lucide-react";
import { HighlightMatch } from "@/components/beui/motion/highlight-match";
import { cn } from "@/components/beui/lib/utils";
import type { LiveSearchResult } from "./bento-showcase-data";

/** Steps to hold the finished query before clearing it. */
const HOLD_STEPS = 10;

export function searchQueryAt(query: string, step: number, still: boolean) {
  if (still) return query;
  const cycle = query.length + HOLD_STEPS + 2;
  const at = step % cycle;
  return at <= query.length + HOLD_STEPS ? query.slice(0, at) : "";
}

export type LiveSearchTileProps = {
  placeholder: string;
  typed: string;
  results: LiveSearchResult[];
};

export function LiveSearchTile({
  placeholder,
  typed,
  results,
}: LiveSearchTileProps) {
  const term = typed.trim().toLowerCase();

  return (
    <div className="p-4 sm:p-5">
      <div
        aria-hidden
        className="flex h-10 items-center gap-2 rounded-full border border-border bg-background px-3.5 text-sm"
      >
        <Search className="size-4 shrink-0 text-muted-foreground" />
        {typed ? (
          <span className="text-foreground">{typed}</span>
        ) : (
          <span className="text-muted-foreground">{placeholder}</span>
        )}
        <span className="-ml-1.5 h-4 w-px animate-pulse bg-foreground motion-reduce:hidden" />
      </div>

      <ul className="mt-3 space-y-0.5">
        {results.map((result) => {
          const match = !term || result.label.toLowerCase().includes(term);
          return (
            <li
              key={result.id}
              className={cn(
                "flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm transition-opacity duration-200",
                match ? "opacity-100" : "opacity-35",
              )}
            >
              <span className="truncate text-foreground">
                <HighlightMatch text={result.label} query={term} />
              </span>
              <span className="shrink-0 text-muted-foreground text-xs">
                {result.meta}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

