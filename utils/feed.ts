// The Home feed: artist/band posts (full-screen Still + Sample + caption), with an upcoming show in every 4th slot.
import { supabase } from '../lib/supabase';
import { getBlockedIds } from './safety';
import { stillUrl } from './stills';
import { shortUrl } from './shorts';

/** Someone who made part of a post (the poster, the Still's artist, the Sample's or Short's artist). */
export type PostPerson = { role: string; name: string; artist_id?: string | null; band_id?: string | null };

export type FeedPost = {
  kind: 'post';
  key: string;
  post_id: string;
  image: string;            // public URL of the Still (or the Short's cover; '' if it has none)
  video?: { short_id: string; url: string; hasAudio: boolean } | null; // a post made from a Short
  art_credit?: string | null; // when the Still isn't the poster's own
  by: string;               // artist or band name
  artist_id?: string | null;
  band_id?: string | null;
  uploader_id: string;
  caption?: string | null;
  sample?: { song_id: string; title: string; url: string } | null;
  linked_song_id?: string | null;
  people: PostPerson[];     // more than one = "See the artist" asks which
  like_count: number;
  liked: boolean;
  created_at: string;
};
export type FeedShow = {
  kind: 'show';
  key: string;
  show_id: string;
  slug: string;
  image: string | null;     // the flyer
  headliner: string;
  support: string[];
  venue: string;
  starts_at: string;
  price_cents: number;
};
export type FeedItem = FeedPost | FeedShow;

export const SHOW_EVERY = 4; // every 4th slot is an upcoming show

const audioUrl = (path?: string | null) =>
  !path ? '' : path.startsWith('http') ? path : supabase.storage.from('songs').getPublicUrl(path).data.publicUrl;

/** A page of posts, newest first. */
export async function loadPosts(before?: string, limit = 12): Promise<FeedPost[]> {
  let q = supabase.from('posts')
    .select('post_id, artist_id, band_id, uploader_id, still_id, short_id, sample_id, linked_song_id, caption, like_count, created_at')
    .eq('post_status', 'active').order('created_at', { ascending: false }).limit(limit);
  if (before) q = q.lt('created_at', before);
  const { data, error } = await q;
  if (error) throw error;
  const rows = data || [];
  if (!rows.length) return [];

  const blocked = await getBlockedIds();
  const visible = rows.filter((r: any) => !blocked.has(String(r.artist_id)) && !blocked.has(String(r.band_id)) && !blocked.has(String(r.uploader_id)));
  const shortIds = [...new Set(visible.map((r: any) => r.short_id).filter(Boolean))];
  const { data: shortRows } = shortIds.length
    ? await supabase.from('shorts').select('short_id, video_path, has_audio, cover_path, cover_still_id, short_status, artist_id, band_id').in('short_id', shortIds)
    : { data: [] as any[] };
  const shortMap = new Map((shortRows || []).filter((x: any) => x.short_status === 'active').map((x: any) => [x.short_id, x]));
  const stillIds = [...new Set([
    ...visible.map((r: any) => r.still_id).filter(Boolean),
    ...(shortRows || []).map((x: any) => x.cover_still_id).filter(Boolean),
  ])];
  const sampleIds = [...new Set(visible.map((r: any) => r.sample_id).filter(Boolean))];
  const artistIds = [...new Set(visible.map((r: any) => r.artist_id).filter(Boolean))];
  const bandIds = [...new Set(visible.map((r: any) => r.band_id).filter(Boolean))];
  const { data: s } = await supabase.auth.getSession();
  const uid = s?.session?.user.id;

  const [stills, samples, artists, bands, likes] = await Promise.all([
    stillIds.length ? supabase.from('stills').select('still_id, image_path, artist_id, band_id').in('still_id', stillIds) : Promise.resolve({ data: [] as any[] }),
    sampleIds.length ? supabase.from('songs').select('song_id, song_title, song_file, artist_id, band_id').in('song_id', sampleIds) : Promise.resolve({ data: [] as any[] }),
    artistIds.length ? supabase.from('artists').select('artist_id, artist_name').in('artist_id', artistIds) : Promise.resolve({ data: [] as any[] }),
    bandIds.length ? supabase.from('bands').select('band_id, band_name').in('band_id', bandIds) : Promise.resolve({ data: [] as any[] }),
    uid ? supabase.from('post_likes').select('post_id').eq('user_id', uid).in('post_id', visible.map((r: any) => r.post_id)) : Promise.resolve({ data: [] as any[] }),
  ]);
  const stillMap = new Map((stills.data || []).map((x: any) => [x.still_id, x]));
  const sampleMap = new Map((samples.data || []).map((x: any) => [x.song_id, x]));
  const an = new Map<string, string>((artists.data || []).map((x: any) => [x.artist_id, x.artist_name]));
  const bn = new Map<string, string>((bands.data || []).map((x: any) => [x.band_id, x.band_name]));
  // names for artists/bands behind a Still, Sample or Short that aren't the poster
  const parts = [...(stills.data || []), ...(samples.data || []), ...(shortRows || [])] as any[];
  const moreA = [...new Set(parts.filter(x => x.artist_id && !x.band_id && !an.has(x.artist_id)).map(x => x.artist_id))];
  const moreB = [...new Set(parts.filter(x => x.band_id && !bn.has(x.band_id)).map(x => x.band_id))];
  const [ma, mb] = await Promise.all([
    moreA.length ? supabase.from('artists').select('artist_id, artist_name').in('artist_id', moreA) : Promise.resolve({ data: [] as any[] }),
    moreB.length ? supabase.from('bands').select('band_id, band_name').in('band_id', moreB) : Promise.resolve({ data: [] as any[] }),
  ]);
  (ma.data || []).forEach((x: any) => an.set(x.artist_id, x.artist_name));
  (mb.data || []).forEach((x: any) => bn.set(x.band_id, x.band_name));
  const personOf = (role: string, o: any): PostPerson | null => {
    if (!o) return null;
    if (o.band_id) return bn.get(o.band_id) ? { role, name: bn.get(o.band_id)!, band_id: o.band_id } : null;
    if (o.artist_id) return an.get(o.artist_id) ? { role, name: an.get(o.artist_id)!, artist_id: o.artist_id } : null;
    return null;
  };
  const liked = new Set((likes.data || []).map((x: any) => x.post_id));

  // credit for stills that belong to someone else
  const foreign = (stills.data || []).filter((st: any) => {
    const p = visible.find((r: any) => r.still_id === st.still_id || (r.short_id && shortMap.get(r.short_id)?.cover_still_id === st.still_id));
    return p && !((p.band_id && p.band_id === st.band_id) || (!p.band_id && p.artist_id === st.artist_id));
  });
  const creditMap = new Map<string, string>();
  await Promise.all(foreign.map(async (st: any) => {
    const { data } = await supabase.rpc('still_credit', { p_still_id: st.still_id });
    if (data) creditMap.set(st.still_id, data as string);
  }));

  return visible.flatMap((r: any): FeedPost[] => {
    const sh = r.short_id ? shortMap.get(r.short_id) : null;
    if (r.short_id && !sh) return [];          // the Short was deleted or taken down
    const st = stillMap.get(sh ? sh.cover_still_id : r.still_id);
    const img = sh ? (sh.cover_still_id ? stillUrl(st?.image_path) : stillUrl(sh.cover_path)) : stillUrl(st?.image_path);
    if (!img && !sh) return [];
    const creditStill = sh ? sh.cover_still_id : r.still_id;
    // Everyone behind this post, the poster first; the same artist/band is listed once
    const people: PostPerson[] = [];
    const add = (pp: PostPerson | null) => {
      if (!pp) return;
      const dup = people.find(x => (pp.band_id && x.band_id === pp.band_id) || (pp.artist_id && x.artist_id === pp.artist_id));
      if (dup) { if (!dup.role.includes(pp.role)) dup.role += ` · ${pp.role}`; return; }
      people.push(pp);
    };
    add(personOf('Posted it', r));
    if (sh) add(personOf('Short', sh));
    add(personOf(sh ? 'Cover' : 'Picture', st));
    if (r.sample_id) add(personOf('Sound', sampleMap.get(r.sample_id)));
    const sm = r.sample_id ? sampleMap.get(r.sample_id) : null;
    return [{
      kind: 'post', key: `p_${r.post_id}`, post_id: r.post_id, image: img ?? '',
      video: sh ? { short_id: sh.short_id, url: shortUrl(sh.video_path), hasAudio: sh.has_audio !== false } : null,
      art_credit: creditStill ? creditMap.get(creditStill) ?? null : null,
      by: (r.band_id ? bn.get(r.band_id) : an.get(r.artist_id)) ?? 'ShowSpot artist',
      artist_id: r.artist_id, band_id: r.band_id, uploader_id: r.uploader_id,
      caption: r.caption,
      sample: sm ? { song_id: sm.song_id, title: sm.song_title, url: audioUrl(sm.song_file) } : null,
      linked_song_id: r.linked_song_id, people, like_count: r.like_count ?? 0, liked: liked.has(r.post_id), created_at: r.created_at,
    }];
  });
}

/** Upcoming listed shows (soonest first): the ones that go active get a ticket page with their flyer. */
export async function loadUpcomingShows(limit = 20): Promise<FeedShow[]> {
  const { data, error } = await supabase.from('web_shows')
    .select('show_id, slug, headliner, supporting_acts, venue_name, starts_at, poster_url, ticket_price_cents, is_demo')
    .eq('is_listed', true).eq('is_demo', false).gte('starts_at', new Date().toISOString())
    .order('starts_at', { ascending: true }).limit(limit);
  if (error) return [];
  return (data || []).map((w: any) => ({
    kind: 'show', key: `s_${w.show_id}`, show_id: w.show_id, slug: w.slug, image: w.poster_url ?? null,
    headliner: w.headliner, support: w.supporting_acts ?? [], venue: w.venue_name, starts_at: w.starts_at,
    price_cents: w.ticket_price_cents ?? 0,
  }));
}

/** Put a show in every 4th slot (3 posts, then a show), cycling through shows if there are few. */
export function interleave(posts: FeedPost[], shows: FeedShow[], startIndex = 0): FeedItem[] {
  const out: FeedItem[] = [];
  let si = startIndex;
  posts.forEach((p, i) => {
    out.push(p);
    if ((i + 1) % (SHOW_EVERY - 1) === 0 && shows.length) {
      const s = shows[si % shows.length];
      out.push({ ...s, key: `${s.key}_${si}` });
      si++;
    }
  });
  if (!posts.length) shows.forEach((s, i) => out.push({ ...s, key: `${s.key}_x${i}` }));
  return out;
}

export async function toggleLike(postId: string): Promise<{ liked: boolean; like_count: number }> {
  const { data, error } = await supabase.rpc('toggle_post_like', { p_post_id: postId });
  if (error) throw error;
  return data as any;
}
