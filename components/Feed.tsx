// Home feed: full-screen posts you scroll like Reels. Each post is a Still with its Sample playing while it's on screen,
// plus a caption. Every 4th slot is an upcoming show with its flyer and a Get tickets button.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActionSheetIOS, ActivityIndicator, Alert, AppState, Platform, FlatList, Image, Share, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { useVideoPlayer, VideoView } from 'expo-video';
import FullImageViewer from './FullImageViewer';
import { supabase } from '../lib/supabase';
import { useMusicPlayer } from './player';
import { openSafetyMenu } from '../utils/safety';
import { openWebPage, WEB_SITE } from '../utils/webCheckout';
import { type FeedItem, type FeedPost, type FeedShow, interleave, loadPosts, loadUpcomingShows, toggleLike } from '../utils/feed';

const APP_LINK = 'https://apps.apple.com/app/id6749833970';

// ONE feed sound player for the whole app, reused and paused explicitly, so samples can never double up.
let feedPlayer: AudioPlayer | null = null;
let feedSrc: string | null = null;
function feedAudio() {
  if (!feedPlayer) feedPlayer = createAudioPlayer(null);
  return feedPlayer;
}
export function stopFeedAudio() {
  try { feedPlayer?.pause(); } catch { /* not loaded yet */ }
}

type Props = { active: boolean; topInset?: number };

// A post made from a Short: only the post on screen gets a video player (saves data); the cover shows until it's ready.
function FeedVideo({ url, playing, muted, cover }: { url: string; playing: boolean; muted: boolean; cover: string }) {
  const player = useVideoPlayer(url, p => { p.loop = true; });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => { if (status === 'readyToPlay') setReady(true); });
    return () => sub.remove();
  }, [player]);
  useEffect(() => {
    try {
      player.muted = muted;
      if (playing) player.play(); else player.pause();
    } catch { /* released */ }
  }, [playing, muted, player]);
  return (
    <>
      {cover && !ready ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} resizeMode="contain" /> : null}
      <VideoView player={player} style={[StyleSheet.absoluteFill, !ready && { opacity: 0 }]} contentFit="contain" nativeControls={false} />
    </>
  );
}

export default function Feed({ active, topInset = 0 }: Props) {
  const navigation = useNavigation<any>();
  const { isPlaying, pauseSong } = useMusicPlayer();
  const [height, setHeight] = useState(0);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(true);
  const [current, setCurrent] = useState(0);
  const [muted, setMuted] = useState(false);
  const [myId, setMyId] = useState<string | null>(null);
  const [openCaptions, setOpenCaptions] = useState<Set<string>>(new Set());
  const toggleCaption = (id: string) => setOpenCaptions(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const postsRef = useRef<FeedPost[]>([]);
  const showsRef = useRef<FeedShow[]>([]);
  const [clean, setClean] = useState(false);      // press and hold the picture to hide the text and buttons
  const [paused, setPaused] = useState(false);    // tap the picture to pause / play, like Instagram
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [fullImage, setFullImage] = useState<string | null>(null);
  const listRef = useRef<FlatList<FeedItem>>(null);
  // The now-playing bar above the footer changes the feed's height: keep the same post lined up
  useEffect(() => {
    if (!height || !items.length) return;
    const i = Math.min(current, items.length - 1);
    requestAnimationFrame(() => { try { listRef.current?.scrollToOffset({ offset: i * height, animated: false }); } catch { /* not mounted */ } });
  }, [height]); // eslint-disable-line react-hooks/exhaustive-deps
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  useEffect(() => { supabase.auth.getSession().then(({ data }) => setMyId(data.session?.user.id ?? null)); }, []);

  const load = useCallback(async (refresh = false) => {
    try {
      const [posts, shows] = await Promise.all([loadPosts(), refresh || !showsRef.current.length ? loadUpcomingShows() : Promise.resolve(showsRef.current)]);
      postsRef.current = posts;
      showsRef.current = shows;
      setItems(interleave(posts, shows));
      setMore(posts.length >= 12);
    } catch (e) {
      console.error('feed load', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const loadMore = async () => {
    if (!more || loading) return;
    const last = postsRef.current[postsRef.current.length - 1];
    if (!last) return;
    try {
      const next = await loadPosts(last.created_at);
      if (!next.length) { setMore(false); return; }
      postsRef.current = [...postsRef.current, ...next];
      setItems(interleave(postsRef.current, showsRef.current));
      setMore(next.length >= 12);
    } catch { /* try again on next scroll */ }
  };

  // One sound at a time: the post on screen plays its sample on a loop.
  // While the Player is playing, the feed stays quiet so you can browse while you listen.
  // Tapping a post's sound button hands the sound back to the feed (pauses the Player).
  useEffect(() => {
    const item = items[current];
    if (isPlaying) { stopFeedAudio(); return; }
    const sample = active && appActive && !paused && item?.kind === 'post' ? item.sample : null;
    if (!sample?.url) { stopFeedAudio(); return; }
    try {
      const p = feedAudio();
      if (feedSrc !== sample.url) {
        p.replace({ uri: sample.url });
        feedSrc = sample.url;
      }
      p.loop = true;
      p.muted = muted;
      p.play();
    } catch (e) {
      console.warn('feed audio', e);
    }
  }, [current, items, active, muted, paused, appActive, isPlaying]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sound button: while the Player is playing it means "let me hear this post" (pause the Player)
  const toggleSound = () => {
    if (isPlaying) { pauseSong(); setMuted(false); return; }
    setMuted(m => !m);
  };

  // Leaving the feed (or the app's Home screen) stops its sound
  useEffect(() => () => stopFeedAudio(), []);

  // Swiping out of the app stops the feed (the Player can keep playing in the background); coming back resumes it
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      const on = st === 'active';
      if (!on) stopFeedAudio();
      setAppActive(on);
    });
    return () => sub.remove();
  }, []);

  const onViewable = useRef(({ viewableItems }: { viewableItems: any[] }) => {
    const v = viewableItems.find(x => x.isViewable);
    if (v?.index != null) { setCurrent(v.index); setClean(false); setPaused(false); }
  }).current;

  const like = async (p: FeedPost) => {
    if (!myId) return;
    setItems(prev => prev.map(x => x.kind === 'post' && x.post_id === p.post_id ? { ...x, liked: !x.liked, like_count: x.like_count + (x.liked ? -1 : 1) } : x));
    try {
      const r = await toggleLike(p.post_id);
      setItems(prev => prev.map(x => x.kind === 'post' && x.post_id === p.post_id ? { ...x, liked: r.liked, like_count: r.like_count } : x));
      postsRef.current = postsRef.current.map(x => x.post_id === p.post_id ? { ...x, liked: r.liked, like_count: r.like_count } : x);
    } catch { /* keep the optimistic state */ }
  };

  const goTo = (pp: { artist_id?: string | null; band_id?: string | null }) => {
    if (pp.band_id) navigation.navigate('BandPublicProfile', { band_id: pp.band_id });
    else if (pp.artist_id) navigation.navigate('ArtistPublicProfile', { artist_id: pp.artist_id });
  };

  // One artist behind the post: go straight there. Several (someone else's Still, Sample or Short): ask which.
  const seeArtists = (p: FeedPost) => {
    const list = p.people?.length ? p.people : [];
    if (list.length <= 1) { openProfile(p); return; }
    const labels = list.map(x => `${x.name} (${x.role})`);
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { title: 'Who made this', options: [...labels, 'Cancel'], cancelButtonIndex: labels.length },
        (i) => { if (i < list.length) goTo(list[i]); },
      );
    } else {
      Alert.alert('Who made this', undefined, [
        ...list.map((x, i) => ({ text: labels[i], onPress: () => goTo(x) })),
        { text: 'Cancel', style: 'cancel' as const },
      ]);
    }
  };

  const openProfile = (p: FeedPost) => {
    if (p.band_id) navigation.navigate('BandPublicProfile', { band_id: p.band_id });
    else if (p.artist_id) navigation.navigate('ArtistPublicProfile', { artist_id: p.artist_id });
  };

  // Your own post: ⋯ → Delete post → confirm (never one tap)
  const ownPostMenu = (p: FeedPost) => {
    Alert.alert('Your post', undefined, [
      ...(p.video || !p.image ? [] : [{ text: 'View picture', onPress: () => setFullImage(p.image) }]),
      { text: 'Delete post', style: 'destructive', onPress: () =>
        Alert.alert('Delete this post?', 'It will be removed from the feed. Your Still and Sample stay in your library.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => deletePost(p) },
        ]) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const deletePost = async (p: FeedPost) => {
    const { error } = await supabase.rpc('delete_my_post', { p_post_id: p.post_id });
    if (!error) {
      postsRef.current = postsRef.current.filter(x => x.post_id !== p.post_id);
      setItems(interleave(postsRef.current, showsRef.current));
    }
  };

  const when = (iso: string) => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });

  const renderPost = (p: FeedPost, isCurrent: boolean) => (
    <View style={{ height }}>
      {/* not 9:16? the blurred copy fills the screen behind it */}
      {p.image ? <Image source={{ uri: p.image }} style={StyleSheet.absoluteFill} blurRadius={30} resizeMode="cover" /> : null}
      <TouchableOpacity
        activeOpacity={1}
        style={StyleSheet.absoluteFill}
        onPress={() => setPaused(x => !x)}
        onLongPress={() => setClean(true)}
        onPressOut={() => setClean(false)}
        delayLongPress={250}
      >
        {p.video && isCurrent ? (
          <FeedVideo
            url={p.video.url}
            cover={p.image}
            playing={active && appActive && !paused}
            muted={muted || !p.video.hasAudio || isPlaying}
          />
        ) : p.image ? (
          <Image source={{ uri: p.image }} style={StyleSheet.absoluteFill} resizeMode="contain" />
        ) : null}
        {isCurrent && paused && (p.sample || p.video) && (
          <View style={styles.pauseBadge} pointerEvents="none">
            <Ionicons name="play" size={44} color="#fff" />
          </View>
        )}
      </TouchableOpacity>
      {!clean && <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.75)']} style={styles.bottomShade} pointerEvents="none" />}

      {!clean && <View style={styles.side}>
        <TouchableOpacity style={styles.sideBtn} onPress={() => like(p)} disabled={!myId}>
          <Ionicons name={p.liked ? 'heart' : 'heart-outline'} size={32} color={p.liked ? '#ff00ff' : '#fff'} />
          <Text style={styles.sideText}>{p.like_count || ''}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.sideBtn} onPress={() => Share.share({ message: `${p.by} on ShowSpot${p.caption ? `: ${p.caption}` : ''}\n${APP_LINK}` })}>
          <Ionicons name="paper-plane-outline" size={28} color="#fff" />
        </TouchableOpacity>
        {(p.sample || p.video?.hasAudio) && (
          <TouchableOpacity style={styles.sideBtn} onPress={toggleSound}>
            <Ionicons name={muted || isPlaying ? 'volume-mute' : 'volume-high'} size={28} color="#fff" />
          </TouchableOpacity>
        )}
        {!p.video && p.image ? (
          <TouchableOpacity style={styles.sideBtn} onPress={() => setFullImage(p.image)}>
            <Ionicons name="expand-outline" size={26} color="#fff" />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={styles.sideBtn}
          onPress={() => p.uploader_id === myId ? ownPostMenu(p) : openSafetyMenu({ type: 'post', id: p.post_id, name: `${p.by}'s post` }, () => load(true))}
        >
          <Ionicons name="ellipsis-horizontal" size={26} color="#fff" />
        </TouchableOpacity>
      </View>}

      {!clean && <View style={styles.bottom}>
        <TouchableOpacity onPress={() => openProfile(p)}><Text style={styles.by}>{p.by}</Text></TouchableOpacity>
        {p.caption ? (
          <TouchableOpacity activeOpacity={0.8} onPress={() => toggleCaption(p.post_id)}>
            <Text style={styles.caption} numberOfLines={openCaptions.has(p.post_id) ? undefined : 2}>{p.caption}</Text>
            {(p.caption.length > 90 || p.caption.includes('\n')) && (
              <Text style={styles.more}>{openCaptions.has(p.post_id) ? 'less' : 'more'}</Text>
            )}
          </TouchableOpacity>
        ) : null}
        {p.sample ? (
          <View style={styles.soundRow}>
            <Ionicons name={isCurrent && !muted && !isPlaying ? 'musical-notes' : 'musical-notes-outline'} size={14} color="#fff" />
            <Text style={styles.sound} numberOfLines={1}>{p.sample.title}</Text>
          </View>
        ) : null}
        {p.art_credit ? (
          <TouchableOpacity
            onPress={() => { const a = p.people?.find(x => /Picture|Cover/.test(x.role)); if (a) goTo(a); }}
            hitSlop={6}
          >
            <Text style={styles.credit}>Art: {p.art_credit}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity style={styles.cta} onPress={() => p.linked_song_id ? openProfile(p) : seeArtists(p)}>
          <Text style={styles.ctaText}>{p.linked_song_id ? 'Listen to the full song' : (p.people?.length ?? 0) > 1 ? 'See the artists' : `See ${p.band_id ? 'the band' : 'the artist'}`}</Text>
        </TouchableOpacity>
      </View>}
    </View>
  );

  const renderShow = (s: FeedShow) => (
    <View style={{ height }}>
      {s.image ? (
        <>
          <Image source={{ uri: s.image }} style={StyleSheet.absoluteFill} blurRadius={30} resizeMode="cover" />
          <Image source={{ uri: s.image }} style={StyleSheet.absoluteFill} resizeMode="contain" />
        </>
      ) : (
        <LinearGradient colors={['#ff00ff', '#2a2882', '#0b0a24']} style={StyleSheet.absoluteFill} />
      )}
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.8)']} style={styles.bottomShade} />
      <View style={styles.bottom}>
        <Text style={styles.badge}>UPCOMING SHOW</Text>
        <Text style={styles.headliner}>{s.headliner}</Text>
        {s.support.length ? <Text style={styles.caption}>with {s.support.join(' · ')}</Text> : null}
        <Text style={styles.caption}>{s.venue} · {when(s.starts_at)}</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <TouchableOpacity activeOpacity={0.85} onPress={() => openWebPage(`/s/${s.slug}`)}>
            <LinearGradient colors={['#ff00ff', '#8b00ff', '#2a2882']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.ticketBtn}>
              <Text style={styles.ctaText}>{s.price_cents > 0 ? `Get tickets · $${(s.price_cents / 100).toFixed(0)}` : 'Reserve free'}</Text>
            </LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity style={styles.cta} onPress={() => navigation.navigate('ShowBill', { show_id: s.show_id })}>
            <Text style={styles.ctaText}>Show bill</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.cta} onPress={() => Share.share({ message: `${s.headliner} at ${s.venue}, ${when(s.starts_at)}\nTickets: ${WEB_SITE}/s/${s.slug}` })}>
            <Ionicons name="paper-plane-outline" size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.container} onLayout={e => setHeight(e.nativeEvent.layout.height)}>
      {loading || !height ? (
        <ActivityIndicator style={{ marginTop: topInset + 80 }} color="#ff00ff" />
      ) : items.length === 0 ? (
        <View style={[styles.empty, { paddingTop: topInset + 40 }]}>
          <Ionicons name="images-outline" size={44} color="#ff00ff" />
          <Text style={styles.emptyTitle}>The feed is warming up</Text>
          <Text style={styles.emptyText}>Artists: make a post from the Create tab with a Still and a Sample, or one of your Shorts. Upcoming shows show up here too.</Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={items}
          keyExtractor={(it) => it.key}
          renderItem={({ item, index }) => item.kind === 'post' ? renderPost(item, index === current) : renderShow(item)}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          decelerationRate="fast"
          getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 80 }}
          onEndReached={loadMore}
          onEndReachedThreshold={2}
          refreshing={refreshing}
          onRefresh={() => { setRefreshing(true); load(true); }}
          windowSize={3}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
        />
      )}
      <FullImageViewer uri={fullImage} onClose={() => setFullImage(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  bottomShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '40%' },
  side: { position: 'absolute', right: 12, bottom: 36, alignItems: 'center', gap: 18 },
  sideBtn: { alignItems: 'center' },
  sideText: { color: '#fff', fontSize: 12, fontWeight: '700', marginTop: 2 },
  bottom: { position: 'absolute', left: 16, right: 72, bottom: 24 },
  by: { color: '#fff', fontSize: 17, fontWeight: '800' },
  caption: { color: '#fff', fontSize: 14, marginTop: 6, lineHeight: 19 },
  soundRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  sound: { color: '#fff', fontSize: 13, flexShrink: 1 },
  credit: { color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 4 },
  more: { color: 'rgba(255,255,255,0.75)', fontWeight: '700', marginTop: 2 },
  cta: { alignSelf: 'flex-start', marginTop: 10, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)', justifyContent: 'center' },
  ctaText: { color: '#fff', fontWeight: '700' },
  badge: { color: '#ff00ff', fontWeight: '800', letterSpacing: 2, fontSize: 12 },
  headliner: { color: '#fff', fontSize: 30, fontWeight: '900', marginTop: 4 },
  ticketBtn: { marginTop: 10, paddingVertical: 9, paddingHorizontal: 16, borderRadius: 999 },
  empty: { alignItems: 'center', paddingHorizontal: 32, gap: 10 },
  pauseBadge: { position: 'absolute', top: '42%', alignSelf: 'center', width: 84, height: 84, borderRadius: 42, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: '#fff', fontSize: 20, fontWeight: '800' },
  emptyText: { color: 'rgba(255,255,255,0.75)', textAlign: 'center', lineHeight: 20 },
});
