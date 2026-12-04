// Opens ShowSpot website pages (tickets, song checkout, artist payouts) in an in-app browser sheet,
// signed in with a one-time handoff code so people don't have to log in again.
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '../lib/supabase';

export const WEB_SITE = 'https://showspot.albanyfirst.org';

export async function openWebPage(path: string) {
  let url = `${WEB_SITE}${path}`;
  try {
    const { data: s } = await supabase.auth.getSession();
    if (s?.session) {
      const { data } = await supabase.functions.invoke('web-handoff', { body: {} });
      const code = (data as any)?.token_hash;
      if (code) url += `#handoff=${encodeURIComponent(code)}`;
    }
  } catch { /* open signed out if the code can't be made */ }
  await WebBrowser.openBrowserAsync(url, {
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    controlsColor: '#ff00ff',
    toolbarColor: '#2a2882',
  });
}

/** Opens the song's checkout page. Resolves when the sheet is closed; refreshes what the user owns. */
export async function openSongCheckout(songId: string) {
  await openWebPage(`/song/${songId}`);
  await refreshOwnedSongs();
}

export const openArtistPayouts = () => openWebPage('/artist');

// ---- Song sales settings (app_config) and the songs this user can play in full ----
type SongSales = { forSale: boolean; feeCents: number; previewSeconds: number };
let sales: SongSales = { forSale: true, feeCents: 50, previewSeconds: 30 };
let salesLoaded: Promise<SongSales> | null = null;

export function loadSongSales(force = false): Promise<SongSales> {
  if (salesLoaded && !force) return salesLoaded;
  salesLoaded = (async () => {
    try {
      const { data } = await supabase.from('app_config').select('key, value')
        .in('key', ['songs_for_sale', 'song_platform_fee_cents', 'song_preview_seconds']);
      const get = (k: string) => data?.find((r: any) => r.key === k)?.value;
      sales = {
        forSale: get('songs_for_sale') !== false,
        feeCents: Number(get('song_platform_fee_cents') ?? 50),
        previewSeconds: Number(get('song_preview_seconds') ?? 30),
      };
    } catch { /* keep defaults */ }
    return sales;
  })();
  return salesLoaded;
}
export const songSales = () => sales;

/** What the buyer pays: the artist's full price + ShowSpot's flat fee + card processing (2.9% + 30¢). */
export function buyerTotalCents(priceDollars: number | string, feeCents = sales.feeCents) {
  const p = Math.round(Number(priceDollars) * 100);
  if (!(p > 0)) return 0;
  return Math.ceil((p + feeCents + 30) / (1 - 0.029));
}
export const fmtCents = (c: number) => `$${(c / 100).toFixed(2)}`;

let owned = new Set<string>();
let ownedFor: string | null = null;
const listeners = new Set<() => void>();
export function onOwnedSongsChange(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

export async function refreshOwnedSongs(): Promise<Set<string>> {
  try {
    const { data: s } = await supabase.auth.getSession();
    const uid = s?.session?.user.id ?? null;
    if (!uid) { owned = new Set(); ownedFor = null; }
    else {
      const { data, error } = await supabase.rpc('my_full_song_ids');
      if (!error) { owned = new Set((data as string[]) ?? []); ownedFor = uid; }
    }
  } catch { /* keep last known */ }
  listeners.forEach((fn) => fn());
  return owned;
}
export const ownsSong = (songId: string) => owned.has(songId);
export const ownedSongsUser = () => ownedFor;

/** A paid song the user hasn't bought (and didn't make) plays as a preview. */
export function isPreviewOnly(song: { song_id: string; song_price?: string | number | null }) {
  const price = Number(song.song_price ?? 0);
  return sales.forSale && price > 0 && !owned.has(song.song_id);
}
