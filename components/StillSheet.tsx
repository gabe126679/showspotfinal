// View one Still: full image, credit, who can use it. Owner can change the title/sharing or delete; others can report/block.
import React, { useState } from 'react';
import { Alert, Image, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import FullImageViewer from './FullImageViewer';
import { supabase } from '../lib/supabase';
import { openSafetyMenu } from '../utils/safety';
import { SHARE_HELP, SHARE_LABEL, type ShareMode, type Still, confirmDeleteStill, stillUrl } from '../utils/stills';

type Props = { still: Still | null; isMine: boolean; onClose: () => void; onChanged: (s: Still | null) => void };

export default function StillSheet({ still, isMine, onClose, onChanged }: Props) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<ShareMode>('free');
  const [full, setFull] = useState(false);
  if (!still) return null;
  const url = stillUrl(still.image_path);

  const startEdit = () => { setTitle(still.title ?? ''); setMode(still.share_mode); setEditing(true); };
  const save = async () => {
    const { error } = await supabase.rpc('update_my_still', { p_still_id: still.still_id, p_title: title, p_share_mode: mode });
    if (error) { Alert.alert("Couldn't save", error.message); return; }
    onChanged({ ...still, title: title.trim() || null, share_mode: mode });
    setEditing(false);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.topRow}>
            <TouchableOpacity onPress={onClose} hitSlop={10}><Ionicons name="close" size={24} color="#2a2882" /></TouchableOpacity>
            {!isMine && (
              <TouchableOpacity hitSlop={10} onPress={() => openSafetyMenu({ type: 'still', id: still.still_id, name: still.title ?? 'this still' }, onClose)}>
                <Ionicons name="ellipsis-horizontal" size={22} color="#2a2882" />
              </TouchableOpacity>
            )}
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
            {url && (
              <TouchableOpacity activeOpacity={0.9} onPress={() => setFull(true)}>
                <Image source={{ uri: url }} style={styles.image} resizeMode="contain" />
                <View style={styles.expandHint}><Ionicons name="expand-outline" size={16} color="#fff" /></View>
              </TouchableOpacity>
            )}
            {still.title ? <Text style={styles.title}>{still.title}</Text> : null}
            <Text style={styles.credit}>Art: {still.credit ?? 'ShowSpot artist'}</Text>

            {editing ? (
              <View style={{ marginTop: 16 }}>
                <Text style={styles.label}>Title</Text>
                <TextInput style={styles.input} value={title} onChangeText={setTitle} maxLength={120} placeholder="Title" placeholderTextColor="#999" />
                <Text style={[styles.label, { marginTop: 12 }]}>Who can use it</Text>
                {(['free', 'ask', 'mine'] as ShareMode[]).map((m) => (
                  <TouchableOpacity key={m} style={[styles.option, mode === m && styles.optionOn]} onPress={() => setMode(m)}>
                    <Ionicons name={mode === m ? 'radio-button-on' : 'radio-button-off'} size={20} color="#ff00ff" />
                    <Text style={styles.optionTitle}>{SHARE_LABEL[m]}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity style={styles.primary} onPress={save}><Text style={styles.primaryText}>Save</Text></TouchableOpacity>
                <TouchableOpacity style={styles.cancel} onPress={() => setEditing(false)}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
              </View>
            ) : (
              <>
                <View style={styles.modeBox}>
                  <Text style={styles.modeTitle}>{SHARE_LABEL[still.share_mode]}</Text>
                  <Text style={styles.modeHelp}>
                    {still.share_mode === 'free'
                      ? 'Use it for flyers, album covers and song art from those screens ("Choose from Stills"). The artist is credited automatically.'
                      : still.share_mode === 'ask'
                        ? `${still.credit ?? 'The artist'} wants to be asked before it's used. For now only they can use it.`
                        : SHARE_HELP.mine}
                  </Text>
                </View>
                {isMine && (
                  <View style={styles.ownerRow}>
                    <TouchableOpacity style={styles.ownerBtn} onPress={startEdit}>
                      <Ionicons name="create-outline" size={18} color="#2a2882" /><Text style={styles.ownerText}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.ownerBtn} onPress={() => confirmDeleteStill(still, () => { onChanged(null); onClose(); })}>
                      <Ionicons name="trash-outline" size={18} color="#c0392b" /><Text style={[styles.ownerText, { color: '#c0392b' }]}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </>
            )}
          </ScrollView>
        </View>
      </View>
      <FullImageViewer uri={full ? url : null} caption={still.title} onClose={() => setFull(false)} />
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '92%' },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  image: { width: '100%', height: 360, borderRadius: 12, backgroundColor: '#111' },
  expandHint: { position: 'absolute', right: 10, bottom: 10, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 14, padding: 6 },
  title: { fontSize: 20, fontWeight: '800', color: '#14122e', marginTop: 12, textAlign: 'center' },
  credit: { color: '#6b6894', textAlign: 'center', marginTop: 4 },
  modeBox: { backgroundColor: '#f6f4ff', borderRadius: 12, padding: 12, marginTop: 14 },
  modeTitle: { fontWeight: '700', color: '#2a2882' },
  modeHelp: { color: '#555', marginTop: 4, fontSize: 13, lineHeight: 18 },
  label: { fontSize: 13, color: '#555', fontWeight: '600', marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: '#222' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#eee', marginBottom: 6 },
  optionOn: { borderColor: '#ff00ff', backgroundColor: '#fff5ff' },
  optionTitle: { fontWeight: '600', color: '#14122e' },
  primary: { backgroundColor: '#ff00ff', borderRadius: 999, paddingVertical: 13, alignItems: 'center', marginTop: 12 },
  primaryText: { color: '#fff', fontWeight: '700' },
  cancel: { alignItems: 'center', paddingVertical: 10 },
  cancelText: { color: '#2a2882', fontWeight: '600' },
  ownerRow: { flexDirection: 'row', justifyContent: 'center', gap: 28, marginTop: 18 },
  ownerBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ownerText: { color: '#2a2882', fontWeight: '600' },
});
