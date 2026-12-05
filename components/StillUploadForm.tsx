// Upload a Still: an image you made (photo, painting, design) that ShowSpot artists can use with credit.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '../lib/supabase';
import { uploadLocalFile } from '../utils/uploadFile';
import { SHARE_HELP, SHARE_LABEL, type ShareMode } from '../utils/stills';

type Props = { visible: boolean; onClose: (uploaded?: boolean) => void; artistData: any };

export default function StillUploadForm({ visible, onClose, artistData }: Props) {
  const [myBands, setMyBands] = useState<any[]>([]);
  const [band, setBand] = useState<any | null>(null);
  const [uri, setUri] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<ShareMode>('free');
  const [rights, setRights] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setUri(null); setTitle(''); setMode('free'); setRights(false); setBand(null);
    if (!artistData?.artist_id) { setMyBands([]); return; }
    supabase.from('bands').select('band_id, band_name, band_members').contains('band_members', [artistData.artist_id])
      .then(({ data }) => setMyBands(data || []));
  }, [visible, artistData?.artist_id]);

  const pick = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert('Photos access needed', 'Allow ShowSpot to use your photos.'); return; }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images' as any, quality: 0.9 });
    if (!r.canceled && r.assets[0]) setUri(r.assets[0].uri);
  };

  const save = async () => {
    if (!uri) { Alert.alert('Pick an image first'); return; }
    if (!rights) { Alert.alert('Confirm the art is yours', 'Only post art you made or have permission to share.'); return; }
    if (!artistData?.artist_id) { Alert.alert('Artist profile needed', 'Switch to your artist profile first.'); return; }
    setSaving(true);
    try {
      const { data: s } = await supabase.auth.getSession();
      const uid = s?.session?.user.id;
      if (!uid) throw new Error('Sign in again to upload.');
      const e = (uri.split('?')[0].split('.').pop() || 'jpg').toLowerCase();
      const path = await uploadLocalFile('song-images', `${uid}/still_${Date.now()}.${e}`, uri, `image/${e === 'jpg' ? 'jpeg' : e}`);
      const { error } = await supabase.from('stills').insert({
        image_path: path, title: title.trim() || null,
        artist_id: band ? null : artistData.artist_id, band_id: band?.band_id ?? null,
        uploader_id: uid, share_mode: mode, rights_confirmed: true,
      });
      if (error) throw error;
      Alert.alert('Still posted', 'It\'s on the Stills shelf in the Player library.');
      onClose(true);
    } catch (e: any) {
      Alert.alert("Couldn't post the still", e?.message ?? 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onClose()}>
      <SafeAreaView style={styles.container}>
        <LinearGradient colors={['#ff00ff', '#2a2882']} style={styles.header} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
          <TouchableOpacity onPress={() => onClose()} style={styles.headerBtn} disabled={saving}><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity>
          <Text style={styles.headerTitle}>Upload a Still</Text>
          <View style={styles.headerBtn} />
        </LinearGradient>
        <ScrollView style={styles.form} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.intro}>Photos, paintings, drawings or designs you made. Artists can use Stills for flyers, album covers and song art, and you're always credited.</Text>

          <TouchableOpacity onPress={pick} style={styles.pickBox} activeOpacity={0.85}>
            {uri ? <Image source={{ uri }} style={styles.preview} resizeMode="cover" /> : (
              <View style={styles.pickEmpty}><Ionicons name="image-outline" size={40} color="#2a2882" /><Text style={styles.pickText}>Pick an image</Text></View>
            )}
          </TouchableOpacity>

          {myBands.length > 0 && (
            <View style={styles.group}>
              <Text style={styles.label}>Credit as</Text>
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
            <Text style={styles.label}>Title (optional)</Text>
            <TextInput style={styles.input} value={title} onChangeText={setTitle} maxLength={120} placeholder="e.g. Neon alley, Troy" placeholderTextColor="#999" />
          </View>

          <View style={styles.group}>
            <Text style={styles.label}>Who can use it</Text>
            {(['free', 'ask', 'mine'] as ShareMode[]).map((m) => (
              <TouchableOpacity key={m} style={[styles.option, mode === m && styles.optionOn]} onPress={() => setMode(m)}>
                <Ionicons name={mode === m ? 'radio-button-on' : 'radio-button-off'} size={20} color="#ff00ff" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>{SHARE_LABEL[m]}</Text>
                  <Text style={styles.optionHelp}>{SHARE_HELP[m]}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity style={styles.rights} onPress={() => setRights(!rights)}>
            <Ionicons name={rights ? 'checkbox' : 'square-outline'} size={22} color="#ff00ff" />
            <Text style={styles.rightsText}>I made this, or I have permission to share it.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.save, (saving || !rights || !uri) && { opacity: 0.5 }]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Post Still</Text>}
          </TouchableOpacity>
          <Text style={styles.terms}>Stolen or copied art gets taken down everywhere it's used.</Text>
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
  pickBox: { borderRadius: 14, overflow: 'hidden', marginBottom: 18, borderWidth: 1, borderColor: '#ddd', borderStyle: 'dashed' },
  preview: { width: '100%', aspectRatio: 1 },
  pickEmpty: { aspectRatio: 1.6, alignItems: 'center', justifyContent: 'center', gap: 8 },
  pickText: { color: '#2a2882', fontWeight: '600' },
  group: { marginBottom: 18 },
  label: { fontSize: 14, fontWeight: '700', color: '#2a2882', marginBottom: 8 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, color: '#222' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: '#f1f1f1' },
  chipOn: { backgroundColor: '#ff00ff' },
  chipText: { color: '#333', fontWeight: '600' },
  chipTextOn: { color: '#fff' },
  option: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#eee', marginBottom: 8 },
  optionOn: { borderColor: '#ff00ff', backgroundColor: '#fff5ff' },
  optionTitle: { fontWeight: '700', color: '#14122e' },
  optionHelp: { color: '#666', fontSize: 12, marginTop: 2, lineHeight: 17 },
  rights: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  rightsText: { flex: 1, color: '#333' },
  save: { backgroundColor: '#ff00ff', borderRadius: 999, paddingVertical: 14, alignItems: 'center' },
  saveText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  terms: { textAlign: 'center', color: '#888', fontSize: 12, marginTop: 10 },
});
