// Shorts: up to 60-second videos from artists and bands, watched full screen.
import { Alert } from 'react-native';
import { supabase } from '../lib/supabase';
import { getBlockedIds } from './safety';
import { stillUrl } from './stills';

export const SHORT_MAX_SECONDS = 60;
export const SHORT_MAX_MB = 48; // bucket allows 50 MB; leave a little room

export type Short = {
  short_id: string;
  video_path: string;
  caption?: string | null;
  artist_id?: string | null;
  band_id?: string | null;
  uploader_id: string;
  duration_s?: number | null;
  width?: number | null;
  height?: number | null;
  created_at?: string;
  has_audio?: boolean;
  cover_path?: string | null;
  cover_still_id?: string | null;
  credit?: string; // artist or band name
  cover?: string | null; // resolved cover image URL
};

export const SHORT_COLUMNS = 'short_id, video_path, caption, artist_id, band_id, uploader_id, duration_s, width, height, created_at, has_audio, cover_path, cover_still_id';

export const shortUrl = (path: string) =>
  path.startsWith('http') ? path : supabase.storage.from('shorts').getPublicUrl(path).data.publicUrl;

/** Fill in credits (artist/band name) and cover image URLs. */
export async function withCredits(rows: Short[]): Promise<Short[]> {
  const aIds = [...new Set(rows.filter(r => r.artist_id && !r.band_id).map(r => r.artist_id as string))];
  const bIds = [...new Set(rows.filter(r => r.band_id).map(r => r.band_id as string))];
  const sIds = [...new Set(rows.map(r => r.cover_still_id).filter(Boolean) as string[])];
  const [a, b, st] = await Promise.all([
    aIds.length ? supabase.from('artists').select('artist_id, artist_name').in('artist_id', aIds) : Promise.resolve({ data: [] as any[] }),
    bIds.length ? supabase.from('bands').select('band_id, band_name').in('band_id', bIds) : Promise.resolve({ data: [] as any[] }),
    sIds.length ? supabase.from('stills').select('still_id, image_path').in('still_id', sIds) : Promise.resolve({ data: [] as any[] }),
  ]);
  const an = new Map((a.data || []).map((x: any) => [x.artist_id, x.artist_name]));
  const bn = new Map((b.data || []).map((x: any) => [x.band_id, x.band_name]));
  const sp = new Map((st.data || []).map((x: any) => [x.still_id, x.image_path]));
  return rows.map(r => ({
    ...r,
    credit: (r.band_id ? bn.get(r.band_id) : an.get(r.artist_id as string)) || 'ShowSpot artist',
    cover: r.cover_still_id ? stillUrl(sp.get(r.cover_still_id)) : stillUrl(r.cover_path),
  }));
}

/** Newest Shorts, minus anyone I've blocked. */
export async function loadShorts(limit = 60): Promise<Short[]> {
  const { data, error } = await supabase.from('shorts').select(SHORT_COLUMNS)
    .eq('short_status', 'active').order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  const blocked = await getBlockedIds();
  const rows = ((data || []) as Short[]).filter(r =>
    !blocked.has(String(r.artist_id)) && !blocked.has(String(r.band_id)) && !blocked.has(String(r.uploader_id)));
  return withCredits(rows);
}

export function confirmDeleteShort(s: Short, onDeleted: () => void) {
  Alert.alert('Delete this Short?', "It'll be gone for good.", [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive',
      onPress: async () => {
        const { data, error } = await supabase.rpc('delete_my_short', { p_short_id: s.short_id });
        if (error) { Alert.alert("Couldn't delete it", error.message); return; }
        // Remove the video file too (works when it's in your own folder)
        const path = (data as string | null) ?? s.video_path;
        if (path) supabase.storage.from('shorts').remove([path]).catch(() => {});
        onDeleted();
      },
    },
  ]);
}

export const fmtDuration = (s?: number | null) => {
  if (!s && s !== 0) return '';
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/** Shorts on an artist's or band's profile. */
export async function loadProfileShorts(opts: { artistId?: string; bandId?: string }): Promise<Short[]> {
  let q = supabase.from('shorts').select(SHORT_COLUMNS).eq('short_status', 'active').order('created_at', { ascending: false }).limit(60);
  q = opts.bandId ? q.eq('band_id', opts.bandId) : q.eq('artist_id', opts.artistId ?? '').is('band_id', null);
  const { data, error } = await q;
  if (error) throw error;
  return withCredits((data || []) as Short[]);
}

/** My Shorts (as me, or as one of my bands), for Make a Post. */
export async function loadMyShorts(opts: { artistId?: string; bandId?: string | null }): Promise<Short[]> {
  return loadProfileShorts({ artistId: opts.artistId, bandId: opts.bandId ?? undefined });
}

/** Post a Short to the Home feed. */
export async function postShortToFeed(s: Pick<Short, 'short_id' | 'band_id' | 'caption'>, caption?: string | null) {
  const { error } = await supabase.rpc('create_post', {
    p_short_id: s.short_id, p_caption: caption ?? s.caption ?? null, p_band_id: s.band_id ?? null,
  });
  if (error) throw error;
}
