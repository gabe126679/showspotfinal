// Upload a Script (free PDF: lyrics, poetry, short stories, screenplays)
// or a Score (sheet music / tabs as PDF, plus an optional Guitar Pro file; can be sold like songs).
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Crypto from 'expo-crypto';
import { supabase } from '../lib/supabase';
import { uploadLocalFile } from '../utils/uploadFile';
import { buyerTotalCents, fmtCents } from '../utils/webCheckout';
import type { DocKind } from '../utils/docs';

type Props = {
  visible: boolean;
  onClose: (uploaded?: boolean) => void;
  kind: DocKind;
  artistData: any;          // the uploader's artist profile
  bandId?: string;          // set when uploading from a band page
  bandData?: any;
};

type Picked = { uri: string; name: string; mimeType?: string | null; size?: number | null };
const GP_EXT = ['gp', 'gpx', 'gp5', 'gp4', 'gp3'];
const ext = (name: string) => (name.split('.').pop() || '').toLowerCase();

export default function DocUploadForm({ visible, onClose, kind, artistData, bandId: bandIdProp, bandData: bandDataProp }: Props) {
  const isScore = kind === 'score';
  const noun = isScore ? 'Score' : 'Script';

  const [myBands, setMyBands] = useState<any[]>([]);
  const [chosenBand, setChosenBand] = useState<any | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('0');
  const [pdf, setPdf] = useState<Picked | null>(null);
  const [gp, setGp] = useState<Picked | null>(null);
  const [cover, setCover] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setTitle(''); setDescription(''); setPrice('0'); setPdf(null); setGp(null); setCover(null); setPreview(null); setChosenBand(null);
    if (bandIdProp || !artistData?.artist_id) { setMyBands([]); return; }
    supabase.from('bands').select('band_id, band_name, band_members')
      .contains('band_members', [artistData.artist_id])
      .then(({ data }) => setMyBands(data || []));
  }, [visible, bandIdProp, artistData?.artist_id]);

  const bandId = bandIdProp ?? chosenBand?.band_id ?? null;
  const bandName = bandDataProp?.band_name ?? chosenBand?.band_name;
  const priceNum = isScore ? Number(price.replace('$', '').trim() || 0) : 0;

  const pickPdf = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    if ((a.size ?? 0) > 50 * 1024 * 1024) { Alert.alert('That PDF is too big', 'Keep it under 50 MB.'); return; }
    setPdf({ uri: a.uri, name: a.name, mimeType: a.mimeType, size: a.size });
    if (!title) setTitle(a.name.replace(/\.pdf$/i, ''));
  };
  const pickGp = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    if (!GP_EXT.includes(ext(a.name))) { Alert.alert('Not a Guitar Pro file', 'Pick a .gp, .gpx, .gp5, .gp4 or .gp3 file.'); return; }
    setGp({ uri: a.uri, name: a.name, mimeType: a.mimeType, size: a.size });
  };
  const pickImage = async (set: (u: string) => void, square: boolean) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert('Photos access needed', 'Allow ShowSpot to use your photos.'); return; }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images' as any, allowsEditing: square, aspect: square ? [1, 1] : undefined, quality: 0.8 });
    if (!r.canceled && r.assets[0]) set(r.assets[0].uri);
  };

  const save = async () => {
    const t = title.trim();
    if (!t) { Alert.alert('Give it a title'); return; }
    if (!pdf) { Alert.alert(`Add the PDF`, isScore ? 'Scores need a PDF of the sheet music or tab. A Guitar Pro file is optional.' : 'Pick the PDF of your script.'); return; }
    if (!artistData?.artist_id && !bandId) { Alert.alert('Artist profile needed', 'Switch to your artist profile first.'); return; }
    if (isScore && (!Number.isFinite(priceNum) || priceNum < 0 || priceNum > 100 || (priceNum > 0 && priceNum < 0.5))) {
      Alert.alert('Check the price', 'Use 0 for free, or a price between $0.50 and $100.'); return;
    }
    setSaving(true);
    try {
      const { data: s } = await supabase.auth.getSession();
      const uid = s?.session?.user.id;
      if (!uid) throw new Error('Sign in again to upload.');
      const folder = `${uid}/${Crypto.randomUUID()}`;
      const file_path = await uploadLocalFile('docs', `${folder}/${kind}.pdf`, pdf.uri, 'application/pdf');
      let extra_path: string | null = null;
      if (gp) extra_path = await uploadLocalFile('docs', `${folder}/${kind}.${ext(gp.name)}`, gp.uri, 'application/octet-stream');
      const upImg = async (uri: string | null, label: string) => {
        if (!uri) return null;
        const e = (uri.split('?')[0].split('.').pop() || 'jpg').toLowerCase();
        return uploadLocalFile('song-images', `${uid}/${kind}_${label}_${Date.now()}.${e}`, uri, `image/${e === 'jpg' ? 'jpeg' : e}`);
      };
      const image = await upImg(cover, 'cover');
      const preview_image = isScore && priceNum > 0 ? await upImg(preview, 'preview') : null;

      const { error } = await supabase.from('docs').insert({
        doc_kind: kind, title: t, description: description.trim() || null,
        artist_id: bandId ? null : artistData.artist_id, band_id: bandId,
        uploader_id: uid, file_path, file_name: pdf.name, extra_path, extra_name: gp?.name ?? null,
        image, preview_image, price: isScore ? Math.round(priceNum * 100) / 100 : 0,
      });
      if (error) throw error;
      Alert.alert(`${noun} posted`, `"${t}" is on the ${noun}s shelf in the Player library.`);
      onClose(true);
    } catch (e: any) {
      Alert.alert(`Couldn't upload the ${noun.toLowerCase()}`, e?.message ?? 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const FileRow = ({ label, picked, onPress, icon, optional }: { label: string; picked: Picked | null; onPress: () => void; icon: any; optional?: boolean }) => (
    <TouchableOpacity style={[styles.fileRow, picked && styles.fileRowDone]} onPress={onPress} activeOpacity={0.8}>
      <Ionicons name={picked ? 'checkmark-circle' : icon} size={22} color={picked ? '#2e9e5b' : '#2a2882'} />
      <Text style={styles.fileText} numberOfLines={1}>{picked ? picked.name : `${label}${optional ? ' (optional)' : ''}`}</Text>
    </TouchableOpacity>
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onClose()}>
      <SafeAreaView style={styles.container}>
        <LinearGradient colors={['#ff00ff', '#2a2882']} style={styles.header} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
          <TouchableOpacity onPress={() => onClose()} style={styles.headerBtn} disabled={saving}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{bandName ? `Upload ${noun} to ${bandName}` : `Upload a ${noun}`}</Text>
          <View style={styles.headerBtn} />
        </LinearGradient>

        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView style={styles.form} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.intro}>
              {isScore
                ? 'Sheet music, tabs or chord charts as a PDF. Add your Guitar Pro file too if you have one. Free or paid: you keep the full price.'
                : 'Lyrics, poetry, short stories or screenplays as a PDF. Scripts are free for everyone to read.'}
            </Text>

            {!bandIdProp && myBands.length > 0 && (
              <View style={styles.group}>
                <Text style={styles.label}>Post as</Text>
                <View style={styles.chips}>
                  {[{ band_id: null, band_name: artistData?.artist_name || 'Me' }, ...myBands].map((b: any) => {
                    const on = (chosenBand?.band_id ?? null) === b.band_id;
                    return (
                      <TouchableOpacity key={b.band_id ?? 'me'} onPress={() => setChosenBand(b.band_id ? b : null)} style={[styles.chip, on && styles.chipOn]}>
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>{b.band_name}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            <View style={styles.group}>
              <Text style={styles.label}>Files</Text>
              <FileRow label={isScore ? 'Pick the PDF (sheet music or tab)' : 'Pick the PDF'} picked={pdf} onPress={pickPdf} icon="document-text-outline" />
              {isScore && <FileRow label="Add a Guitar Pro file" picked={gp} onPress={pickGp} icon="musical-notes-outline" optional />}
            </View>

            <View style={styles.group}>
              <Text style={styles.label}>Title</Text>
              <TextInput style={styles.input} value={title} onChangeText={setTitle} maxLength={120} placeholder={isScore ? 'e.g. Safehouse (guitar tab)' : 'e.g. Safehouse lyrics'} placeholderTextColor="#999" />
            </View>

            <View style={styles.group}>
              <Text style={styles.label}>Description (optional)</Text>
              <TextInput style={[styles.input, styles.multi]} value={description} onChangeText={setDescription} maxLength={600} multiline placeholder={isScore ? 'Tuning, difficulty, which instrument…' : 'A line about it'} placeholderTextColor="#999" />
            </View>

            <View style={styles.group}>
              <Text style={styles.label}>Cover picture (optional)</Text>
              <TouchableOpacity onPress={() => pickImage(setCover, true)} style={styles.imagePick}>
                {cover ? <Image source={{ uri: cover }} style={styles.thumb} /> : <Ionicons name="image-outline" size={28} color="#2a2882" />}
                <Text style={styles.imageText}>{cover ? 'Change picture' : 'Add a picture'}</Text>
              </TouchableOpacity>
            </View>

            {isScore && (
              <View style={styles.group}>
                <Text style={styles.label}>Price (USD, 0 = free)</Text>
                <TextInput style={styles.input} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0" placeholderTextColor="#999" />
                <Text style={styles.hint}>
                  {priceNum > 0
                    ? `You get $${priceNum.toFixed(2)}. Buyers pay ${fmtCents(buyerTotalCents(priceNum))} with the service fee.`
                    : 'Free: anyone can open and download it.'}
                </Text>
                {priceNum > 0 && (
                  <>
                    <Text style={[styles.label, { marginTop: 14 }]}>Preview (recommended)</Text>
                    <Text style={styles.hint}>A screenshot or photo of the first page, so buyers know what they're getting. The full PDF stays locked until they buy.</Text>
                    <TouchableOpacity onPress={() => pickImage(setPreview, false)} style={[styles.imagePick, { marginTop: 8 }]}>
                      {preview ? <Image source={{ uri: preview }} style={styles.thumb} /> : <Ionicons name="eye-outline" size={28} color="#2a2882" />}
                      <Text style={styles.imageText}>{preview ? 'Change preview' : 'Add a preview image'}</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}

            <TouchableOpacity style={[styles.save, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Post {noun}</Text>}
            </TouchableOpacity>
            <Text style={styles.terms}>Only upload work you wrote or have the rights to share.</Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 14 },
  headerBtn: { width: 36, alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '700', flex: 1, textAlign: 'center' },
  form: { flex: 1, padding: 20 },
  intro: { color: '#555', fontSize: 14, lineHeight: 20, marginBottom: 16 },
  group: { marginBottom: 18 },
  label: { fontSize: 14, fontWeight: '700', color: '#2a2882', marginBottom: 8 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, color: '#222' },
  multi: { minHeight: 80, textAlignVertical: 'top' },
  hint: { fontSize: 12, color: '#666', marginTop: 6, lineHeight: 17 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: '#f1f1f1' },
  chipOn: { backgroundColor: '#ff00ff' },
  chipText: { color: '#333', fontWeight: '600' },
  chipTextOn: { color: '#fff' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: '#ddd', borderStyle: 'dashed', borderRadius: 12, padding: 14, marginBottom: 8 },
  fileRowDone: { borderStyle: 'solid', borderColor: '#2e9e5b', backgroundColor: '#f2fbf5' },
  fileText: { flex: 1, color: '#333', fontSize: 15 },
  imagePick: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 64, height: 64, borderRadius: 8 },
  imageText: { color: '#ff00ff', fontWeight: '600' },
  save: { backgroundColor: '#ff00ff', borderRadius: 999, paddingVertical: 14, alignItems: 'center', marginTop: 8 },
  saveText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  terms: { textAlign: 'center', color: '#888', fontSize: 12, marginTop: 10 },
});
