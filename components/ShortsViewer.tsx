// Full-screen Shorts: swipe up for the next one. One plays at a time.
// Tap to pause/play, press and hold for a clean view, ⋯ for delete (yours) or report/block (others).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActionSheetIOS, Alert, AppState, FlatList, Image, Modal, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { supabase } from '../lib/supabase';
import { openSafetyMenu } from '../utils/safety';
import { confirmDeleteShort, postShortToFeed, shortUrl, type Short } from '../utils/shorts';
import { ShortCoverModal } from './ShortCoverChooser';
import { stopFeedAudio } from './Feed';
import { useMusicPlayer } from './player';

type Props = {
  shorts: Short[];
  startIndex: number | null;          // null = closed
  myId: string | null;
  onClose: () => void;
  onRemoved: (id: string) => void;    // deleted or blocked
  onUpdated: (id: string, patch: Partial<Short>) => void;
};

function ShortItem({ s, height, active, onMenu, clean, setClean }: {
  s: Short; height: number; active: boolean; onMenu: () => void; clean: boolean; setClean: (v: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  const player = useVideoPlayer(shortUrl(s.video_path), p => { p.loop = true; p.muted = s.has_audio === false; });
  const [paused, setPaused] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => setLoading(status === 'loading'));
    return () => sub.remove();
  }, [player]);

  // Only the Short on screen plays; leaving it rewinds it
  useEffect(() => {
    try {
      if (active && !paused) player.play();
      else player.pause();
      if (!active) { player.currentTime = 0; setPaused(false); setExpanded(false); }
    } catch { /* player released */ }
  }, [active, paused, player]);

  const caption = s.caption ?? '';
  const long = caption.length > 90;

  return (
    <View style={{ height, backgroundColor: '#000' }}>
      {s.cover && (loading || !active) ? <Image source={{ uri: s.cover }} style={StyleSheet.absoluteFill} resizeMode="contain" /> : null}
      <VideoView player={player} style={[StyleSheet.absoluteFill, (loading || !active) && s.cover ? { opacity: 0 } : null]} contentFit="contain" nativeControls={false} />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => setPaused(p => !p)}
        onLongPress={() => setClean(true)}
        onPressOut={() => setClean(false)}
        delayLongPress={350}
      >
        {active && paused && (
          <View style={styles.pauseBadge} pointerEvents="none"><Ionicons name="play" size={40} color="#fff" /></View>
        )}
        {active && loading && !paused && (
          <View style={styles.pauseBadge} pointerEvents="none"><Ionicons name="hourglass-outline" size={30} color="#fff" /></View>
        )}
      </Pressable>

      {!clean && (
        <>
          <TouchableOpacity style={[styles.menuBtn, { top: insets.top + 8 }]} onPress={onMenu} hitSlop={10}>
            <Ionicons name="ellipsis-horizontal" size={22} color="#fff" />
          </TouchableOpacity>
          <View style={[styles.bottom, { paddingBottom: insets.bottom + 24 }]} pointerEvents="box-none">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={styles.credit}>{s.credit}</Text>
              {s.has_audio === false && <Ionicons name="volume-mute" size={14} color="rgba(255,255,255,0.7)" />}
            </View>
            {caption ? (
              <Text style={styles.caption} numberOfLines={expanded ? undefined : 2}>{caption}</Text>
            ) : null}
            {long && (
              <TouchableOpacity onPress={() => setExpanded(e => !e)} hitSlop={8}>
                <Text style={styles.more}>{expanded ? 'less' : 'more'}</Text>
              </TouchableOpacity>
            )}
          </View>
        </>
      )}
    </View>
  );
}

export default function ShortsViewer({ shorts, startIndex, myId, onClose, onRemoved, onUpdated }: Props) {
  const { height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { pauseSong, isPlaying } = useMusicPlayer();
  const [index, setIndex] = useState(0);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [clean, setClean] = useState(false);
  const [coverFor, setCoverFor] = useState<Short | null>(null);
  const listRef = useRef<FlatList<Short>>(null);
  const open = startIndex !== null;

  // Opening Shorts quiets the Player and the feed
  useEffect(() => {
    if (!open) return;
    setIndex(startIndex ?? 0);
    stopFeedAudio();
    if (isPlaying) pauseSong(); // pauseSong toggles, so only when something is playing
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const sub = AppState.addEventListener('change', st => setAppActive(st === 'active'));
    return () => sub.remove();
  }, []);

  const onViewable = useRef(({ viewableItems }: any) => {
    const v = viewableItems?.[0];
    if (v?.index != null) setIndex(v.index);
  }).current;

  const isMine = (s: Short) => !!myId && s.uploader_id === myId;

  const editCaption = (s: Short) => {
    if (Platform.OS !== 'ios') return;
    Alert.prompt('Edit caption', undefined, async (text) => {
      const { error } = await supabase.rpc('update_my_short', { p_short_id: s.short_id, p_caption: text ?? '' });
      if (error) { Alert.alert("Couldn't save", error.message); return; }
      onUpdated(s.short_id, { caption: (text ?? '').trim() || null });
    }, 'plain-text', s.caption ?? '');
  };

  const menu = useCallback((s: Short) => {
    if (isMine(s)) {
      const opts = ['Post to the Home feed', 'Change cover', 'Edit caption', 'Delete Short', 'Cancel'];
      const run = (i: number) => {
        if (i === 0) {
          postShortToFeed(s)
            .then(() => Alert.alert('Posted', 'Your Short is on the Home feed.'))
            .catch((e: any) => Alert.alert("Couldn't post", e?.message ?? 'Try again.'));
        }
        if (i === 1) setCoverFor(s);
        if (i === 2) editCaption(s);
        if (i === 3) confirmDeleteShort(s, () => onRemoved(s.short_id));
      };
      if (Platform.OS === 'ios') {
        ActionSheetIOS.showActionSheetWithOptions({ options: opts, cancelButtonIndex: 4, destructiveButtonIndex: 3 }, run);
      } else {
        Alert.alert('Your Short', undefined, [
          { text: 'Delete Short', style: 'destructive', onPress: () => run(3) },
          { text: 'Cancel', style: 'cancel' },
        ]);
      }
    } else {
      openSafetyMenu({ type: 'short', id: s.short_id, name: s.credit ? `${s.credit}'s Short` : 'this Short' }, () => onRemoved(s.short_id));
    }
  }, [myId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} supportedOrientations={['portrait']}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        {open && (
          <FlatList
            ref={listRef}
            data={shorts}
            keyExtractor={s => s.short_id}
            renderItem={({ item, index: i }) => (
              <ShortItem
                s={item}
                height={winH}
                active={appActive && i === index}
                onMenu={() => menu(item)}
                clean={clean}
                setClean={setClean}
              />
            )}
            pagingEnabled
            showsVerticalScrollIndicator={false}
            initialScrollIndex={Math.min(startIndex ?? 0, Math.max(shorts.length - 1, 0))}
            getItemLayout={(_, i) => ({ length: winH, offset: winH * i, index: i })}
            onViewableItemsChanged={onViewable}
            viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
            windowSize={3}
            initialNumToRender={1}
            maxToRenderPerBatch={2}
            removeClippedSubviews
            ListEmptyComponent={<View style={{ height: winH, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff' }}>No Shorts yet.</Text></View>}
          />
        )}
        {!clean && (
          <TouchableOpacity style={[styles.closeBtn, { top: insets.top + 8 }]} onPress={onClose} hitSlop={10}>
            <Ionicons name="chevron-down" size={28} color="#fff" />
          </TouchableOpacity>
        )}
      </View>
      <ShortCoverModal
        visible={!!coverFor}
        videoUri={coverFor ? shortUrl(coverFor.video_path) : null}
        seconds={coverFor?.duration_s ?? null}
        shortId={coverFor?.short_id ?? null}
        onClose={() => setCoverFor(null)}
        onSaved={(url) => { if (coverFor) onUpdated(coverFor.short_id, { cover: url }); }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  closeBtn: { position: 'absolute', left: 14, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  menuBtn: { position: 'absolute', right: 14, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 18, paddingTop: 40, backgroundColor: 'rgba(0,0,0,0.25)' },
  credit: { color: '#fff', fontWeight: '800', fontSize: 16, marginBottom: 4 },
  caption: { color: '#fff', fontSize: 15, lineHeight: 21 },
  more: { color: 'rgba(255,255,255,0.75)', fontWeight: '700', marginTop: 4 },
  pauseBadge: { position: 'absolute', top: '44%', alignSelf: 'center', width: 84, height: 84, borderRadius: 42, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
});
