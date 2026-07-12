/**
 * "Continue with Google / Apple" buttons for login and signup.
 * Uses Supabase OAuth; providers must be enabled in the Supabase dashboard
 * (Authentication → Providers) with Google / Apple credentials configured.
 * New OAuth users get a profile automatically via the handle_new_user trigger.
 */
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Provider = "google" | "apple";

export function OAuthButtons({ label = "or continue with" }: { label?: string }) {
  const [busy, setBusy] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function signIn(provider: Provider) {
    setError(null);
    setBusy(provider);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/dashboard` },
    });
    if (error) {
      setBusy(null);
      setError(error.message);
    }
    // On success the browser redirects to the provider, so no cleanup needed.
  }

  return (
    <div>
      <div className="my-5 flex items-center gap-3">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{label}</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => signIn("google")}
          disabled={busy !== null}
          className={oauthBtn}
        >
          {busy === "google" ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
          Continue with Google
        </button>
        <button
          type="button"
          onClick={() => signIn("apple")}
          disabled={busy !== null}
          className={oauthBtn}
        >
          {busy === "apple" ? <Loader2 className="h-4 w-4 animate-spin" /> : <AppleIcon />}
          Continue with Apple
        </button>
      </div>

      {error && (
        <p className="mt-3 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-foreground">
          {error}
        </p>
      )}
    </div>
  );
}

const oauthBtn =
  "inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-2xl border border-white/12 bg-white/[0.05] px-4 text-sm font-medium text-foreground transition hover:border-white/25 hover:bg-white/[0.08] disabled:opacity-60";

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29A7.14 7.14 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29a11.97 11.97 0 0 0 0 10.76l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A11.99 11.99 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.36 12.79c.03 3.26 2.86 4.34 2.89 4.35-.02.08-.45 1.55-1.49 3.07-.9 1.31-1.83 2.62-3.3 2.65-1.44.03-1.91-.86-3.56-.86s-2.17.83-3.53.89c-1.42.05-2.5-1.42-3.41-2.73C2.11 17.5.68 12.6 2.59 9.28c.95-1.65 2.64-2.69 4.48-2.72 1.39-.03 2.71.94 3.56.94.85 0 2.45-1.16 4.13-.99.7.03 2.68.28 3.94 2.14-.1.06-2.35 1.38-2.34 4.14zM13.65 3.72c.75-.91 1.26-2.18 1.12-3.44-1.08.04-2.39.72-3.17 1.63-.7.81-1.31 2.1-1.15 3.34 1.21.09 2.44-.61 3.2-1.53z" />
    </svg>
  );
}
