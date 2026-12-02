"use client";

import React, { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import { Terminal, Maximize2, Minimize2, X, Loader2 } from 'lucide-react';
import { useTerminal } from '@/features/ide/useTerminal';
import 'xterm/css/xterm.css';

interface FloatingTerminalProps {
  projectId: string;
  isVisible?: boolean;
  onClose?: () => void;
}

export const FloatingTerminal: React.FC<FloatingTerminalProps> = ({ projectId, isVisible = true, onClose }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const isInitialisedRef = useRef(false);
  
  const [isMaximized, setIsMaximized] = useState(false);

  // Use our real, existing Docker container websocket hook
  const { status, sendData, sendResize, onData } = useTerminal(projectId);

  useEffect(() => {
    if (!containerRef.current || isInitialisedRef.current) return;
    isInitialisedRef.current = true;

    const term = new XTerm({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontSize: 13,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace",
      theme: {
        background: 'transparent',
        foreground: '#4ade80',
        cursor: '#6366f1',
      },
      allowTransparency: true,
      scrollback: 10000,
      convertEol: true, // Prevent raw \r\n from causing double newlines
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);

    // Defer open() until the DOM has painted the container to get real pixel dimensions
    const mountTimeout = setTimeout(() => {
      if (!containerRef.current) return;

      term.open(containerRef.current);
      xtermRef.current = term;
      fitAddonRef.current = fitAddon;

      // Use ResizeObserver to detect the container's REAL width after layout,
      // then fit. This is the definitive fix for the "backspace jumps line" bug
      // which is caused by xterm computing columns against a 0px-wide container.
      const ro = new ResizeObserver(() => {
        requestAnimationFrame(() => {
          try {
            fitAddon.fit();
            sendResize(term.cols, term.rows);
          } catch (e) { /* safe */ }
        });
      });
      ro.observe(containerRef.current);

      // Trigger one fit immediately too in case ResizeObserver fires late
      requestAnimationFrame(() => {
        try {
          fitAddon.fit();
          sendResize(term.cols, term.rows);
        } catch (e) { /* safe */ }
      });

      return () => ro.disconnect();
    }, 150);

    const onDataDisposable = term.onData((data) => {
      sendData(data);
    });

    onData((text) => {
      term.write(text);
    });

    return () => {
      clearTimeout(mountTimeout);
      onDataDisposable.dispose();
      term.dispose();
      isInitialisedRef.current = false;
    };
  }, [sendData, sendResize, onData]);

  // Handle resizing dynamically when the window OR the maximized state changes
  useEffect(() => {
    let rafId: number;
    
    const handleResize = () => {
      try {
        if (fitAddonRef.current && xtermRef.current) {
          fitAddonRef.current.fit();
          sendResize(xtermRef.current.cols, xtermRef.current.rows);
          // Auto-scroll to bottom helps prevent clipping visually
          xtermRef.current.scrollToBottom();
        }
      } catch (e) {
        // Safe catch
      }
    };
    
    // We wait 350ms to let the flex-box / width transition finish animating
    // Before computing the new grid columns for xterm.js
    const timer = setTimeout(() => {
      rafId = requestAnimationFrame(handleResize);
    }, 350); 
    
    const debouncedResize = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(handleResize);
    };

    window.addEventListener('resize', debouncedResize);
    
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', debouncedResize);
    };
  }, [sendResize, isMaximized]);

  // ── "Magic Bridge" for Smart Run button ────────────────────────
  useEffect(() => {
    const handleInjection = (e: Event) => {
      const customEvent = e as CustomEvent;
      const command = customEvent.detail;
      
      // Inject the command directly into the active WebSocket connection!
      sendData(command);
      
      // Auto-maximize the terminal if it's not already, so they can see the output
      setIsMaximized(true);
    };

    window.addEventListener('inject-terminal-command', handleInjection);
    return () => window.removeEventListener('inject-terminal-command', handleInjection);
  }, [sendData]);

  return (
    <>
      {/* Custom CSS to elegantly style the underlying xterm.js scrollbar instead of native white blocks */}
      <style dangerouslySetInnerHTML={{__html: `
        .xterm .xterm-viewport::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }
        .xterm .xterm-viewport::-webkit-scrollbar-track {
          background: rgba(0, 0, 0, 0.2);
          border-radius: 4px;
        }
        .xterm .xterm-viewport::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.15);
          border-radius: 4px;
        }
        .xterm .xterm-viewport::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.3);
        }
      `}} />
      
      <div 
        className={`absolute z-30 transition-all duration-200 ${
          !isVisible 
            ? 'bottom-3 right-3 w-auto h-auto rounded cursor-pointer'
            : isMaximized 
              ? 'inset-3 md:left-[260px] w-auto h-auto bg-[var(--panel)] border border-[var(--border)] rounded-md flex flex-col' 
              : 'bottom-3 right-3 w-[calc(100vw-1.5rem)] md:w-[540px] h-[280px] md:h-[320px] max-w-full bg-[var(--panel)] border border-[var(--border)] rounded-md flex flex-col'
        }`}
        onClick={() => {
          if (!isVisible && onClose) {
             window.dispatchEvent(new CustomEvent('inject-terminal-command', { detail: '' }));
          }
        }}
      >
        {/* Minimized Pill View */}
        {!isVisible && (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-[var(--panel)] border border-[var(--border)] rounded text-[12px] font-medium text-[var(--text)] hover:border-[var(--accent)]">
            <Terminal size={13} className={status === 'connected' ? 'text-[var(--accent)]' : 'text-[var(--muted)]'} />
            <span>Console</span>
            <span className={`w-1.5 h-1.5 rounded-full ${status === 'connected' ? 'bg-[var(--accent)]' : status === 'connecting' || status === 'reconnecting' ? 'bg-[var(--warning)] animate-pulse' : 'bg-[var(--danger)]'}`} />
          </div>
        )}

        {/* Terminal Header (Full View) */}
        {isVisible && (
          <div className="h-9 flex items-center justify-between px-3 border-b border-[var(--border)] bg-[var(--raised)] shrink-0">
          <div className="flex items-center gap-2">
            <Terminal size={13} className="text-[var(--muted)]" />
            <span className="text-[12px] font-medium text-[var(--text)]">Console</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-[12px] font-mono text-[var(--muted)]">
               {status === 'connected' ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]"></span>
                    <span>active</span>
                  </>
               ) : status === 'reconnecting' ? (
                  <>
                    <Loader2 size={11} className="text-[var(--warning)] animate-spin" />
                    <span>reconnecting</span>
                  </>
               ) : status === 'connecting' ? (
                  <>
                    <Loader2 size={11} className="text-[var(--warning)] animate-spin" />
                    <span>connecting</span>
                  </>
               ) : (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--danger)]"></span>
                    <span>disconnected</span>
                  </>
               )}
            </div>
            
            <button 
              type="button"
              onClick={() => setIsMaximized(!isMaximized)} 
              className="p-1 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)]"
              title={isMaximized ? "Restore Size" : "Maximize Console"}
              aria-label={isMaximized ? "Restore Size" : "Maximize Console"}
            >
              {isMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
            <button 
              type="button"
              onClick={onClose}
              className="p-1 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)]"
              title="Collapse Console"
              aria-label="Collapse Console"
            >
              <X size={14} />
            </button>
          </div>
        </div>
        )}
        
        {/* Terminal Content Box */}
        <div className={`flex-1 p-2 pl-3 bg-[var(--bg)] relative overflow-hidden ${!isVisible ? 'hidden' : ''}`}>
           <div ref={containerRef} className="w-full h-full" />
        </div>
      </div>
    </>
  );
};
