import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Sparkles, Send, X, LogIn } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "hh_guest_prompts_v2";
const LIMIT = 5;

type ChatMsg = { role: "user" | "assistant" | "error"; content: string };

const SUGGESTED = [
  "What can I sell on Harvest Hub?",
  "How can I trade safely with a new buyer?",
  "Can Harvest Hub help me arrange transport?",
];

// ── Helpers ────────────────────────────────────────────────────────────────
function cleanAiText(text: string) {
  return text
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*{2,}/g, "")
    .replace(/^-{3,}$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getUsed(): number {
  try {
    return parseInt(localStorage.getItem(STORAGE_KEY) ?? "0", 10) || 0;
  } catch {
    return 0;
  }
}

function incrementUsed(): number {
  const next = getUsed() + 1;
  try {
    localStorage.setItem(STORAGE_KEY, String(next));
  } catch { /* noop */ }
  return next;
}

// ── Component ──────────────────────────────────────────────────────────────
export function GuestAiChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: "assistant",
      content: "Welcome to Harvest AI demo. Ask a practical question about selling, buying, transport, or safer trade on Harvest Hub.",
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [used, setUsed] = useState(getUsed);
  const sendingRef = useRef(false);
  const streamingTimerRef = useRef<number | undefined>(undefined);
  const bottomRef = useRef<HTMLDivElement>(null);

  const remaining = Math.max(0, LIMIT - used);
  const atLimit = remaining === 0;
  const showSuggestions = messages.length === 1 && messages[0]?.role === "assistant";

  async function sendMessage(text: string) {
    if (!text.trim() || sendingRef.current || streaming || atLimit) return;
    const newUsed = incrementUsed();
    setUsed(newUsed);

    setMessages((m) => [...m, { role: "user", content: text }]);
    setInput("");
    setSending(true);
    sendingRef.current = true;

    try {
      const { data, error } = await supabase.functions.invoke("agent-chat", {
        body: { channel: "guest", message: text },
      });
      if (error) throw error;
      const reply = cleanAiText((data as { reply: string }).reply || "I heard you. Try asking about prices, listings, transport, or safer trade.");
      setMessages((m) => [...m, { role: "assistant", content: "" }]);
      setStreaming(true);
      let index = 0;
      streamingTimerRef.current = window.setInterval(() => {
        index += 3;
        setMessages((current) => {
          const next = [...current];
          const last = next[next.length - 1];
          if (last?.role === "assistant") {
            next[next.length - 1] = { ...last, content: reply.slice(0, index) };
          }
          return next;
        });
        if (index >= reply.length) {
          if (streamingTimerRef.current) window.clearInterval(streamingTimerRef.current);
          setStreaming(false);
        }
      }, 18);
    } catch (err) {
      let detail = (err as Error).message || "Unknown error";
      const ctx = (err as { context?: Response }).context;
      if (ctx) {
        try {
          const body = await ctx.clone().json();
          if (body?.error) detail = body.error;
        } catch { /* noop */ }
      }
      setMessages((m) => [
        ...m,
        { role: "error", content: `Could not reach Harvest AI: ${detail}` },
      ]);
    } finally {
      setSending(false);
      sendingRef.current = false;
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    sendMessage(input.trim());
  }

  return (
    <>
      {/* Floating trigger */}
      <motion.button
        onClick={() => setOpen((v) => !v)}
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 1.2, type: "spring", stiffness: 260, damping: 20 }}
        title={open ? "Close Harvest AI" : "Try Harvest AI — free demo"}
        className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full bg-gradient-to-br from-secondary to-accent px-4 py-3 text-sm font-medium text-primary shadow-[0_18px_40px_-12px_rgba(232,160,32,0.55)] transition-shadow hover:shadow-[0_22px_48px_-12px_rgba(232,160,32,0.7)] md:bottom-6 md:right-6"
      >
        <Sparkles className="h-4 w-4 shrink-0" />
        <span className="hidden sm:inline">Try Harvest AI</span>
        {remaining < LIMIT && remaining > 0 && (
          <span className="rounded-full bg-primary/20 px-1.5 py-0.5 text-xs font-bold tabular-nums text-primary">
            {remaining}
          </span>
        )}
      </motion.button>

      {/* Chat panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ duration: 0.18 }}
            className="glass-strong fixed bottom-20 right-4 z-50 flex h-[32rem] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl md:bottom-24 md:right-6"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-secondary" />
                <span className="text-sm font-medium text-foreground">Harvest AI · Demo</span>
              </div>
              <div className="flex items-center gap-3">
                {!atLimit && (
                  <span className="text-xs text-muted-foreground">
                    {remaining} of {LIMIT} free
                  </span>
                )}
                <button
                  onClick={() => setOpen(false)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {showSuggestions && (
                <div className="space-y-3">
                  <div className="space-y-2">
                    {SUGGESTED.map((s) => (
                      <button
                        key={s}
                        onClick={() => sendMessage(s)}
                        className="w-full rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m, i) => (
                <div
                  key={i}
                  className={cn("flex gap-2", m.role === "user" ? "justify-end" : "justify-start")}
                >
                  {m.role !== "user" && (
                    <span
                      className={cn(
                        "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full",
                        m.role === "error" ? "bg-rose-500/15" : "bg-secondary/15",
                      )}
                    >
                      <Sparkles
                        className={cn(
                          "h-3 w-3",
                          m.role === "error" ? "text-rose-300" : "text-secondary",
                        )}
                      />
                    </span>
                  )}
                  <div
                    className={cn(
                      "max-w-[82%] rounded-xl px-3 py-2 text-sm",
                      m.role === "user"
                        ? "bg-secondary/15 text-foreground ring-1 ring-secondary/30"
                        : m.role === "error"
                          ? "bg-rose-500/10 text-xs text-rose-200 ring-1 ring-rose-500/30"
                          : "bg-white/[0.04] text-foreground ring-1 ring-white/5",
                    )}
                  >
                    {m.content || (m.role === "assistant" ? "..." : "")}
                  </div>
                </div>
              ))}

              {sending && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-secondary/15">
                    <Sparkles className="h-3 w-3 animate-pulse text-secondary" />
                  </span>
                  Thinking…
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Footer — input OR signup wall */}
            {atLimit ? (
              <div className="border-t border-white/5 p-4">
                <div className="rounded-xl bg-secondary/10 p-4 text-center ring-1 ring-secondary/20">
                  <Sparkles className="mx-auto mb-2 h-5 w-5 text-secondary" />
                  <p className="mb-1 text-sm font-semibold text-foreground">
                    You've used your {LIMIT} free questions
                  </p>
                  <p className="mb-3 text-xs text-muted-foreground">
                    Sign up to unlock unlimited Harvest AI — plus listings, orders,
                    transport, and full market data.
                  </p>
                  <div className="flex flex-col gap-2">
                    <Link
                      to="/signup"
                      className="flex items-center justify-center gap-2 rounded-lg bg-secondary px-4 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-secondary/90"
                    >
                      <LogIn className="h-4 w-4" />
                      Create free account
                    </Link>
                    <Link
                      to="/login"
                      className="rounded-lg px-4 py-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
                    >
                      Already have an account? Sign in
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <form
                onSubmit={onSubmit}
                className="flex items-center gap-2 border-t border-white/5 px-3 py-3"
              >
                <Input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask a Harvest Hub question"
                  className="flex-1"
                  disabled={sending || streaming}
                />
                <Button type="submit" size="icon" disabled={!input.trim() || sending || streaming}>
                  <Send className="h-4 w-4" />
                </Button>
              </form>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
