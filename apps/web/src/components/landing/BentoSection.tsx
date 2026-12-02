'use client';

import { useRef } from 'react';
import { ArrowRight, GitMerge, Mic, Rocket, Scale } from 'lucide-react';

export function BentoSection() {
  const cardsRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cardsRef.current) return;
    for (const card of Array.from(cardsRef.current.children) as HTMLElement[]) {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      card.style.setProperty('--mouse-x', `${x}px`);
      card.style.setProperty('--mouse-y', `${y}px`);
    }
  };

  return (
    <section id="capabilities" className="relative w-full max-w-[1100px] mx-auto px-6 py-28 flex flex-col items-center z-10 font-landing">
      <div className="aos text-zinc-400 text-xs font-mono font-semibold tracking-[0.22em] mb-5 inline-flex items-center gap-2">
        <span className="bg-white w-[6px] h-[6px] rounded-full inline-block" />
        CAPABILITIES
      </div>
      <h2 className="aos d1 font-display text-3xl md:text-5xl font-semibold tracking-tight text-center leading-tight mb-5 text-white">
        All-in-one platform capabilities
      </h2>
      <p className="aos d2 text-zinc-400 text-base md:text-lg max-w-2xl text-center mb-16">
        Your entire team, one sandbox, full visibility — with zero environment setup.
      </p>

      {/* Grid — monochrome black & white GitFolio style */}
      <div
        ref={cardsRef}
        onMouseMove={handleMouseMove}
        className="w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 auto-rows-[minmax(17rem,auto)]"
      >
        {/* Col 1: Rows 1-2 (Yjs) */}
        <div className="aos flex flex-col justify-start rounded-[20px] border border-white/[0.08] bg-[#111113] p-7 relative overflow-hidden group md:col-span-1 md:row-span-2 transition-colors duration-300 hover:border-white/20">
          <div className="hidden lg:block absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-[radial-gradient(circle_at_var(--mouse-x)_var(--mouse-y),rgba(255,255,255,0.06)_0px,transparent_280px)] pointer-events-none" />

          <div className="relative z-10 flex flex-col h-full">
            <span className="font-mono text-2xl font-bold text-white mb-5 tracking-tight">Yjs</span>
            <h3 className="font-display text-xl font-semibold mb-2.5 tracking-tight text-white">
              Real-time Collaboration
            </h3>
            <p className="text-zinc-400 leading-relaxed text-sm mb-8">
              CRDTs keep every open editor synchronized automatically with live presence cursors per teammate and conflict-free merges.
            </p>

            <div className="mt-auto mb-6 bg-[#0B0B0D] border border-white/[0.08] rounded-xl p-4">
              <div className="flex justify-between gap-3 font-mono">
                <div>
                  <div className="text-sm font-semibold text-white">CRDT</div>
                  <div className="text-[10px] text-zinc-500 uppercase tracking-widest mt-1">State sync</div>
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">Live</div>
                  <div className="text-[10px] text-zinc-500 uppercase tracking-widest mt-1">Presence</div>
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">Zero</div>
                  <div className="text-[10px] text-zinc-500 uppercase tracking-widest mt-1">Conflicts</div>
                </div>
              </div>
            </div>

            <a href="#platform" className="text-zinc-200 text-sm font-medium hover:text-white transition-colors inline-flex items-center gap-1.5 group-hover:gap-2.5">
              Explore Editor <ArrowRight size={14} />
            </a>
          </div>
        </div>

        {/* Col 1: Row 3 (Consensus) */}
        <div className="aos d1 flex flex-col justify-start rounded-[20px] border border-white/[0.08] bg-[#111113] p-7 relative overflow-hidden group md:col-span-1 md:row-span-1 transition-colors duration-300 hover:border-white/20">
          <div className="hidden lg:block absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-[radial-gradient(circle_at_var(--mouse-x)_var(--mouse-y),rgba(255,255,255,0.06)_0px,transparent_280px)] pointer-events-none" />
          <div className="relative z-10 flex flex-col h-full">
            <Scale size={20} className="text-zinc-300 mb-4" />
            <h3 className="font-display text-lg font-semibold mb-2 tracking-tight text-white">
              Consensus Merge
            </h3>
            <p className="text-zinc-400 leading-relaxed text-sm mb-4">
              Code ships to GitHub only when every teammate approves the change. No rogue pushes ever.
            </p>
            <a href="#platform" className="mt-auto text-zinc-200 text-sm font-medium hover:text-white transition-colors inline-flex items-center gap-1.5 group-hover:gap-2.5">
              Learn Workflow <ArrowRight size={14} />
            </a>
          </div>
        </div>

        {/* Col 2: Row 1-2 (Monochrome Featured Card) */}
        <div className="aos d1 flex flex-col justify-center rounded-[20px] border border-white/20 p-7 relative overflow-hidden group md:col-span-2 lg:col-span-1 lg:row-span-2 bg-white text-[#09090B] text-center lg:text-left self-stretch transition-colors duration-300">
          <div className="relative z-10 flex flex-col h-full items-center lg:items-start justify-center">
            <Rocket size={22} className="text-[#09090B] mb-5" />
            <h3 className="font-display text-2xl lg:text-[26px] font-bold mb-3 tracking-tight leading-tight text-[#09090B]">
              Your world, simplified in one sandbox.
            </h3>
            <p className="text-zinc-700 leading-relaxed text-sm mb-6 max-w-xs">
              Full visibility across your team&apos;s code, isolated cloud sandboxes, and merges — with zero local setup required.
            </p>
            <a
              href="#platform"
              className="mt-1 bg-[#09090B] text-white px-5 py-2.5 rounded-full text-sm font-semibold hover:bg-zinc-800 transition-colors inline-flex items-center justify-center gap-2 w-max mx-auto lg:mx-0"
            >
              Discover Synq <ArrowRight size={14} />
            </a>
          </div>
        </div>

        {/* Col 3: Row 1 (Voice) */}
        <div className="aos d1 flex flex-col justify-start rounded-[20px] border border-white/[0.08] bg-[#111113] p-7 relative overflow-hidden group md:col-span-1 md:row-span-1 transition-colors duration-300 hover:border-white/20">
          <div className="hidden lg:block absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-[radial-gradient(circle_at_var(--mouse-x)_var(--mouse-y),rgba(255,255,255,0.06)_0px,transparent_280px)] pointer-events-none" />
          <div className="relative z-10 flex flex-col h-full">
            <Mic size={20} className="text-zinc-300 mb-4" />
            <h3 className="font-display text-lg font-semibold mb-2 tracking-tight text-white">
              Built-in Voice
            </h3>
            <p className="text-zinc-400 leading-relaxed text-sm mb-4">
              Audio channels live right inside the workspace sidebar so teammates stay connected without leaving the code.
            </p>
            <a href="#platform" className="mt-auto text-zinc-200 text-sm font-medium hover:text-white transition-colors inline-flex items-center gap-1.5 group-hover:gap-2.5">
              Voice Channels <ArrowRight size={14} />
            </a>
          </div>
        </div>

        {/* Bottom Row: Merge Feed */}
        <div className="aos d2 flex flex-col justify-start rounded-[20px] border border-white/[0.08] bg-[#111113] p-7 relative overflow-hidden group md:col-span-2 md:row-span-1 transition-colors duration-300 hover:border-white/20">
          <div className="hidden lg:block absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-[radial-gradient(circle_at_var(--mouse-x)_var(--mouse-y),rgba(255,255,255,0.06)_0px,transparent_280px)] pointer-events-none" />
          <div className="relative z-10 flex flex-col md:flex-row h-full gap-8">
            <div className="flex flex-col flex-1 min-w-0">
              <div className="mb-4 font-mono text-[10px] tracking-widest uppercase text-zinc-500">
                Merge Activity
              </div>
              <div className="flex flex-col gap-2.5">
                {[
                  { init: 'RK', name: 'rushi.k', action: 'proposed merge', status: 'PENDING', pill: 'bg-white/[0.06] text-zinc-300 border border-white/15' },
                  { init: 'AM', name: 'ayaan.m', action: 'approved', status: 'APPROVED', pill: 'bg-white text-[#09090B]' },
                  { init: 'SK', name: 'shruti.k', action: 'reviewing', status: '', pill: '' },
                ].map((r, i) => (
                  <div key={i} className="flex items-center gap-3 bg-[#0B0B0D] border border-white/[0.06] px-3 py-2.5 rounded-lg">
                    <div className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-mono font-bold bg-zinc-800 text-white border border-white/10">
                      {r.init}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-zinc-200 text-xs font-medium">{r.name}</span>
                      <span className="text-zinc-500 text-[11px]">{r.action}</span>
                    </div>
                    {r.status && (
                      <div className={`ml-auto text-[9px] px-2 py-0.5 rounded font-mono font-semibold tracking-wider ${r.pill}`}>
                        {r.status}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="hidden md:block w-px bg-white/[0.08] self-stretch" />

            <div className="flex flex-col flex-1 justify-center min-w-0">
              <GitMerge size={20} className="text-zinc-300 mb-3" />
              <h3 className="font-display text-lg font-semibold tracking-tight leading-tight mb-2 text-white">
                Consensus works like your best reviewer — automatically.
              </h3>
              <p className="text-zinc-400 leading-relaxed text-sm mb-4">
                Changes push only when everyone signs off, keeping your main branch clean.
              </p>
              <a href="#platform" className="text-zinc-200 text-sm font-medium hover:text-white transition-colors inline-flex items-center gap-1.5 group-hover:gap-2.5">
                See Workflow <ArrowRight size={14} />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
