// Edit your own song, sample or album: rename it, change its picture, and (songs) set the price.
// The server checks you're allowed (same rule as delete: you uploaded it, it's yours, or you're in the band).
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '../lib/supabase';
import { uploadLocalFile } from '../utils/uploadFile';
import { buyerTotalCents, fmtCents } from '../utils/webCheckout';
import StillPicker from './StillPicker';
import { type Still, stillUrl } from '../utils/stills';

export type EditTarget =
  | { kind: 'song'; id: string; title: string; image?: string | null; price?: string | number | null; isSample?: boolean }
  | { kind: 'album'; id: string; title: string; image?: string | null }
  | { kind: 'doc'; id: string; title: string; image?: string | null; price?: string | number | null; docKind: 'script' | 'score' };

type Props = {
  target: EditTarget | null;
  onClose: () => void;
  /** Called with what changed. image is the stored value (path for songs, public URL for albums). */
  onSaved: (changes: { title: string; image?: string; price?: string }) => void;
};

const imageUri = (img?: string | null) =>
  !img ? null : img.startsWith('http') || img.startsWith('file:') ? img : supabase.storage.from('song-images').getPublicUrl(img).data.publicUrl;

export default function EditMediaModal({ target, onClose, onSaved }: Props) {
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // a Still picked from the library (credited to its artist) instead of a photo
  const [pickedStill, setPickedStill] = useState<Still | null>(null);
  const [stillsOpen, setStillsOpen] = useState(false);

  useEffect(() => {
    if (!target) return;
    setTitle(target.title ?? '');
    setPrice(target.kind === 'song' || target.kind === 'doc' ? String(Number((target as any).price ?? 0) || 0) : '');
    setPicked(null);
    setPickedStill(null);
  }, [target]);

  if (!target) return null;
  const isDoc = target.kind === 'doc';
  // Songs, samples and scores have a price; scripts and albums don't
  const isSong = target.kind === 'song' || (isDoc && (target as any).docKind === 'score');
  const noun = target.kind === 'album' ? 'album' : isDoc ? (target as any).docKind : (target as any).isSample ? 'sample' : 'song';
  const priceNum = Number(price.replace('$', '').trim() || 0);

  const pick = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert('Photos access needed', 'Allow ShowSpot to use your photos to change the picture.'); return; }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images' as any, allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (!r.canceled && r.assets[0]) { setPicked(r.assets[0].uri); setPickedStill(null); }
  };

  const save = async () => {
    const t = title.trim();
    if (!t) { Alert.alert('Enter a title'); return; }
    if (isSong && (!Number.isFinite(priceNum) || priceNum < 0 || priceNum > 100 || (priceNum > 0 && priceNum < 0.5))) {
      Alert.alert('Check the price', 'Use 0 for free, or a price between $0.50 and $100.');
      return;
    }
    setSaving(true);
    try {
      let image: string | undefined;
      if (picked) {
        const { data: s } = await supabase.auth.getSession();
        const uid = s?.session?.user.id;
        if (!uid) throw new Error('Sign in again to change the picture.');
        const ext = (picked.split('?')[0].split('.').pop() || 'jpg').toLowerCase();
        const path = `${uid}/${target.kind}_${target.id}_${Date.now()}.${ext}`;
        await uploadLocalFile('song-images', path, picked, `image/${ext === 'jpg' ? 'jpeg' : ext}`);
        image = target.kind === 'album' ? supabase.storage.from('song-images').getPublicUrl(path).data.publicUrl : path;
      }
      const { error } = isDoc
        ? await supabase.rpc('update_my_doc', { p_doc_id: target.id, p_title: t, p_image: image ?? null, p_price: isSong ? priceNum : null })
        : isSong
        ? await supabase.rpc('update_my_song', { p_song_id: target.id, p_title: t, p_image: image ?? null, p_price: priceNum })
        : await supabase.rpc('update_my_album', { p_album_id: target.id, p_title: t, p_image: image ?? null });
      if (error) throw error;
      if (pickedStill && (target.kind === 'song' || target.kind === 'album')) {
        const { data: img, error: useErr } = await supabase.rpc('use_still', { p_still_id: pickedStill.still_id, p_use: target.kind, p_target_id: target.id });
        if (useErr) throw useErr;
        image = (img as string) ?? undefined;
      }
      onSaved({ title: t, image, price: isSong ? priceNum.toFixed(2) : undefined });
      onClose();
    } catch (e: any) {
      Alert.alert(`Couldn't save the ${noun}`, e?.message ?? 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const shown = picked ?? (pickedStill ? stillUrl(pickedStill.image_path) : imageUri(target.image));
  const canUseStills = target.kind === 'song' || target.kind === 'album';

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
        <View style={styles.sheet}>
          <Text style={styles.heading}>Edit {noun}</Text>

          <TouchableOpacity onPress={pick} style={styles.imageWrap} activeOpacity={0.85}>
            {shown ? <Image source={{ uri: shown }} style={styles.image} /> : <View style={[styles.image, styles.imageEmpty]} />}
            <Text style={styles.changePic}>Change picture</Text>
          </TouchableOpacity>
          {canUseStills && (
            <TouchableOpacity onPress={() => setStillsOpen(true)} style={{ alignSelf: 'center', marginTop: -4, marginBottom: 10 }}>
              <Text style={styles.changePic}>{pickedStill ? `Art: ${pickedStill.credit ?? 'artist'} · change` : 'Choose from Stills'}</Text>
            </TouchableOpacity>
          )}

          <Text style={styles.label}>Title</Text>
          <TextInput value={title} onChangeText={setTitle} style={styles.input} maxLength={120} placeholder="Title" placeholderTextColor="#999" />

          {isSong && (
            <>
              <Text style={styles.label}>Price (USD, 0 = free)</Text>
              <TextInput value={price} onChangeText={setPrice} style={styles.input} keyboardType="decimal-pad" placeholder="0" placeholderTextColor="#999" />
              <Text style={styles.hint}>
                {priceNum > 0
                  ? `You get $${priceNum.toFixed(2)}. Fans pay ${fmtCents(buyerTotalCents(priceNum))} with the service fee.${isDoc ? '' : ' Free songs play in full; paid songs play a 30-second preview until bought.'}`
                  : isDoc ? 'Free: anyone can open and download it.' : 'Free: anyone can stream the whole song.'}
              </Text>
            </>
          )}

          <TouchableOpacity style={[styles.save, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancel} onPress={onClose} disabled={saving}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
      <StillPicker
        visible={stillsOpen}
        title="Choose art from Stills"
        onClose={() => setStillsOpen(false)}
        onPick={(st) => { setPickedStill(st); setPicked(null); setStillsOpen(false); }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36 },
  heading: { fontSize: 20, fontWeight: '700', color: '#2a2882', marginBottom: 12, textAlign: 'center' },
  imageWrap: { alignItems: 'center', marginBottom: 12 },
  image: { width: 120, height: 120, borderRadius: 12 },
  imageEmpty: { backgroundColor: '#eee' },
  changePic: { color: '#ff00ff', fontWeight: '600', marginTop: 8 },
  label: { fontSize: 13, color: '#555', marginTop: 8, marginBottom: 4, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: '#222' },
  hint: { fontSize: 12, color: '#666', marginTop: 6, lineHeight: 17 },
  save: { backgroundColor: '#ff00ff', borderRadius: 999, paddingVertical: 13, alignItems: 'center', marginTop: 18 },
  saveText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  cancel: { alignItems: 'center', paddingVertical: 12 },
  cancelText: { color: '#2a2882', fontWeight: '600' },
});
