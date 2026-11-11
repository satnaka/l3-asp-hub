"use client";

import { Switch } from "@/components/beui/motion/switch";
import type { LivePermission } from "./bento-showcase-data";

export type LivePermissionsTileProps = {
  items: LivePermission[];
  enabled: Record<string, boolean>;
  onToggle: (id: string, enabled: boolean) => void;
  summary: (on: number, total: number) => string;
};

/** A real, toggleable access list. The summary line announces changes. */
export function LivePermissionsTile({
  items,
  enabled,
  onToggle,
  summary,
}: LivePermissionsTileProps) {
  const on = items.filter((item) => enabled[item.id]).length;

  return (
    <div className="p-4 sm:p-5">
      <ul className="divide-y divide-border rounded-xl border border-border">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-center justify-between gap-3 px-3 py-2.5"
          >
            <div className="min-w-0">
              <p className="truncate text-foreground text-sm">{item.label}</p>
              <p className="text-muted-foreground text-xs">
                {item.description}
              </p>
            </div>
            <Switch
              checked={!!enabled[item.id]}
              onCheckedChange={(next) => onToggle(item.id, next)}
              ariaLabel={`${item.label}, ${item.description}`}
            />
          </li>
        ))}
      </ul>
      <p
        aria-live="polite"
        className="mt-2.5 px-1 font-mono text-muted-foreground text-xs tabular-nums"
      >
        {summary(on, items.length)}
      </p>
    </div>
  );
}

