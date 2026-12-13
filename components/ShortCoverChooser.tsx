// Pick a Short's cover: one of 8 frames from the video, or one of the Stills.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as VideoThumbnails from 'expo-video-thumbnails';
import StillPicker from './StillPicker';
import { type Still, stillUrl } from '../utils/stills';
import { supabase } from '../lib/supabase';
import { uploadLocalFile } from '../utils/uploadFile';

export type Cover = { kind: 'frame'; uri: string; ms: number } | { kind: 'still'; still: Still };

const FRAMES = 8;

/** Times (ms) spread across the video, skipping the very first and last moments. */
function frameTimes(seconds: number | null): number[] {
  const d = seconds && seconds > 1 ? seconds : 20;
  const out: number[] = [];
  for (let i = 0; i < FRAMES; i++) out.push(Math.round(((d - 0.6) * (i + 0.5) / FRAMES + 0.2) * 1000));
  return out;
}

type Props = {
  videoUri: string;
  seconds: number | null;
  value: Cover | null;
  onChange: (c: Cover) => void;
  autoPickFirst?: boolean;
};

export function ShortCoverChooser({ videoUri, seconds, value, onChange, autoPickFirst }: Props) {
  const [frames, setFrames] = useState<{ uri: string; ms: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    let alive = true;
    setFrames([]); setLoading(true);
    (async () => {
      const got: { uri: string; ms: number }[] = [];
      for (const ms of frameTimes(seconds)) {
        try {
          const t = await VideoThumbnails.getThumbnailAsync(videoUri, { time: ms, quality: 0.7 });
          if (!alive) return;
          got.push({ uri: t.uri, ms });
          setFrames([...got]);
          if (got.length === 1 && autoPickFirst && !value) onChange({ kind: 'frame', uri: t.uri, ms });
        } catch { /* past the end of a short clip: skip */ }
      }
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [videoUri, seconds]); // eslint-disable-line react-hooks/exhaustive-deps

  const isFrame = (ms: number) => value?.kind === 'frame' && value.ms === ms;

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
        {frames.map(f => (
          <TouchableOpacity key={f.ms} onPress={() => onChange({ kind: 'frame', uri: f.uri, ms: f.ms })} activeOpacity={0.85}>
            <Image source={{ uri: f.uri }} style={[styles.tile, isFrame(f.ms) && styles.tileOn]} />
          </TouchableOpacity>
        ))}
        {loading && <View style={[styles.tile, styles.center]}><ActivityIndicator color="#ff00ff" /></View>}
        {value?.kind === 'still' && (
          <Image source={{ uri: stillUrl(value.still.image_path)! }} style={[styles.tile, styles.tileOn]} />
        )}
      </ScrollView>
      <TouchableOpacity style={styles.stillBtn} onPress={() => setPicking(true)}>
        <Ionicons name="image-outline" size={16} color="#2a2882" />
        <Text style={styles.stillBtnText}>{value?.kind === 'still' ? 'Pick a different Still' : 'Use a Still instead'}</Text>
      </TouchableOpacity>
      {value?.kind === 'still' && value.still.credit ? <Text style={styles.hint}>Art: {value.still.credit}</Text> : null}
      <StillPicker visible={picking} title="Pick a cover" onClose={() => setPicking(false)} onPick={(st) => { onChange({ kind: 'still', still: st }); setPicking(false); }} />
    </View>
  );
}

/** Save a chosen cover for a Short (uploads a frame, or points at a Still). */
export async function saveShortCover(shortId: string, cover: Cover) {
  if (cover.kind === 'still') {
    const { error } = await supabase.rpc('update_my_short_cover', { p_short_id: shortId, p_still_id: cover.still.still_id });
    if (error) throw error;
    return;
  }
  const { data: s } = await supabase.auth.getSession();
  const uid = s?.session?.user.id;
  if (!uid) throw new Error('Sign in again.');
  const path = await uploadLocalFile('song-images', `${uid}/short_cover_${Date.now()}.jpg`, cover.uri, 'image/jpeg');
  const { error } = await supabase.rpc('update_my_short_cover', { p_short_id: shortId, p_cover_path: path });
  if (error) throw error;
}

/** Full-screen "Change cover" for a Short that's already posted. */
export function ShortCoverModal({ visible, videoUri, seconds, shortId, onClose, onSaved }: {
  visible: boolean; videoUri: string | null; seconds: number | null; shortId: string | null;
  onClose: () => void; onSaved: (coverUrl: string | null) => void;
}) {
  const [cover, setCover] = useState<Cover | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (visible) setCover(null); }, [visible]);

  const save = async () => {
    if (!cover || !shortId) return;
    setSaving(true);
    try {
      await saveShortCover(shortId, cover);
      onSaved(cover.kind === 'still' ? stillUrl(cover.still.image_path) : cover.uri);
      onClose();
    } catch (e: any) {
      Alert.alert("Couldn't save the cover", e?.message ?? 'Try again.');
    } finally { setSaving(false); }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={10} disabled={saving}><Ionicons name="close" size={24} color="#2a2882" /></TouchableOpacity>
          <Text style={styles.headerTitle}>Change cover</Text>
          <TouchableOpacity onPress={save} disabled={!cover || saving} hitSlop={10}>
            {saving ? <ActivityIndicator color="#ff00ff" /> : <Text style={[styles.save, !cover && { opacity: 0.4 }]}>Save</Text>}
          </TouchableOpacity>
        </View>
        <View style={{ padding: 16 }}>
          <Text style={styles.hint}>Tap a frame from your video, or use one of the Stills.</Text>
          {visible && videoUri ? <ShortCoverChooser videoUri={videoUri} seconds={seconds} value={cover} onChange={setCover} /> : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  tile: { width: 72, height: 128, borderRadius: 8, backgroundColor: '#eee', borderWidth: 3, borderColor: 'transparent' },
  tileOn: { borderColor: '#ff00ff' },
  center: { alignItems: 'center', justifyContent: 'center' },
  stillBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 10, borderWidth: 1.5, borderColor: '#2a2882', borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14 },
  stillBtnText: { color: '#2a2882', fontWeight: '700' },
  hint: { fontSize: 12, color: '#666', marginTop: 6, marginBottom: 6 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#2a2882' },
  save: { color: '#ff00ff', fontWeight: '800', fontSize: 16 },
});
