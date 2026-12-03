'use client';

import React, { forwardRef, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { AnimatedBeam } from '@/components/ui/animated-beam';
import {
  Code2,
  Database,
  GitMerge,
  Mic,
  TerminalSquare,
  Users,
} from 'lucide-react';

type StackId = 'yjs' | 'e2b' | 'monaco' | 'livekit' | 'github';

interface StackNode {
  id: StackId;
  label: string;
  tag: string;
  title: string;
  desc: string;
  curvature: number;
  delay: number;
  icon: React.ReactNode;
}

const STACK_NODES: StackNode[] = [
  {
    id: 'yjs',
    label: 'Yjs CRDT',
    tag: 'Sync',
    title: 'Yjs CRDT Engine',
    desc: 'Every keystroke, cursor, and selection merges deterministically across every open tab.',
    curvature: 65,
    delay: 0,
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 4l7 8 7-8" />
        <path d="M12 12v8" />
      </svg>
    ),
  },
  {
    id: 'e2b',
    label: 'E2B Cloud VM',
    tag: 'Sandbox',
    title: 'Isolated Cloud Sandboxes',
    desc: 'Instant Linux workspace per project with package installs, processes, and live port previews.',
    curvature: 32,
    delay: 0.4,
    icon: <TerminalSquare className="w-5 h-5" />,
  },
  {
    id: 'monaco',
    label: 'Monaco + xterm',
    tag: 'Editor',
    title: 'Monaco + xterm.js',
    desc: 'Full TypeScript-aware editor paired with a real interactive shell in the browser.',
    curvature: 0,
    delay: 0.8,
    icon: <Code2 className="w-5 h-5" />,
  },
  {
    id: 'livekit',
    label: 'LiveKit WebRTC',
    tag: 'Audio',
    title: 'Built-in Team Audio',
    desc: 'Low-latency voice rooms inside the sidebar so teammates talk while they ship.',
    curvature: -32,
    delay: 1.2,
    icon: <Mic className="w-5 h-5" />,
  },
  {
    id: 'github',
    label: 'Supabase + GitHub',
    tag: 'Consensus',
    title: 'Consensus Merge Pipeline',
    desc: 'Real-time team voting locks main until everyone approves, then pushes cleanly via GitHub.',
    curvature: -65,
    delay: 1.6,
    icon: (
      <div className="flex items-center -space-x-1">
        <Database className="w-3.5 h-3.5 opacity-80" />
        <GitMerge className="w-4 h-4" />
      </div>
    ),
  },
];

const BeamCircle = forwardRef<
  HTMLDivElement,
  {
    className?: string;
    active?: boolean;
    children?: React.ReactNode;
    onMouseEnter?: () => void;
    onClick?: () => void;
  }
>(({ className, active, children, onMouseEnter, onClick }, ref) => {
  return (
    <div
      ref={ref}
      onMouseEnter={onMouseEnter}
      onClick={onClick}
      className={cn(
        'z-10 flex size-12 sm:size-14 items-center justify-center rounded-full border transition-all duration-300',
        active
          ? 'bg-white text-[#09090B] border-white scale-105 shadow-[0_0_24px_rgba(255,255,255,0.25)]'
          : 'bg-[#111113] text-white border-white/15 hover:border-white/40 hover:bg-[#17171B] shadow-[0_0_20px_-10px_rgba(0,0,0,0.9)]',
        className
      )}
    >
      {children}
    </div>
  );
});

BeamCircle.displayName = 'BeamCircle';

export function OrbitalSection() {
  const [activeId, setActiveId] = useState<StackId>('yjs');

  const containerRef = useRef<HTMLDivElement>(null);
  const teamRef = useRef<HTMLDivElement>(null);
  const hubRef = useRef<HTMLDivElement>(null);
  const yjsRef = useRef<HTMLDivElement>(null);
  const e2bRef = useRef<HTMLDivElement>(null);
  const monacoRef = useRef<HTMLDivElement>(null);
  const livekitRef = useRef<HTMLDivElement>(null);
  const githubRef = useRef<HTMLDivElement>(null);

  const nodeRefs: Record<StackId, React.RefObject<HTMLDivElement>> = {
    yjs: yjsRef,
    e2b: e2bRef,
    monaco: monacoRef,
    livekit: livekitRef,
    github: githubRef,
  };

  const activeNode = STACK_NODES.find((n) => n.id === activeId) ?? STACK_NODES[0]!;

  return (
    <section
      id="foundation"
      className="relative w-full max-w-6xl mx-auto px-4 sm:px-6 py-24 sm:py-32 flex flex-col items-center z-10"
    >
      <div className="aos text-zinc-400 text-xs font-semibold tracking-[0.2em] mb-5 inline-flex items-center gap-2 font-mono">
        <span className="bg-white w-[6px] h-[6px] rounded-full inline-block" />
        FOUNDATION
      </div>
      <h2 className="aos d1 font-display text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight text-center leading-tight mb-5">
        Built on a rock-solid stack
      </h2>
      <p className="aos d2 text-white/50 text-base md:text-xl max-w-2xl text-center mb-14 font-light">
        Every technology was chosen for one reason: it works at 3am during a hackathon.
      </p>

      {/* Monochrome AnimatedBeam Stage */}
      <div className="w-full max-w-4xl rounded-[24px] bg-[#0B0B0E]/90 border border-white/10 overflow-hidden relative shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
        {/* Subtle dot grid with radial fade */}
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.22) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
            maskImage: 'radial-gradient(ellipse at center, black 35%, transparent 80%)',
            WebkitMaskImage: 'radial-gradient(ellipse at center, black 35%, transparent 80%)',
          }}
        />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.05)_0%,transparent_65%)]" />

        {/* Beam Container */}
        <div
          ref={containerRef}
          className="relative flex w-full items-center justify-center px-4 py-10 sm:px-10 sm:py-14 min-h-[400px] sm:min-h-[430px]"
        >
          <div className="flex w-full max-w-3xl flex-row items-center justify-between gap-4 sm:gap-10">
            {/* Left: Your Team */}
            <div className="flex flex-col items-center gap-2.5 shrink-0 z-10">
              <BeamCircle
                ref={teamRef}
                className="size-14 sm:size-16 bg-[#111113] border-white/25 text-white"
              >
                <Users className="w-6 h-6 text-white" />
              </BeamCircle>
              <span className="text-[11px] sm:text-xs font-mono text-zinc-400 tracking-wide">
                Your Team
              </span>
            </div>

            {/* Center: SYNQ Core */}
            <div className="flex flex-col items-center gap-2.5 shrink-0 z-10">
              <div className="relative">
                <div className="absolute -inset-2 rounded-full bg-white/[0.06] blur-md pointer-events-none" />
                <BeamCircle
                  ref={hubRef}
                  className="size-16 sm:size-20 bg-white text-[#09090B] border-white shadow-[0_0_40px_rgba(255,255,255,0.18)] hover:bg-white"
                >
                  <svg
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-label="SYNQ Hub"
                  >
                    <path
                      d="M12 2L20 6.5V17.5L12 22L4 17.5V6.5L12 2Z"
                      stroke="#09090B"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M8.5 10L12 8L15.5 10V14L12 16L8.5 14V10Z"
                      fill="#09090B"
                    />
                  </svg>
                </BeamCircle>
              </div>
              <span className="text-[11px] sm:text-xs font-mono font-semibold text-white tracking-[0.14em] uppercase">
                SYNQ Core
              </span>
            </div>

            {/* Right: 5 Stack Targets */}
            <div className="flex flex-col justify-center gap-3 sm:gap-3.5 z-10">
              {STACK_NODES.map((node) => {
                const isActive = activeId === node.id;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onMouseEnter={() => setActiveId(node.id)}
                    onFocus={() => setActiveId(node.id)}
                    onClick={() => setActiveId(node.id)}
                    className="group flex items-center gap-3 text-left focus:outline-none"
                  >
                    <BeamCircle
                      ref={nodeRefs[node.id]}
                      active={isActive}
                      className="size-11 sm:size-12 shrink-0"
                    >
                      {node.icon}
                    </BeamCircle>
                    <div className="hidden sm:flex flex-col min-w-[140px]">
                      <span
                        className={cn(
                          'text-xs font-semibold tracking-tight transition-colors',
                          isActive ? 'text-white' : 'text-zinc-400 group-hover:text-zinc-200'
                        )}
                      >
                        {node.label}
                      </span>
                      <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                        {node.tag}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Left -> Center Hub Beam */}
          <AnimatedBeam
            containerRef={containerRef}
            fromRef={teamRef}
            toRef={hubRef}
            duration={3}
            pathWidth={2}
            pathOpacity={0.3}
            gradientStartColor="#ffffff"
            gradientStopColor="#71717a"
          />

          {/* Center Hub -> Each Stack Target */}
          {STACK_NODES.map((node) => {
            const isActive = activeId === node.id;
            return (
              <AnimatedBeam
                key={node.id}
                containerRef={containerRef}
                fromRef={hubRef}
                toRef={nodeRefs[node.id]}
                curvature={node.curvature}
                duration={3.2}
                delay={node.delay}
                pathWidth={isActive ? 2.5 : 1.75}
                pathOpacity={isActive ? 0.55 : 0.2}
                gradientStartColor="#ffffff"
                gradientStopColor={isActive ? '#e4e4e7' : '#71717a'}
              />
            );
          })}
        </div>

        {/* Bottom Inspector Strip */}
        <div className="relative z-10 border-t border-white/10 bg-black/50 backdrop-blur-md px-5 sm:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="px-2 py-0.5 rounded bg-white/10 border border-white/15 text-[10px] font-mono uppercase tracking-wider text-zinc-200">
              {activeNode.tag}
            </span>
            <span className="text-sm font-semibold text-white">{activeNode.title}</span>
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 font-light sm:text-right">
            {activeNode.desc}
          </p>
        </div>
      </div>
    </section>
  );
}
