// Shorts: up to 60-second videos from artists and bands, watched full screen.
import { Alert } from 'react-native';
import { supabase } from '../lib/supabase';
import { getBlockedIds } from './safety';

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
  credit?: string; // artist or band name
};

export const SHORT_COLUMNS = 'short_id, video_path, caption, artist_id, band_id, uploader_id, duration_s, width, height, created_at';

export const shortUrl = (path: string) =>
  path.startsWith('http') ? path : supabase.storage.from('shorts').getPublicUrl(path).data.publicUrl;

async function withCredits(rows: Short[]): Promise<Short[]> {
  const aIds = [...new Set(rows.filter(r => r.artist_id && !r.band_id).map(r => r.artist_id as string))];
  const bIds = [...new Set(rows.filter(r => r.band_id).map(r => r.band_id as string))];
  const [a, b] = await Promise.all([
    aIds.length ? supabase.from('artists').select('artist_id, artist_name').in('artist_id', aIds) : Promise.resolve({ data: [] as any[] }),
    bIds.length ? supabase.from('bands').select('band_id, band_name').in('band_id', bIds) : Promise.resolve({ data: [] as any[] }),
  ]);
  const an = new Map((a.data || []).map((x: any) => [x.artist_id, x.artist_name]));
  const bn = new Map((b.data || []).map((x: any) => [x.band_id, x.band_name]));
  return rows.map(r => ({ ...r, credit: (r.band_id ? bn.get(r.band_id) : an.get(r.artist_id as string)) || 'ShowSpot artist' }));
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
