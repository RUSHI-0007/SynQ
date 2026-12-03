"use client";

import React from "react";
import { cn } from "@/lib/utils";

export interface RainbowButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  href?: string;
  variant?: "primary" | "secondary";
}

export const RainbowButton = React.forwardRef<
  HTMLButtonElement,
  RainbowButtonProps
>(({ children, className, href, variant = "primary", ...props }, ref) => {
  const isSecondary = variant === "secondary";

  const sharedClassName = cn(
    "group relative inline-flex h-11 animate-rainbow cursor-pointer items-center justify-center rounded-xl border-0 bg-[length:200%] px-7 py-2 text-sm font-medium transition-colors [background-clip:padding-box,border-box,border-box] [background-origin:border-box] [border:calc(0.08*1rem)_solid_transparent] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40 disabled:pointer-events-none disabled:opacity-50",
    // single monochrome white light beam glow underneath
    isSecondary
      ? "text-zinc-200 hover:text-white before:absolute before:bottom-[-18%] before:left-1/2 before:z-0 before:h-1/5 before:w-3/5 before:-translate-x-1/2 before:animate-rainbow before:bg-[linear-gradient(90deg,transparent_0%,transparent_38%,rgba(255,255,255,0.28)_50%,transparent_62%,transparent_100%)] before:bg-[length:200%] before:[filter:blur(calc(0.75*1rem))]"
      : "text-white before:absolute before:bottom-[-20%] before:left-1/2 before:z-0 before:h-1/5 before:w-3/5 before:-translate-x-1/2 before:animate-rainbow before:bg-[linear-gradient(90deg,transparent_0%,transparent_35%,rgba(255,255,255,0.55)_50%,transparent_65%,transparent_100%)] before:bg-[length:200%] before:[filter:blur(calc(0.8*1rem))]",
    // dark surface + single traveling white light beam along the border
    isSecondary
      ? "bg-[linear-gradient(#121213,#121213),linear-gradient(#121213_50%,rgba(18,18,19,0.65)_80%,rgba(18,18,19,0)),linear-gradient(90deg,rgba(255,255,255,0.1)_0%,rgba(255,255,255,0.1)_38%,rgba(255,255,255,0.72)_50%,rgba(255,255,255,0.1)_62%,rgba(255,255,255,0.1)_100%)]"
      : "bg-[linear-gradient(#121213,#121213),linear-gradient(#121213_50%,rgba(18,18,19,0.6)_80%,rgba(18,18,19,0)),linear-gradient(90deg,rgba(255,255,255,0.14)_0%,rgba(255,255,255,0.14)_36%,rgba(255,255,255,0.98)_50%,rgba(255,255,255,0.14)_64%,rgba(255,255,255,0.14)_100%)]",
    className
  );

  if (href) {
    return (
      <a href={href} className={sharedClassName}>
        <span className="relative z-10 flex items-center gap-2">{children}</span>
      </a>
    );
  }

  return (
    <button ref={ref} className={sharedClassName} {...props}>
      <span className="relative z-10 flex items-center gap-2">{children}</span>
    </button>
  );
});

RainbowButton.displayName = "RainbowButton";
