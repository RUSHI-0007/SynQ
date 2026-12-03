'use client';

import { SignedIn, SignedOut, UserButton } from '@clerk/nextjs';
import Link from 'next/link';
import {
  Component as FloatingGlassNavbar,
  type NavItem,
} from '@/components/ui/floating-glassmorphic-navbar-with-morphing-pill-indicator';
import { RainbowButton } from '@/components/ui/rainbow-button';

interface NavBarProps {
  onLoginClick: () => void;
}

const SYNQ_NAV_ITEMS: NavItem[] = [
  { label: 'Features', href: '#capabilities' },
  { label: 'Platform', href: '#platform' },
  { label: 'Stack', href: '#foundation' },
  { label: 'Pricing', href: '#cta' },
  { label: 'Docs', href: '#footer' },
];

export function NavBar({ onLoginClick }: NavBarProps) {
  return (
    <FloatingGlassNavbar
      brandName="SYNQ"
      brandHref="#hero"
      brandIcon={
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M12 2L20 6.5V17.5L12 22L4 17.5V6.5L12 2Z"
            stroke="#09090B"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M9 10L12 8.2L15 10V14L12 15.8L9 14V10Z" fill="#09090B" />
        </svg>
      }
      navItems={SYNQ_NAV_ITEMS}
      defaultActiveHref=""
      trackSections
      ctaLabel="Get Early Access"
      onCtaClick={onLoginClick}
      rightActions={
        <>
          <SignedOut>
            <button
              type="button"
              onClick={onLoginClick}
              className="px-3 py-1.5 text-[13px] font-medium text-zinc-300 hover:text-white transition-colors"
            >
              Log in
            </button>
            <RainbowButton
              type="button"
              onClick={onLoginClick}
              className="h-9 rounded-full px-4 text-[13px]"
            >
              Get Early Access
            </RainbowButton>
          </SignedOut>
          <SignedIn>
            <Link
              href="/dashboard"
              className="inline-flex h-9 items-center rounded-full bg-white px-4 text-[13px] font-semibold text-[#09090B] hover:bg-zinc-200 transition-colors"
            >
              Dashboard &rarr;
            </Link>
            <div className="flex items-center pl-1">
              <UserButton afterSignOutUrl="/" />
            </div>
          </SignedIn>
        </>
      }
      mobileFooterActions={
        <div className="flex flex-col gap-2.5">
          <SignedOut>
            <button
              type="button"
              onClick={onLoginClick}
              className="h-10 w-full rounded-full border border-white/15 bg-white/5 text-sm font-medium text-white hover:bg-white/10 transition-colors"
            >
              Log in
            </button>
            <RainbowButton
              type="button"
              onClick={onLoginClick}
              className="h-11 w-full rounded-full"
            >
              Get Early Access
            </RainbowButton>
          </SignedOut>
          <SignedIn>
            <div className="flex items-center justify-between gap-3 px-1">
              <Link
                href="/dashboard"
                className="flex-1 inline-flex h-10 items-center justify-center rounded-full bg-white px-4 text-sm font-semibold text-[#09090B] hover:bg-zinc-200 transition-colors"
              >
                Go to Dashboard &rarr;
              </Link>
              <UserButton afterSignOutUrl="/" />
            </div>
          </SignedIn>
        </div>
      }
    />
  );
}
