"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Lock, Mail, User as UserIcon, Sparkles } from "lucide-react";
import { useAccountStore } from "@/store/account";
import { Button } from "@/components/ui/Button";
import type { SafeUser } from "@/lib/account/types";

export function AuthModal() {
  const { authModalOpen, authModalMode, closeAuthModal, openAuthModal, setUser } = useAccountStore();
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isLogin = authModalMode === "login";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(isLogin ? "/api/account/login" : "/api/account/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isLogin
            ? { identifier, password }
            : { email, username, displayName, password }
        ),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: SafeUser;
        unreadCount?: number;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setError(data.error || "Authentication failed.");
        return;
      }
      setUser(data.user, data.unreadCount ?? 0);
      setPassword("");
      closeAuthModal();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AnimatePresence>
      {authModalOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeAuthModal}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={isLogin ? "Sign in to Novara" : "Create Novara account"}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2 }}
            className="relative w-full max-w-md rounded-2xl bg-surface-1 border border-border-glass-strong shadow-[var(--shadow-depth)] overflow-hidden"
          >
            <div className="h-1 w-full bg-[image:var(--grad-arcane)]" />
            <div className="p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan flex items-center gap-1.5">
                    <Sparkles size={11} /> Novara Account
                  </p>
                  <h2 className="font-display text-2xl font-semibold text-text-primary mt-1">
                    {isLogin ? "Welcome back" : "Create your account"}
                  </h2>
                  <p className="text-xs text-text-secondary mt-0.5">
                    {isLogin
                      ? "Sync your library, reading history, goals, collections, and notifications."
                      : "Start tracking novels, building collections, and earning achievements."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeAuthModal}
                  aria-label="Close sign in dialog"
                  className="h-8 w-8 rounded-full bg-surface-2 border border-border-glass grid place-items-center text-text-secondary hover:text-text-primary cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-bg border border-border-glass">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    openAuthModal("login");
                  }}
                  className={`py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    isLogin ? "bg-surface-2 text-text-primary" : "text-text-muted hover:text-text-secondary"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    openAuthModal("register");
                  }}
                  className={`py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    !isLogin ? "bg-surface-2 text-text-primary" : "text-text-muted hover:text-text-secondary"
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {isLogin ? (
                  <label className="block space-y-1">
                    <span className="text-xs font-mono uppercase tracking-wider text-text-muted">
                      Email or Username
                    </span>
                    <div className="relative">
                      <UserIcon size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
                      <input
                        type="text"
                        required
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="you@example.com or username"
                        className="w-full h-11 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl pl-10 pr-3.5 text-sm text-text-primary outline-none"
                      />
                    </div>
                  </label>
                ) : (
                  <>
                    <label className="block space-y-1">
                      <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Email</span>
                      <div className="relative">
                        <Mail size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full h-11 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl pl-10 pr-3.5 text-sm text-text-primary outline-none"
                        />
                      </div>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Username</span>
                        <input
                          type="text"
                          required
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="reader_name"
                          className="w-full h-11 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm font-mono text-text-primary outline-none"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Display Name</span>
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Your name"
                          className="w-full h-11 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl px-3.5 text-sm text-text-primary outline-none"
                        />
                      </label>
                    </div>
                  </>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-mono uppercase tracking-wider text-text-muted">Password</span>
                  <div className="relative">
                    <Lock size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
                    <input
                      type="password"
                      required
                      minLength={isLogin ? 1 : 8}
                      autoComplete={isLogin ? "current-password" : "new-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={isLogin ? "Enter password" : "At least 8 characters"}
                      className="w-full h-11 bg-bg border border-border-glass focus:border-cyan/60 rounded-xl pl-10 pr-3.5 text-sm text-text-primary outline-none"
                    />
                  </div>
                </label>

                {error && (
                  <p className="rounded-xl bg-danger/10 border border-danger/30 px-3.5 py-2.5 text-xs text-danger">
                    {error}
                  </p>
                )}

                <Button type="submit" size="lg" className="w-full" disabled={loading}>
                  {loading
                    ? isLogin
                      ? "Signing in…"
                      : "Creating account…"
                    : isLogin
                    ? "Sign In"
                    : "Create Account"}
                </Button>
              </form>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function AuthRequiredCard({
  title = "Sign in to continue",
  description = "Create a free local Novara account or sign in to save your library, reading history, collections, reviews, goals, and notifications.",
}: {
  title?: string;
  description?: string;
}) {
  const openAuthModal = useAccountStore((s) => s.openAuthModal);
  return (
    <div className="panel p-8 sm:p-12 text-center max-w-xl mx-auto space-y-4">
      <div className="h-12 w-12 mx-auto rounded-2xl bg-[image:var(--grad-arcane)] text-white grid place-items-center shadow-[var(--shadow-glow-arcane)]">
        <UserIcon size={22} />
      </div>
      <h2 className="font-display text-2xl font-semibold text-text-primary">{title}</h2>
      <p className="text-sm text-text-secondary leading-relaxed">{description}</p>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <Button onClick={() => openAuthModal("login")}>Sign In</Button>
        <Button variant="outline" onClick={() => openAuthModal("register")}>
          Create Account
        </Button>
      </div>
    </div>
  );
}
