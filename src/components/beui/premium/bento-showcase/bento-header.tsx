"use client";

import { TextReveal } from "@/components/beui/motion/text-reveal";
import { cn } from "@/components/beui/lib/utils";
import type { BentoHeaderCopy } from "./bento-showcase-data";

export function BentoHeader({
  header,
  titleId,
  className,
}: {
  header: BentoHeaderCopy;
  titleId: string;
  className?: string;
}) {
  return (
    <div className={cn("max-w-2xl", className)}>
      {header.eyebrow ? (
        <p className="font-mono text-muted-foreground text-xs uppercase tracking-widest">
          {header.eyebrow}
        </p>
      ) : null}
      {/* TextReveal has no id prop, so the wrapper names the section. */}
      <div id={titleId} className="mt-4">
        <TextReveal
          as="h2"
          text={header.title}
          split="word"
          blur={8}
          whileInView
          className="text-balance font-medium text-4xl text-foreground tracking-tight"
        />
      </div>
      {header.description ? (
        <p className="mt-4 max-w-xl text-pretty text-muted-foreground text-sm leading-7 sm:text-base">
          {header.description}
        </p>
      ) : null}
    </div>
  );
}

