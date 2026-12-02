'use client';

import { useState, useEffect } from 'react';
import { Laptop } from 'lucide-react';

type NodeId = 'yjs' | 'supabase' | 'livekit' | 'docker' | 'monaco';

interface OrbitalNode {
  id: NodeId;
  label: string;
  icon: string | React.ReactNode;
  angleDeg: number;
  radius: number;
  title: string;
  desc: string;
}

const NODES: OrbitalNode[] = [
  { id: 'yjs', label: 'Yjs', icon: <span className="font-mono font-bold text-lg">Y</span>, angleDeg: 270, radius: 210, title: 'Yjs CRDTs', desc: 'Conflict-free real-time sync across every editor simultaneously.' },
  { id: 'supabase', label: 'Supabase', icon: <span className="font-mono font-bold text-sm">DB</span>, angleDeg: 342, radius: 210, title: 'Supabase Realtime', desc: 'Presence, voting, and project state updates broadcast in real time.' },
  { id: 'livekit', label: 'LiveKit', icon: <span className="font-mono font-bold text-sm">AV</span>, angleDeg: 54, radius: 210, title: 'LiveKit WebRTC', desc: 'Built-in voice channels with zero tab switching required.' },
  { id: 'docker', label: 'E2B', icon: <span className="font-mono font-bold text-sm">VM</span>, angleDeg: 126, radius: 210, title: 'Cloud Sandboxes', desc: 'Isolated cloud sandboxes per project with terminal and live previews.' },
  { id: 'monaco', label: 'Monaco', icon: <span className="font-mono font-bold text-sm">{'>_'}</span>, angleDeg: 198, radius: 210, title: 'Monaco + xterm.js', desc: 'Full code editor and bash terminal, shared across your whole team.' },
];

export function OrbitalSection() {
  const [activeNode, setActiveNode] = useState<NodeId | null>(null);

  const toggle = (id: NodeId) => {
    setActiveNode(prev => prev === id ? null : id);
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.orbital-node') && !target.closest('.orbital-card')) {
        setActiveNode(null);
      }
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  const toRad = (deg: number) => (deg * Math.PI) / 180;

  return (
    <section id="foundation" className="relative w-full max-w-7xl mx-auto px-6 py-32 flex flex-col items-center z-10">
      <div className="aos text-zinc-400 text-xs font-semibold tracking-[0.2em] mb-6 inline-flex items-center gap-2 font-mono">
        <span className="bg-white w-[6px] h-[6px] rounded-full inline-block" />
        FOUNDATION
      </div>
      <h2 className="aos d1 font-display text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight text-center leading-tight mb-6">
        Built on a rock-solid stack
      </h2>
      <p className="aos d2 text-white/50 text-base md:text-xl max-w-2xl text-center mb-32 font-light">
        Every technology was chosen for one reason: it works at 3am during a hackathon.
      </p>

      {/* Orbital Arena */}
      <div className="relative w-full max-w-[600px] aspect-square flex items-center justify-center mt-10 mb-20 perspective-1000">
        
        {/* Giant rotating ring */}
        <div className="absolute inset-8 rounded-full border border-white/15 animate-[spin_40s_linear_infinite_reverse]" />
        
        {/* Subtle radial */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.06)_0%,transparent_55%)] pointer-events-none" />

        {/* Center Node */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 rounded-full bg-[#09090B] border border-white/30 flex items-center justify-center z-20">
          <Laptop className="w-8 h-8 text-white" />
        </div>

        {/* Orbiting Nodes */}
        {NODES.map(node => {
          const rad = toRad(node.angleDeg);
          const xOffset = Math.cos(rad) * 45;
          const yOffset = Math.sin(rad) * 45;
          const isActive = activeNode === node.id;

          return (
            <div
              key={node.id}
              className={`orbital-node absolute w-16 h-16 -ml-8 -mt-8 rounded-full flex flex-col items-center justify-center cursor-pointer transition-all duration-300 backdrop-blur-md border ${
                isActive 
                  ? 'bg-white text-[#09090B] border-white scale-110 z-50' 
                  : 'bg-[#111113] text-white border-white/20 hover:bg-white/10 hover:border-white/50 hover:scale-105 z-30'
              }`}
              style={{
                left: `${50 + xOffset}%`,
                top: `${50 + yOffset}%`,
              }}
              onMouseEnter={() => setActiveNode(node.id)}
              onMouseLeave={() => setActiveNode(null)}
            >
              <div className="text-xl mb-0.5">{node.icon}</div>
              <div className={`absolute -bottom-7 whitespace-nowrap text-xs font-medium tracking-wider transition-opacity duration-300 ${isActive ? 'text-white opacity-100' : 'text-white/50'}`}>
                {node.label}
              </div>

              {isActive && (
                <div className="orbital-card absolute left-1/2 -translate-x-1/2 top-full mt-4 w-[200px] sm:w-64 bg-black/90 backdrop-blur-xl border border-white/20 rounded-xl p-4 sm:p-5 shadow-2xl text-left cursor-default">
                  <h4 className="text-white font-bold text-base sm:text-lg mb-1 sm:mb-2">{node.title}</h4>
                  <p className="text-white/60 text-xs sm:text-sm font-light leading-relaxed">{node.desc}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
