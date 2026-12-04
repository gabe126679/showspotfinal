// Tap a Script or Score: see it, open the PDF / Guitar Pro file, or buy it (paid scores).
// Owners can edit or delete; everyone else can report or block.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import EditMediaModal, { type EditTarget } from './EditMediaModal';
import { openSafetyMenu } from '../utils/safety';
import { buyerTotalCents, fmtCents } from '../utils/webCheckout';
import {
  type Doc, canOpenDoc, confirmDeleteDoc, docImageUrl, docPrice, openDocCheckout, openDocFile, refreshOwnedDocs,
} from '../utils/docs';

type Props = {
  doc: Doc | null;
  isMine: boolean;
  onClose: () => void;
  onChanged: (d: Doc | null) => void; // null = deleted
};

export default function DocSheet({ doc, isMine, onClose, onChanged }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [, force] = useState(0);
  const [edit, setEdit] = useState<EditTarget | null>(null);

  useEffect(() => { if (doc) refreshOwnedDocs().then(() => force((n) => n + 1)); }, [doc?.doc_id]);
  if (!doc) return null;

  const price = docPrice(doc);
  const open = canOpenDoc(doc) || isMine;
  const by = doc.band_name || doc.artist_name;
  const noun = doc.doc_kind === 'script' ? 'Script' : 'Score';
  const cover = docImageUrl(doc.image);
  const preview = docImageUrl(doc.preview_image);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } finally { setBusy(null); force((n) => n + 1); }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.topRow}>
            <TouchableOpacity onPress={onClose} hitSlop={10}><Ionicons name="close" size={24} color="#2a2882" /></TouchableOpacity>
            {!isMine && (
              <TouchableOpacity hitSlop={10} onPress={() => openSafetyMenu({ type: 'doc', id: doc.doc_id, name: doc.title }, onClose)}>
                <Ionicons name="ellipsis-horizontal" size={22} color="#2a2882" />
              </TouchableOpacity>
            )}
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
            {cover ? <Image source={{ uri: cover }} style={styles.cover} /> : (
              <View style={[styles.cover, styles.coverEmpty]}>
                <Ionicons name={doc.doc_kind === 'script' ? 'document-text-outline' : 'musical-notes-outline'} size={48} color="#fff" />
              </View>
            )}
            <Text style={styles.eyebrow}>{noun}{doc.extra_path ? ' · includes Guitar Pro file' : ''}</Text>
            <Text style={styles.title}>{doc.title}</Text>
            {by ? <Text style={styles.by}>by {by}</Text> : null}
            {doc.description ? <Text style={styles.desc}>{doc.description}</Text> : null}

            {!open && preview && (
              <>
                <Image source={{ uri: preview }} style={styles.preview} resizeMode="contain" />
                <Text style={styles.small}>Preview</Text>
              </>
            )}

            {open ? (
              <>
                <TouchableOpacity activeOpacity={0.85} onPress={() => run('pdf', () => openDocFile(doc, 'pdf'))} disabled={!!busy}>
                  <LinearGradient colors={['#ff00ff', '#8b00ff', '#2a2882']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.primary}>
                    {busy === 'pdf' ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Open PDF</Text>}
                  </LinearGradient>
                </TouchableOpacity>
                {doc.extra_path && (
                  <TouchableOpacity style={styles.secondary} onPress={() => run('gp', () => openDocFile(doc, 'guitarpro'))} disabled={!!busy}>
                    {busy === 'gp' ? <ActivityIndicator color="#2a2882" /> : <Text style={styles.secondaryText}>Download Guitar Pro file</Text>}
                  </TouchableOpacity>
                )}
                {price > 0 && !isMine && <Text style={styles.small}>You own this score.</Text>}
              </>
            ) : (
              <>
                <TouchableOpacity activeOpacity={0.85} onPress={() => run('buy', () => openDocCheckout(doc))} disabled={!!busy}>
                  <LinearGradient colors={['#ff00ff', '#8b00ff', '#2a2882']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.primary}>
                    {busy === 'buy' ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Buy · {fmtCents(buyerTotalCents(price))}</Text>}
                  </LinearGradient>
                </TouchableOpacity>
                <Text style={styles.small}>
                  {by ?? 'The artist'} gets the full ${price.toFixed(2)}. A small service fee is added at checkout, which opens securely on the ShowSpot website.
                </Text>
              </>
            )}

            {isMine && (
              <View style={styles.ownerRow}>
                <TouchableOpacity style={styles.ownerBtn} onPress={() => setEdit({ kind: 'doc', id: doc.doc_id, title: doc.title, image: doc.image, price: doc.price, docKind: doc.doc_kind })}>
                  <Ionicons name="create-outline" size={18} color="#2a2882" /><Text style={styles.ownerText}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.ownerBtn} onPress={() => confirmDeleteDoc(doc, () => { onChanged(null); onClose(); })}>
                  <Ionicons name="trash-outline" size={18} color="#c0392b" /><Text style={[styles.ownerText, { color: '#c0392b' }]}>Delete</Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
      <EditMediaModal
        target={edit}
        onClose={() => setEdit(null)}
        onSaved={(c) => onChanged({ ...doc, title: c.title, image: c.image ?? doc.image, price: c.price ?? doc.price })}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '90%' },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  cover: { width: 160, height: 160, borderRadius: 14, alignSelf: 'center', marginBottom: 14 },
  coverEmpty: { backgroundColor: '#2a2882', alignItems: 'center', justifyContent: 'center' },
  eyebrow: { textAlign: 'center', color: '#6b6894', fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  title: { textAlign: 'center', fontSize: 22, fontWeight: '800', color: '#14122e', marginTop: 4 },
  by: { textAlign: 'center', color: '#555', marginTop: 2 },
  desc: { color: '#333', marginTop: 12, lineHeight: 20 },
  preview: { width: '100%', height: 320, marginTop: 14, borderRadius: 10, backgroundColor: '#f4f4f8' },
  primary: { borderRadius: 999, paddingVertical: 14, alignItems: 'center', marginTop: 18 },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondary: { borderRadius: 999, paddingVertical: 13, alignItems: 'center', marginTop: 10, borderWidth: 1.5, borderColor: '#2a2882' },
  secondaryText: { color: '#2a2882', fontWeight: '700' },
  small: { color: '#666', fontSize: 12, textAlign: 'center', marginTop: 8, lineHeight: 17 },
  ownerRow: { flexDirection: 'row', justifyContent: 'center', gap: 28, marginTop: 20 },
  ownerBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ownerText: { color: '#2a2882', fontWeight: '600' },
});
