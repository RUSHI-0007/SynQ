'use client';

import { RainbowButton } from '@/components/ui/rainbow-button';

export function CTASection({ onCtaClick }: { onCtaClick: () => void }) {
  return (
    <section id="cta" className="relative w-full max-w-7xl mx-auto px-6 py-32 flex flex-col items-center z-10 border-t border-white/[0.06]">
      <div className="relative z-10 flex flex-col items-center text-center w-full max-w-3xl">
        <div className="aos text-2xl font-bold tracking-[0.2em] font-display text-white mb-12">
          SYN<span className="text-white/50">Q</span>
        </div>
        
        <h2 className="aos d1 text-3xl sm:text-4xl md:text-5xl lg:text-7xl font-bold tracking-tight text-center leading-[0.95] mb-8">
          Ready to ship<br />without the chaos?
        </h2>
        
        <p className="aos d2 text-white/50 text-base md:text-xl max-w-xl text-center mb-12 font-light">
          Built for 24-hour hackathons. Shipped at ETHGlobal, HackMIT, and college fests across India.
        </p>

        <div className="aos d3 flex flex-col sm:flex-row gap-4">
          <RainbowButton onClick={onCtaClick}>
            Start a Sandbox &rarr;
          </RainbowButton>
          <RainbowButton href="#foundation" variant="secondary">
            View Docs
          </RainbowButton>
        </div>
      </div>
    </section>
  );
}
