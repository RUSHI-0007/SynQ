'use client';

import React from 'react';

interface RainbowButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
  className?: string;
}

export function RainbowButton({ children, className = '', ...props }: RainbowButtonProps) {
  return (
    <button
      className={`inline-flex items-center justify-center rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-[#09090B] border border-white/20 transition-all hover:bg-zinc-200 active:scale-[0.98] ${className}`}
      {...props}
    >
      <span className="flex items-center gap-2">
        {children}
      </span>
    </button>
  );
}
