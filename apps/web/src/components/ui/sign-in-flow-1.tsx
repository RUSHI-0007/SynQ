"use client";

import React, { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { useSignIn } from "@clerk/nextjs";
import { Check, X } from "lucide-react";

interface SignInPageProps {
  className?: string;
  onClose?: () => void;
}

export const SignInPage = ({ className, onClose }: SignInPageProps) => {
  const { signIn, setActive, isLoaded } = useSignIn();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"email" | "code" | "success">("email");
  const [code, setCode] = useState(["", "", "", "", "", ""]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const codeInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !isLoaded) return;
    setLoading(true);
    setError(null);
    try {
      await signIn!.create({ strategy: "email_code", identifier: email });
      setStep("code");
    } catch (err: any) {
      setError(err?.errors?.[0]?.message ?? "Failed to send code. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (step === "code") setTimeout(() => codeInputRefs.current[0]?.focus(), 300);
  }, [step]);

  const handleCodeChange = async (index: number, value: string) => {
    if (!/^[0-9]?$/.test(value)) return;
    const newCode = [...code];
    newCode[index] = value;
    setCode(newCode);
    if (value && index < 5) codeInputRefs.current[index + 1]?.focus();
    if (newCode.every((d) => d.length === 1)) {
      await verifyCode(newCode.join(""));
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !code[index] && index > 0) {
      codeInputRefs.current[index - 1]?.focus();
    }
  };

  const verifyCode = async (otp: string) => {
    if (!isLoaded || !signIn) return;
    setLoading(true);
    setError(null);
    try {
      const result = await signIn.attemptFirstFactor({ strategy: "email_code", code: otp });
      if (result.status === "complete") {
        await setActive!({ session: result.createdSessionId });
        setStep("success");
        setTimeout(() => router.push("/dashboard"), 1200);
      } else {
        setError("Verification incomplete. Please try again.");
      }
    } catch (err: any) {
      setError(err?.errors?.[0]?.message ?? "Invalid code. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyClick = async () => {
    await verifyCode(code.join(""));
  };

  const handleResend = async () => {
    if (!isLoaded || !signIn) return;
    setCode(["", "", "", "", "", ""]);
    setError(null);
    try {
      await signIn.create({ strategy: "email_code", identifier: email });
    } catch (err: any) {
      setError(err?.errors?.[0]?.message ?? "Failed to resend code.");
    }
  };

  const handleOAuth = async (strategy: "oauth_google" | "oauth_github") => {
    if (!isLoaded || !signIn) return;
    try {
      await signIn.authenticateWithRedirect({
        strategy,
        redirectUrl: "/sso-callback",
        redirectUrlComplete: "/dashboard",
      });
    } catch (err: any) {
      setError(err?.errors?.[0]?.message ?? "OAuth sign-in failed.");
    }
  };

  const handleBackClick = () => {
    setStep("email");
    setCode(["", "", "", "", "", ""]);
    setError(null);
  };

  return (
    <div
      className={cn(
        "fixed inset-0 z-[9999] bg-[#09090B] text-white font-landing flex items-center justify-center p-4 sm:p-8 overflow-y-auto",
        className
      )}
    >
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in"
          className="fixed top-5 right-6 z-50 w-9 h-9 rounded-lg border border-white/10 bg-[#141416] text-zinc-400 hover:text-white hover:border-white/25 flex items-center justify-center transition-colors"
        >
          <X size={18} />
        </button>
      )}

      <div className="w-full max-w-[960px] grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-center my-auto">
        {/* Left column — Form */}
        <div className="w-full max-w-[380px] mx-auto lg:mx-0">
          {/* Minimal monochrome SYNQ mark */}
          <div className="flex items-center gap-2.5 mb-7">
            <div className="w-6 h-6 rounded-md bg-white text-[#09090B] flex items-center justify-center font-mono font-bold text-xs">
              S
            </div>
            <span className="font-display text-sm font-bold tracking-[0.2em] text-white">SYNQ</span>
          </div>

          <AnimatePresence mode="wait">
            {step === "email" && (
              <motion.div
                key="email"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
              >
                <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-white mb-2">
                  Welcome back!
                </h1>
                <p className="text-sm text-zinc-400 leading-relaxed mb-7">
                  Build, talk, review, and merge with your team in one shared cloud sandbox.
                </p>

                <form onSubmit={handleEmailSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="synq-signin-email"
                      className="block text-xs font-medium text-zinc-300 mb-1.5"
                    >
                      Email
                    </label>
                    <input
                      id="synq-signin-email"
                      type="email"
                      placeholder="you@domain.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="w-full rounded-lg border border-white/[0.08] bg-[#18181B] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30 transition-colors"
                    />
                  </div>

                  {error && <p className="text-red-400 text-xs">{error}</p>}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-[#222226] hover:bg-white hover:text-[#09090B] text-white border border-white/[0.08] py-2.5 px-4 text-sm font-medium transition-colors flex items-center justify-center disabled:opacity-50"
                  >
                    {loading ? (
                      <span className="w-4 h-4 border-2 border-zinc-400 border-t-white rounded-full animate-spin" />
                    ) : (
                      "Continue with Email"
                    )}
                  </button>
                </form>

                <div className="flex items-center gap-3 my-5">
                  <div className="h-px bg-white/[0.08] flex-1" />
                  <span className="text-xs text-zinc-500">or</span>
                  <div className="h-px bg-white/[0.08] flex-1" />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleOAuth("oauth_google")}
                    className="h-11 rounded-lg border border-white/[0.08] bg-[#161618] hover:bg-[#1E1E22] hover:border-white/20 flex items-center justify-center gap-2 text-xs font-medium text-zinc-200 transition-colors"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285f4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34a853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#fbbc05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                      />
                      <path
                        fill="#ea4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    <span>Google</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOAuth("oauth_github")}
                    className="h-11 rounded-lg border border-white/[0.08] bg-[#161618] hover:bg-[#1E1E22] hover:border-white/20 flex items-center justify-center gap-2 text-xs font-medium text-zinc-200 transition-colors"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="white" aria-hidden="true">
                      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
                    </svg>
                    <span>GitHub</span>
                  </button>
                </div>
              </motion.div>
            )}

            {step === "code" && (
              <motion.div
                key="code"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
                className="space-y-5"
              >
                <div>
                  <h1 className="font-display text-2xl font-bold text-white mb-1.5">
                    Check your email
                  </h1>
                  <p className="text-sm text-zinc-400">
                    Enter the 6-digit code sent to <span className="text-zinc-200">{email}</span>
                  </p>
                </div>

                <div className="flex justify-between gap-2">
                  {code.map((digit, i) => (
                    <input
                      key={i}
                      ref={(el) => {
                        codeInputRefs.current[i] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      onChange={(e) => handleCodeChange(i, e.target.value)}
                      onKeyDown={(e) => handleKeyDown(i, e)}
                      className="w-12 h-12 rounded-lg border border-white/[0.1] bg-[#18181B] text-center font-mono text-lg text-white focus:outline-none focus:border-white/40"
                    />
                  ))}
                </div>

                {error && <p className="text-red-400 text-xs">{error}</p>}

                <button
                  type="button"
                  onClick={handleResend}
                  className="text-xs text-zinc-400 hover:text-white transition-colors"
                >
                  Resend verification code
                </button>

                <div className="flex gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleBackClick}
                    className="rounded-lg border border-white/[0.1] bg-[#161618] px-4 py-2.5 text-sm font-medium text-zinc-300 hover:text-white transition-colors"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleVerifyClick}
                    disabled={!code.every((d) => d !== "") || loading}
                    className="flex-1 rounded-lg bg-white text-[#09090B] font-semibold py-2.5 text-sm hover:bg-zinc-200 disabled:bg-[#222226] disabled:text-zinc-500 transition-colors"
                  >
                    {loading ? "Verifying..." : "Verify & Continue"}
                  </button>
                </div>
              </motion.div>
            )}

            {step === "success" && (
              <motion.div
                key="success"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4 py-8"
              >
                <div className="w-12 h-12 rounded-full bg-white text-[#09090B] flex items-center justify-center">
                  <Check size={22} strokeWidth={2.5} />
                </div>
                <h1 className="font-display text-2xl font-bold text-white">You&apos;re in</h1>
                <p className="text-sm text-zinc-400">Opening your SYNQ dashboard...</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right column — Editorial monochrome showcase card */}
        <div className="hidden lg:flex relative h-[480px] rounded-2xl border border-white/[0.08] bg-[#111113] overflow-hidden flex-col justify-end p-6">
          {/* Subtle monochrome surface atmosphere & architectural tiles */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "radial-gradient(ellipse at 35% 45%, rgba(214, 199, 178, 0.22), transparent 62%), radial-gradient(ellipse at 80% 70%, rgba(255, 255, 255, 0.08), transparent 55%)",
            }}
          />
          <div
            aria-hidden="true"
            className="absolute -top-10 -right-10 grid grid-cols-3 gap-3 rotate-12 opacity-20 pointer-events-none"
          >
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="w-28 h-28 rounded-2xl border border-white/15 bg-white/[0.03]"
              />
            ))}
          </div>

          <div className="relative z-10 space-y-3">
            <div className="flex flex-wrap gap-2">
              <span className="px-2.5 py-1 rounded-md bg-white/[0.08] border border-white/[0.1] text-[11px] font-medium text-zinc-200">
                Cloud Sandboxes
              </span>
              <span className="px-2.5 py-1 rounded-md bg-white/[0.08] border border-white/[0.1] text-[11px] font-medium text-zinc-200">
                Consensus Merge
              </span>
            </div>

            <div className="rounded-xl border border-white/[0.1] bg-[#0B0B0D]/80 backdrop-blur-md p-5">
              <p className="text-sm text-zinc-200 leading-relaxed mb-3">
                &ldquo;Everyone edits the same sandbox in real time, hears each other on voice, and ships to GitHub only when the whole team approves.&rdquo;
              </p>
              <div className="text-xs font-medium text-zinc-300">SYNQ Workspace</div>
              <div className="text-[11px] text-zinc-500">Collaborative Cloud IDE</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
