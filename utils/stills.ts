// Stills: free, credited images artists upload, used as song/album art and show flyers. No money.
import { Alert } from 'react-native';
import { supabase } from '../lib/supabase';

export type ShareMode = 'free' | 'ask' | 'mine';
export type Still = {
  still_id: string;
  image_path: string;
  title?: string | null;
  artist_id?: string | null;
  band_id?: string | null;
  uploader_id: string;
  share_mode: ShareMode;
  created_at?: string;
  credit?: string; // artist or band name
};

export const STILL_COLUMNS = 'still_id, image_path, title, artist_id, band_id, uploader_id, share_mode, created_at';

export const SHARE_LABEL: Record<ShareMode, string> = {
  free: 'Free to use with credit',
  ask: 'Ask first',
  mine: 'Just mine',
};
export const SHARE_HELP: Record<ShareMode, string> = {
  free: 'Anyone on ShowSpot can use it for flyers, covers and song art. You\'re always credited.',
  ask: 'Others can see it, but only you can use it until asking is built in.',
  mine: 'Only you (and your band) can use it.',
};

export const stillUrl = (path?: string | null) =>
  !path ? null : path.startsWith('http') ? path : supabase.storage.from('song-images').getPublicUrl(path).data.publicUrl;

/** Fill in the credit (band or artist name) for a list of stills. */
export async function withCredits(rows: Still[]): Promise<Still[]> {
  const aIds = [...new Set(rows.filter(r => r.artist_id && !r.band_id).map(r => r.artist_id as string))];
  const bIds = [...new Set(rows.filter(r => r.band_id).map(r => r.band_id as string))];
  const [a, b] = await Promise.all([
    aIds.length ? supabase.from('artists').select('artist_id, artist_name').in('artist_id', aIds) : Promise.resolve({ data: [] as any[] }),
    bIds.length ? supabase.from('bands').select('band_id, band_name').in('band_id', bIds) : Promise.resolve({ data: [] as any[] }),
  ]);
  const an = new Map((a.data || []).map((x: any) => [x.artist_id, x.artist_name]));
  const bn = new Map((b.data || []).map((x: any) => [x.band_id, x.band_name]));
  return rows.map(r => ({ ...r, credit: r.band_id ? bn.get(r.band_id) : an.get(r.artist_id as string) }));
}

/** Search stills. usableOnly = only ones I'm allowed to use (free, or mine). */
export async function searchStills(q: string, opts: { usableOnly?: boolean; myId?: string | null } = {}): Promise<Still[]> {
  let query = supabase.from('stills').select(STILL_COLUMNS).eq('still_status', 'active').order('created_at', { ascending: false }).limit(60);
  const term = q.trim();
  if (term) query = query.ilike('title', `%${term.replace(/[%_]/g, '')}%`);
  const { data, error } = await query;
  if (error) throw error;
  let rows = (data || []) as Still[];
  rows = await withCredits(rows);
  // name search also matches the artist/band credit
  if (term) {
    const t = term.toLowerCase();
    const { data: more } = await supabase.from('stills').select(STILL_COLUMNS).eq('still_status', 'active').order('created_at', { ascending: false }).limit(200);
    const extra = (await withCredits((more || []) as Still[])).filter(s => (s.credit ?? '').toLowerCase().includes(t));
    const seen = new Set(rows.map(r => r.still_id));
    rows = [...rows, ...extra.filter(s => !seen.has(s.still_id))];
  }
  if (opts.usableOnly) rows = rows.filter(s => s.share_mode === 'free' || (opts.myId && s.uploader_id === opts.myId));
  return rows;
}

const creditCache = new Map<string, string | null>();
export async function stillCredit(stillId?: string | null): Promise<string | null> {
  if (!stillId) return null;
  if (creditCache.has(stillId)) return creditCache.get(stillId)!;
  const { data } = await supabase.rpc('still_credit', { p_still_id: stillId });
  const name = (data as string | null) ?? null;
  creditCache.set(stillId, name);
  return name;
}

export function confirmDeleteStill(s: Still, onDeleted: () => void) {
  Alert.alert('Delete this still?', 'It will also be removed from every song, album and flyer that uses it.', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive',
      onPress: async () => {
        const { error } = await supabase.rpc('delete_my_still', { p_still_id: s.still_id });
        if (error) Alert.alert("Couldn't delete it", error.message);
        else onDeleted();
      },
    },
  ]);
}
