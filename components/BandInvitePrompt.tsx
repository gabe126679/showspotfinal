// Pop-up that asks "Are you in this band?" whenever the signed-in person has a band invite waiting.
// Invites match by email or by name (bands can add members without an email).
// If they're not an artist yet, it sends them to artist signup first; the pop-up returns after.
import React, { useCallback, useEffect, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, AppState, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';

interface Invite {
  invite_id: string | null;
  band_id: string;
  band_name: string;
  invite_role: string | null;
  invited_by_name: string | null;
  has_artist: boolean;
}

export default function BandInvitePrompt() {
  const navigation = useNavigation<any>();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [role, setRole] = useState('');
  const [busy, setBusy] = useState(false);
  const [snoozed, setSnoozed] = useState<Set<string>>(new Set());

  const check = useCallback(async () => {
    const { data: s } = await supabase.auth.getSession();
    if (!s?.session) { setInvite(null); return; }
    const { data, error } = await supabase.rpc('my_band_invites');
    if (error) { console.warn('Band invite check failed:', error.message); return; }
    const next = ((data as Invite[]) || []).find(i => !snoozed.has(`${i.band_id}:${i.invite_id}`)) || null;
    setInvite(next);
    setRole(next?.invite_role || '');
  }, [snoozed]);

  useFocusEffect(useCallback(() => { check(); }, [check]));
  useEffect(() => {
    const sub = AppState.addEventListener('change', st => st === 'active' && check());
    const { data: auth } = supabase.auth.onAuthStateChange(ev => {
      if (ev === 'SIGNED_IN') check();
      if (ev === 'SIGNED_OUT') setInvite(null);
    });
    return () => { sub.remove(); auth.subscription.unsubscribe(); };
  }, [check]);

  if (!invite) return null;
  const key = `${invite.band_id}:${invite.invite_id}`;

  const answer = async (accept: boolean) => {
    setBusy(true);
    try {
      const { error } = await supabase.rpc('answer_band_invite', {
        p_band_id: invite.band_id, p_invite_id: invite.invite_id, p_accept: accept, p_role: role.trim() || null,
      });
      if (error) throw error;
      const joined = invite;
      setInvite(null);
      if (accept) {
        Alert.alert(`You're in ${joined.band_name}`, 'Your bandmates can see you on the band page now.', [
          { text: 'View band', onPress: () => navigation.navigate('BandPublicProfile', { band_id: joined.band_id }) },
          { text: 'OK' },
        ]);
      }
      check();
    } catch (e: any) {
      Alert.alert("Couldn't save that", e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const later = () => { setSnoozed(prev => new Set(prev).add(key)); setInvite(null); };
  const setupArtist = () => { later(); navigation.navigate('ArtistSignup', { fromInvite: true }); };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={later}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.kicker}>Band invite</Text>
          <Text style={styles.title}>Are you in {invite.band_name}?</Text>
          <Text style={styles.body}>
            {invite.invited_by_name || 'A bandmate'} added you to {invite.band_name}
            {invite.invite_role ? ` on ${invite.invite_role}` : ''}.
          </Text>

          {invite.has_artist ? (
            <>
              <Text style={styles.label}>Your role in this band</Text>
              <TextInput
                style={styles.input}
                value={role}
                onChangeText={setRole}
                placeholder="e.g. Drums, Vocals, Bass"
                placeholderTextColor="rgba(255,255,255,0.4)"
                maxLength={40}
              />
              <TouchableOpacity onPress={() => answer(true)} disabled={busy} activeOpacity={0.85}>
                <LinearGradient colors={['#ff00ff', '#8b00ff', '#2a2882']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.primary}>
                  {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Yes, I'm in the band</Text>}
                </LinearGradient>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.body}>Set up your artist profile to join. It takes a minute.</Text>
              <TouchableOpacity onPress={setupArtist} activeOpacity={0.85}>
                <LinearGradient colors={['#ff00ff', '#8b00ff', '#2a2882']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.primary}>
                  <Text style={styles.primaryText}>Set up artist profile</Text>
                </LinearGradient>
              </TouchableOpacity>
            </>
          )}

          <View style={styles.row}>
            <TouchableOpacity onPress={() => answer(false)} disabled={busy} style={styles.secondary}>
              <Text style={styles.secondaryText}>That's not me</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={later} disabled={busy} style={styles.secondary}>
              <Text style={styles.secondaryText}>Later</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: '#1a1035', borderRadius: 20, padding: 24, borderWidth: 1, borderColor: 'rgba(255,0,255,0.35)' },
  kicker: { color: '#ff00ff', fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  title: { color: '#fff', fontSize: 24, fontWeight: '700', marginTop: 6 },
  body: { color: 'rgba(255,255,255,0.75)', fontSize: 15, lineHeight: 21, marginTop: 10 },
  label: { color: 'rgba(255,255,255,0.7)', fontSize: 13, marginTop: 18, marginBottom: 6 },
  input: { color: '#fff', fontSize: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: 'rgba(255,255,255,0.05)' },
  primary: { marginTop: 18, paddingVertical: 15, borderRadius: 26, alignItems: 'center' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  secondary: { paddingVertical: 10, paddingHorizontal: 8 },
  secondaryText: { color: 'rgba(255,255,255,0.65)', fontSize: 15, fontWeight: '600' },
});
