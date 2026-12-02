'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import { Check, FileCode2, GitMerge, Mic, Terminal as TerminalIcon } from 'lucide-react';

interface BentoCardShellProps {
  className?: string;
  title: string;
  description: string;
  children: (active: boolean, reducedMotion: boolean) => React.ReactNode;
}

function BentoCardShell({ className = '', title, description, children }: BentoCardShellProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const inView = useInView(cardRef, { amount: 0.2 });
  const prefersReduced = useReducedMotion() ?? false;

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    el.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  };

  return (
    <article
      ref={cardRef}
      onMouseMove={handleMouseMove}
      className={`group relative flex flex-col overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#111113] transition-colors duration-300 hover:border-white/[0.16] min-h-[320px] ${className}`}
    >
      {/* Desktop radial mouse spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden lg:block opacity-0 transition-opacity duration-300 group-hover:opacity-100 z-0"
        style={{
          background:
            'radial-gradient(280px circle at var(--spot-x, 50%) var(--spot-y, 50%), rgba(255, 255, 255, 0.06), transparent 70%)',
        }}
      />

      {/* Visual area (~60% height) */}
      <div
        aria-hidden="true"
        className="relative flex-1 min-h-0 overflow-hidden flex items-center justify-center px-5 pt-5 z-10"
      >
        {/* Faint dotted background with edge fade mask */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.14) 1px, transparent 1px)',
            backgroundSize: '16px 16px',
            maskImage: 'radial-gradient(ellipse at center, black 42%, transparent 94%)',
            WebkitMaskImage: 'radial-gradient(ellipse at center, black 42%, transparent 94%)',
          }}
        />
        <div className="relative z-10 w-full h-full flex items-center justify-center">
          {children(inView, prefersReduced)}
        </div>
      </div>

      {/* Bottom text */}
      <div className="relative z-10 shrink-0 p-[28px] pt-4">
        <h3 className="font-display text-[20px] font-semibold tracking-tight text-white mb-2 leading-snug">
          {title}
        </h3>
        <p className="font-landing text-sm text-zinc-400 leading-relaxed line-clamp-2">
          {description}
        </p>
      </div>
    </article>
  );
}

/* ── Card 1: Multiplayer Editor Scene ── */
function MultiplayerVisual({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (reduced || !active) return;
    const id = setInterval(() => setStep((s) => (s + 1) % 4), 1900);
    return () => clearInterval(id);
  }, [active, reduced]);

  const effectiveStep = reduced ? 3 : step;

  const aaravPos = [
    { x: 118, y: 38 },
    { x: 162, y: 62 },
    { x: 140, y: 62 },
    { x: 185, y: 86 },
  ][effectiveStep]!;

  const meeraPos = [
    { x: 155, y: 110 },
    { x: 96, y: 86 },
    { x: 175, y: 110 },
    { x: 122, y: 38 },
  ][effectiveStep]!;

  return (
    <div className="w-full max-w-[540px] rounded-xl border border-white/[0.08] bg-[#0B0B0D] overflow-hidden font-mono text-[11px] sm:text-xs">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/[0.06] bg-white/[0.02]">
        <span className="text-zinc-400 text-[11px]">src/editor.tsx</span>
        <span className="text-zinc-500 text-[10px]">Yjs CRDT</span>
      </div>

      <div className="relative p-3.5 space-y-2 text-zinc-300 leading-tight select-none">
        <div className="flex gap-3">
          <span className="text-zinc-600 w-3 text-right">1</span>
          <span>
            <span className="text-zinc-500">import</span> {'{ syncDoc }'}{' '}
            <span className="text-zinc-500">from</span> <span className="text-zinc-200">&apos;@synq/collab&apos;</span>
          </span>
        </div>

        <div className="flex gap-3 relative">
          <span className="text-zinc-600 w-3 text-right">2</span>
          <span className="relative">
            <span className="text-zinc-500">export function</span>{' '}
            <span className="px-1 rounded bg-white/15 text-white">Room</span>() {'{'}
          </span>
        </div>

        <div className="flex gap-3 relative">
          <span className="text-zinc-600 w-3 text-right">3</span>
          <span className="pl-3">
            <span className="text-zinc-500">const</span> doc = syncDoc(
            <span className="px-1 rounded bg-zinc-400/20 text-zinc-100">
              {effectiveStep >= 2 ? 'roomId, awareness' : 'roomId'}
            </span>
            );
          </span>
        </div>

        <div className="flex gap-3">
          <span className="text-zinc-600 w-3 text-right">4</span>
          <span className="pl-3">
            <span className="text-zinc-500">return</span> {'<Canvas doc={doc} />;'}
          </span>
        </div>

        <div className="flex gap-3">
          <span className="text-zinc-600 w-3 text-right">5</span>
          <span>{'}'}</span>
        </div>

        {/* Cursor: Aarav (crisp white) */}
        <motion.div
          animate={{ x: aaravPos.x, y: aaravPos.y }}
          transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 170, damping: 22 }}
          className="absolute top-0 left-0 pointer-events-none"
        >
          <div className="w-[2px] h-4 bg-white" />
          <div className="px-1.5 py-0.5 rounded-sm bg-white text-[#09090B] text-[9px] font-sans font-semibold whitespace-nowrap -mt-0.5">
            Aarav
          </div>
        </motion.div>

        {/* Cursor: Meera (warm neutral stone) */}
        <motion.div
          animate={{ x: meeraPos.x, y: meeraPos.y }}
          transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 160, damping: 22 }}
          className="absolute top-0 left-0 pointer-events-none"
        >
          <div className="w-[2px] h-4 bg-zinc-400" />
          <div className="px-1.5 py-0.5 rounded-sm bg-zinc-700 text-white border border-white/20 text-[9px] font-sans font-semibold whitespace-nowrap -mt-0.5">
            Meera
          </div>
        </motion.div>
      </div>
    </div>
  );
}

/* ── Card 2: Consensus Merge Scene ── */
function ConsensusVisual({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [approvedCount, setApprovedCount] = useState(0);

  useEffect(() => {
    if (reduced || !active) return;
    const id = setInterval(() => {
      setApprovedCount((c) => (c >= 4 ? 0 : c + 1));
    }, 1150);
    return () => clearInterval(id);
  }, [active, reduced]);

  const count = reduced ? 4 : approvedCount;
  const members = ['AK', 'MR', 'SK', 'JD'];
  const readyToPush = count === 4;

  return (
    <div className="w-full max-w-[260px] rounded-xl border border-white/[0.08] bg-[#0B0B0D] p-4 flex flex-col items-center gap-3.5">
      <div className="flex items-center justify-center gap-2.5">
        {members.map((initials, idx) => {
          const isApproved = idx < count;
          return (
            <div key={initials} className="relative">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center font-mono text-[11px] font-semibold border transition-colors duration-300 ${
                  isApproved
                    ? 'bg-white text-[#09090B] border-white'
                    : 'bg-zinc-900 text-zinc-400 border-white/15'
                }`}
              >
                {initials}
              </div>
              <motion.div
                initial={false}
                animate={{ scale: isApproved ? 1 : 0, opacity: isApproved ? 1 : 0 }}
                transition={{ duration: 0.2 }}
                className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-zinc-950 border border-white flex items-center justify-center"
              >
                <Check size={9} className="text-white" strokeWidth={3} />
              </motion.div>
            </div>
          );
        })}
      </div>

      <div className="text-[11px] font-mono text-zinc-400">
        {count} of 4 approved
      </div>

      <div
        className={`w-full py-2 px-3 rounded-lg text-center text-xs font-medium flex items-center justify-center gap-1.5 border transition-all duration-300 ${
          readyToPush
            ? 'bg-white text-[#09090B] border-white font-semibold'
            : 'bg-white/[0.03] text-zinc-500 border-white/[0.08]'
        }`}
      >
        <GitMerge size={13} />
        <span>Push to GitHub</span>
      </div>
    </div>
  );
}

/* ── Card 3: Integrated Terminal Scene ── */
function TerminalVisual({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [lineStep, setLineStep] = useState(0);

  useEffect(() => {
    if (reduced || !active) return;
    const id = setInterval(() => setLineStep((s) => (s + 1) % 5), 1100);
    return () => clearInterval(id);
  }, [active, reduced]);

  const visibleStep = reduced ? 4 : lineStep;

  return (
    <div className="w-full max-w-[270px] rounded-xl border border-white/[0.08] bg-[#0B0B0D] overflow-hidden font-mono text-[11px]">
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.06] bg-white/[0.02]">
        <div className="flex items-center gap-1.5 text-zinc-400">
          <TerminalIcon size={12} />
          <span>shell</span>
        </div>
        <span className="text-[10px] px-1.5 py-0.5 rounded border border-white/15 text-zinc-300 bg-white/[0.04]">
          isolated sandbox
        </span>
      </div>

      <div className="p-3.5 space-y-1.5 text-zinc-300 min-h-[112px]">
        <motion.div
          animate={{ opacity: visibleStep >= 0 ? 1 : 0 }}
          className="text-zinc-200"
        >
          <span className="text-zinc-500">$ </span>npm install
        </motion.div>
        <motion.div
          animate={{ opacity: visibleStep >= 1 ? 1 : 0 }}
          className="text-zinc-500"
        >
          packages installed cleanly
        </motion.div>
        <motion.div
          animate={{ opacity: visibleStep >= 2 ? 1 : 0 }}
          className="text-zinc-200"
        >
          <span className="text-zinc-500">$ </span>npm run dev
        </motion.div>
        <motion.div
          animate={{ opacity: visibleStep >= 3 ? 1 : 0 }}
          className="text-white"
        >
          ✓ ready on port 3000
        </motion.div>
      </div>
    </div>
  );
}

/* ── Card 4: Voice Chat Scene ── */
function VoiceVisual({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [speakerIdx, setSpeakerIdx] = useState(0);

  useEffect(() => {
    if (reduced || !active) return;
    const id = setInterval(() => setSpeakerIdx((i) => (i + 1) % 3), 2000);
    return () => clearInterval(id);
  }, [active, reduced]);

  const currentSpeaker = reduced ? 1 : speakerIdx;
  const peers = ['AK', 'MR', 'SK'];
  const bars = [0.45, 0.9, 0.6, 1, 0.55, 0.8];

  return (
    <div className="flex flex-col items-center justify-center gap-5">
      <div className="flex items-center justify-center gap-4">
        {peers.map((label, idx) => {
          const isSpeaking = currentSpeaker === idx;
          return (
            <div key={label} className="relative flex items-center justify-center">
              {isSpeaking && !reduced && active && (
                <>
                  <motion.span
                    animate={{ scale: [1, 1.55], opacity: [0.45, 0] }}
                    transition={{ duration: 1.5, repeat: Infinity, ease: 'easeOut' }}
                    className="absolute inset-0 rounded-full border border-white/40 pointer-events-none"
                  />
                  <motion.span
                    animate={{ scale: [1, 1.85], opacity: [0.25, 0] }}
                    transition={{ duration: 1.5, delay: 0.4, repeat: Infinity, ease: 'easeOut' }}
                    className="absolute inset-0 rounded-full border border-white/25 pointer-events-none"
                  />
                </>
              )}
              <div
                className={`relative z-10 w-11 h-11 rounded-full flex items-center justify-center font-mono text-xs font-semibold border transition-all duration-300 ${
                  isSpeaking
                    ? 'bg-white text-[#09090B] border-white scale-105'
                    : 'bg-[#0B0B0D] text-zinc-400 border-white/15'
                }`}
              >
                {label}
              </div>
              {isSpeaking && (
                <div className="absolute -bottom-1 -right-1 z-20 w-4 h-4 rounded-full bg-[#0B0B0D] border border-white flex items-center justify-center">
                  <Mic size={9} className="text-white" />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Waveform */}
      <div className="flex items-center gap-1 h-6 px-3 py-1 rounded-full border border-white/[0.08] bg-[#0B0B0D]">
        {bars.map((height, idx) => (
          <motion.span
            key={idx}
            animate={
              active && !reduced
                ? { scaleY: [0.35, height, 0.4] }
                : { scaleY: height * 0.7 }
            }
            transition={
              active && !reduced
                ? { duration: 0.8, delay: idx * 0.1, repeat: Infinity, repeatType: 'reverse' }
                : { duration: 0 }
            }
            style={{ originY: 0.5 }}
            className="w-[2px] h-4 rounded-full bg-white/80"
          />
        ))}
      </div>
    </div>
  );
}

/* ── Card 5: AI Assistant Scene ── */
function AiAssistantVisual({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [stage, setStage] = useState(0);

  useEffect(() => {
    if (reduced || !active) return;
    const id = setInterval(() => setStage((s) => (s + 1) % 4), 1300);
    return () => clearInterval(id);
  }, [active, reduced]);

  const currentStage = reduced ? 3 : stage;

  return (
    <div className="w-full max-w-[270px] rounded-xl border border-white/[0.08] bg-[#0B0B0D] p-3.5 space-y-2.5 text-[11px]">
      <div className="rounded-lg bg-white/[0.04] border border-white/[0.06] px-2.5 py-1.5 text-zinc-300">
        Add /health endpoint to app.py
      </div>

      <motion.div
        animate={{ opacity: currentStage >= 1 ? 1 : 0.25 }}
        className="text-zinc-400 leading-snug"
      >
        Added a FastAPI health check route and updated the file.
      </motion.div>

      <motion.div
        animate={{ opacity: currentStage >= 2 ? 1 : 0, y: currentStage >= 2 ? 0 : 4 }}
        className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 font-mono text-[10px]"
      >
        <span className="text-zinc-300 truncate">write_file src/app.py</span>
        <Check size={12} className="text-white shrink-0" />
      </motion.div>

      <motion.div
        animate={{ opacity: currentStage >= 3 ? 1 : 0, y: currentStage >= 3 ? 0 : 4 }}
        className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1.5 text-[10px] font-mono text-white"
      >
        <FileCode2 size={12} className="text-zinc-300 shrink-0" />
        <span className="truncate">src/app.py · saved</span>
      </motion.div>
    </div>
  );
}

export function BentoMonochrome() {
  return (
    <div className="w-full max-w-[1100px] mx-auto">
      <div className="text-center max-w-2xl mx-auto mb-12">
        <span className="font-mono text-[11px] uppercase tracking-[0.22em] text-zinc-400 block mb-3">
          WORKSPACE FEATURES
        </span>
        <h2 className="font-display text-2xl sm:text-3xl md:text-4xl font-semibold tracking-tight text-white mb-3">
          Code, talk, review and merge, all in one browser tab
        </h2>
        <p className="font-landing text-sm sm:text-base text-zinc-400">
          Built for teams shipping together in isolated cloud sandboxes.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
        <BentoCardShell
          className="md:col-span-2 lg:col-span-4 lg:h-[340px]"
          title="Multiplayer Editor"
          description="Everyone edits the same file at once. Live cursors show who is where, and every edit merges automatically."
        >
          {(active, reduced) => <MultiplayerVisual active={active} reduced={reduced} />}
        </BentoCardShell>

        <BentoCardShell
          className="md:col-span-1 lg:col-span-2 lg:h-[340px]"
          title="Consensus Merge"
          description="Code reaches GitHub only when every teammate approves. No rogue pushes."
        >
          {(active, reduced) => <ConsensusVisual active={active} reduced={reduced} />}
        </BentoCardShell>

        <BentoCardShell
          className="md:col-span-1 lg:col-span-2 lg:h-[380px]"
          title="Integrated Terminal"
          description="A full terminal in an isolated cloud sandbox, shared with your whole team. Nothing to install."
        >
          {(active, reduced) => <TerminalVisual active={active} reduced={reduced} />}
        </BentoCardShell>

        <BentoCardShell
          className="md:col-span-1 lg:col-span-2 lg:h-[380px]"
          title="Voice Chat"
          description="Talk while you build. Voice channels are built in, so no tab switching."
        >
          {(active, reduced) => <VoiceVisual active={active} reduced={reduced} />}
        </BentoCardShell>

        <BentoCardShell
          className="md:col-span-1 lg:col-span-2 lg:h-[380px]"
          title="AI Assistant"
          description="Ask about your project and let the assistant read and edit files while your team watches."
        >
          {(active, reduced) => <AiAssistantVisual active={active} reduced={reduced} />}
        </BentoCardShell>
      </div>
    </div>
  );
}
