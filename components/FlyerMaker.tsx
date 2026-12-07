// Make a show flyer from a Still: AI suggests where the text goes so it doesn't cover the art (it never makes or edits the art).
// The promoter or venue can save it as the show's flyer (also used on the ticket page); anyone can share it.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { captureRef } from 'react-native-view-shot';
import QRCode from 'react-native-qrcode-svg';
import { supabase } from '../lib/supabase';
import { uploadLocalFile } from '../utils/uploadFile';
import { type Still, stillUrl } from '../utils/stills';
import StillPicker from './StillPicker';

export type FlyerInfo = {
  show_id: string;
  headliner: string;
  support: string[];
  venue: string;
  when: string;        // e.g. "Fri, Dec 12 · 8:00 PM"
  price?: string;      // e.g. "$10" or "Free"
  ticketUrl?: string | null;
};
type Layout = { text_position: 'top' | 'center' | 'bottom'; theme: 'dark' | 'light'; accent: string; ai?: boolean };
type Style = 'bold' | 'classic' | 'minimal';

type Props = { visible: boolean; info: FlyerInfo; canSave: boolean; onClose: () => void; onSaved?: (url: string, still: Still) => void };

export default function FlyerMaker({ visible, info, canSave, onClose, onSaved }: Props) {
  const { width } = useWindowDimensions();
  const W = Math.min(width - 32, 420);
  const H = Math.round(W * 1.25); // 4:5, the Instagram post shape
  const ref = useRef<any>(null);
  const [picking, setPicking] = useState(false);
  const [still, setStill] = useState<Still | null>(null);
  const [layout, setLayout] = useState<Layout>({ text_position: 'bottom', theme: 'dark', accent: '#ff00ff' });
  const [style, setStyle] = useState<Style>('bold');
  const [thinking, setThinking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // "Scan for tickets" QR code on the flyer (only when the show has a ticket page)
  const [showQr, setShowQr] = useState(true);
  const qrOn = !!info.ticketUrl && showQr;

  useEffect(() => { if (visible && !still) setPicking(true); }, [visible]);

  const choose = async (s: Still) => {
    setPicking(false);
    setStill(s);
    setThinking(true);
    try {
      const { data } = await supabase.functions.invoke('flyer-layout', { body: { image_url: stillUrl(s.image_path) } });
      if (data?.text_position) setLayout(data as Layout);
    } catch { /* keep default layout */ } finally { setThinking(false); }
  };

  const render = async () => {
    if (!ref.current) throw new Error('Flyer not ready');
    return captureRef(ref, { format: 'png', quality: 1, width: 1080, height: 1350, result: 'tmpfile' });
  };

  const caption = () => [
    `${info.headliner}${info.support.length ? ` with ${info.support.join(', ')}` : ''}`,
    `${info.venue} · ${info.when}`,
    info.ticketUrl ? `Tickets: ${info.ticketUrl}` : null,
    still?.credit ? `Art: ${still.credit}` : null,
  ].filter(Boolean).join('\n');

  const share = async () => {
    setBusy('share');
    try {
      const uri = await render();
      await Share.share({ url: uri, message: caption() });
    } catch (e: any) {
      if (e?.message) Alert.alert("Couldn't share the flyer", e.message);
    } finally { setBusy(null); }
  };

  const save = async () => {
    if (!still) return;
    setBusy('save');
    try {
      const uri = await render();
      const { data: s } = await supabase.auth.getSession();
      const uid = s?.session?.user.id;
      if (!uid) throw new Error('Sign in again.');
      const path = await uploadLocalFile('flyers', `${uid}/${info.show_id}_${Date.now()}.png`, uri, 'image/png');
      const url = supabase.storage.from('flyers').getPublicUrl(path).data.publicUrl;
      const { error } = await supabase.rpc('set_show_flyer', { p_show_id: info.show_id, p_still_id: still.still_id, p_flyer_url: url });
      if (error) throw error;
      onSaved?.(url, still);
      Alert.alert('Flyer saved', 'It\'s now on the show bill and the ticket page.');
    } catch (e: any) {
      Alert.alert("Couldn't save the flyer", e?.message ?? 'Try again.');
    } finally { setBusy(null); }
  };

  const dark = layout.theme === 'dark';
  const ink = dark ? '#fff' : '#14122e';
  const scrim = dark ? ['rgba(0,0,0,0)', 'rgba(0,0,0,0.78)'] : ['rgba(255,255,255,0)', 'rgba(255,255,255,0.85)'];
  const scrimColors = (layout.text_position === 'top' ? [...scrim].reverse() : scrim) as [string, string];
  const justify = layout.text_position === 'top' ? 'flex-start' : layout.text_position === 'center' ? 'center' : 'flex-end';
  const big = style === 'bold' ? W * 0.13 : style === 'classic' ? W * 0.1 : W * 0.085;

  const Text_ = (
    <View style={[styles.textBlock, { alignItems: style === 'classic' ? 'center' : 'flex-start' }]}>
      {style === 'classic' && <Text style={[styles.kicker, { color: ink }]}>LIVE AT {info.venue.toUpperCase()}</Text>}
      <Text style={{ color: style === 'minimal' ? ink : layout.accent, fontSize: big, fontWeight: '900', letterSpacing: style === 'bold' ? -1 : 0, textAlign: style === 'classic' ? 'center' : 'left', textTransform: style === 'bold' ? 'uppercase' : 'none' }} numberOfLines={2} adjustsFontSizeToFit>
        {info.headliner}
      </Text>
      {info.support.length > 0 && (
        <Text style={{ color: ink, fontSize: W * 0.045, fontWeight: '600', marginTop: 4, textAlign: style === 'classic' ? 'center' : 'left' }} numberOfLines={2}>
          with {info.support.join(' · ')}
        </Text>
      )}
      <View style={[styles.metaRow, style === 'classic' && { justifyContent: 'center' }]}>
        <Text style={{ color: ink, fontSize: W * 0.042, fontWeight: '700' }}>{info.when}</Text>
        {style !== 'classic' && <Text style={{ color: ink, fontSize: W * 0.042 }}> · {info.venue}</Text>}
        {info.price ? <Text style={{ color: ink, fontSize: W * 0.042 }}> · {info.price}</Text> : null}
      </View>
      <Text style={{ color: ink, opacity: 0.75, fontSize: W * 0.028, marginTop: 6, textAlign: style === 'classic' ? 'center' : 'left' }}>
        Art: {still?.credit ?? 'ShowSpot artist'} · showspot
      </Text>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={10}><Ionicons name="close" size={24} color="#2a2882" /></TouchableOpacity>
          <Text style={styles.headerTitle}>Make a flyer</Text>
          <TouchableOpacity onPress={() => setPicking(true)} hitSlop={10}><Text style={styles.link}>{still ? 'Change art' : 'Pick art'}</Text></TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={{ alignItems: 'center', paddingBottom: 40 }}>
          {still ? (
            <>
              <View ref={ref} collapsable={false} style={{ width: W, height: H, borderRadius: 4, overflow: 'hidden', backgroundColor: '#000' }}>
                <Image source={{ uri: stillUrl(still.image_path)! }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                {qrOn && (
                  <View style={[styles.qrTile, layout.text_position === 'bottom' ? { top: W * 0.04 } : { bottom: W * 0.04 }, { right: W * 0.04, padding: W * 0.018 }]}>
                    <QRCode value={info.ticketUrl!} size={W * 0.17} color="#000" backgroundColor="#fff" ecl="M" />
                    <Text style={[styles.qrLabel, { fontSize: W * 0.024 }]}>Scan for tickets</Text>
                  </View>
                )}
                <View style={[StyleSheet.absoluteFill, { justifyContent: justify }]} pointerEvents="none">
                  {style === 'minimal' ? (
                    <View style={[styles.minimalBox, { backgroundColor: dark ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.8)' }]}>{Text_}</View>
                  ) : layout.text_position === 'center' ? (
                    <View style={{ backgroundColor: dark ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.7)' }}>{Text_}</View>
                  ) : (
                    <LinearGradient colors={scrimColors} style={{ paddingTop: layout.text_position === 'bottom' ? H * 0.18 : 0, paddingBottom: layout.text_position === 'top' ? H * 0.18 : 0 }}>{Text_}</LinearGradient>
                  )}
                </View>
              </View>
              {thinking && <Text style={styles.small}>Finding the best spot for the text…</Text>}

              <Text style={styles.label}>Style</Text>
              <View style={styles.chips}>
                {(['bold', 'classic', 'minimal'] as Style[]).map((s) => (
                  <TouchableOpacity key={s} onPress={() => setStyle(s)} style={[styles.chip, style === s && styles.chipOn]}>
                    <Text style={[styles.chipText, style === s && styles.chipTextOn]}>{s[0].toUpperCase() + s.slice(1)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.label}>Text position</Text>
              <View style={styles.chips}>
                {(['top', 'center', 'bottom'] as const).map((p) => (
                  <TouchableOpacity key={p} onPress={() => setLayout({ ...layout, text_position: p })} style={[styles.chip, layout.text_position === p && styles.chipOn]}>
                    <Text style={[styles.chipText, layout.text_position === p && styles.chipTextOn]}>{p[0].toUpperCase() + p.slice(1)}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity onPress={() => setLayout({ ...layout, theme: dark ? 'light' : 'dark' })} style={styles.chip}>
                  <Text style={styles.chipText}>{dark ? 'Light text box' : 'Dark text box'}</Text>
                </TouchableOpacity>
              </View>
              {info.ticketUrl ? (
                <>
                  <Text style={styles.label}>Ticket QR code</Text>
                  <View style={styles.chips}>
                    <TouchableOpacity onPress={() => setShowQr(true)} style={[styles.chip, showQr && styles.chipOn]}>
                      <Text style={[styles.chipText, showQr && styles.chipTextOn]}>On</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setShowQr(false)} style={[styles.chip, !showQr && styles.chipOn]}>
                      <Text style={[styles.chipText, !showQr && styles.chipTextOn]}>Off</Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <Text style={styles.small}>A "Scan for tickets" QR code appears here once the show has a ticket page (when it goes active).</Text>
              )}

              {canSave && (
                <TouchableOpacity activeOpacity={0.85} onPress={save} disabled={!!busy} style={{ width: W }}>
                  <LinearGradient colors={['#ff00ff', '#8b00ff', '#2a2882']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.primary}>
                    {busy === 'save' ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Save as the show's flyer</Text>}
                  </LinearGradient>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={[styles.secondary, { width: W }]} onPress={share} disabled={!!busy}>
                {busy === 'share' ? <ActivityIndicator color="#2a2882" /> : (
                  <><Ionicons name="share-outline" size={18} color="#2a2882" /><Text style={styles.secondaryText}>Share (Instagram, Messages…)</Text></>
                )}
              </TouchableOpacity>
              <Text style={styles.small}>The art is {still.credit ?? 'the artist'}'s and stays credited on the flyer.</Text>
            </>
          ) : (
            <TouchableOpacity style={styles.empty} onPress={() => setPicking(true)}>
              <Ionicons name="images-outline" size={40} color="#2a2882" />
              <Text style={styles.link}>Pick art from Stills</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
        <StillPicker visible={picking} title="Pick art for the flyer" onClose={() => setPicking(false)} onPick={choose} />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#2a2882' },
  link: { color: '#ff00ff', fontWeight: '700' },
  textBlock: { padding: 18 },
  kicker: { fontSize: 12, letterSpacing: 3, fontWeight: '700', marginBottom: 6 },
  qrTile: { position: 'absolute', backgroundColor: '#fff', borderRadius: 6, alignItems: 'center', zIndex: 2 },
  qrLabel: { color: '#000', fontWeight: '800', marginTop: 3 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  minimalBox: { margin: 16, borderRadius: 10 },
  label: { alignSelf: 'stretch', marginHorizontal: 16, marginTop: 16, marginBottom: 8, fontWeight: '700', color: '#2a2882' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignSelf: 'stretch', marginHorizontal: 16 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: '#f1f1f1' },
  chipOn: { backgroundColor: '#ff00ff' },
  chipText: { color: '#333', fontWeight: '600' },
  chipTextOn: { color: '#fff' },
  primary: { borderRadius: 999, paddingVertical: 14, alignItems: 'center', marginTop: 20 },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondary: { flexDirection: 'row', gap: 8, justifyContent: 'center', borderRadius: 999, paddingVertical: 13, alignItems: 'center', marginTop: 10, borderWidth: 1.5, borderColor: '#2a2882' },
  secondaryText: { color: '#2a2882', fontWeight: '700' },
  small: { color: '#666', fontSize: 12, textAlign: 'center', marginTop: 10, paddingHorizontal: 24 },
  empty: { alignItems: 'center', gap: 10, marginTop: 80 },
});
