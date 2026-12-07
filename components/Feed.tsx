// Home feed: full-screen posts you scroll like Reels. Each post is a Still with its Sample playing while it's on screen,
// plus a caption. Every 4th slot is an upcoming show with its flyer and a Get tickets button.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, FlatList, Image, Share, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { supabase } from '../lib/supabase';
import { useMusicPlayer } from './player';
import { openSafetyMenu } from '../utils/safety';
import { openWebPage, WEB_SITE } from '../utils/webCheckout';
import { type FeedItem, type FeedPost, type FeedShow, interleave, loadPosts, loadUpcomingShows, toggleLike } from '../utils/feed';

const APP_LINK = 'https://apps.apple.com/app/id6749833970';

type Props = { active: boolean; topInset?: number };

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
  const audio = useRef<AudioPlayer | null>(null);
  const audioFor = useRef<string | null>(null);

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

  // One sound at a time: the post on screen plays its sample on a loop
  useEffect(() => {
    const item = items[current];
    const sample = active && item?.kind === 'post' ? item.sample : null;
    if (!sample?.url) {
      audio.current?.pause();
      audioFor.current = null;
      return;
    }
    if (isPlaying) pauseSong(); // the Player stops while the feed plays
    try {
      if (!audio.current) audio.current = createAudioPlayer(null);
      if (audioFor.current !== sample.url) {
        audio.current.replace({ uri: sample.url });
        audio.current.loop = true;
        audioFor.current = sample.url;
      }
      audio.current.muted = muted;
      audio.current.play();
    } catch (e) {
      console.warn('feed audio', e);
    }
  }, [current, items, active, muted]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { try { audio.current?.remove(); } catch { /* already gone */ } }, []);

  const onViewable = useRef(({ viewableItems }: { viewableItems: any[] }) => {
    const v = viewableItems.find(x => x.isViewable);
    if (v?.index != null) setCurrent(v.index);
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

  const openProfile = (p: FeedPost) => {
    if (p.band_id) navigation.navigate('BandPublicProfile', { band_id: p.band_id });
    else if (p.artist_id) navigation.navigate('ArtistPublicProfile', { artist_id: p.artist_id });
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
      <Image source={{ uri: p.image }} style={StyleSheet.absoluteFill} blurRadius={30} resizeMode="cover" />
      <Image source={{ uri: p.image }} style={StyleSheet.absoluteFill} resizeMode="contain" />
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.75)']} style={styles.bottomShade} />

      <View style={styles.side}>
        <TouchableOpacity style={styles.sideBtn} onPress={() => like(p)} disabled={!myId}>
          <Ionicons name={p.liked ? 'heart' : 'heart-outline'} size={32} color={p.liked ? '#ff00ff' : '#fff'} />
          <Text style={styles.sideText}>{p.like_count || ''}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.sideBtn} onPress={() => Share.share({ message: `${p.by} on ShowSpot${p.caption ? `: ${p.caption}` : ''}\n${APP_LINK}` })}>
          <Ionicons name="paper-plane-outline" size={28} color="#fff" />
        </TouchableOpacity>
        {p.sample && (
          <TouchableOpacity style={styles.sideBtn} onPress={() => setMuted(m => !m)}>
            <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={28} color="#fff" />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={styles.sideBtn}
          onPress={() => p.uploader_id === myId ? deletePost(p) : openSafetyMenu({ type: 'post', id: p.post_id, name: `${p.by}'s post` }, () => load(true))}
        >
          <Ionicons name={p.uploader_id === myId ? 'trash-outline' : 'ellipsis-horizontal'} size={26} color="#fff" />
        </TouchableOpacity>
      </View>

      <View style={styles.bottom}>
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
            <Ionicons name={isCurrent && !muted ? 'musical-notes' : 'musical-notes-outline'} size={14} color="#fff" />
            <Text style={styles.sound} numberOfLines={1}>{p.sample.title}</Text>
          </View>
        ) : null}
        {p.art_credit ? <Text style={styles.credit}>Art: {p.art_credit}</Text> : null}
        <TouchableOpacity style={styles.cta} onPress={() => openProfile(p)}>
          <Text style={styles.ctaText}>{p.linked_song_id ? 'Listen to the full song' : `See ${p.band_id ? 'the band' : 'the artist'}`}</Text>
        </TouchableOpacity>
      </View>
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
          <Text style={styles.emptyText}>Artists: make a post from the Create tab with one of your Stills and a Sample. Upcoming shows show up here too.</Text>
        </View>
      ) : (
        <FlatList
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  bottomShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%' },
  side: { position: 'absolute', right: 12, bottom: 130, alignItems: 'center', gap: 18 },
  sideBtn: { alignItems: 'center' },
  sideText: { color: '#fff', fontSize: 12, fontWeight: '700', marginTop: 2 },
  bottom: { position: 'absolute', left: 16, right: 72, bottom: 110 },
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
  emptyTitle: { color: '#fff', fontSize: 20, fontWeight: '800' },
  emptyText: { color: 'rgba(255,255,255,0.75)', textAlign: 'center', lineHeight: 20 },
});
