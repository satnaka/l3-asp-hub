"use client";

import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { EASE_OUT } from "@/components/beui/lib/ease";
import { cn } from "@/components/beui/lib/utils";

export type BentoTileProps = {
  index: number;
  id: string;
  /** Id of the tile under the pointer, or null. Other tiles dim slightly. */
  focusedId: string | null;
  onFocusChange: (id: string | null) => void;
  /** True when hover effects should run (pointer devices only). */
  canHover: boolean;
  title?: string;
  description?: string;
  /** Put the caption above the visual instead of below it. */
  captionFirst?: boolean;
  /** Optional action, such as a link button, shown under the caption. */
  action?: ReactNode;
  className?: string;
  /** Classes for the bordered frame, such as `sm:flex-row` for a strip. */
  frameClassName?: string;
  visualClassName?: string;
  children: ReactNode;
};

/**
 * Shared bento cell. Enters with a blur-rise staggered by index, and when the
 * pointer rests on one tile the others fade back a little so it reads as the
 * focus. The dim mirrors on leave with the same 220ms ease-out.
 */
export function BentoTile({
  index,
  id,
  focusedId,
  onFocusChange,
  canHover,
  title,
  description,
  captionFirst,
  action,
  className,
  frameClassName,
  visualClassName,
  children,
}: BentoTileProps) {
  const reduce = useReducedMotion();
  const dimmed = canHover && focusedId !== null && focusedId !== id;

  const caption =
    title || description ? (
      <div className="px-5 pt-4 pb-5">
        {title ? (
          <h3 className="font-medium text-foreground text-base">{title}</h3>
        ) : null}
        {description ? (
          <p className="mt-1 text-pretty text-muted-foreground text-sm">
            {description}
          </p>
        ) : null}
        {action ? <div className="mt-4">{action}</div> : null}
      </div>
    ) : null;

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 18, filter: "blur(6px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "-60px" }}
      transition={
        reduce
          ? { duration: 0 }
          : {
              duration: 0.5,
              ease: EASE_OUT,
              delay: Math.min(index * 0.07, 0.35),
            }
      }
      onPointerEnter={canHover ? () => onFocusChange(id) : undefined}
      onPointerLeave={canHover ? () => onFocusChange(null) : undefined}
      className={cn("min-w-0", className)}
    >
      <div
        className={cn(
          "flex h-full flex-col overflow-clip rounded-2xl border border-border bg-background transition-[opacity,border-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]",
          dimmed && "opacity-60",
          canHover && focusedId === id && "border-foreground/20",
          frameClassName,
        )}
      >
        {captionFirst ? caption : null}
        <div className={cn("relative min-h-0 flex-1", visualClassName)}>
          {children}
        </div>
        {captionFirst ? null : caption}
      </div>
    </motion.div>
  );
}

