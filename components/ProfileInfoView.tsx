// Shows an artist's, band's, venue's or spotter's info: bio, genres, details, booking and links.
import React from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LINKS, type ProfileInfo, type ProfileKind, openLink } from '../utils/profileInfo';

type Props = { kind: ProfileKind; info: ProfileInfo; onEdit?: () => void; dark?: boolean };

const LINK_ICON: Record<string, any> = {
  instagram: 'logo-instagram', spotify: 'musical-notes', apple_music: 'logo-apple', youtube: 'logo-youtube',
  bandcamp: 'disc-outline', soundcloud: 'cloud-outline', tiktok: 'logo-tiktok', facebook: 'logo-facebook', website: 'globe-outline',
};

export default function ProfileInfoView({ kind, info, onEdit, dark = false }: Props) {
  const ink = dark ? '#fff' : '#14122e';
  const sub = dark ? 'rgba(255,255,255,0.7)' : '#6b6894';
  const chipBg = dark ? 'rgba(255,255,255,0.15)' : '#f3eefe';
  const links = Object.entries(info.links ?? {}).filter(([, v]) => !!v);

  const Row = ({ label, value }: { label: string; value?: string | null }) =>
    value ? (
      <View style={styles.row}>
        <Text style={[styles.label, { color: sub }]}>{label}</Text>
        <Text style={[styles.value, { color: ink }]}>{value}</Text>
      </View>
    ) : null;
  const Chips = ({ label, items }: { label: string; items?: string[] }) =>
    items?.length ? (
      <View style={styles.row}>
        <Text style={[styles.label, { color: sub }]}>{label}</Text>
        <View style={styles.chips}>
          {items.map((g) => <Text key={g} style={[styles.chip, { backgroundColor: chipBg, color: ink }]}>{g}</Text>)}
        </View>
      </View>
    ) : null;

  const empty = !info.bio && !info.genres?.length && !info.hometown && !links.length && !info.booking_email
    && !info.influences && !info.available_for?.length && !info.age_policy && !info.hours && !info.backline && !info.amenities?.length;

  return (
    <View>
      {info.bio ? <Text style={[styles.bio, { color: ink }]}>{info.bio}</Text> : null}
      <Chips label="Genres" items={info.genres} />
      <Row label={kind === 'spotter' ? 'City' : kind === 'venue' ? '' : 'From'} value={kind === 'venue' ? null : info.hometown} />
      {kind === 'artist' && <Row label="Plays" value={info.main_instrument} />}
      {(kind === 'artist' || kind === 'band') && <Row label="Influences / sounds like" value={info.influences} />}
      {(kind === 'artist' || kind === 'band') && <Chips label="Available for" items={info.available_for} />}
      {kind === 'venue' && (
        <>
          <Row label="Capacity" value={info.capacity ? `${info.capacity} people` : null} />
          <Row label="Ages" value={info.age_policy} />
          <Row label="Hours" value={info.hours} />
          <Row label="Gear provided" value={info.backline} />
          <Chips label="At the venue" items={info.amenities} />
        </>
      )}
      {info.booking_email ? (
        <View style={styles.row}>
          <Text style={[styles.label, { color: sub }]}>Booking</Text>
          <TouchableOpacity onPress={() => Linking.openURL(`mailto:${info.booking_email}`).catch(() => {})}>
            <Text style={[styles.value, styles.link]}>{info.booking_email}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {links.length > 0 && (
        <View style={[styles.chips, { marginTop: 10 }]}>
          {links.map(([k, v]) => (
            <TouchableOpacity key={k} style={[styles.linkBtn, { backgroundColor: chipBg }]} onPress={() => openLink(k, v)}>
              <Ionicons name={LINK_ICON[k] ?? 'link-outline'} size={16} color="#ff00ff" />
              <Text style={[styles.linkText, { color: ink }]}>{LINKS.find((l) => l.key === k)?.label ?? k}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {empty && <Text style={[styles.empty, { color: sub }]}>{onEdit ? 'Add a bio, genres and links so people know who you are.' : 'No info yet.'}</Text>}
      {onEdit && (
        <TouchableOpacity style={styles.editBtn} onPress={onEdit}>
          <Ionicons name="create-outline" size={18} color="#fff" />
          <Text style={styles.editText}>Edit info</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bio: { fontSize: 15, lineHeight: 21, marginBottom: 10 },
  row: { marginTop: 8 },
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 3 },
  value: { fontSize: 15, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12, overflow: 'hidden', fontSize: 13, fontWeight: '600' },
  link: { color: '#ff00ff', fontWeight: '600' },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 16 },
  linkText: { fontSize: 13, fontWeight: '600' },
  empty: { fontSize: 14, marginTop: 6 },
  editBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 14, backgroundColor: '#ff00ff', paddingVertical: 9, paddingHorizontal: 16, borderRadius: 999 },
  editText: { color: '#fff', fontWeight: '700' },
});
