// Make a feed post: a Still (full screen; tall 9:16 images look best) or one of your Shorts, + a Sample (unless the Short has its own sound) + a caption.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import StillPicker from './StillPicker';
import StillUploadForm from './StillUploadForm';
import { type Still, stillUrl } from '../utils/stills';
import { fmtDuration, loadMyShorts, type Short } from '../utils/shorts';

type Props = { visible: boolean; onClose: (posted?: boolean) => void; artistData: any };
type Track = { song_id: string; song_title: string; song_kind?: string | null; band_id?: string | null };

function ShortPicker({ visible, artistId, bandId, onClose, onPick }: {
  visible: boolean; artistId?: string; bandId?: string | null; onClose: () => void; onPick: (s: Short) => void;
}) {
  const [rows, setRows] = useState<Short[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    loadMyShorts({ artistId, bandId }).then(setRows).catch(() => setRows([])).finally(() => setLoading(false));
  }, [visible, artistId, bandId]);
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 }}>
          <TouchableOpacity onPress={onClose} hitSlop={10}><Ionicons name="close" size={24} color="#2a2882" /></TouchableOpacity>
          <Text style={{ fontSize: 18, fontWeight: '700', color: '#2a2882' }}>Pick a Short</Text>
          <View style={{ width: 24 }} />
        </View>
        {loading ? <ActivityIndicator style={{ marginTop: 30 }} color="#ff00ff" /> : (
          <FlatList
            data={rows}
            keyExtractor={(s) => s.short_id}
            numColumns={3}
            contentContainerStyle={{ padding: 6 }}
            ListEmptyComponent={<Text style={{ textAlign: 'center', color: '#777', marginTop: 30, paddingHorizontal: 24 }}>No Shorts yet. Upload one from the Create tab.</Text>}
            renderItem={({ item }) => (
              <TouchableOpacity style={{ flex: 1 / 3, padding: 4 }} onPress={() => onPick(item)} activeOpacity={0.8}>
                {item.cover ? <Image source={{ uri: item.cover }} style={styles.shortTile} /> : (
                  <View style={[styles.shortTile, { backgroundColor: '#2a2882', alignItems: 'center', justifyContent: 'center' }]}><Ionicons name="videocam" size={24} color="#fff" /></View>
                )}
                <Text style={{ fontSize: 11, color: '#666', marginTop: 2 }} numberOfLines={1}>
                  {fmtDuration(item.duration_s)}{item.has_audio === false ? ' · no sound' : ''}{item.caption ? ` · ${item.caption}` : ''}
                </Text>
              </TouchableOpacity>
            )}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

export default function PostComposer({ visible, onClose, artistData }: Props) {
  const [myBands, setMyBands] = useState<any[]>([]);
  const [band, setBand] = useState<any | null>(null);
  const [still, setStill] = useState<Still | null>(null);
  const [short, setShort] = useState<Short | null>(null);
  const [pickingShort, setPickingShort] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [sample, setSample] = useState<Track | null>(null);
  const [linked, setLinked] = useState<Track | null>(null);
  const [caption, setCaption] = useState('');
  const [picking, setPicking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setStill(null); setShort(null); setSample(null); setLinked(null); setCaption(''); setBand(null);
    if (!artistData?.artist_id) return;
    supabase.from('bands').select('band_id, band_name, band_members').contains('band_members', [artistData.artist_id])
      .then(({ data }) => setMyBands(data || []));
  }, [visible, artistData?.artist_id]);

  // my samples and songs (as me, or as the chosen band)
  useEffect(() => {
    if (!visible || !artistData?.artist_id) return;
    let q = supabase.from('songs').select('song_id, song_title, song_kind, band_id').eq('song_status', 'active').order('created_at', { ascending: false }).limit(100);
    q = band ? q.eq('band_id', band.band_id) : q.eq('artist_id', artistData.artist_id).is('band_id', null);
    q.then(({ data }) => setTracks((data as Track[]) || []));
    setSample(null); setLinked(null); setShort(null);
  }, [visible, band?.band_id, artistData?.artist_id]);

  const shortHasSound = !!short && short.has_audio !== false;

  const samples = tracks.filter(t => t.song_kind === 'sample');
  const songs = tracks.filter(t => t.song_kind !== 'sample');

  const post = async () => {
    if (!still && !short) { Alert.alert('Pick a picture or a Short', 'Every post needs a Still or one of your Shorts.'); return; }
    setSaving(true);
    try {
      const { error } = await supabase.rpc('create_post', {
        p_still_id: short ? null : still?.still_id ?? null, p_short_id: short?.short_id ?? null,
        p_sample_id: shortHasSound ? null : sample?.song_id ?? null, p_caption: caption,
        p_band_id: band?.band_id ?? null, p_linked_song_id: linked?.song_id ?? null,
      });
      if (error) throw error;
      Alert.alert('Posted', 'Your post is on the Home feed.');
      onClose(true);
    } catch (e: any) {
      Alert.alert("Couldn't post", e?.message ?? 'Try again.');
    } finally { setSaving(false); }
  };

  const Pick = ({ list, value, onPick, none }: { list: Track[]; value: Track | null; onPick: (t: Track | null) => void; none: string }) => (
    <View style={styles.chips}>
      <TouchableOpacity onPress={() => onPick(null)} style={[styles.chip, !value && styles.chipOn]}>
        <Text style={[styles.chipText, !value && styles.chipTextOn]}>{none}</Text>
      </TouchableOpacity>
      {list.map(t => (
        <TouchableOpacity key={t.song_id} onPress={() => onPick(t)} style={[styles.chip, value?.song_id === t.song_id && styles.chipOn]}>
          <Text style={[styles.chipText, value?.song_id === t.song_id && styles.chipTextOn]} numberOfLines={1}>{t.song_title}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onClose()}>
      <SafeAreaView style={styles.container}>
        <LinearGradient colors={['#ff00ff', '#2a2882']} style={styles.header} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
          <TouchableOpacity onPress={() => onClose()} style={styles.headerBtn} disabled={saving}><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity>
          <Text style={styles.headerTitle}>Make a post</Text>
          <View style={styles.headerBtn} />
        </LinearGradient>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView style={styles.form} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.intro}>Your art or one of your Shorts, full screen on the Home feed, with a caption. Stills (and silent Shorts) can have one of your Samples playing. Tall pictures (9:16) fill the screen best.</Text>

            {myBands.length > 0 && (
              <View style={styles.group}>
                <Text style={styles.label}>Post as</Text>
                <View style={styles.chips}>
                  {[{ band_id: null, band_name: artistData?.artist_name || 'Me' }, ...myBands].map((b: any) => {
                    const on = (band?.band_id ?? null) === b.band_id;
                    return (
                      <TouchableOpacity key={b.band_id ?? 'me'} onPress={() => setBand(b.band_id ? b : null)} style={[styles.chip, on && styles.chipOn]}>
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>{b.band_name}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            <View style={styles.group}>
              <Text style={styles.label}>Picture or Short</Text>
              <View style={styles.stillRow}>
                {short ? (
                  short.cover ? <Image source={{ uri: short.cover }} style={styles.stillThumb} /> : (
                    <View style={[styles.stillThumb, styles.stillEmpty, { backgroundColor: '#2a2882' }]}><Ionicons name="videocam" size={28} color="#fff" /></View>
                  )
                ) : still ? <Image source={{ uri: stillUrl(still.image_path)! }} style={styles.stillThumb} /> : (
                  <View style={[styles.stillThumb, styles.stillEmpty]}><Ionicons name="image-outline" size={28} color="#2a2882" /></View>
                )}
                <View style={{ flex: 1, gap: 8 }}>
                  <TouchableOpacity style={styles.smallBtn} onPress={() => setPicking(true)}><Text style={styles.smallBtnText}>Choose from Stills</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.smallBtn} onPress={() => setUploading(true)}><Text style={styles.smallBtnText}>Upload a new Still</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.smallBtn} onPress={() => setPickingShort(true)}><Text style={styles.smallBtnText}>Use one of your Shorts</Text></TouchableOpacity>
                  {short ? <Text style={styles.hint}>Short · {fmtDuration(short.duration_s)}{short.has_audio === false ? ' · no sound' : ''}</Text>
                    : still?.credit ? <Text style={styles.hint}>Art: {still.credit}</Text> : null}
                </View>
              </View>
            </View>

            <View style={styles.group}>
              <Text style={styles.label}>Sound (one of your Samples)</Text>
              {shortHasSound ? <Text style={styles.hint}>This Short plays its own sound.</Text> : samples.length ? <Pick list={samples} value={sample} onPick={setSample} none="No sound" />
                : <Text style={styles.hint}>No Samples yet{band ? ` for ${band.band_name}` : ''}. Upload one from the Create tab to add sound.</Text>}
            </View>

            <View style={styles.group}>
              <Text style={styles.label}>Caption</Text>
              <TextInput style={[styles.input, styles.multi]} value={caption} onChangeText={setCaption} maxLength={500} multiline placeholder="Say something about it" placeholderTextColor="#999" />
              <Text style={styles.hint}>{caption.length}/500</Text>
            </View>

            {songs.length > 0 && (
              <View style={styles.group}>
                <Text style={styles.label}>Link a full song (optional)</Text>
                <Pick list={songs} value={linked} onPick={setLinked} none="None" />
              </View>
            )}

            <TouchableOpacity style={[styles.save, (saving || (!still && !short)) && { opacity: 0.5 }]} onPress={post} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Post to the feed</Text>}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
        <StillPicker visible={picking} title="Pick a picture" onClose={() => setPicking(false)} onPick={(s) => { setStill(s); setShort(null); setPicking(false); }} />
        <ShortPicker
          visible={pickingShort}
          artistId={artistData?.artist_id}
          bandId={band?.band_id ?? null}
          onClose={() => setPickingShort(false)}
          onPick={(sh) => { setShort(sh); setStill(null); if (!caption.trim() && sh.caption) setCaption(sh.caption); setPickingShort(false); }}
        />
        <StillUploadForm
          visible={uploading}
          artistData={artistData}
          onClose={async (uploaded) => {
            setUploading(false);
            if (!uploaded) return;
            // use the Still just posted
            const { data: s } = await supabase.auth.getSession();
            const { data } = await supabase.from('stills').select('still_id, image_path, title, artist_id, band_id, uploader_id, share_mode, created_at')
              .eq('uploader_id', s?.session?.user.id ?? '').order('created_at', { ascending: false }).limit(1);
            if (data?.[0]) setShort(null);
            if (data?.[0]) setStill({ ...(data[0] as Still), credit: band?.band_name ?? artistData?.artist_name });
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 14 },
  headerBtn: { width: 36, alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '700' },
  form: { flex: 1, padding: 20 },
  intro: { color: '#555', fontSize: 14, lineHeight: 20, marginBottom: 16 },
  group: { marginBottom: 18 },
  label: { fontSize: 14, fontWeight: '700', color: '#2a2882', marginBottom: 8 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, color: '#222' },
  multi: { minHeight: 90, textAlignVertical: 'top' },
  hint: { fontSize: 12, color: '#666', marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: '#f1f1f1', maxWidth: '100%' },
  chipOn: { backgroundColor: '#ff00ff' },
  chipText: { color: '#333', fontWeight: '600' },
  chipTextOn: { color: '#fff' },
  stillRow: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  stillThumb: { width: 90, height: 160, borderRadius: 10 },
  shortTile: { width: '100%', aspectRatio: 9 / 16, borderRadius: 8, backgroundColor: '#eee' },
  stillEmpty: { backgroundColor: '#f1f1f6', alignItems: 'center', justifyContent: 'center' },
  smallBtn: { borderWidth: 1.5, borderColor: '#2a2882', borderRadius: 999, paddingVertical: 9, alignItems: 'center' },
  smallBtnText: { color: '#2a2882', fontWeight: '700' },
  save: { backgroundColor: '#ff00ff', borderRadius: 999, paddingVertical: 14, alignItems: 'center' },
  saveText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
