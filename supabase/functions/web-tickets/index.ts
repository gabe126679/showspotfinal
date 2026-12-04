// ShowSpot web tickets: reserve (guest or signed-in), view ticket, door check-in.
// Runs with the service role so guests never need direct table access.
import { createClient } from "npm:@supabase/supabase-js@2";
import QRCode from "npm:qrcode@1.5.4";

const SITE = Deno.env.get("WEB_SITE_URL") ?? "https://showspot.albanyfirst.org";
const RESEND_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM = Deno.env.get("TICKET_FROM_EMAIL") ?? "ShowSpot <tickets@albanyfirst.org>";
const MAX_PER_EMAIL = 6;
const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const FLYER_MODEL = Deno.env.get("FLYER_MODEL") ?? "claude-haiku-5-5";

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
function ticketCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const s = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `SS-${s.slice(0, 4)}-${s.slice(4)}`;
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

async function getShow(slug: string) {
  const { data } = await admin.from("web_shows").select("*").eq("slug", slug).maybeSingle();
  return data;
}

async function userFromAuthHeader(req: Request) {
  const h = req.headers.get("Authorization") ?? "";
  const token = h.replace(/^Bearer\s+/i, "");
  if (!token || token.split(".").length !== 3) return null;
  const { data } = await admin.auth.getUser(token);
  return data.user ?? null;
}

async function findUserIdByEmail(email: string): Promise<string | null> {
  const { data } = await admin.from("spotters").select("id").ilike("email", email).limit(1);
  if (data && data.length) return data[0].id;
  // auth user may exist without a spotters row
  for (let page = 1; page <= 20; page++) {
    const { data: list } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    const hit = list?.users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (hit) return hit.id;
    if (!list || list.users.length < 200) break;
  }
  return null;
}

async function ensureSpotter(id: string, name: string, email: string) {
  const { data } = await admin.from("spotters").select("id").eq("id", id).maybeSingle();
  if (!data) {
    await admin.from("spotters").insert({ id, full_name: name || email.split("@")[0], email, auth_provider: "web" });
  }
}

function toB64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function sendTicketEmail(t: { code: string; name: string; email: string }, show: Record<string, any>) {
  if (!RESEND_KEY) return { sent: false, reason: "email not configured" };
  const url = `${SITE}/t/${t.code}`;
  const png = await QRCode.toBuffer(url, { width: 480, margin: 2 });
  const b64 = toB64(new Uint8Array(png));
  const when = new Date(show.starts_at).toLocaleString("en-US", {
    timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit",
  });
  const html = `
  <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:auto;color:#14122e">
    <p style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#6b6894;margin:0">ShowSpot ticket</p>
    <h1 style="font-size:28px;margin:6px 0 2px">${esc(show.headliner)}</h1>
    <p style="margin:0 0 4px;font-size:16px">${esc(show.venue_name)}</p>
    <p style="margin:0 0 18px;color:#6b6894">${esc(when)}</p>
    ${show.is_demo ? '<p style="background:#fff3cd;padding:8px 12px;border-radius:8px;font-size:13px">Demo ticket for testing. It will not get you into the real show.</p>' : ""}
    <img src="cid:ticket-qr" width="240" height="240" alt="Ticket QR code" style="display:block;margin:12px 0"/>
    <p style="font-size:22px;font-weight:700;letter-spacing:.08em;margin:4px 0">${t.code}</p>
    <p style="margin:0 0 18px">For ${esc(t.name)}</p>
    <p><a href="${url}" style="background:#2a2882;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;display:inline-block">Open your ticket</a></p>
    <p style="font-size:13px;color:#6b6894">Show this QR code at the door. Sign in to ShowSpot with ${esc(t.email)} to see this ticket in the app.</p>
  </div>`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM,
      to: [t.email],
      subject: `Your ticket: ${show.headliner} at ${show.venue_name}`,
      html,
      attachments: [{ filename: `${t.code}.png`, content: b64, content_id: "ticket-qr" }],
    }),
  });
  return { sent: r.ok, reason: r.ok ? undefined : await r.text() };
}

async function reserve(req: Request, body: any) {
  const show = await getShow(String(body.slug ?? ""));
  if (!show) return json({ error: "Show not found" }, 404);
  if (show.ticket_price_cents > 0) return json({ error: "This show needs payment. Use checkout." }, 400);
  if (new Date(show.starts_at).getTime() < Date.now() - 6 * 3600e3) return json({ error: "This show has already happened." }, 400);

  const user = await userFromAuthHeader(req);
  let email = String(body.email ?? user?.email ?? "").trim().toLowerCase();
  const name = String(body.name ?? user?.user_metadata?.full_name ?? "").trim().slice(0, 80);
  const qty = Math.min(Math.max(parseInt(body.quantity ?? "1", 10) || 1, 1), 4);
  if (user?.email) email = user.email.toLowerCase();
  if (!emailOk(email)) return json({ error: "Enter a valid email." }, 400);
  if (!name) return json({ error: "Enter your name." }, 400);

  const limit = await checkLimits(show, email, user?.id ?? null, qty);
  if (limit) return json({ error: limit }, 400);
  const res = await issueTickets(show, { userId: user?.id ?? null, name, email, qty, priceCents: 0, payment: "free" });
  if ("error" in res) return json({ error: res.error }, 500);
  return json(res);
}

async function resolvePurchaser(userId: string | null, name: string, email: string): Promise<string | null> {
  let id = userId ?? (await findUserIdByEmail(email));
  if (!id) {
    const { data, error } = await admin.auth.admin.createUser({
      email, email_confirm: true, user_metadata: { full_name: name, created_from: "web-guest-ticket" },
    });
    if (error || !data.user) { console.error(error); return null; }
    id = data.user.id;
  }
  await ensureSpotter(id, name, email);
  return id;
}

async function checkLimits(show: any, email: string, userId: string | null, qty: number): Promise<string | null> {
  const pid = userId ?? (await findUserIdByEmail(email));
  if (pid) {
    const { count: mine } = await admin.from("tickets").select("ticket_id", { count: "exact", head: true })
      .eq("show_id", show.show_id).eq("purchaser_id", pid);
    if ((mine ?? 0) + qty > MAX_PER_EMAIL) return `Limit is ${MAX_PER_EMAIL} tickets per person.`;
  }
  if (show.capacity) {
    const { count: sold } = await admin.from("tickets").select("ticket_id", { count: "exact", head: true })
      .eq("show_id", show.show_id).neq("ticket_status", "cancelled");
    if ((sold ?? 0) + qty > show.capacity) return (sold ?? 0) >= show.capacity ? "Sold out." : `Only ${show.capacity - (sold ?? 0)} left.`;
  }
  return null;
}

async function issueTickets(show: any, o: { userId: string | null; name: string; email: string; qty: number; priceCents: number; payment: string; paymentRef?: string }) {
  const purchaserId = await resolvePurchaser(o.userId, o.name, o.email);
  if (!purchaserId) return { error: "Couldn't create your ticket. Try again." };
  const codes: string[] = [];
  for (let i = 0; i < o.qty; i++) {
    const code = ticketCode();
    const { error } = await admin.from("tickets").insert({
      show_id: show.show_id, purchaser_id: purchaserId, ticket_price: (o.priceCents / 100).toFixed(2), purchase_type: "active",
      qr_code: code, qr_code_data: { code, show_id: show.show_id, url: `${SITE}/t/${code}` },
      ticket_status: "valid", payment_status: o.payment, stripe_payment_intent_id: o.paymentRef ?? null,
      holder_name: o.name, holder_email: o.email, source: "web",
    });
    if (error) { console.error(error); return { error: "Couldn't create your ticket. Try again.", codes }; }
    codes.push(code);
  }
  const mail = await Promise.all(codes.map((code) => sendTicketEmail({ code, name: o.name, email: o.email }, show)));
  mail.forEach((m) => { if (!m.sent) console.warn("email", m.reason); });
  return { codes, emailed: mail.every((m) => m.sent) };
}

async function getTicket(body: any) {
  const code = String(body.code ?? "").trim().toUpperCase();
  const { data: t } = await admin.from("tickets")
    .select("qr_code, ticket_status, scanned_at, holder_name, show_id, created_at").eq("qr_code", code).maybeSingle();
  if (!t) return json({ error: "Ticket not found" }, 404);
  const { data: show } = await admin.from("web_shows").select("*").eq("show_id", t.show_id).maybeSingle();
  return json({ ticket: { code: t.qr_code, status: t.ticket_status, scanned_at: t.scanned_at, name: t.holder_name }, show });
}

async function checkPin(slug: string, pin: string) {
  const show = await getShow(slug);
  if (!show) return null;
  const { data } = await admin.from("web_show_secrets").select("door_pin").eq("show_id", show.show_id).maybeSingle();
  return data && data.door_pin === pin ? show : null;
}

async function doorStats(show: any) {
  const { data } = await admin.from("tickets").select("ticket_status").eq("show_id", show.show_id);
  const total = data?.length ?? 0;
  const used = data?.filter((t) => t.ticket_status === "used").length ?? 0;
  return { total, used };
}

async function checkin(body: any) {
  const show = await checkPin(String(body.slug ?? ""), String(body.pin ?? ""));
  if (!show) return json({ error: "Wrong door PIN" }, 401);
  if (body.statsOnly) return json({ ok: true, show, stats: await doorStats(show) });
  let code = String(body.code ?? "").trim();
  const m = code.match(/SS-[A-Z0-9]{4}-[A-Z0-9]{4}/i);
  code = (m ? m[0] : code).toUpperCase();
  const { data: t } = await admin.from("tickets")
    .select("ticket_id, ticket_status, scanned_at, holder_name, show_id").eq("qr_code", code).maybeSingle();
  if (!t) return json({ result: "invalid", message: "No ticket with that code", stats: await doorStats(show) });
  if (t.show_id !== show.show_id) return json({ result: "wrong_show", message: "Ticket is for a different show", name: t.holder_name, stats: await doorStats(show) });
  if (t.ticket_status === "used") return json({ result: "already_used", name: t.holder_name, scanned_at: t.scanned_at, stats: await doorStats(show) });
  if (t.ticket_status !== "valid") return json({ result: "invalid", message: `Ticket is ${t.ticket_status}`, stats: await doorStats(show) });
  const now = new Date().toISOString();
  const { data: upd } = await admin.from("tickets").update({ ticket_status: "used", scanned_at: now, updated_at: now })
    .eq("ticket_id", t.ticket_id).eq("ticket_status", "valid").select("ticket_id");
  if (!upd || !upd.length) return json({ result: "already_used", name: t.holder_name, stats: await doorStats(show) });
  return json({ result: "ok", name: t.holder_name, code, stats: await doorStats(show) });
}

// Venue owners (venues.spotter_id) and promoters see their shows, sales, guest list and door PIN.
async function myShows(req: Request) {
  const user = await userFromAuthHeader(req);
  if (!user) return json({ error: "Log in to see your shows" }, 401);
  const { data: venues } = await admin.from("venues").select("venue_id, venue_name, venue_max_cap, venue_address, stripe_charges_enabled").eq("spotter_id", user.id);
  const venueIds = (venues ?? []).map((v) => v.venue_id);
  let q = admin.from("shows").select("show_id, show_status, show_venue, show_promoter");
  q = venueIds.length
    ? q.or(`show_promoter.eq.${user.id},show_venue.in.(${venueIds.join(",")})`)
    : q.eq("show_promoter", user.id);
  const { data: shows } = await q;
  const ids = (shows ?? []).map((s) => s.show_id);
  if (!ids.length) return json({ venues: venues ?? [], shows: [] });

  const [{ data: web }, { data: secrets }, { data: tickets }] = await Promise.all([
    admin.from("web_shows").select("*").in("show_id", ids),
    admin.from("web_show_secrets").select("show_id, door_pin").in("show_id", ids),
    admin.from("tickets").select("show_id, qr_code, holder_name, holder_email, ticket_status, scanned_at, created_at, source")
      .in("show_id", ids).order("created_at", { ascending: false }),
  ]);
  const out = (web ?? []).map((w) => {
    const t = (tickets ?? []).filter((x) => x.show_id === w.show_id);
    return {
      ...w,
      door_pin: secrets?.find((s) => s.show_id === w.show_id)?.door_pin ?? null,
      stats: { sold: t.filter((x) => x.ticket_status !== "cancelled").length, checked_in: t.filter((x) => x.ticket_status === "used").length },
      guests: t.map((x) => ({ code: x.qr_code, name: x.holder_name, email: x.holder_email, status: x.ticket_status, scanned_at: x.scanned_at, created_at: x.created_at })),
    };
  }).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return json({ venues: venues ?? [], shows: out });
}


// ---------- Stripe (venue is the seller: direct charges on the venue's connected account) ----------
function form(obj: Record<string, unknown>, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => typeof item === "object" ? form(item as any, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(item)));
    else if (typeof v === "object") form(v as any, key, out);
    else out.append(key, String(v));
  }
  return out;
}
async function stripeV1(method: string, path: string, params?: Record<string, unknown>, account?: string) {
  const headers: Record<string, string> = { Authorization: `Bearer ${STRIPE_KEY}` };
  if (account) headers["Stripe-Account"] = account;
  let url = `https://api.stripe.com${path}`;
  let body: string | undefined;
  if (params && method === "GET") url += `?${form(params)}`;
  else if (params) { body = form(params).toString(); headers["Content-Type"] = "application/x-www-form-urlencoded"; }
  const r = await fetch(url, { method, headers, body });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message ?? `Stripe error ${r.status}`);
  return j;
}

async function ownedVenue(userId: string, venueId?: string) {
  let q = admin.from("venues").select("*").eq("spotter_id", userId);
  if (venueId) q = q.eq("venue_id", venueId);
  const { data } = await q.order("created_at").limit(1);
  return data?.[0] ?? null;
}

async function refreshChargesEnabled(venue: any) {
  if (!venue?.stripe_account_id) return false;
  const acct = await stripeV1("GET", `/v1/accounts/${venue.stripe_account_id}`);
  const enabled = acct?.charges_enabled === true;
  if (enabled !== venue.stripe_charges_enabled) {
    await admin.from("venues").update({ stripe_charges_enabled: enabled }).eq("venue_id", venue.venue_id);
  }
  return enabled;
}

async function connectOnboard(req: Request, body: any) {
  if (!STRIPE_KEY) return json({ error: "Payments aren't set up yet." }, 503);
  const user = await userFromAuthHeader(req);
  if (!user) return json({ error: "Log in first" }, 401);
  const venue = await ownedVenue(user.id, body.venue_id);
  if (!venue) return json({ error: "Your account doesn't own a venue on ShowSpot yet." }, 403);
  let acctId = venue.stripe_account_id as string | null;
  if (!acctId) {
    // Venue is merchant of record: venue pays Stripe fees, Stripe owns loss liability, venue gets the full dashboard.
    const acct = await stripeV1("POST", "/v1/accounts", {
      country: "US",
      email: user.email,
      business_profile: { name: venue.venue_name ?? undefined, mcc: "7922", product_description: "Live music event tickets sold through ShowSpot" },
      controller: { fees: { payer: "account" }, losses: { payments: "stripe" }, stripe_dashboard: { type: "full" } },
      capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
      metadata: { showspot_venue_id: venue.venue_id },
    });
    acctId = acct.id;
    await admin.from("venues").update({ stripe_account_id: acctId }).eq("venue_id", venue.venue_id);
  }
  const back = String(body.return_url ?? `${SITE}/venue`);
  const link = await stripeV1("POST", "/v1/account_links", {
    account: acctId, type: "account_onboarding", refresh_url: back, return_url: back,
    collection_options: { fields: "currently_due" },
  });
  return json({ url: link.url });
}

async function connectStatus(req: Request) {
  const user = await userFromAuthHeader(req);
  if (!user) return json({ error: "Log in first" }, 401);
  const venue = await ownedVenue(user.id);
  if (!venue) return json({ venue: null });
  let enabled = venue.stripe_charges_enabled;
  if (STRIPE_KEY && venue.stripe_account_id) { try { enabled = await refreshChargesEnabled(venue); } catch (e) { console.error(e); } }
  return json({
    venue: { venue_id: venue.venue_id, venue_name: venue.venue_name },
    payments_configured: !!STRIPE_KEY,
    connected: !!venue.stripe_account_id,
    charges_enabled: enabled,
    dashboard_url: venue.stripe_account_id ? `https://dashboard.stripe.com/${venue.stripe_account_id}` : null,
  });
}

async function canManageShow(userId: string, showId: string) {
  const { data: s } = await admin.from("shows").select("show_promoter, show_venue").eq("show_id", showId).maybeSingle();
  if (!s) return false;
  if (s.show_promoter === userId) return true;
  const { data: v } = await admin.from("venues").select("spotter_id").eq("venue_id", s.show_venue).maybeSingle();
  return v?.spotter_id === userId;
}

async function setPrice(req: Request, body: any) {
  const user = await userFromAuthHeader(req);
  if (!user) return json({ error: "Log in first" }, 401);
  const showId = String(body.show_id ?? "");
  if (!(await canManageShow(user.id, showId))) return json({ error: "Not your show" }, 403);
  const dollars = Number(body.price);
  if (!Number.isFinite(dollars) || dollars < 0 || dollars > 1000) return json({ error: "Enter a price between $0 and $1,000." }, 400);
  const cents = Math.round(dollars * 100);
  if (cents > 0 && cents < 100) return json({ error: "Paid tickets must be at least $1." }, 400);
  await admin.from("web_shows").update({ ticket_price_cents: cents }).eq("show_id", showId);
  await admin.from("shows").update({ ticket_price: dollars, show_ticket_price: dollars.toFixed(2) }).eq("show_id", showId);
  return json({ ok: true, ticket_price_cents: cents });
}

async function venueAccountForShow(show: any) {
  const { data: s } = await admin.from("shows").select("show_venue").eq("show_id", show.show_id).maybeSingle();
  if (!s) return null;
  const { data: v } = await admin.from("venues").select("*").eq("venue_id", s.show_venue).maybeSingle();
  return v ?? null;
}

async function checkout(req: Request, body: any) {
  if (!STRIPE_KEY) return json({ error: "Ticket sales open soon." }, 503);
  const show = await getShow(String(body.slug ?? ""));
  if (!show) return json({ error: "Show not found" }, 404);
  if (show.ticket_price_cents <= 0) return json({ error: "This show is free. Reserve instead." }, 400);
  if (new Date(show.starts_at).getTime() < Date.now() - 6 * 3600e3) return json({ error: "This show has already happened." }, 400);
  const venue = await venueAccountForShow(show);
  if (!venue?.stripe_account_id) return json({ error: "Ticket sales open soon." }, 400);
  if (!venue.stripe_charges_enabled && !(await refreshChargesEnabled(venue))) return json({ error: "Ticket sales open soon." }, 400);

  const user = await userFromAuthHeader(req);
  const email = String(user?.email ?? body.email ?? "").trim().toLowerCase();
  const name = String(body.name ?? user?.user_metadata?.full_name ?? "").trim().slice(0, 80);
  const qty = Math.min(Math.max(parseInt(body.quantity ?? "1", 10) || 1, 1), 4);
  if (!emailOk(email)) return json({ error: "Enter a valid email." }, 400);
  if (!name) return json({ error: "Enter your name." }, 400);
  const limit = await checkLimits(show, email, user?.id ?? null, qty);
  if (limit) return json({ error: limit }, 400);

  const origin = String(body.origin ?? SITE).replace(/\/$/, "");
  const session = await stripeV1("POST", "/v1/checkout/sessions", {
    mode: "payment",
    customer_email: email,
    line_items: [{
      quantity: qty,
      price_data: {
        currency: "usd",
        unit_amount: show.ticket_price_cents,
        product_data: { name: `${show.headliner} at ${show.venue_name}`, description: new Date(show.starts_at).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "full", timeStyle: "short" }) },
      },
    }],
    metadata: { showspot_show_id: show.show_id, showspot_slug: show.slug, buyer_name: name, buyer_user_id: user?.id ?? "", quantity: qty },
    payment_intent_data: { metadata: { showspot_show_id: show.show_id, buyer_name: name } },
    success_url: `${origin}/order/{CHECKOUT_SESSION_ID}?show=${encodeURIComponent(show.slug)}`,
    cancel_url: `${origin}/s/${show.slug}?canceled=1`,
    expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
  }, venue.stripe_account_id);
  return json({ url: session.url });
}

// Issue tickets for a paid Checkout Session exactly once (called on return and from the webhook).
async function fulfill(sessionId: string, account: string) {
  const { data: soldSong } = await admin.from("song_orders").select("song_id").eq("session_id", sessionId).maybeSingle();
  if (soldSong) return { song_id: soldSong.song_id, owned: true };
  const { data: soldDoc } = await admin.from("doc_orders").select("doc_id").eq("session_id", sessionId).maybeSingle();
  if (soldDoc) return { doc_id: soldDoc.doc_id, owned: true, files: await docFileLinks(soldDoc.doc_id) };
  const { data: existing } = await admin.from("web_orders").select("*").eq("session_id", sessionId).maybeSingle();
  if (existing?.codes?.length) return { codes: existing.codes, emailed: true };
  const session = await stripeV1("GET", `/v1/checkout/sessions/${sessionId}`, undefined, account);
  if (session.payment_status !== "paid") return { pending: true };
  if (session.metadata?.showspot_kind === "song") return await fulfillSong(session, account);
  if (session.metadata?.showspot_kind === "doc") return await fulfillDoc(session, account);
  const showId = session.metadata?.showspot_show_id;
  const { data: show } = await admin.from("web_shows").select("*").eq("show_id", showId).maybeSingle();
  if (!show) throw new Error("Show missing for paid session " + sessionId);
  const venue = await venueAccountForShow(show);
  if (venue?.stripe_account_id !== account) throw new Error("Account mismatch for session " + sessionId);
  const qty = parseInt(session.metadata?.quantity ?? "1", 10) || 1;

  const { data: lock, error: lockErr } = await admin.from("web_orders").insert({
    session_id: sessionId, show_id: showId, stripe_account_id: account, buyer_email: session.customer_details?.email ?? session.customer_email,
    amount_total: session.amount_total, quantity: qty,
  }).select("session_id");
  if (lockErr || !lock?.length) {
    // someone else is issuing; wait briefly for their codes
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 700));
      const { data: o } = await admin.from("web_orders").select("codes").eq("session_id", sessionId).maybeSingle();
      if (o?.codes?.length) return { codes: o.codes, emailed: true };
    }
    return { pending: true };
  }
  const email = String(session.customer_details?.email ?? session.customer_email ?? "").toLowerCase();
  const res = await issueTickets(show, {
    userId: session.metadata?.buyer_user_id || null, name: session.metadata?.buyer_name || session.customer_details?.name || email,
    email, qty, priceCents: show.ticket_price_cents, payment: "paid", paymentRef: session.payment_intent ?? sessionId,
  });
  await admin.from("web_orders").update({ codes: res.codes ?? [] }).eq("session_id", sessionId);
  return res;
}

async function claim(body: any) {
  if (!STRIPE_KEY) return json({ error: "Payments aren't set up yet." }, 503);
  const show = await getShow(String(body.slug ?? ""));
  if (!show) return json({ error: "Show not found" }, 404);
  const venue = await venueAccountForShow(show);
  if (!venue?.stripe_account_id) return json({ error: "Show isn't selling tickets" }, 400);
  const res = await fulfill(String(body.session_id ?? ""), venue.stripe_account_id);
  return json(res);
}

// Connect webhook: we don't trust the payload. We re-fetch the session from Stripe before issuing anything.
async function stripeWebhook(req: Request) {
  const evt = await req.json().catch(() => null);
  if (!evt?.type || !evt?.account) return new Response("ignored", { status: 200 });
  if (evt.type === "checkout.session.completed" || evt.type === "checkout.session.async_payment_succeeded") {
    try { await fulfill(evt.data?.object?.id, evt.account); } catch (e) { console.error("webhook", e); return new Response("retry", { status: 500 }); }
  }
  if (evt.type === "account.updated") {
    const { data: v } = await admin.from("venues").select("*").eq("stripe_account_id", evt.account).maybeSingle();
    if (v) { try { await refreshChargesEnabled(v); } catch (e) { console.error(e); } }
    const { data: a } = await admin.from("artists").select("*").eq("stripe_account_id", evt.account).maybeSingle();
    if (a) { try { await refreshArtistCharges(a); } catch (e) { console.error(e); } }
  }
  return new Response("ok", { status: 200 });
}

// ---------- Song sales (the artist, or the band's creator, is the seller) ----------
// The artist gets exactly their price. The buyer pays price + ShowSpot's flat fee + Stripe's fee on top.
const STRIPE_PCT = 0.029, STRIPE_FIXED_CENTS = 30;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;

async function appConfig<T>(key: string, fallback: T): Promise<T> {
  const { data } = await admin.from("app_config").select("value").eq("key", key).maybeSingle();
  return (data?.value ?? fallback) as T;
}
function songPriceCents(song: any) {
  const n = Number(song?.song_price);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}
function songBuyerTotal(priceCents: number, feeCents: number) {
  return Math.ceil((priceCents + feeCents + STRIPE_FIXED_CENTS) / (1 - STRIPE_PCT));
}
function publicUrl(bucket: string, path?: string | null) {
  if (!path) return null;
  return path.startsWith("http") ? path : `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`;
}
async function songSeller(song: any) {
  let artistId: string | null = null, display: string | null = null;
  if (song.band_id) {
    const { data: b } = await admin.from("bands").select("band_creator, band_name").eq("band_id", song.band_id).maybeSingle();
    artistId = b?.band_creator ?? null; display = b?.band_name ?? null;
  } else artistId = song.artist_id ?? null;
  if (!artistId) return { artist: null, display };
  const { data: a } = await admin.from("artists").select("*").eq("artist_id", artistId).maybeSingle();
  return { artist: a ?? null, display: display ?? a?.artist_name ?? "Artist" };
}
async function refreshArtistCharges(artist: any) {
  if (!artist?.stripe_account_id) return false;
  const acct = await stripeV1("GET", `/v1/accounts/${artist.stripe_account_id}`);
  const enabled = acct?.charges_enabled === true;
  if (enabled !== artist.stripe_charges_enabled) {
    await admin.from("artists").update({ stripe_charges_enabled: enabled }).eq("artist_id", artist.artist_id);
  }
  return enabled;
}
async function userOwnsSong(userId: string, song: any) {
  const { data: o } = await admin.from("song_orders").select("session_id").eq("song_id", song.song_id).eq("buyer_id", userId).limit(1);
  if (o?.length) return true;
  if (song.spotter_id === userId || song.uploader_id === userId) return true;
  const { data: mine } = await admin.from("artists").select("artist_id").eq("spotter_id", userId);
  const ids = (mine ?? []).map((a: any) => a.artist_id);
  if (ids.includes(song.artist_id)) return true;
  if (song.band_id) {
    const { data: b } = await admin.from("bands").select("band_members").eq("band_id", song.band_id).maybeSingle();
    if ((b?.band_members ?? []).some((m: string) => ids.includes(m))) return true;
  }
  return false;
}

async function songInfo(req: Request, body: any) {
  const id = String(body.song_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Song not found" }, 404);
  const { data: song } = await admin.from("songs").select("*").eq("song_id", id).eq("song_status", "active").maybeSingle();
  if (!song) return json({ error: "Song not found" }, 404);
  const { artist, display } = await songSeller(song);
  const price = songPriceCents(song);
  const fee = Number(await appConfig("song_platform_fee_cents", 50));
  const forSale = (await appConfig("songs_for_sale", true)) === true && price > 0;
  const user = await userFromAuthHeader(req);
  return json({
    song: {
      id: song.song_id, title: song.song_title, kind: song.song_kind ?? "song", artist: display,
      image_url: publicUrl("song-images", song.song_image), preview_url: publicUrl("songs", song.song_file),
      price_cents: price,
    },
    for_sale: forSale,
    seller_ready: !!(artist?.stripe_account_id && artist?.stripe_charges_enabled),
    fee_cents: fee,
    buyer_total_cents: price > 0 ? songBuyerTotal(price, fee) : 0,
    preview_seconds: Number(await appConfig("song_preview_seconds", 30)),
    owned: user ? await userOwnsSong(user.id, song) : false,
    signed_in_email: user?.email ?? null,
  });
}

async function songCheckout(req: Request, body: any) {
  if (!STRIPE_KEY) return json({ error: "Song sales open soon." }, 503);
  const id = String(body.song_id ?? "");
  const { data: song } = await admin.from("songs").select("*").eq("song_id", id).eq("song_status", "active").maybeSingle();
  if (!song) return json({ error: "Song not found" }, 404);
  const price = songPriceCents(song);
  if (price <= 0) return json({ error: "This song is free. Listen in the ShowSpot app." }, 400);
  if ((await appConfig("songs_for_sale", true)) !== true) return json({ error: "Song sales open soon." }, 400);
  const { artist, display } = await songSeller(song);
  if (!artist?.stripe_account_id) return json({ error: "This artist hasn't set up payments yet." }, 400);
  if (!artist.stripe_charges_enabled && !(await refreshArtistCharges(artist))) return json({ error: "This artist hasn't finished setting up payments yet." }, 400);

  const user = await userFromAuthHeader(req);
  const email = String(user?.email ?? body.email ?? "").trim().toLowerCase();
  const name = String(body.name ?? user?.user_metadata?.full_name ?? "").trim().slice(0, 80);
  if (!emailOk(email)) return json({ error: "Enter a valid email." }, 400);
  if (!name) return json({ error: "Enter your name." }, 400);
  const knownId = user?.id ?? (await findUserIdByEmail(email));
  if (knownId && (await userOwnsSong(knownId, song))) return json({ error: "You already own this song. Open it in the ShowSpot app." }, 400);

  const fee = Number(await appConfig("song_platform_fee_cents", 50));
  const total = songBuyerTotal(price, fee);
  const origin = String(body.origin ?? SITE).replace(/\/$/, "");
  const session = await stripeV1("POST", "/v1/checkout/sessions", {
    mode: "payment",
    customer_email: email,
    line_items: [
      { quantity: 1, price_data: { currency: "usd", unit_amount: price, product_data: { name: `${song.song_title} by ${display}`, description: "Song on ShowSpot" } } },
      { quantity: 1, price_data: { currency: "usd", unit_amount: total - price, product_data: { name: "Service fee", description: "ShowSpot and payment processing" } } },
    ],
    payment_intent_data: {
      application_fee_amount: fee,
      metadata: { showspot_kind: "song", showspot_song_id: song.song_id, buyer_name: name },
    },
    metadata: {
      showspot_kind: "song", showspot_song_id: song.song_id, buyer_name: name, buyer_user_id: user?.id ?? "",
      artist_amount: price, platform_fee: fee,
    },
    success_url: `${origin}/order/{CHECKOUT_SESSION_ID}?song=${encodeURIComponent(song.song_id)}`,
    cancel_url: `${origin}/song/${song.song_id}?canceled=1`,
    expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
  }, artist.stripe_account_id);
  return json({ url: session.url });
}

async function fulfillSong(session: any, account: string) {
  const songId = session.metadata?.showspot_song_id;
  const { data: song } = await admin.from("songs").select("*").eq("song_id", songId).maybeSingle();
  if (!song) throw new Error("Song missing for paid session " + session.id);
  const { artist, display } = await songSeller(song);
  if (artist?.stripe_account_id !== account) throw new Error("Account mismatch for song session " + session.id);
  const email = String(session.customer_details?.email ?? session.customer_email ?? "").toLowerCase();
  const name = session.metadata?.buyer_name || session.customer_details?.name || email;
  const buyerId = await resolvePurchaser(session.metadata?.buyer_user_id || null, name, email);
  const { error } = await admin.from("song_orders").insert({
    session_id: session.id, song_id: song.song_id, buyer_id: buyerId, buyer_email: email,
    amount_total: session.amount_total, artist_amount: Number(session.metadata?.artist_amount ?? 0),
    platform_fee: Number(session.metadata?.platform_fee ?? 0), stripe_account_id: account,
  });
  if (error && !String(error.message).includes("duplicate")) throw error;
  if (!error && buyerId) {
    // put it in the buyer's ShowSpot library (the app reads songs.song_purchasers)
    const list: any[] = Array.isArray(song.song_purchasers) ? song.song_purchasers : [];
    if (!list.some((p) => p?.song_purchaser === buyerId)) {
      const entry = {
        song_purchaser: buyerId, song_price: (Number(session.metadata?.artist_amount ?? 0) / 100).toFixed(2), song_id: song.song_id,
        song_title: song.song_title, song_type: song.band_id ? "band" : "artist", song_artist: song.band_id ?? song.artist_id,
        song_file: song.song_file, song_image: song.song_image, purchase_date: new Date().toISOString(), purchase_type: "paid",
        artist_name: song.band_id ? undefined : display, band_name: song.band_id ? display : undefined, stripe_session_id: session.id,
      };
      const { error: libErr } = await admin.from("songs").update({ song_purchasers: [...list, entry] }).eq("song_id", song.song_id);
      if (libErr) console.error("library add", libErr);
    }
  }
  if (!error && RESEND_KEY && emailOk(email)) {
    const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:auto;color:#14122e">
      <p style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#6b6894;margin:0">ShowSpot receipt</p>
      <h1 style="font-size:24px;margin:6px 0 4px">${esc(song.song_title)}</h1>
      <p style="margin:0 0 14px">by ${esc(display ?? "")}</p>
      <p>Thanks for supporting the artist. The full song is now unlocked in the ShowSpot app. Sign in with <b>${esc(email)}</b> to listen.</p>
      <p style="font-size:13px;color:#6b6894">Total paid: $${(session.amount_total / 100).toFixed(2)}</p></div>`;
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [email], subject: `You bought "${song.song_title}" on ShowSpot`, html }),
    }).catch((e) => console.error("song receipt", e));
  }
  return { song_id: song.song_id, owned: true, title: song.song_title, artist: display };
}

async function songClaim(body: any) {
  if (!STRIPE_KEY) return json({ error: "Payments aren't set up yet." }, 503);
  const { data: song } = await admin.from("songs").select("*").eq("song_id", String(body.song_id ?? "")).maybeSingle();
  if (!song) return json({ error: "Song not found" }, 404);
  const { artist } = await songSeller(song);
  if (!artist?.stripe_account_id) return json({ error: "Song isn't for sale" }, 400);
  return json(await fulfill(String(body.session_id ?? ""), artist.stripe_account_id));
}

// ---------- Scores (sold like songs) and Scripts (free) ----------
async function docSeller(doc: any) {
  let artistId: string | null = null, display: string | null = null;
  if (doc.band_id) {
    const { data: b } = await admin.from("bands").select("band_creator, band_name").eq("band_id", doc.band_id).maybeSingle();
    artistId = b?.band_creator ?? null; display = b?.band_name ?? null;
  } else artistId = doc.artist_id ?? null;
  if (!artistId) return { artist: null, display };
  const { data: a } = await admin.from("artists").select("*").eq("artist_id", artistId).maybeSingle();
  return { artist: a ?? null, display: display ?? a?.artist_name ?? "Artist" };
}
async function userOwnsDoc(userId: string, doc: any) {
  if (doc.uploader_id === userId) return true;
  const { data: o } = await admin.from("doc_orders").select("session_id").eq("doc_id", doc.doc_id).eq("buyer_id", userId).limit(1);
  if (o?.length) return true;
  const { data: mine } = await admin.from("artists").select("artist_id").eq("spotter_id", userId);
  const ids = (mine ?? []).map((a: any) => a.artist_id);
  if (doc.artist_id && ids.includes(doc.artist_id)) return true;
  if (doc.band_id) {
    const { data: b } = await admin.from("bands").select("band_members").eq("band_id", doc.band_id).maybeSingle();
    if ((b?.band_members ?? []).some((m: string) => ids.includes(m))) return true;
  }
  return false;
}
async function docFileLinks(docId: string) {
  const { data: d } = await admin.from("docs").select("file_path, file_name, extra_path, extra_name").eq("doc_id", docId).maybeSingle();
  if (!d) return [];
  const out: { label: string; url: string }[] = [];
  for (const [path, name, label] of [[d.file_path, d.file_name, "PDF"], [d.extra_path, d.extra_name, "Guitar Pro file"]] as const) {
    if (!path) continue;
    const { data } = await admin.storage.from("docs").createSignedUrl(path, 24 * 3600, { download: name ?? true });
    if (data?.signedUrl) out.push({ label: name ? `${label} (${name})` : label, url: data.signedUrl });
  }
  return out;
}
function docPriceCents(doc: any) {
  const n = Number(doc?.price);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

async function docInfo(req: Request, body: any) {
  const id = String(body.doc_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Not found" }, 404);
  const { data: doc } = await admin.from("docs").select("*").eq("doc_id", id).eq("doc_status", "active").maybeSingle();
  if (!doc) return json({ error: "Not found" }, 404);
  const { artist, display } = await docSeller(doc);
  const price = docPriceCents(doc);
  const fee = Number(await appConfig("song_platform_fee_cents", 50));
  const user = await userFromAuthHeader(req);
  const owned = price === 0 || (user ? await userOwnsDoc(user.id, doc) : false);
  let linked: any = null;
  if (doc.linked_song_id) {
    const { data: s } = await admin.from("songs").select("song_id, song_title").eq("song_id", doc.linked_song_id).maybeSingle();
    linked = s ? { id: s.song_id, title: s.song_title } : null;
  }
  return json({
    doc: {
      id: doc.doc_id, kind: doc.doc_kind, title: doc.title, description: doc.description, artist: display,
      image_url: publicUrl("song-images", doc.image), preview_url: publicUrl("song-images", doc.preview_image),
      has_guitar_pro: !!doc.extra_path, price_cents: price, linked_song: linked,
    },
    for_sale: (await appConfig("songs_for_sale", true)) === true && price > 0,
    seller_ready: !!(artist?.stripe_account_id && artist?.stripe_charges_enabled),
    fee_cents: fee,
    buyer_total_cents: price > 0 ? songBuyerTotal(price, fee) : 0,
    owned,
    files: owned ? await docFileLinks(doc.doc_id) : [],
    signed_in_email: user?.email ?? null,
  });
}

async function docCheckout(req: Request, body: any) {
  if (!STRIPE_KEY) return json({ error: "Sales open soon." }, 503);
  const { data: doc } = await admin.from("docs").select("*").eq("doc_id", String(body.doc_id ?? "")).eq("doc_status", "active").maybeSingle();
  if (!doc) return json({ error: "Not found" }, 404);
  const price = docPriceCents(doc);
  if (price <= 0) return json({ error: "This one is free." }, 400);
  if ((await appConfig("songs_for_sale", true)) !== true) return json({ error: "Sales open soon." }, 400);
  const { artist, display } = await docSeller(doc);
  if (!artist?.stripe_account_id) return json({ error: "This artist hasn't set up payments yet." }, 400);
  if (!artist.stripe_charges_enabled && !(await refreshArtistCharges(artist))) return json({ error: "This artist hasn't finished setting up payments yet." }, 400);
  const user = await userFromAuthHeader(req);
  const email = String(user?.email ?? body.email ?? "").trim().toLowerCase();
  const name = String(body.name ?? user?.user_metadata?.full_name ?? "").trim().slice(0, 80);
  if (!emailOk(email)) return json({ error: "Enter a valid email." }, 400);
  if (!name) return json({ error: "Enter your name." }, 400);
  const knownId = user?.id ?? (await findUserIdByEmail(email));
  if (knownId && (await userOwnsDoc(knownId, doc))) return json({ error: "You already own this. Open it in the ShowSpot app." }, 400);
  const fee = Number(await appConfig("song_platform_fee_cents", 50));
  const total = songBuyerTotal(price, fee);
  const origin = String(body.origin ?? SITE).replace(/\/$/, "");
  const session = await stripeV1("POST", "/v1/checkout/sessions", {
    mode: "payment",
    customer_email: email,
    line_items: [
      { quantity: 1, price_data: { currency: "usd", unit_amount: price, product_data: { name: `${doc.title} by ${display}`, description: "Score on ShowSpot" } } },
      { quantity: 1, price_data: { currency: "usd", unit_amount: total - price, product_data: { name: "Service fee", description: "ShowSpot and payment processing" } } },
    ],
    payment_intent_data: { application_fee_amount: fee, metadata: { showspot_kind: "doc", showspot_doc_id: doc.doc_id, buyer_name: name } },
    metadata: { showspot_kind: "doc", showspot_doc_id: doc.doc_id, buyer_name: name, buyer_user_id: user?.id ?? "", artist_amount: price, platform_fee: fee },
    success_url: `${origin}/order/{CHECKOUT_SESSION_ID}?doc=${encodeURIComponent(doc.doc_id)}`,
    cancel_url: `${origin}/score/${doc.doc_id}?canceled=1`,
    expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
  }, artist.stripe_account_id);
  return json({ url: session.url });
}

async function fulfillDoc(session: any, account: string) {
  const { data: doc } = await admin.from("docs").select("*").eq("doc_id", session.metadata?.showspot_doc_id).maybeSingle();
  if (!doc) throw new Error("Doc missing for paid session " + session.id);
  const { artist, display } = await docSeller(doc);
  if (artist?.stripe_account_id !== account) throw new Error("Account mismatch for doc session " + session.id);
  const email = String(session.customer_details?.email ?? session.customer_email ?? "").toLowerCase();
  const name = session.metadata?.buyer_name || session.customer_details?.name || email;
  const buyerId = await resolvePurchaser(session.metadata?.buyer_user_id || null, name, email);
  const { error } = await admin.from("doc_orders").insert({
    session_id: session.id, doc_id: doc.doc_id, buyer_id: buyerId, buyer_email: email,
    amount_total: session.amount_total, artist_amount: Number(session.metadata?.artist_amount ?? 0),
    platform_fee: Number(session.metadata?.platform_fee ?? 0), stripe_account_id: account,
  });
  if (error && !String(error.message).includes("duplicate")) throw error;
  if (!error && RESEND_KEY && emailOk(email)) {
    const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:auto;color:#14122e">
      <p style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#6b6894;margin:0">ShowSpot receipt</p>
      <h1 style="font-size:24px;margin:6px 0 4px">${esc(doc.title)}</h1>
      <p style="margin:0 0 14px">by ${esc(display ?? "")}</p>
      <p>Thanks for supporting the artist. Your score is unlocked. Open it any time in the ShowSpot app, or from the page below, signed in with <b>${esc(email)}</b>.</p>
      <p><a href="${SITE}/score/${doc.doc_id}" style="background:#2a2882;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;display:inline-block">Open your score</a></p>
      <p style="font-size:13px;color:#6b6894">Total paid: $${(session.amount_total / 100).toFixed(2)}</p></div>`;
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [email], subject: `You bought "${doc.title}" on ShowSpot`, html }),
    }).catch((e) => console.error("doc receipt", e));
  }
  return { doc_id: doc.doc_id, owned: true, title: doc.title, artist: display, files: await docFileLinks(doc.doc_id) };
}

async function docClaim(body: any) {
  if (!STRIPE_KEY) return json({ error: "Payments aren't set up yet." }, 503);
  const { data: doc } = await admin.from("docs").select("*").eq("doc_id", String(body.doc_id ?? "")).maybeSingle();
  if (!doc) return json({ error: "Not found" }, 404);
  const { artist } = await docSeller(doc);
  if (!artist?.stripe_account_id) return json({ error: "Not for sale" }, 400);
  return json(await fulfill(String(body.session_id ?? ""), artist.stripe_account_id));
}

// Artists (and band creators) connect Stripe to get paid for songs
async function ownedArtist(userId: string, artistId?: string) {
  let q = admin.from("artists").select("*").eq("spotter_id", userId);
  if (artistId) q = q.eq("artist_id", artistId);
  const { data } = await q.order("created_at").limit(1);
  return data?.[0] ?? null;
}
async function artistConnectOnboard(req: Request, body: any) {
  if (!STRIPE_KEY) return json({ error: "Payments aren't set up yet." }, 503);
  const user = await userFromAuthHeader(req);
  if (!user) return json({ error: "Log in first" }, 401);
  const artist = await ownedArtist(user.id, body.artist_id);
  if (!artist) return json({ error: "Create your artist profile in the ShowSpot app first." }, 403);
  let acctId = artist.stripe_account_id as string | null;
  if (!acctId) {
    const acct = await stripeV1("POST", "/v1/accounts", {
      country: "US",
      email: user.email,
      business_profile: { name: artist.artist_name ?? undefined, mcc: "7929", product_description: "Music sold to fans through ShowSpot" },
      controller: { fees: { payer: "account" }, losses: { payments: "stripe" }, stripe_dashboard: { type: "full" } },
      capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
      metadata: { showspot_artist_id: artist.artist_id },
    });
    acctId = acct.id;
    await admin.from("artists").update({ stripe_account_id: acctId }).eq("artist_id", artist.artist_id);
  }
  const back = String(body.return_url ?? `${SITE}/artist`);
  const link = await stripeV1("POST", "/v1/account_links", {
    account: acctId, type: "account_onboarding", refresh_url: back, return_url: back,
    collection_options: { fields: "currently_due" },
  });
  return json({ url: link.url });
}
async function artistConnectStatus(req: Request) {
  const user = await userFromAuthHeader(req);
  if (!user) return json({ error: "Log in first" }, 401);
  const artist = await ownedArtist(user.id);
  if (!artist) return json({ artist: null });
  let enabled = artist.stripe_charges_enabled;
  if (STRIPE_KEY && artist.stripe_account_id) { try { enabled = await refreshArtistCharges(artist); } catch (e) { console.error(e); } }
  const { data: bands } = await admin.from("bands").select("band_name").eq("band_creator", artist.artist_id);
  return json({
    artist: { artist_id: artist.artist_id, artist_name: artist.artist_name },
    bands_paid_here: (bands ?? []).map((b: any) => b.band_name),
    payments_configured: !!STRIPE_KEY,
    connected: !!artist.stripe_account_id,
    charges_enabled: enabled,
    dashboard_url: artist.stripe_account_id ? `https://dashboard.stripe.com/${artist.stripe_account_id}` : null,
  });
}

// ---------- Venues and shows created from the website ----------
function slugify(t: string) {
  return t.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}
// "2026-12-11" + "19:30" in Albany time -> UTC ISO string (handles daylight saving)
function nyToUtc(date: string, time: string) {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess));
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asNy = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
  return new Date(guess + (guess - asNy)).toISOString();
}

async function createVenue(req: Request, body: any) {
  const user = await userFromAuthHeader(req);
  if (!user) return json({ error: "Log in first" }, 401);
  const existing = await ownedVenue(user.id);
  if (existing) return json({ venue: existing });
  const name = String(body.name ?? "").trim().slice(0, 80);
  const address = String(body.address ?? "").trim().slice(0, 160);
  const cap = parseInt(body.capacity ?? "", 10);
  if (name.length < 2) return json({ error: "Enter your venue's name." }, 400);
  if (address.length < 5) return json({ error: "Enter your venue's address." }, 400);
  await ensureSpotter(user.id, String(user.user_metadata?.full_name ?? ""), user.email ?? "");
  const { data: v, error } = await admin.from("venues").insert({
    venue_name: name, spotter_id: user.id, venue_owner: String(user.user_metadata?.full_name ?? user.email ?? ""),
    venue_max_cap: Number.isFinite(cap) && cap > 0 ? String(cap) : null, venue_address: { formatted_address: address },
  }).select("*").single();
  if (error) { console.error(error); return json({ error: "Couldn't create your venue. Try again." }, 500); }
  await admin.from("spotters").update({ is_venue: true, venue_id: v.venue_id }).eq("id", user.id);
  return json({ venue: v });
}

async function createShow(req: Request, body: any) {
  const user = await userFromAuthHeader(req);
  if (!user) return json({ error: "Log in first" }, 401);
  const venue = await ownedVenue(user.id, body.venue_id);
  if (!venue) return json({ error: "Set up your venue first." }, 403);
  const headliner = String(body.headliner ?? "").trim().slice(0, 80);
  const support = String(body.support ?? "").split(",").map((x: string) => x.trim()).filter(Boolean).slice(0, 6);
  const date = String(body.date ?? "");
  const doors = String(body.doors ?? "");
  const startT = String(body.start ?? "") || doors;
  if (!headliner) return json({ error: "Who's headlining?" }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: "Pick a date." }, 400);
  if (!/^\d{2}:\d{2}$/.test(doors)) return json({ error: "Pick a doors time." }, 400);
  const startsAt = nyToUtc(date, /^\d{2}:\d{2}$/.test(startT) ? startT : doors);
  const doorsAt = nyToUtc(date, doors);
  if (new Date(startsAt).getTime() < Date.now()) return json({ error: "That date has already passed." }, 400);
  const dollars = Number(body.price ?? 0);
  if (!Number.isFinite(dollars) || dollars < 0 || dollars > 1000) return json({ error: "Enter a price between $0 and $1,000." }, 400);
  const cents = Math.round(dollars * 100);
  if (cents > 0 && cents < 100) return json({ error: "Paid tickets must be at least $1." }, 400);
  const capIn = parseInt(body.capacity ?? "", 10);
  const capacity = Number.isFinite(capIn) && capIn > 0 ? capIn : (parseInt(venue.venue_max_cap ?? "", 10) || null);
  const description = String(body.description ?? "").trim().slice(0, 600) || null;
  const address = venue.venue_address?.formatted_address ?? null;
  const posterIn = String(body.poster_url ?? "");
  const poster_url = posterIn.startsWith(`${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/flyers/`) ? posterIn : null;

  // status 'web': lives on the website only until the iOS app learns about web shows
  const { data: show, error } = await admin.from("shows").insert({
    show_members: [], show_venue: venue.venue_id, show_promoter: user.id,
    show_preferred_date: date, show_preferred_time: doors, show_date: date, show_time: doors,
    show_ticket_price: dollars.toFixed(2), ticket_price: dollars, show_status: "web", venue_decision: true,
    show_description: description,
  }).select("show_id").single();
  if (error || !show) { console.error(error); return json({ error: "Couldn't create the show. Try again." }, 500); }

  const base = `${slugify(headliner)}-${slugify(venue.venue_name ?? "venue")}-${date.slice(5).replace("-", "")}`;
  let slug = base;
  for (let i = 0; i < 5; i++) {
    const { data: taken } = await admin.from("web_shows").select("show_id").eq("slug", slug).maybeSingle();
    if (!taken) break;
    slug = `${base}-${Math.random().toString(36).slice(2, 5)}`;
  }
  const { error: wErr } = await admin.from("web_shows").insert({
    show_id: show.show_id, slug, headliner, supporting_acts: support, venue_name: venue.venue_name ?? "Venue",
    venue_address: address, starts_at: startsAt, doors_at: doorsAt, ticket_price_cents: cents, capacity,
    description, poster_url, is_demo: false, is_listed: true,
  });
  if (wErr) { console.error(wErr); await admin.from("shows").delete().eq("show_id", show.show_id); return json({ error: "Couldn't create the show. Try again." }, 500); }
  const pin = String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, "0");
  await admin.from("web_show_secrets").insert({ show_id: show.show_id, door_pin: pin });
  return json({ ok: true, slug, door_pin: pin, needs_payments: cents > 0 && !venue.stripe_charges_enabled });
}

async function setListed(req: Request, body: any) {
  const user = await userFromAuthHeader(req);
  if (!user) return json({ error: "Log in first" }, 401);
  const showId = String(body.show_id ?? "");
  if (!(await canManageShow(user.id, showId))) return json({ error: "Not your show" }, 403);
  await admin.from("web_shows").update({ is_listed: !!body.listed }).eq("show_id", showId);
  return json({ ok: true });
}

// ---------- Flyer upload: save the image and let Claude Haiku read the show details ----------
const FLYER_TOOL = {
  name: "save_shows",
  description: "Save every show advertised on the flyer.",
  input_schema: {
    type: "object",
    properties: {
      shows: {
        type: "array",
        items: {
          type: "object",
          properties: {
            headliner: { type: "string", description: "Main/top-billed act" },
            supporting_acts: { type: "array", items: { type: "string" } },
            date: { type: "string", description: "YYYY-MM-DD. Infer the year as the next upcoming occurrence if missing." },
            doors: { type: "string", description: "Doors time HH:MM 24h, empty if not shown" },
            start: { type: "string", description: "Show/music start time HH:MM 24h, empty if not shown" },
            price: { type: "number", description: "Advance/online ticket price in USD; 0 if free; omit if not shown" },
            age_limit: { type: "string", description: "e.g. 21+, all ages; empty if not shown" },
            venue_name: { type: "string" },
            details: { type: "string", description: "Short extra info worth showing fans (genre, theme, special notes). One or two sentences max." },
          },
          required: ["headliner", "date"],
        },
      },
      readable: { type: "boolean", description: "false if this does not look like a show flyer or is unreadable" },
    },
    required: ["shows", "readable"],
  },
};

async function extractFlyer(req: Request, body: any) {
  const user = await userFromAuthHeader(req);
  if (!user) return json({ error: "Log in first" }, 401);
  const venue = await ownedVenue(user.id, body.venue_id);
  if (!venue) return json({ error: "Set up your venue first." }, 403);
  const media = String(body.media_type ?? "");
  const data = String(body.data ?? "");
  if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(media)) return json({ error: "Upload a JPG, PNG or PDF." }, 400);
  if (!data || data.length > 7_000_000) return json({ error: "That file is too big. Try one under 5 MB." }, 400);

  // keep the flyer so it can be shown on the ticket page
  let poster_url: string | null = null;
  if (media !== "application/pdf") {
    const bin = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const path = `${venue.venue_id}/${crypto.randomUUID()}.${media.split("/")[1].replace("jpeg", "jpg")}`;
    const { error } = await admin.storage.from("flyers").upload(path, bin, { contentType: media });
    if (!error) poster_url = admin.storage.from("flyers").getPublicUrl(path).data.publicUrl;
    else console.error("flyer upload", error);
  }
  if (!ANTHROPIC_KEY) return json({ poster_url, shows: [], ai: false, message: "Flyer saved. Auto-fill isn't switched on yet, so fill in the details below." });

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: FLYER_MODEL,
      max_tokens: 1500,
      tools: [FLYER_TOOL],
      tool_choice: { type: "tool", name: "save_shows" },
      messages: [{
        role: "user",
        content: [
          media === "application/pdf"
            ? { type: "document", source: { type: "base64", media_type: media, data } }
            : { type: "image", source: { type: "base64", media_type: media, data } },
          { type: "text", text: `This is a flyer for live music at ${venue.venue_name}. Today is ${today} (America/New_York). Extract every show on it. Only use what's actually on the flyer; leave fields empty rather than guessing, except infer a missing year as the next upcoming date. Convert times like "8pm" to 20:00.` },
        ],
      }],
    }),
  });
  if (!r.ok) { console.error("anthropic", r.status, await r.text()); return json({ poster_url, shows: [], ai: false, message: "Couldn't read that flyer automatically. Fill in the details below." }); }
  const out = await r.json();
  const input = out.content?.find((c: any) => c.type === "tool_use")?.input ?? {};
  const shows = (Array.isArray(input.shows) ? input.shows : []).slice(0, 20).map((x: any) => ({
    headliner: String(x.headliner ?? "").slice(0, 80),
    support: (Array.isArray(x.supporting_acts) ? x.supporting_acts : []).map(String).join(", ").slice(0, 200),
    date: /^\d{4}-\d{2}-\d{2}$/.test(x.date ?? "") ? x.date : "",
    doors: /^\d{2}:\d{2}$/.test(x.doors ?? "") ? x.doors : "",
    start: /^\d{2}:\d{2}$/.test(x.start ?? "") ? x.start : "",
    price: typeof x.price === "number" && x.price >= 0 ? x.price : null,
    description: [x.age_limit, x.details].filter(Boolean).join(". ").slice(0, 600),
  })).filter((x: any) => x.headliner);
  return json({ poster_url, shows, ai: true, readable: input.readable !== false });
}

// Email band members who were added but aren't on ShowSpot yet. Only a member of the band can trigger it,
// and each invite is emailed at most once.
async function bandInviteEmails(req: Request, body: any) {
  const user = await userFromAuthHeader(req);
  if (!user) return json({ error: "Sign in first" }, 401);
  const bandId = String(body.band_id ?? "");
  const { data: band } = await admin.from("bands").select("band_id, band_name, band_members, band_creator").eq("band_id", bandId).maybeSingle();
  if (!band) return json({ error: "Band not found" }, 404);
  const { data: mine } = await admin.from("artists").select("artist_id, artist_name").eq("spotter_id", user.id);
  const me = (mine ?? []).find((a: any) => (band.band_members ?? []).includes(a.artist_id));
  if (!me) return json({ error: "Only band members can send invites" }, 403);
  if (!RESEND_KEY) return json({ sent: 0, reason: "email not configured" });
  const { data: invites } = await admin.from("band_invites")
    .select("invite_id, invite_name, invite_email").eq("band_id", bandId).eq("status", "pending")
    .is("emailed_at", null).not("invite_email", "is", null).limit(12);
  const APP = "https://apps.apple.com/app/id6749833970";
  let sent = 0;
  for (const i of invites ?? []) {
    if (!emailOk(i.invite_email)) continue;
    const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:auto;color:#14122e">
      <p style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#6b6894;margin:0">ShowSpot</p>
      <h1 style="font-size:24px;margin:6px 0 10px">${esc(me.artist_name)} added you to ${esc(band.band_name)}</h1>
      <p>Hi ${esc(i.invite_name)}, your band is on ShowSpot, the app for booking and promoting live shows.</p>
      <p>Download ShowSpot, sign up with <b>${esc(i.invite_email)}</b> and create your artist profile. You'll get a request to join ${esc(band.band_name)} right away.</p>
      <p><a href="${APP}" style="background:#2a2882;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;display:inline-block">Get ShowSpot</a></p>
      <p style="font-size:13px;color:#6b6894">Not you, or not in this band? Just ignore this email.</p>
    </div>`;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [i.invite_email], subject: `${me.artist_name} added you to ${band.band_name} on ShowSpot`, html }),
    });
    if (r.ok) {
      sent++;
      await admin.from("band_invites").update({ emailed_at: new Date().toISOString() }).eq("invite_id", i.invite_id);
    } else console.error("band invite email", await r.text());
  }
  return json({ sent });
}

// After a venue accepts an app-promoted show, email every act a short "you agree to play" request.
// Only the venue owner can trigger it, and it only goes out once per venue acceptance.
async function lineupEmails(req: Request, body: any) {
  const user = await userFromAuthHeader(req);
  if (!user) return json({ error: "Sign in first" }, 401);
  const showId = String(body.show_id ?? "");
  const { data: show } = await admin.from("shows").select("*").eq("show_id", showId).maybeSingle();
  if (!show) return json({ error: "Show not found" }, 404);
  const { data: venue } = await admin.from("venues").select("venue_name, spotter_id, venue_address").eq("venue_id", show.show_venue).maybeSingle();
  if (!venue || venue.spotter_id !== user.id) return json({ error: "Only the venue can send these" }, 403);
  if (!show.venue_decision) return json({ error: "Accept the show first" }, 400);
  if (show.lineup_emailed_at) return json({ sent: 0, already: true });
  if (!RESEND_KEY) return json({ sent: 0, reason: "email not configured" });
  await admin.from("shows").update({ lineup_emailed_at: new Date().toISOString() }).eq("show_id", showId);

  const members: any[] = Array.isArray(show.show_members) ? show.show_members : [];
  const artistIds = members.filter((m) => m.show_member_type === "artist").map((m) => m.show_member_id);
  const bandIds = members.filter((m) => m.show_member_type === "band").map((m) => m.show_member_id);
  const { data: bands } = bandIds.length ? await admin.from("bands").select("band_id, band_members").in("band_id", bandIds) : { data: [] as any[] };
  const allArtistIds = [...artistIds, ...(bands ?? []).flatMap((b: any) => b.band_members ?? [])];
  if (!allArtistIds.length) return json({ sent: 0 });
  const { data: artists } = await admin.from("artists").select("artist_id, artist_name, spotter_id").in("artist_id", allArtistIds);
  const spotterIds = [...new Set((artists ?? []).map((a: any) => a.spotter_id).filter(Boolean))];
  const { data: spotters } = await admin.from("spotters").select("id, email, full_name").in("id", spotterIds);

  const date = String(show.show_date ?? show.show_preferred_date ?? "");
  const when = date ? new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) : "TBD";
  const t = String(show.show_time ?? show.show_preferred_time ?? "").slice(0, 5);
  const time = /^\d{2}:\d{2}$/.test(t) ? new Date(`2000-01-01T${t}:00Z`).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }) : "";
  const lineup = members.map((m) => esc(String(m.show_member_name ?? ""))).filter(Boolean).join(", ");
  const price = Number(show.ticket_price ?? 0) > 0 ? `$${Number(show.ticket_price).toFixed(2)}` : "Free";
  const address = venue.venue_address?.formatted_address ?? "";
  const APP = "https://apps.apple.com/app/id6749833970";
  let sent = 0;
  for (const sp of spotters ?? []) {
    if (!sp.email || !emailOk(sp.email)) continue;
    const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:auto;color:#14122e">
      <p style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#6b6894;margin:0">ShowSpot · Show confirmation</p>
      <h1 style="font-size:24px;margin:6px 0 12px">${esc(venue.venue_name ?? "The venue")} confirmed your show</h1>
      <table style="font-size:15px;border-collapse:collapse;margin-bottom:14px">
        <tr><td style="padding:3px 12px 3px 0;color:#6b6894">Venue</td><td>${esc(venue.venue_name ?? "")}${address ? `, ${esc(address)}` : ""}</td></tr>
        <tr><td style="padding:3px 12px 3px 0;color:#6b6894">Date</td><td>${esc(when)}${time ? ` at ${esc(time)}` : ""}</td></tr>
        <tr><td style="padding:3px 12px 3px 0;color:#6b6894">Lineup</td><td>${lineup}</td></tr>
        <tr><td style="padding:3px 12px 3px 0;color:#6b6894">Tickets</td><td>${price} (set by the venue)</td></tr>
      </table>
      <p style="background:#f3f1ff;padding:12px 14px;border-radius:10px;font-size:14px">
        By tapping <b>Accept</b> in ShowSpot, you agree to perform at this show on the date and time above.
        If you can't make it, tap <b>Decline</b> so the promoter can line up someone else.
        The show goes live once every act has accepted.</p>
      <p><a href="${APP}" style="background:#2a2882;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;display:inline-block">Open ShowSpot to respond</a></p>
      <p style="font-size:13px;color:#6b6894">You'll find the request under Notifications.</p>
    </div>`;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [sp.email], subject: `Confirm your show at ${venue.venue_name} on ${when}`, html }),
    });
    if (r.ok) sent++; else console.error("lineup email", await r.text());
  }
  return json({ sent });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (new URL(req.url).searchParams.get("stripe") === "webhook") return await stripeWebhook(req);
  try {
    const body = await req.json().catch(() => ({}));
    switch (body.action) {
      case "reserve": return await reserve(req, body);
      case "get": return await getTicket(body);
      case "checkin": return await checkin(body);
      case "my-shows": return await myShows(req);
      case "connect-onboard": return await connectOnboard(req, body);
      case "connect-status": return await connectStatus(req);
      case "set-price": return await setPrice(req, body);
      case "checkout": return await checkout(req, body);
      case "claim": return await claim(body);
      case "create-venue": return await createVenue(req, body);
      case "create-show": return await createShow(req, body);
      case "set-listed": return await setListed(req, body);
      case "extract-flyer": return await extractFlyer(req, body);
      case "band-invite-emails": return await bandInviteEmails(req, body);
      case "lineup-emails": return await lineupEmails(req, body);
      case "song-info": return await songInfo(req, body);
      case "song-checkout": return await songCheckout(req, body);
      case "song-claim": return await songClaim(body);
      case "doc-info": return await docInfo(req, body);
      case "doc-checkout": return await docCheckout(req, body);
      case "doc-claim": return await docClaim(body);
      case "artist-connect-onboard": return await artistConnectOnboard(req, body);
      case "artist-connect-status": return await artistConnectStatus(req);
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error && e.message.startsWith("Stripe") ? "Payment provider error. Try again." : (e as Error)?.message ?? "Something went wrong" }, 500);
  }
});
