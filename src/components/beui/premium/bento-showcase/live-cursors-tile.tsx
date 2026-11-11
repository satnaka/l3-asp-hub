"use client";

/*
 * Storyboard: three teammates share a doc. Every step the lead's cursor hops
 * to the end of the next line (shared layoutId, so it glides) and that line
 * takes a soft selection in the lead's color. The other cursors drift between
 * resting points on a full-size overlay translated by percentages, so all
 * motion stays on transform. Reduced motion or off-screen: first pose.
 */

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import { EASE_OUT } from "@/components/beui/lib/ease";
import { cn } from "@/components/beui/lib/utils";
import type { BentoPerson } from "./bento-showcase-data";

export type PresencePerson = {
  id: string;
  username: string;
  displayName: string;
  role: string;
  disabled?: boolean;
};

/** Product adaptation of the licensed collaboration tile. Presence comes from
 * authenticated server heartbeats; no demo cursors or invented activity. */
export function LivePresenceTile({
  people,
  onlineIds,
  currentUserId,
  compact = false,
  capacity = 3,
}: {
  people: PresencePerson[];
  onlineIds: string[];
  currentUserId?: string;
  compact?: boolean;
  capacity?: number;
}) {
  const reduce = useReducedMotion();
  const visible = people.slice(0, capacity);
  const placeholders = compact ? 0 : Math.max(0, capacity - visible.length);
  return (
    <div className={cn("account-presence", compact && "is-compact")} aria-label="Team Presence">
      <AnimatePresence initial={false}>
        {visible.map(person => {
          const online = onlineIds.includes(person.id) && !person.disabled;
          const initials = (person.displayName || person.username).trim().split(/\s+/).map(word => word[0]).slice(0, 2).join("").toUpperCase();
          return (
            <motion.div key={person.id}
              initial={reduce ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: reduce ? 0 : 0.22, ease: EASE_OUT }}
              className="account-presence-tile" data-online={online}
              aria-label={`${person.displayName || person.username}${person.id === currentUserId ? ", You" : ""}, ${online ? "Online" : person.disabled ? "Disabled" : "Offline"}`}>
              <span className="account-presence-avatar" aria-hidden>{initials}<i /></span>
              <span className="account-presence-copy"><strong>{person.displayName || person.username}</strong>
                <small>{person.id === currentUserId ? "You · " : ""}{online ? "Online" : person.disabled ? "Disabled" : "Offline"}</small>
              </span>
            </motion.div>
          );
        })}
      </AnimatePresence>
      {Array.from({length: placeholders}, (_, i) => <div key={`available-${i}`} className="account-presence-tile is-available"><span className="account-presence-avatar" aria-hidden>+</span><span className="account-presence-copy"><strong>Available</strong><small>Editor Account</small></span></div>)}
    </div>
  );
}

// Resting points for the other cursors, as % of the doc surface.
const PATHS: [number, number][][] = [
  // Kept at or under 68% across so the name tag never meets the right edge.
  [
    [66, 74],
    [62, 28],
    [24, 80],
  ],
  [
    [18, 26],
    [68, 54],
    [58, 82],
  ],
];

export type LiveCursorsTileProps = {
  docTitle: string;
  lines: string[];
  people: BentoPerson[];
  step: number;
  /** Selection tint classes per person, matching their cursor color. */
  selectionClassNames?: string[];
};

export function LiveCursorsTile({
  docTitle,
  lines,
  people,
  step,
  selectionClassNames = [
    "bg-blue-500/15",
    "bg-orange-500/15",
    "bg-teal-500/15",
  ],
}: LiveCursorsTileProps) {
  const reduce = useReducedMotion();
  const leadId = useId();
  const selected = step % Math.max(lines.length, 1);
  const [lead, ...others] = people;

  return (
    <div className="relative h-full min-h-64 p-4 sm:p-5">
      <div className="relative h-full overflow-clip rounded-xl border border-border bg-background px-4 pt-3 pb-6">
        <div className="flex items-center justify-between gap-3">
          <p className="truncate font-medium text-foreground text-sm">
            {docTitle}
          </p>
          <div className="flex shrink-0 -space-x-2">
            {people.map((person) => (
              // biome-ignore lint/performance/noImgElement: remote avatar photos in a portable block.
              <img
                key={person.name}
                src={person.avatar}
                alt={person.name}
                className="size-6 rounded-full border-2 border-background object-cover"
              />
            ))}
          </div>
        </div>

        <ul className="mt-5 space-y-3">
          {lines.map((line, i) => (
            // pr-20 keeps room on the right for the lead's name tag, so a
            // long line truncates instead of pushing the cursor off the doc.
            <li key={line} className="flex items-center gap-2.5 pr-20 text-sm">
              <span
                aria-hidden
                className="size-3.5 shrink-0 rounded-full border border-border"
              />
              <span
                className={cn(
                  "relative flex min-w-0 rounded-md px-1 py-0.5 text-foreground/80 transition-colors duration-300",
                  i === selected ? selectionClassNames[0] : "bg-transparent",
                )}
              >
                <span className="truncate">{line}</span>
                {lead && i === selected ? (
                  <motion.span
                    layoutId={reduce ? undefined : leadId}
                    aria-hidden
                    // w-max keeps the absolute tag from shrinking to nothing.
                    className="pointer-events-none absolute top-1/2 left-full z-10 -ml-1 w-max"
                    transition={{ duration: 0.9, ease: EASE_OUT }}
                  >
                    <Cursor person={lead} />
                  </motion.span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>

        {/* Faux paragraph so the doc reads as a page, not a list. */}
        <div aria-hidden className="mt-6 space-y-2">
          <div className="h-2 w-11/12 rounded-full bg-muted" />
          <div className="h-2 w-9/12 rounded-full bg-muted" />
          <div className="h-2 w-10/12 rounded-full bg-muted" />
        </div>

        {others.map((person, i) => {
          const path = PATHS[i % PATHS.length];
          const [x, y] = path[step % path.length];
          return (
            <motion.div
              key={person.name}
              aria-hidden
              className="pointer-events-none absolute inset-0"
              initial={false}
              animate={{ x: `${x}%`, y: `${y}%` }}
              transition={{ duration: 1.1, ease: EASE_OUT, delay: i * 0.12 }}
            >
              <Cursor person={person} />
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

// Live dashboard adaptation of this block's cursor arrow and name pill.
// Identity and color come from authenticated presence, not the showcase demo paths.
export function LiveCursorLabel({
  displayName,
  color,
  showPointer = true,
}: {
  displayName: string;
  color: string;
  showPointer?: boolean;
}) {
  const initials = displayName.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div className="live-cursor-label" style={{ color }}>
      {showPointer && (
        <svg viewBox="0 0 16 16" className="live-cursor-arrow" aria-hidden="true">
          <path d="M2 1.5 L13.5 7.2 L8.2 8.6 L5.6 13.8 Z" fill="currentColor"
            stroke="var(--background, #101012)" strokeWidth={1.25} strokeLinejoin="round" />
        </svg>
      )}
      <span className="live-cursor-name" style={{ backgroundColor: color }}>
        <span className="live-cursor-initials">{initials}</span>
        <span className="live-cursor-display-name">{displayName}</span>
      </span>
    </div>
  );
}

function Cursor({ person }: { person: BentoPerson }) {
  return (
    <div className="flex items-start">
      <svg
        viewBox="0 0 16 16"
        className={cn("size-4 drop-shadow-none", "text-foreground")}
        aria-hidden="true"
      >
        <path
          d="M2 1.5 L13.5 7.2 L8.2 8.6 L5.6 13.8 Z"
          className="fill-current stroke-background"
          strokeWidth={1.25}
          strokeLinejoin="round"
        />
      </svg>
      <span
        className={cn(
          "mt-3 -ml-1 flex items-center gap-1 rounded-full py-0.5 pr-2 pl-0.5 font-medium text-white text-xs",
          person.colorClassName,
        )}
      >
        {/* biome-ignore lint/performance/noImgElement: remote avatar photos in a portable block. */}
        <img
          src={person.avatar}
          alt=""
          className="size-4 rounded-full object-cover"
        />
        {person.name}
      </span>
    </div>
  );
}

