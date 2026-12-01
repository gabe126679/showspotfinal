// Delete your own song, sample or album (asks first). The server checks you own it
// (or are in the band it was posted as), removes it from albums and playlists, and
// hides it instead of deleting if someone already bought it.
import { Alert } from 'react-native';
import { supabase } from '../lib/supabase';

export function confirmDeleteSong(song: { song_id: string; song_title: string; song_kind?: string | null }, onDeleted: () => void) {
  const what = song.song_kind === 'sample' ? 'sample' : 'song';
  Alert.alert(
    `Delete "${song.song_title}"?`,
    `This removes the ${what} from ShowSpot, including any albums and playlists it's in. This can't be undone.`,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const { data, error } = await supabase.rpc('delete_my_song', { p_song_id: song.song_id });
          if (error) { Alert.alert(`Couldn't delete the ${what}`, error.message); return; }
          onDeleted();
          if (data === 'archived') {
            Alert.alert('Removed', `Someone already bought this ${what}, so it's hidden from ShowSpot but kept for them.`);
          }
        },
      },
    ]
  );
}

export function confirmDeleteAlbum(album: { album_id: string; album_title: string }, onDeleted: () => void) {
  Alert.alert(
    `Delete "${album.album_title}"?`,
    "This removes the album. The songs in it stay on ShowSpot. This can't be undone.",
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.rpc('delete_my_album', { p_album_id: album.album_id });
          if (error) { Alert.alert("Couldn't delete the album", error.message); return; }
          onDeleted();
        },
      },
    ]
  );
}
