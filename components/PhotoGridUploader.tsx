// Shared photo picker + uploader for artist, venue and band profiles (and later Shorts).
// - Pick several photos at once (up to the free slots)
// - Each photo starts uploading the moment it's picked, all in parallel, with a spinner on its tile
// - Failed photos show a retry button; Back and Skip always work, even mid-upload or after errors
// - Tap a finished photo to make it the profile (first) photo
import React, { useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Image, ActivityIndicator, StyleSheet, Alert, ScrollView, Dimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Crypto from 'expo-crypto';
import { supabase } from '../lib/supabase';
import { uploadLocalFile } from '../utils/uploadFile';

type Status = 'uploading' | 'done' | 'failed';
interface Photo {
  key: string;
  uri: string;          // local preview
  mimeType: string;
  status: Status;
  url?: string;         // public URL once uploaded
}

interface Props {
  title: string;
  subtitle?: string;
  bucket: string;
  folder: string;                         // storage folder (account id or band id)
  max?: number;
  initialUrls?: string[];                 // photos already on the profile
  saveLabel?: string;
  onSave: (urls: string[]) => Promise<void>;   // write the URLs to the profile; throw on error
  onDone: () => void;                     // after a successful save
  onSkip: () => void;                     // skip / back out at any time
}

const { width } = Dimensions.get('window');
const TILE = Math.floor((width - 24 * 2 - 12 * 2) / 3);

export default function PhotoGridUploader({
  title, subtitle, bucket, folder, max = 6, initialUrls = [], saveLabel = 'Save Photos', onSave, onDone, onSkip,
}: Props) {
  const [photos, setPhotos] = useState<Photo[]>(
    initialUrls.slice(0, max).map(u => ({ key: u, uri: u, mimeType: 'image/jpeg', status: 'done', url: u }))
  );
  const [saving, setSaving] = useState(false);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  const update = (key: string, patch: Partial<Photo>) =>
    setPhotos(list => list.map(p => (p.key === key ? { ...p, ...patch } : p)));

  const upload = async (p: Photo) => {
    update(p.key, { status: 'uploading' });
    try {
      const ext = p.mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
      const path = `${folder}/${Crypto.randomUUID()}.${ext}`;
      await uploadLocalFile(bucket, path, p.uri, p.mimeType, { upsert: true });
      const url = supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
      update(p.key, { status: 'done', url });
    } catch (e) {
      console.error('Photo upload failed:', e);
      update(p.key, { status: 'failed' });
    }
  };

  const addPhotos = async () => {
    const free = max - photosRef.current.length;
    if (free <= 0) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== 'granted') {
      Alert.alert('Photos access needed', 'Allow ShowSpot to use your photos in Settings to add pictures.');
      return;
    }
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: free,
        orderedSelection: true,
        quality: 0.7,
      });
      if (result.canceled || !result.assets?.length) return;
      const picked: Photo[] = result.assets.slice(0, free).map(a => {
        const ext = a.uri.split('.').pop()?.toLowerCase() || 'jpg';
        return {
          key: Crypto.randomUUID(),
          uri: a.uri,
          mimeType: a.mimeType || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
          status: 'uploading' as Status,
        };
      });
      setPhotos(list => [...list, ...picked]);
      picked.forEach(p => upload(p)); // all at once, in parallel
    } catch (e) {
      console.error('Photo picker error:', e);
      Alert.alert("Couldn't open your photos", 'Please try again.');
    }
  };

  const remove = (key: string) => setPhotos(list => list.filter(p => p.key !== key));
  const makeProfile = (key: string) =>
    setPhotos(list => {
      const p = list.find(x => x.key === key);
      return p ? [p, ...list.filter(x => x.key !== key)] : list;
    });

  const uploading = photos.some(p => p.status === 'uploading');
  const done = photos.filter(p => p.status === 'done');
  const failed = photos.filter(p => p.status === 'failed');

  const save = async () => {
    if (!done.length || uploading) return;
    setSaving(true);
    try {
      await onSave(photos.filter(p => p.status === 'done').map(p => p.url!));
      onDone();
    } catch (e: any) {
      console.error('Saving photos failed:', e);
      Alert.alert("Couldn't save your photos", e?.message || 'Please try again, or skip for now.');
    } finally {
      setSaving(false);
    }
  };

  const skip = () => {
    if (uploading) {
      Alert.alert('Leave now?', 'Photos still uploading will be dropped.', [
        { text: 'Stay', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: onSkip },
      ]);
    } else onSkip();
  };

  const tiles = [...photos, ...Array(Math.max(0, max - photos.length)).fill(null)] as (Photo | null)[];

  return (
    <LinearGradient colors={['#0a0a0f', '#1a1035', '#0a0a0f']} locations={[0, 0.5, 1]} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={skip} hitSlop={12} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity onPress={skip} hitSlop={12}>
            <Text style={styles.skip}>Skip for now</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>
            {subtitle || `Add up to ${max} photos. The first one is your profile photo.`}
          </Text>

          <View style={styles.grid}>
            {tiles.map((p, i) =>
              p ? (
                <TouchableOpacity
                  key={p.key}
                  activeOpacity={0.85}
                  onPress={() => p.status === 'done' && i > 0 && makeProfile(p.key)}
                  style={[styles.tile, i === 0 && styles.tileProfile]}
                >
                  <Image source={{ uri: p.uri }} style={styles.tileImg} />
                  {p.status === 'uploading' && (
                    <View style={styles.tileOverlay}>
                      <ActivityIndicator color="#fff" />
                    </View>
                  )}
                  {p.status === 'failed' && (
                    <TouchableOpacity style={styles.tileOverlay} onPress={() => upload(p)}>
                      <Ionicons name="refresh" size={22} color="#fff" />
                      <Text style={styles.retry}>Retry</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity style={styles.remove} onPress={() => remove(p.key)} hitSlop={8}>
                    <Ionicons name="close" size={14} color="#fff" />
                  </TouchableOpacity>
                  {i === 0 && <Text style={styles.profileTag}>Profile</Text>}
                </TouchableOpacity>
              ) : (
                <TouchableOpacity key={`empty-${i}`} style={[styles.tile, styles.tileEmpty]} onPress={addPhotos} activeOpacity={0.7}>
                  <Ionicons name="add" size={28} color="rgba(255,255,255,0.5)" />
                </TouchableOpacity>
              )
            )}
          </View>

          <Text style={styles.hint}>
            {uploading
              ? `Uploading ${photos.filter(p => p.status === 'uploading').length} photo(s)…`
              : failed.length
                ? `${failed.length} photo(s) didn't upload. Tap Retry or remove them.`
                : photos.length > 1
                  ? 'Tap a photo to make it your profile photo.'
                  : 'You can pick several photos at once.'}
          </Text>
        </ScrollView>

        <View style={styles.footer}>
          {photos.length < max && (
            <TouchableOpacity style={styles.secondaryBtn} onPress={addPhotos} activeOpacity={0.8}>
              <Ionicons name="images-outline" size={18} color="#fff" />
              <Text style={styles.secondaryText}>Add photos</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={save}
            disabled={!done.length || uploading || saving}
            activeOpacity={0.85}
            style={{ opacity: !done.length || uploading || saving ? 0.5 : 1 }}
          >
            <LinearGradient colors={['#ff00ff', '#8b00ff', '#2a2882']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.primaryBtn}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{uploading ? 'Uploading…' : saveLabel}</Text>}
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 4, height: 48 },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  skip: { color: 'rgba(255,255,255,0.7)', fontSize: 15, fontWeight: '600' },
  body: { paddingHorizontal: 24, paddingBottom: 24 },
  title: { color: '#fff', fontSize: 26, fontWeight: '700', marginTop: 8 },
  subtitle: { color: 'rgba(255,255,255,0.7)', fontSize: 15, marginTop: 6, marginBottom: 20, lineHeight: 21 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { width: TILE, height: TILE, borderRadius: 14, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.04)' },
  tileProfile: { borderWidth: 2, borderColor: '#ff00ff' },
  tileEmpty: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' },
  tileImg: { width: '100%', height: '100%' },
  tileOverlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  retry: { color: '#fff', fontSize: 12, marginTop: 2, fontWeight: '600' },
  remove: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  profileTag: { position: 'absolute', left: 6, bottom: 6, color: '#fff', fontSize: 11, fontWeight: '700', backgroundColor: 'rgba(255,0,255,0.85)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  hint: { color: 'rgba(255,255,255,0.55)', fontSize: 13, marginTop: 16, textAlign: 'center' },
  footer: { paddingHorizontal: 24, paddingBottom: 12, gap: 10 },
  secondaryBtn: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 13, borderRadius: 26, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  secondaryText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  primaryBtn: { paddingVertical: 15, borderRadius: 26, alignItems: 'center' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
