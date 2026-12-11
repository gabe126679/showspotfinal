// Edit profile info for an artist, band, venue or spotter. Saves through update_my_profile_info (owners only).
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { AGE_POLICIES, AMENITIES, AVAILABLE_FOR, GENRES, LINKS, type ProfileInfo, type ProfileKind } from '../utils/profileInfo';

type Props = { visible: boolean; kind: ProfileKind; id: string; initial: ProfileInfo; onClose: () => void; onSaved: (info: ProfileInfo) => void };

const TITLE: Record<ProfileKind, string> = { artist: 'Edit artist info', band: 'Edit band info', venue: 'Edit venue info', spotter: 'Edit your info' };

export default function ProfileInfoEditor({ visible, kind, id, initial, onClose, onSaved }: Props) {
  const [f, setF] = useState<ProfileInfo>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (visible) setF({ ...initial, links: { ...(initial.links ?? {}) } }); }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: keyof ProfileInfo, v: any) => setF((p) => ({ ...p, [k]: v }));
  const toggle = (k: 'genres' | 'available_for' | 'amenities', v: string, max: number) => setF((p) => {
    const cur = (p[k] as string[]) ?? [];
    if (cur.includes(v)) return { ...p, [k]: cur.filter((x) => x !== v) };
    if (cur.length >= max) return p;
    return { ...p, [k]: [...cur, v] };
  });
  const setLink = (k: string, v: string) => setF((p) => ({ ...p, links: { ...(p.links ?? {}), [k]: v } }));

  const save = async () => {
    if (!f.name?.trim()) { Alert.alert('Add a name'); return; }
    if (f.booking_email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.booking_email.trim())) { Alert.alert('Check the booking email'); return; }
    setSaving(true);
    try {
      const { error } = await supabase.rpc('update_my_profile_info', { p_kind: kind, p_id: id, p: f });
      if (error) throw error;
      onSaved(f);
      onClose();
    } catch (e: any) {
      Alert.alert("Couldn't save", e?.message ?? 'Try again.');
    } finally { setSaving(false); }
  };

  const field = ({ label, k, placeholder, multiline, max, keyboard }: { label: string; k: keyof ProfileInfo; placeholder?: string; multiline?: boolean; max?: number; keyboard?: any }) => (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.multi]}
        value={(f[k] as string) ?? ''}
        onChangeText={(v) => set(k, v)}
        placeholder={placeholder}
        placeholderTextColor="#999"
        multiline={multiline}
        maxLength={max}
        keyboardType={keyboard}
        autoCapitalize={keyboard === 'email-address' ? 'none' : 'sentences'}
      />
      {multiline && max ? <Text style={styles.count}>{((f[k] as string) ?? '').length}/{max}</Text> : null}
    </View>
  );
  const pick = ({ label, k, options, max }: { label: string; k: 'genres' | 'available_for' | 'amenities'; options: string[]; max: number }) => (
    <View style={styles.group}>
      <Text style={styles.label}>{label} <Text style={styles.hint}>(up to {max})</Text></Text>
      <View style={styles.chips}>
        {options.map((o) => {
          const on = ((f[k] as string[]) ?? []).includes(o);
          return (
            <TouchableOpacity key={o} onPress={() => toggle(k, o, max)} style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{o}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  const bioLabel = kind === 'venue' ? 'About the venue' : kind === 'band' ? 'About the band' : 'Bio';
  const bioHint = kind === 'venue' ? 'The vibe, the room, what kind of nights you host' : kind === 'spotter' ? 'A line about you and the music you love' : 'Who you are, your sound, your story';

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <LinearGradient colors={['#ff00ff', '#2a2882']} style={styles.header} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn} disabled={saving}><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity>
          <Text style={styles.headerTitle}>{TITLE[kind]}</Text>
          <TouchableOpacity onPress={save} style={styles.headerBtn} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.headerSave}>Save</Text>}
          </TouchableOpacity>
        </LinearGradient>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView style={styles.form} contentContainerStyle={{ paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
            {field({ label: kind === 'spotter' ? 'Your name' : 'Name', k: "name", max: 80, })}
            {field({ label: bioLabel, k: "bio", placeholder: bioHint, multiline: true, max: kind === 'spotter' ? 500 : 1000, })}
            {pick({ label: kind === 'venue' ? 'Genres you book' : kind === 'spotter' ? 'Music you love' : 'Genres', k: "genres", options: GENRES, max: kind === 'venue' ? 8 : 5, })}

            {kind !== 'venue' && field({ label: kind === 'spotter' ? 'City' : 'Hometown', k: "hometown", placeholder: "e.g. Troy, NY", max: 80, })}
            {kind === 'artist' && field({ label: "Main instrument or role", k: "main_instrument", placeholder: "e.g. Guitar and vocals", max: 60, })}
            {(kind === 'artist' || kind === 'band') && (
              <>
                {field({ label: "Influences / sounds like", k: "influences", placeholder: "e.g. Radiohead, Phoebe Bridgers", max: 300, })}
                {pick({ label: "Available for", k: "available_for", options: AVAILABLE_FOR, max: 8, })}
              </>
            )}
            {kind === 'venue' && (
              <>
                {field({ label: "Capacity", k: "capacity", placeholder: "e.g. 250", keyboard: "number-pad", max: 6, })}
                <View style={styles.group}>
                  <Text style={styles.label}>Ages</Text>
                  <View style={styles.chips}>
                    {AGE_POLICIES.map((a) => (
                      <TouchableOpacity key={a} onPress={() => set('age_policy', f.age_policy === a ? '' : a)} style={[styles.chip, f.age_policy === a && styles.chipOn]}>
                        <Text style={[styles.chipText, f.age_policy === a && styles.chipTextOn]}>{a}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
                {field({ label: "Hours", k: "hours", placeholder: "e.g. Thu–Sat 7pm–2am", max: 200, })}
                {field({ label: "Gear provided (backline)", k: "backline", placeholder: "e.g. PA, 4 vocal mics, drum kit, bass amp", multiline: true, max: 400, })}
                {pick({ label: "At the venue", k: "amenities", options: AMENITIES, max: 12, })}
              </>
            )}
            {kind !== 'spotter' && field({ label: "Booking email", k: "booking_email", placeholder: "booking@example.com", keyboard: "email-address", max: 120, })}

            <Text style={[styles.label, { marginTop: 6 }]}>Links</Text>
            {LINKS.filter((l) => kind !== 'spotter' || ['instagram', 'tiktok', 'website'].includes(l.key)).map((l) => (
              <View key={l.key} style={styles.linkRow}>
                <Text style={styles.linkLabel}>{l.label}</Text>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={f.links?.[l.key] ?? ''}
                  onChangeText={(v) => setLink(l.key, v)}
                  placeholder={l.placeholder}
                  placeholderTextColor="#999"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={300}
                />
              </View>
            ))}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 14 },
  headerBtn: { minWidth: 48, alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '700' },
  headerSave: { color: '#fff', fontSize: 16, fontWeight: '800' },
  form: { flex: 1, padding: 20 },
  group: { marginBottom: 16 },
  label: { fontSize: 14, fontWeight: '700', color: '#2a2882', marginBottom: 8 },
  hint: { fontWeight: '400', color: '#888', fontSize: 12 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: '#222' },
  multi: { minHeight: 90, textAlignVertical: 'top' },
  count: { fontSize: 11, color: '#888', textAlign: 'right', marginTop: 3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#f1f1f1' },
  chipOn: { backgroundColor: '#ff00ff' },
  chipText: { color: '#333', fontWeight: '600', fontSize: 13 },
  chipTextOn: { color: '#fff' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  linkLabel: { width: 92, color: '#333', fontWeight: '600' },
});
