// An artist's or band's Samples (tap to play) or Stills (tap for full screen), for their profile pages.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useMusicPlayer } from './player';
import FullImageViewer from './FullImageViewer';
import { STILL_COLUMNS, type Still, stillUrl } from '../utils/stills';

type Props = { kind: 'sample' | 'still'; artistId?: string; bandId?: string };

export default function ProfileMedia({ kind, artistId, bandId }: Props) {
  const { playSong, currentSong, isPlaying } = useMusicPlayer();
  const [samples, setSamples] = useState<any[]>([]);
  const [stills, setStills] = useState<Still[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState<Still | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        if (kind === 'sample') {
          let q = supabase.from('songs').select('*').eq('song_kind', 'sample').eq('song_status', 'active').order('created_at', { ascending: false });
          q = bandId ? q.eq('band_id', bandId) : q.eq('artist_id', artistId ?? '').is('band_id', null);
          const { data } = await q;
          if (alive) setSamples(data || []);
        } else {
          let q = supabase.from('stills').select(STILL_COLUMNS).eq('still_status', 'active').order('created_at', { ascending: false });
          q = bandId ? q.eq('band_id', bandId) : q.eq('artist_id', artistId ?? '').is('band_id', null);
          const { data } = await q;
          if (alive) setStills((data as Still[]) || []);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [kind, artistId, bandId]);

  if (loading) return <ActivityIndicator style={{ marginVertical: 16 }} color="#ff00ff" />;

  if (kind === 'sample') {
    if (!samples.length) return <Text style={styles.empty}>No samples yet.</Text>;
    return (
      <View>
        {samples.map((s) => {
          const on = currentSong?.song_id === s.song_id && isPlaying;
          return (
            <TouchableOpacity key={s.song_id} style={styles.row} onPress={() => playSong(s, samples)} activeOpacity={0.8}>
              <Ionicons name={on ? 'volume-high' : 'play-circle'} size={28} color="#ff00ff" />
              <Text style={styles.rowTitle} numberOfLines={1}>{s.song_title}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  }

  if (!stills.length) return <Text style={styles.empty}>No stills yet.</Text>;
  return (
    <View style={styles.grid}>
      {stills.map((st) => (
        <TouchableOpacity key={st.still_id} style={styles.cell} onPress={() => setViewing(st)} activeOpacity={0.85}>
          <Image source={{ uri: stillUrl(st.image_path)! }} style={styles.img} />
        </TouchableOpacity>
      ))}
      <FullImageViewer uri={viewing ? stillUrl(viewing.image_path) : null} caption={viewing?.title} onClose={() => setViewing(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { color: '#888', textAlign: 'center', marginVertical: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.1)' },
  rowTitle: { flex: 1, fontSize: 15, fontWeight: '600', color: '#2a2882' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3, paddingVertical: 6 },
  cell: { width: '33.33%', padding: 3 },
  img: { width: '100%', aspectRatio: 1, borderRadius: 8, backgroundColor: '#eee' },
});
