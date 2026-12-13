// Browse what artists have put on ShowSpot, by shelf: Songs, Samples, Scripts, Scores, Stills.
// Same chip style as the Search tab. Tapping a row plays it through the shared music player.
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Image, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import EditMediaModal, { type EditTarget } from './EditMediaModal';
import { confirmDeleteSong } from '../utils/deleteMedia';
import { Ionicons } from '@expo/vector-icons';
import { openSafetyMenu, getBlockedIds } from '../utils/safety';
import { supabase } from '../lib/supabase';
import { colors, fonts, spacing, borderRadius } from '../lib/theme';
import { useMusicPlayer, Song } from './player';
import DocSheet from './DocSheet';
import { type Doc, DOC_COLUMNS, docImageUrl, docPrice, withNames } from '../utils/docs';
import StillSheet from './StillSheet';
import { type Still, searchStills, stillUrl } from '../utils/stills';
import ShortsViewer from './ShortsViewer';
import { type Short, loadShorts, fmtDuration } from '../utils/shorts';

type Shelf = 'song' | 'sample' | 'script' | 'score' | 'still' | 'short';
const SHELVES: { key: Shelf; label: string; ready: boolean }[] = [
  { key: 'song', label: 'Songs', ready: true },
  { key: 'sample', label: 'Samples', ready: true },
  { key: 'script', label: 'Scripts', ready: true },
  { key: 'score', label: 'Scores', ready: true },
  { key: 'still', label: 'Stills', ready: true },
  { key: 'short', label: 'Shorts', ready: true },
];
const isDocShelf = (s: Shelf): s is 'script' | 'score' => s === 'script' || s === 'score';

const imageUrl = (path?: string | null) => {
  if (!path) return 'https://showspot.albanyfirst.org/icon.png';
  if (path.startsWith('http')) return path;
  return supabase.storage.from('song-images').getPublicUrl(path).data.publicUrl;
};

export default function MediaLibrary({ title }: { title?: string }) {
  const { playSong, currentSong, isLoading } = useMusicPlayer();
  const [shelf, setShelf] = useState<Shelf>('song');
  const [items, setItems] = useState<Song[]>([]);
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [openDoc, setOpenDoc] = useState<Doc | null>(null);
  const [stills, setStills] = useState<Still[]>([]);
  const [openStill, setOpenStill] = useState<Still | null>(null);
  const [loading, setLoading] = useState(false);
  const [shorts, setShorts] = useState<Short[]>([]);
  const [shortAt, setShortAt] = useState<number | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setMyId(data?.session?.user?.id ?? null));
  }, []);

  const load = useCallback(async (kind: Shelf) => {
    if (kind === 'short') {
      setLoading(true);
      try { setShorts(await loadShorts()); }
      catch (e) { console.error('Shorts load failed:', e); setShorts([]); }
      finally { setLoading(false); }
      return;
    }
    if (kind === 'still') {
      setLoading(true);
      try {
        const blocked = await getBlockedIds();
        const rows = await searchStills('');
        setStills(rows.filter(r => !blocked.has(String(r.artist_id)) && !blocked.has(String(r.band_id)) && !blocked.has(String(r.uploader_id))));
      } catch (e) {
        console.error('Stills load failed:', e);
        setStills([]);
      } finally {
        setLoading(false);
      }
      return;
    }
    if (isDocShelf(kind)) {
      setLoading(true);
      try {
        const { data, error } = await supabase.from('docs').select(DOC_COLUMNS)
          .eq('doc_kind', kind).eq('doc_status', 'active')
          .order('created_at', { ascending: false }).limit(50);
        if (error) throw error;
        const blocked = await getBlockedIds();
        const rows = ((data || []) as Doc[]).filter(r =>
          !blocked.has(String(r.artist_id)) && !blocked.has(String(r.band_id)) && !blocked.has(String(r.uploader_id)));
        setDocs(await withNames(rows));
      } catch (e) {
        console.error('Docs load failed:', e);
        setDocs([]);
      } finally {
        setLoading(false);
      }
      return;
    }
    if (kind !== 'song' && kind !== 'sample') { setItems([]); return; }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('songs')
        .select('song_id, song_title, song_image, song_file, artist_id, spotter_id, uploader_id, song_price, song_type, band_id, created_at, song_kind, art_still_id')
        .eq('song_kind', kind)
        .eq('song_status', 'active')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      const blocked = await getBlockedIds();
      const rows = ((data || []) as Song[]).filter(r =>
        !blocked.has(String(r.artist_id)) && !blocked.has(String(r.band_id)) && !blocked.has(String((r as any).spotter_id)));

      // Names for the rows: artists and bands in two small lookups
      const artistIds = [...new Set(rows.filter(r => r.artist_id && r.song_type !== 'band').map(r => r.artist_id))];
      const bandIds = [...new Set(rows.filter(r => r.band_id).map(r => r.band_id as string))];
      const [artists, bands] = await Promise.all([
        artistIds.length ? supabase.from('artists').select('artist_id, artist_name').in('artist_id', artistIds) : Promise.resolve({ data: [] as any[] }),
        bandIds.length ? supabase.from('bands').select('band_id, band_name').in('band_id', bandIds) : Promise.resolve({ data: [] as any[] }),
      ]);
      const artistName = new Map((artists.data || []).map((a: any) => [a.artist_id, a.artist_name]));
      const bandName = new Map((bands.data || []).map((b: any) => [b.band_id, b.band_name]));
      setItems(rows.map(r => ({
        ...r,
        artist_name: artistName.get(r.artist_id),
        band_name: r.band_id ? bandName.get(r.band_id) : undefined,
      })));
    } catch (e) {
      console.error('Media library load failed:', e);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(shelf); }, [shelf, load]);

  const current = SHELVES.find(s => s.key === shelf)!;

  return (
    <View style={styles.wrap}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {SHELVES.map(s => (
          <TouchableOpacity
            key={s.key}
            style={[styles.chip, shelf === s.key && styles.chipActive]}
            onPress={() => setShelf(s.key)}
            activeOpacity={0.75}
          >
            <Text style={[styles.chipText, shelf === s.key && styles.chipTextActive]}>{s.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {!current.ready ? (
        <Text style={styles.empty}>{current.label} are coming soon.</Text>
      ) : loading ? (
        <ActivityIndicator color={colors.primary.magenta} style={{ marginTop: spacing.xl }} />
      ) : shelf === 'short' ? (
        shorts.length === 0 ? (
          <Text style={styles.empty}>No Shorts yet. Artists can add them from the Create tab.</Text>
        ) : shorts.map((sh, i) => (
          <TouchableOpacity
            key={sh.short_id}
            style={styles.row}
            onPress={() => setShortAt(i)}
            onLongPress={() => myId && sh.uploader_id === myId ? setShortAt(i) : openSafetyMenu({ type: 'short', id: sh.short_id, name: sh.credit ? `${sh.credit}'s Short` : 'this Short' }, () => load(shelf))}
            delayLongPress={400}
            activeOpacity={0.8}
          >
            {sh.cover ? <Image source={{ uri: sh.cover }} style={styles.art} /> : (
              <View style={[styles.art, { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary.purple }]}>
                <Ionicons name="videocam" size={22} color="#fff" />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle} numberOfLines={1}>{(sh.caption || '').split('\n')[0] || 'Short'}</Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {sh.credit}{sh.duration_s ? ` · ${fmtDuration(sh.duration_s)}` : ''}
                {sh.created_at ? ` · ${new Date(sh.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}
              </Text>
            </View>
            <Ionicons name="play" size={18} color={colors.primary.magenta} style={{ paddingHorizontal: spacing.sm }} />
          </TouchableOpacity>
        ))
      ) : shelf === 'still' ? (
        stills.length === 0 ? (
          <Text style={styles.empty}>No stills yet. Artists can add them from the Create tab.</Text>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3 }}>
            {stills.map(st => (
              <TouchableOpacity
                key={st.still_id}
                style={{ width: '33.33%', padding: 3 }}
                onPress={() => setOpenStill(st)}
                onLongPress={() => openSafetyMenu({ type: 'still', id: st.still_id, name: st.title ?? 'this still' }, () => load(shelf))}
                delayLongPress={400}
                activeOpacity={0.85}
              >
                <Image source={{ uri: stillUrl(st.image_path)! }} style={{ width: '100%', aspectRatio: 1, borderRadius: 8 }} />
                <Text style={[styles.rowSub, { fontSize: 11 }]} numberOfLines={1}>{st.credit ?? ''}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )
      ) : isDocShelf(shelf) ? (
        docs.length === 0 ? (
          <Text style={styles.empty}>No {current.label.toLowerCase()} yet. Artists can add them from the Create tab.</Text>
        ) : docs.map(d => {
          const p = docPrice(d);
          const art = docImageUrl(d.image);
          return (
            <TouchableOpacity
              key={d.doc_id}
              style={styles.row}
              onPress={() => setOpenDoc(d)}
              onLongPress={() => openSafetyMenu({ type: 'doc', id: d.doc_id, name: d.title }, () => load(shelf))}
              delayLongPress={400}
              activeOpacity={0.8}
            >
              {art ? <Image source={{ uri: art }} style={styles.art} /> : (
                <View style={[styles.art, { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary.purple }]}>
                  <Ionicons name={d.doc_kind === 'script' ? 'document-text-outline' : 'musical-notes-outline'} size={22} color="#fff" />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>{d.title}</Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {d.band_name || d.artist_name || 'ShowSpot artist'} · {p > 0 ? `$${p.toFixed(2)}` : 'Free'}{d.extra_path ? ' · Guitar Pro' : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.primary.magenta} style={{ paddingHorizontal: spacing.sm }} />
            </TouchableOpacity>
          );
        })
      ) : items.length === 0 ? (
        <Text style={styles.empty}>
          No {current.label.toLowerCase()} yet. Artists can add them from the Create tab.
        </Text>
      ) : (
        items.map(item => {
          const playing = currentSong?.song_id === item.song_id;
          const price = Number(item.song_price) > 0 ? `$${Number(item.song_price).toFixed(2)}` : 'Free';
          return (
            <TouchableOpacity
              key={item.song_id}
              style={[styles.row, playing && styles.rowPlaying]}
              onPress={() => playSong(item, items)}
              onLongPress={() => openSafetyMenu({ type: 'song', id: item.song_id, name: item.song_title }, () => load(shelf))}
              delayLongPress={400}
              activeOpacity={0.8}
            >
              <Image source={{ uri: imageUrl(item.song_image) }} style={styles.art} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>{item.song_title}</Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {item.band_name || item.artist_name || 'ShowSpot artist'} · {price}
                  {item.created_at ? ` · ${new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}
                </Text>
              </View>
              {myId && ((item as any).spotter_id === myId || (item as any).uploader_id === myId) && (
                <><TouchableOpacity
                  hitSlop={8}
                  style={{ paddingHorizontal: spacing.sm }}
                  onPress={() => setEditTarget({ kind: 'song', id: item.song_id, title: item.song_title, image: item.song_image, price: item.song_price, isSample: (item as any).song_kind === 'sample' })}
                >
                  <Ionicons name="create-outline" size={18} color="rgba(255,255,255,0.6)" />
                </TouchableOpacity>
                <TouchableOpacity
                  hitSlop={8}
                  style={{ paddingHorizontal: spacing.sm }}
                  onPress={() => confirmDeleteSong(item as any, () => setItems(prev => prev.filter(x => x.song_id !== item.song_id)))}
                >
                  <Ionicons name="trash-outline" size={18} color="rgba(255,255,255,0.6)" />
                </TouchableOpacity></>
              )}
              {playing && isLoading ? (
                <ActivityIndicator color={colors.primary.magenta} style={{ paddingHorizontal: spacing.sm }} />
              ) : (
                <Ionicons name={playing ? 'volume-high' : 'play'} size={18} color={colors.primary.magenta} style={{ paddingHorizontal: spacing.sm }} />
              )}
            </TouchableOpacity>
          );
        })
      )}
      <ShortsViewer
        shorts={shorts}
        startIndex={shortAt}
        myId={myId}
        onClose={() => setShortAt(null)}
        onRemoved={(id) => {
          setShorts(prev => {
            const next = prev.filter(x => x.short_id !== id);
            if (next.length === 0) setShortAt(null);
            return next;
          });
        }}
        onUpdated={(id, patch) => setShorts(prev => prev.map(x => x.short_id === id ? { ...x, ...patch } : x))}
      />
      <StillSheet
        still={openStill}
        isMine={!!myId && openStill?.uploader_id === myId}
        onClose={() => setOpenStill(null)}
        onChanged={(st) => {
          if (!openStill) return;
          const id = openStill.still_id;
          setStills(prev => st ? prev.map(x => x.still_id === id ? { ...x, ...st } : x) : prev.filter(x => x.still_id !== id));
          if (st) setOpenStill(o => o ? { ...o, ...st } : o);
        }}
      />
      <DocSheet
        doc={openDoc}
        isMine={!!myId && openDoc?.uploader_id === myId}
        onClose={() => setOpenDoc(null)}
        onChanged={(d) => {
          if (!openDoc) return;
          const id = openDoc.doc_id;
          setDocs(prev => d ? prev.map(x => x.doc_id === id ? { ...x, ...d } : x) : prev.filter(x => x.doc_id !== id));
          if (d) setOpenDoc(o => o ? { ...o, ...d } : o);
        }}
      />
      <EditMediaModal
        target={editTarget}
        onClose={() => setEditTarget(null)}
        onSaved={(c) => {
          if (!editTarget) return;
          if (editTarget.kind === 'song') setItems((prev: any[]) => prev.map((x: any) => x.song_id === editTarget.id ? { ...x, song_title: c.title, song_image: c.image ?? x.song_image, song_price: c.price ?? x.song_price } : x));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing['2xl'] },
  title: { color: colors.text.primary, fontFamily: fonts.family.bold, fontSize: fonts.size.lg, marginBottom: spacing.sm },
  chips: { paddingVertical: spacing.sm },
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    marginRight: spacing.sm,
    borderRadius: borderRadius.xl,
    backgroundColor: colors.background.card,
    borderWidth: 1,
    borderColor: colors.interactive.border,
  },
  chipActive: { backgroundColor: colors.primary.magenta, borderColor: colors.primary.magenta },
  chipText: { fontSize: fonts.size.md, color: colors.text.secondary, fontFamily: fonts.family.semiBold },
  chipTextActive: { color: colors.text.primary },
  empty: { color: colors.text.tertiary, fontSize: fonts.size.md, marginTop: spacing.lg, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.md,
    marginTop: spacing.xs,
  },
  rowPlaying: { backgroundColor: 'rgba(255, 0, 255, 0.12)' },
  art: { width: 48, height: 48, borderRadius: 8, marginRight: spacing.md, backgroundColor: '#1a1035' },
  rowTitle: { color: colors.text.primary, fontFamily: fonts.family.semiBold, fontSize: fonts.size.base },
  rowSub: { color: colors.text.tertiary, fontSize: fonts.size.sm, marginTop: 2 },
  play: { color: colors.primary.magenta, fontSize: 18, paddingHorizontal: spacing.sm },
});
