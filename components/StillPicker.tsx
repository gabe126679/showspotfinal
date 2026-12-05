// Pick a Still you're allowed to use (free-with-credit ones, or your own). Searchable by title or artist.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { type Still, searchStills, stillUrl } from '../utils/stills';

type Props = { visible: boolean; title?: string; onClose: () => void; onPick: (s: Still) => void };

export default function StillPicker({ visible, title = 'Choose from Stills', onClose, onPick }: Props) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Still[]>([]);
  const [loading, setLoading] = useState(false);
  const [myId, setMyId] = useState<string | null>(null);

  useEffect(() => { supabase.auth.getSession().then(({ data }) => setMyId(data.session?.user.id ?? null)); }, []);
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setLoading(true);
    const t = setTimeout(() => {
      searchStills(q, { usableOnly: true, myId })
        .then((r) => { if (alive) setRows(r); })
        .catch(() => { if (alive) setRows([]); })
        .finally(() => { if (alive) setLoading(false); });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [visible, q, myId]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={10}><Ionicons name="close" size={24} color="#2a2882" /></TouchableOpacity>
          <Text style={styles.headerTitle}>{title}</Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={styles.searchRow}>
          <Ionicons name="search" size={18} color="#888" />
          <TextInput style={styles.search} value={q} onChangeText={setQ} placeholder="Search by title or artist" placeholderTextColor="#999" autoCorrect={false} />
        </View>
        <Text style={styles.note}>Showing Stills shared free with credit, plus your own. The artist is credited wherever you use one.</Text>
        {loading ? <ActivityIndicator style={{ marginTop: 30 }} color="#ff00ff" /> : (
          <FlatList
            data={rows}
            keyExtractor={(s) => s.still_id}
            numColumns={3}
            contentContainerStyle={{ padding: 6 }}
            ListEmptyComponent={<Text style={styles.empty}>No Stills yet. Artists can add them from the Create tab.</Text>}
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.cell} onPress={() => onPick(item)} activeOpacity={0.8}>
                <Image source={{ uri: stillUrl(item.image_path)! }} style={styles.img} />
                <Text style={styles.credit} numberOfLines={1}>{item.credit ?? ''}</Text>
              </TouchableOpacity>
            )}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#2a2882' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#f2f2f6' },
  search: { flex: 1, paddingVertical: 10, fontSize: 16, color: '#222' },
  note: { color: '#777', fontSize: 12, marginHorizontal: 16, marginTop: 8 },
  cell: { flex: 1 / 3, padding: 4 },
  img: { width: '100%', aspectRatio: 1, borderRadius: 8, backgroundColor: '#eee' },
  credit: { fontSize: 11, color: '#666', marginTop: 2 },
  empty: { textAlign: 'center', color: '#777', marginTop: 30, paddingHorizontal: 24 },
});
