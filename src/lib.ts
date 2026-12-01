import { createClient, type Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

export const SUPABASE_URL = "https://myqrzbdxvfqhcrsiintm.supabase.co";
// Public (anon) key: safe to ship; row-level security protects the data.
export const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im15cXJ6YmR4dmZxaGNyc2lpbnRtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkzODgzODYsImV4cCI6MjA2NDk2NDM4Nn0.fj8JhgtX1ICRT4hGAQ3dvsFw9codTiBWW1CErc-REVM";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { storageKey: "showspot-web-auth", persistSession: true, detectSessionInUrl: true },
});

// Opened from the ShowSpot app: the app adds #handoff=<one-time code> so people stay signed in.
// The code gives this site its own session (separate from the app's), then is removed from the address bar.
export const handoffReady: Promise<void> = (async () => {
  if (typeof window === "undefined") return;
  const m = window.location.hash.match(/(?:^#|&)handoff=([^&]+)/);
  if (!m) return;
  const token_hash = decodeURIComponent(m[1]);
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  try {
    await supabase.auth.verifyOtp({ token_hash, type: "magiclink" });
  } catch (e) {
    console.warn("App sign-in handoff failed", e);
  }
})();

export const APP_STORE_URL = "https://apps.apple.com/app/id6749833970";

export type WebShow = {
  show_id: string;
  slug: string;
  headliner: string;
  supporting_acts: string[];
  venue_name: string;
  venue_address: string | null;
  starts_at: string;
  doors_at: string | null;
  ticket_price_cents: number;
  capacity: number | null;
  description: string | null;
  poster_url: string | null;
  is_demo: boolean;
  is_listed: boolean;
};

export async function api<T = any>(body: Record<string, unknown>): Promise<T> {
  await handoffReady;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token ?? SUPABASE_ANON_KEY;
  const r = await fetch(`${SUPABASE_URL}/functions/v1/web-tickets`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = await r.json().catch(() => ({ error: "Network error" }));
  if (!r.ok && !json.result) throw new Error(json.error ?? "Something went wrong");
  return json as T;
}

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    handoffReady.then(() => supabase.auth.getSession()).then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  return { session, ready };
}

const TZ = "America/New_York";
export const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
export const fmtLongDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", year: "numeric" });
export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
export const fmtPrice = (cents: number) => (cents <= 0 ? "Free" : `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`);
export const siteUrl = (path: string) => `${window.location.origin}${path}`;
