// Upload a Short: pick a video, trim it to 60 seconds with the iPhone's own trimmer, add a caption.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { supabase } from '../lib/supabase';
import { uploadLocalFile } from '../utils/uploadFile';
import { fmtDuration, postShortToFeed, SHORT_MAX_MB, SHORT_MAX_SECONDS } from '../utils/shorts';
import { type Cover, ShortCoverChooser, saveShortCover } from './ShortCoverChooser';
import { stopFeedAudio } from './Feed';
import { useMusicPlayer } from './player';

type Props = { visible: boolean; onClose: (uploaded?: boolean) => void; artistData: any };
type Picked = { uri: string; seconds: number | null; width?: number; height?: number; mime?: string; mb: number | null };

function Preview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, p => { p.loop = true; p.muted = true; p.play(); });
  return <VideoView player={player} style={styles.preview} contentFit="cover" nativeControls={false} />;
}

export default function ShortUploadForm({ visible, onClose, artistData }: Props) {
  const { pauseSong, isPlaying } = useMusicPlayer();
  const [myBands, setMyBands] = useState<any[]>([]);
  const [band, setBand] = useState<any | null>(null);
  const [vid, setVid] = useState<Picked | null>(null);
  const [caption, setCaption] = useState('');
  const [rights, setRights] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasAudio, setHasAudio] = useState(true);
  const [cover, setCover] = useState<Cover | null>(null);
  const [toFeed, setToFeed] = useState(true);

  useEffect(() => {
    if (!visible) return;
    setVid(null); setCaption(''); setRights(false); setBand(null); setHasAudio(true); setCover(null); setToFeed(true);
    if (!artistData?.artist_id) { setMyBands([]); return; }
    supabase.from('bands').select('band_id, band_name, band_members').contains('band_members', [artistData.artist_id])
      .then(({ data }) => setMyBands(data || []));
  }, [visible, artistData?.artist_id]);

  const pick = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert('Photos access needed', 'Allow ShowSpot to use your videos.'); return; }
    stopFeedAudio();
    if (isPlaying) pauseSong(); // pauseSong toggles, so only when something is playing
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'videos' as any,
      allowsEditing: true,                 // the iPhone trimmer: slide a 60-second window over a longer video
      videoMaxDuration: SHORT_MAX_SECONDS,
      videoExportPreset: ImagePicker.VideoExportPreset.H264_960x540,
      videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
    });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    const seconds = a.duration ? a.duration / 1000 : null;
    if (seconds && seconds > SHORT_MAX_SECONDS + 1) {
      Alert.alert('Too long', `Shorts can be up to ${SHORT_MAX_SECONDS} seconds. Pick it again and drag the yellow handles to trim it.`);
      return;
    }
    const mb = a.fileSize ? a.fileSize / (1024 * 1024) : null;
    if (mb && mb > SHORT_MAX_MB) {
      Alert.alert('Video is too big', `That clip is ${mb.toFixed(0)} MB. Shorts can be up to ${SHORT_MAX_MB} MB. Try a shorter clip.`);
      return;
    }
    setCover(null);
    setVid({ uri: a.uri, seconds, width: a.width, height: a.height, mime: a.mimeType ?? undefined, mb });
  };

  const save = async () => {
    if (!vid) { Alert.alert('Pick a video first'); return; }
    if (!rights) { Alert.alert('Confirm the video is yours', 'Only post videos you made or have permission to share, including the music in them.'); return; }
    if (!artistData?.artist_id) { Alert.alert('Artist profile needed', 'Switch to your artist profile first.'); return; }
    setSaving(true);
    try {
      const { data: s } = await supabase.auth.getSession();
      const uid = s?.session?.user.id;
      if (!uid) throw new Error('Sign in again to upload.');
      const ext = (vid.uri.split('?')[0].split('.').pop() || 'mov').toLowerCase();
      const type = vid.mime || (ext === 'mp4' ? 'video/mp4' : ext === 'm4v' ? 'video/x-m4v' : 'video/quicktime');
      const path = await uploadLocalFile('shorts', `${uid}/short_${Date.now()}.${ext}`, vid.uri, type, { cacheControl: '86400' });
      const { data: row, error } = await supabase.from('shorts').insert({
        video_path: path,
        caption: caption.trim() || null,
        artist_id: band ? null : artistData.artist_id,
        band_id: band?.band_id ?? null,
        uploader_id: uid,
        duration_s: vid.seconds ? Math.min(vid.seconds, SHORT_MAX_SECONDS + 1) : null,
        width: vid.width ?? null,
        height: vid.height ?? null,
        rights_confirmed: true,
        has_audio: hasAudio,
      }).select('short_id').single();
      if (error || !row) {
        supabase.storage.from('shorts').remove([path]).catch(() => {});
        throw error ?? new Error('Try again.');
      }
      const problems: string[] = [];
      if (cover) {
        try { await saveShortCover(row.short_id, cover); } catch { problems.push("the cover didn't save (you can change it from the ⋯ menu)"); }
      }
      if (toFeed) {
        try { await postShortToFeed({ short_id: row.short_id, band_id: band?.band_id ?? null, caption: caption.trim() || null }); }
        catch { problems.push("it didn't make it onto the feed (try Make a post → Use a Short)"); }
      }
      Alert.alert(
        'Short posted',
        problems.length ? `It's up, but ${problems.join(' and ')}.`
          : toFeed ? "It's on the Home feed, your profile, and the Shorts shelf." : "It's on your profile and the Shorts shelf in the Player library.",
      );
      onClose(true);
    } catch (e: any) {
      const msg = String(e?.message ?? '');
      Alert.alert("Couldn't post the Short", /size|large|413/i.test(msg) ? 'That video is too big. Try a shorter clip.' : (msg || 'Try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => !saving && onClose()}>
      <SafeAreaView style={styles.container}>
        <LinearGradient colors={['#ff00ff', '#2a2882']} style={styles.header} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
          <TouchableOpacity onPress={() => onClose()} style={styles.headerBtn} disabled={saving}><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity>
          <Text style={styles.headerTitle}>Upload a Short</Text>
          <View style={styles.headerBtn} />
        </LinearGradient>
        <ScrollView style={styles.form} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.intro}>
            A video up to {SHORT_MAX_SECONDS} seconds. If yours is longer, you'll get to slide a {SHORT_MAX_SECONDS}-second window to the part you want.
            Tip: record it in your Camera app first, then pick it here.
          </Text>

          <TouchableOpacity onPress={pick} style={styles.pickBox} activeOpacity={0.85} disabled={saving}>
            {vid ? <Preview uri={vid.uri} /> : (
              <View style={styles.pickEmpty}><Ionicons name="videocam-outline" size={40} color="#2a2882" /><Text style={styles.pickText}>Pick a video</Text></View>
            )}
          </TouchableOpacity>
          {vid && (
            <View style={styles.metaRow}>
              <Text style={styles.meta}>{vid.seconds ? fmtDuration(vid.seconds) : ''}{vid.mb ? ` · ${vid.mb.toFixed(1)} MB` : ''}</Text>
              <TouchableOpacity onPress={pick} disabled={saving}><Text style={styles.change}>Pick a different video</Text></TouchableOpacity>
            </View>
          )}

          {vid && (
            <View style={styles.group}>
              <Text style={styles.label}>Sound</Text>
              <View style={styles.chips}>
                {[{ v: true, t: 'Keep the sound' }, { v: false, t: 'Remove the sound' }].map(o => (
                  <TouchableOpacity key={o.t} onPress={() => setHasAudio(o.v)} style={[styles.chip, hasAudio === o.v && styles.chipOn]}>
                    <Text style={[styles.chipText, hasAudio === o.v && styles.chipTextOn]}>{o.t}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.help}>{hasAudio ? 'Plays with its own sound.' : 'Plays silently everywhere. In a feed post you can add one of your Samples as the sound.'}</Text>
            </View>
          )}

          {vid && (
            <View style={styles.group}>
              <Text style={styles.label}>Cover</Text>
              <ShortCoverChooser videoUri={vid.uri} seconds={vid.seconds} value={cover} onChange={setCover} autoPickFirst />
            </View>
          )}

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
            <Text style={styles.label}>Caption</Text>
            <TextInput
              style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]}
              value={caption}
              onChangeText={setCaption}
              maxLength={500}
              multiline
              placeholder="What's happening in this one?"
              placeholderTextColor="#999"
            />
            <Text style={styles.count}>{caption.length}/500</Text>
          </View>

          <TouchableOpacity style={styles.rights} onPress={() => setToFeed(!toFeed)}>
            <Ionicons name={toFeed ? 'checkbox' : 'square-outline'} size={22} color="#ff00ff" />
            <Text style={styles.rightsText}>Also post it to the Home feed</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.rights} onPress={() => setRights(!rights)}>
            <Ionicons name={rights ? 'checkbox' : 'square-outline'} size={22} color="#ff00ff" />
            <Text style={styles.rightsText}>I made this video, and I have the rights to the music and people in it.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.save, (saving || !rights || !vid) && { opacity: 0.5 }]} onPress={save} disabled={saving}>
            {saving ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <ActivityIndicator color="#fff" /><Text style={styles.saveText}>Uploading…</Text>
              </View>
            ) : <Text style={styles.saveText}>Post Short</Text>}
          </TouchableOpacity>
          <Text style={styles.terms}>Keep it clean. Stolen videos and anything against the community rules get taken down.</Text>
        </ScrollView>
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
  pickBox: { borderRadius: 14, overflow: 'hidden', marginBottom: 8, borderWidth: 1, borderColor: '#ddd', borderStyle: 'dashed', alignSelf: 'center', width: '62%' },
  preview: { width: '100%', aspectRatio: 9 / 16, backgroundColor: '#000' },
  pickEmpty: { aspectRatio: 9 / 16, alignItems: 'center', justifyContent: 'center', gap: 8 },
  pickText: { color: '#2a2882', fontWeight: '600' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  meta: { color: '#666', fontSize: 13 },
  change: { color: '#ff00ff', fontWeight: '600', fontSize: 13 },
  group: { marginBottom: 18 },
  label: { fontSize: 14, fontWeight: '700', color: '#2a2882', marginBottom: 8 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, color: '#222' },
  help: { fontSize: 12, color: '#666', marginTop: 6 },
  count: { alignSelf: 'flex-end', color: '#999', fontSize: 12, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: '#f1f1f1' },
  chipOn: { backgroundColor: '#ff00ff' },
  chipText: { color: '#333', fontWeight: '600' },
  chipTextOn: { color: '#fff' },
  rights: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  rightsText: { flex: 1, color: '#333' },
  save: { backgroundColor: '#ff00ff', borderRadius: 999, paddingVertical: 14, alignItems: 'center' },
  saveText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  terms: { textAlign: 'center', color: '#888', fontSize: 12, marginTop: 10 },
});
