"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Button } from "../../motion/button";
import { EASE_OUT } from "../../lib/ease";

// The licensed research context tray, adapted to the simulator's active conditions.
type TrayItem = { id: string; title: string; family: string };

export type ResearchContextTrayProps = {
  selected: TrayItem[];
  disabled?: boolean;
  onRemove: (id: string) => void;
  onClear: () => void;
};

/** Removable conditions and their current count. */
export function ResearchContextTray({
  selected,
  disabled,
  onRemove,
  onClear,
}: ResearchContextTrayProps) {
  const reduce = useReducedMotion();
  const count = selected.length;

  return (
    <div className="l3-condition-tray">
      <div className="l3-condition-tray-heading">
        <output
          aria-live="polite"
          className="flex items-center gap-1 text-muted-foreground text-xs tabular-nums"
        >
          <span className="relative inline-flex overflow-hidden font-medium text-foreground">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: reduce ? 0 : -3, opacity: 0 }}
                initial={{ y: reduce ? 0 : 3, opacity: 0 }}
                key={count}
                transition={{ duration: reduce ? 0 : 0.12, ease: EASE_OUT }}
              >
                {count}
              </motion.span>
            </AnimatePresence>
          </span>{" "}
          {count === 1 ? "active condition" : "active conditions"}
        </output>
        <Button size="sm" disabled={disabled} onClick={onClear} variant="ghost">Clear all</Button>
      </div>

      <ul className="l3-condition-chips" aria-label="Selected conditions">
        <AnimatePresence initial={false} mode="popLayout">
          {selected.map((condition) => (
            <motion.li
              animate={{ opacity: 1, scale: 1 }}
              className="l3-condition-chip"
              data-family={condition.family}
              exit={{ opacity: 0, scale: reduce ? 1 : 0.98 }}
              initial={{ opacity: 0, scale: reduce ? 1 : 0.98 }}
              key={condition.id}
              layout={reduce ? false : "position"}
              transition={{ duration: reduce ? 0 : 0.12, ease: EASE_OUT }}
            >
              <span className="truncate">{condition.title}</span>
              <Button
                aria-label={`Remove ${condition.title}`}
                disabled={disabled}
                className="size-6 shrink-0"
                onClick={event => {
                  if (event.detail === 0 && count > 1) {
                    const item = event.currentTarget.closest("li");
                    const neighbor = item?.nextElementSibling ?? item?.previousElementSibling;
                    neighbor?.querySelector("button")?.focus({preventScroll:true});
                  }
                  onRemove(condition.id);
                }}
                size="icon"
                variant="ghost"
              >
                <X aria-hidden className="size-3" />
              </Button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}
