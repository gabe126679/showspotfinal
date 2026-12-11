// Profile info fields shared by the editor and the profile pages (artists, bands, venues, spotters).
import { Linking } from 'react-native';

export type ProfileKind = 'artist' | 'band' | 'venue' | 'spotter';

export type ProfileInfo = {
  name?: string;
  bio?: string;
  genres?: string[];
  hometown?: string;          // spotters: city
  main_instrument?: string;   // artists
  influences?: string;        // artists, bands: "sounds like / influences"
  available_for?: string[];   // artists, bands
  booking_email?: string;
  capacity?: string;          // venues
  age_policy?: string;        // venues
  hours?: string;             // venues
  backline?: string;          // venues: gear provided
  amenities?: string[];       // venues
  links?: Record<string, string>;
};

export const GENRES = [
  'Rock', 'Indie', 'Alternative', 'Punk', 'Metal', 'Hardcore', 'Emo', 'Pop', 'Hip-Hop', 'R&B', 'Soul', 'Funk',
  'Jazz', 'Blues', 'Country', 'Americana', 'Folk', 'Bluegrass', 'Singer-Songwriter', 'Electronic', 'House', 'Techno',
  'Jam', 'Reggae', 'Latin', 'Classical', 'Experimental', 'Covers', 'Acoustic',
];
export const AVAILABLE_FOR = ['Gigs', 'Opening slots', 'Backlines', 'Private events', 'Session work', 'Collaborations', 'Lessons', 'Touring'];
export const AGE_POLICIES = ['All ages', '18+', '21+'];
export const AMENITIES = ['Full bar', 'Food', 'Parking', 'Wheelchair accessible', 'Outdoor stage', 'Green room', 'Sound engineer', 'Merch table', 'Seating'];

export const LINKS: { key: string; label: string; placeholder: string }[] = [
  { key: 'instagram', label: 'Instagram', placeholder: '@yourname or link' },
  { key: 'spotify', label: 'Spotify', placeholder: 'Spotify link' },
  { key: 'apple_music', label: 'Apple Music', placeholder: 'Apple Music link' },
  { key: 'youtube', label: 'YouTube', placeholder: 'YouTube link' },
  { key: 'bandcamp', label: 'Bandcamp', placeholder: 'Bandcamp link' },
  { key: 'soundcloud', label: 'SoundCloud', placeholder: 'SoundCloud link' },
  { key: 'tiktok', label: 'TikTok', placeholder: '@yourname or link' },
  { key: 'facebook', label: 'Facebook', placeholder: 'Facebook link' },
  { key: 'website', label: 'Website', placeholder: 'yoursite.com' },
];

/** Turn "@name" or "site.com" into a URL. */
export function linkUrl(key: string, v: string) {
  const s = v.trim();
  if (/^https?:\/\//i.test(s)) return s;
  const handle = s.replace(/^@/, '');
  if (key === 'instagram') return `https://instagram.com/${handle}`;
  if (key === 'tiktok') return `https://www.tiktok.com/@${handle}`;
  return `https://${s}`;
}
export const openLink = (key: string, v: string) => Linking.openURL(linkUrl(key, v)).catch(() => {});

/** Read a row from the database into the shared shape. */
export function infoFromRow(kind: ProfileKind, r: any): ProfileInfo {
  if (!r) return {};
  if (kind === 'artist') return {
    name: r.artist_name, bio: r.artist_bio, genres: r.artist_genres ?? [], hometown: r.artist_hometown,
    main_instrument: r.main_instrument, influences: r.artist_influences, available_for: r.artist_available_for ?? [],
    booking_email: r.artist_booking_email, links: r.artist_links ?? {},
  };
  if (kind === 'band') return {
    name: r.band_name, bio: r.band_description, genres: r.band_genres?.length ? r.band_genres : (r.band_genre ? [r.band_genre] : []),
    hometown: r.band_hometown, influences: r.band_influences, available_for: r.band_available_for ?? [],
    booking_email: r.band_booking_email, links: r.band_links ?? {},
  };
  if (kind === 'venue') return {
    name: r.venue_name, bio: r.venue_description, genres: r.venue_genres ?? [], capacity: r.venue_max_cap ?? '',
    age_policy: r.venue_age_policy, hours: r.venue_hours, backline: r.venue_backline, amenities: r.venue_amenities ?? [],
    booking_email: r.venue_booking_email, links: r.venue_links ?? {},
  };
  return { name: r.full_name, bio: r.spotter_bio, genres: r.spotter_genres ?? [], hometown: r.spotter_city, links: r.spotter_links ?? {} };
}
