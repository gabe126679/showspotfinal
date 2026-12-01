// Artist photos: uses the shared PhotoGridUploader (pick several at once, parallel uploads,
// spinner per photo, Skip/Back always available).
import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { supabase } from '../lib/supabase';
import PhotoGridUploader from '../components/PhotoGridUploader';
import { goHome } from '../utils/navigation';

export default function ArtistPicture({ route, navigation }: any) {
  const [folder, setFolder] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [initial, setInitial] = useState<string[] | null>(null);

  useEffect(() => {
    (async () => {
      const { data: s } = await supabase.auth.getSession();
      const uid = s?.session?.user?.id;
      if (!uid) throw new Error('Not signed in');
      setUserId(uid);
      setFolder(uid);
      const { data } = await supabase.from('artists').select('artist_profile_image, artist_secondary_images').eq('spotter_id', uid).maybeSingle();
      const urls = [data?.artist_profile_image, ...((data?.artist_secondary_images as string[]) || [])].filter(Boolean) as string[];
      setInitial([...new Set(urls)]);
    })().catch(() => setInitial([]));
  }, []);

  const leave = () => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('BottomTabs');

  if (initial === null || !folder) {
    return (
      <View style={{ flex: 1, backgroundColor: '#0a0a0f', alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color="#ff00ff" />
      </View>
    );
  }

  return (
    <PhotoGridUploader
      title="Your artist photos"
      subtitle="Add up to 6 photos. The first one is your profile photo."
      bucket="artist-secondary-images"
      folder={folder}
      initialUrls={initial}
      onSave={async (urls) => {
        const { error } = await supabase
          .from('artists')
          .update({ artist_profile_image: urls[0], artist_secondary_images: urls.slice(1) })
          .eq('spotter_id', userId);
        if (error) throw error;
      }}
      onDone={() => goHome(navigation)}
      onSkip={leave}
    />
  );
}
