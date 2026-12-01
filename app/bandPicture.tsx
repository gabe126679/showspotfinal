// Band photos: uses the shared PhotoGridUploader (pick several at once, parallel uploads,
// spinner per photo, Skip/Back always available).
import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { supabase } from '../lib/supabase';
import PhotoGridUploader from '../components/PhotoGridUploader';
import { finishTo } from '../utils/navigation';

export default function BandPicture({ route, navigation }: any) {
  const band_id: string = route?.params?.band_id;
  const folder = band_id;
  const [initial, setInitial] = useState<string[] | null>(null);

  useEffect(() => {
    (async () => {

      const { data } = await supabase.from('bands').select('band_profile_picture, band_secondary_pictures').eq('band_id', band_id).maybeSingle();
      const urls = [data?.band_profile_picture, ...((data?.band_secondary_pictures as string[]) || [])].filter(Boolean) as string[];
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
      title="Band photos"
      subtitle="Add up to 6 photos. The first one is your band's profile photo."
      bucket="band-secondary-images"
      folder={folder}
      initialUrls={initial}
      onSave={async (urls) => {
        const { error } = await supabase
          .from('bands')
          .update({ band_profile_picture: urls[0], band_secondary_pictures: urls })
          .eq('band_id', band_id);
        if (error) throw error;
      }}
      onDone={() => finishTo(navigation, 'BandPublicProfile', { band_id })}
      onSkip={leave}
    />
  );
}
