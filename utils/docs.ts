// Scripts (free PDFs) and Scores (sheet music / tabs / Guitar Pro, can be sold like songs).
// Files live in the private 'docs' bucket; the server only hands out links to people who may open them.
import * as WebBrowser from 'expo-web-browser';
import { Alert } from 'react-native';
import { supabase } from '../lib/supabase';
import { openWebPage } from './webCheckout';

export type DocKind = 'script' | 'score';
export type Doc = {
  doc_id: string;
  doc_kind: DocKind;
  title: string;
  description?: string | null;
  artist_id?: string | null;
  band_id?: string | null;
  uploader_id?: string | null;
  file_path: string;
  file_name?: string | null;
  extra_path?: string | null;
  extra_name?: string | null;
  image?: string | null;
  preview_image?: string | null;
  price: number | string;
  created_at?: string;
  artist_name?: string;
  band_name?: string;
};

export const DOC_COLUMNS =
  'doc_id, doc_kind, title, description, artist_id, band_id, uploader_id, file_path, file_name, extra_path, extra_name, image, preview_image, price, created_at';

export const docImageUrl = (path?: string | null) => {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return supabase.storage.from('song-images').getPublicUrl(path).data.publicUrl;
};

export const docPrice = (d: Pick<Doc, 'price'>) => Number(d.price ?? 0) || 0;

let ownedDocs = new Set<string>();
export async function refreshOwnedDocs() {
  try {
    const { data: s } = await supabase.auth.getSession();
    if (!s?.session) { ownedDocs = new Set(); return ownedDocs; }
    const { data, error } = await supabase.rpc('my_full_doc_ids');
    if (!error) ownedDocs = new Set((data as string[]) ?? []);
  } catch { /* keep last known */ }
  return ownedDocs;
}
export const canOpenDoc = (d: Doc) => docPrice(d) === 0 || ownedDocs.has(d.doc_id);
export const ownsDoc = (d: Doc) => ownedDocs.has(d.doc_id);

/** Open the PDF (or the Guitar Pro file) in an in-app browser sheet. iOS shows PDFs natively and offers Share / Open in for other files. */
export async function openDocFile(d: Doc, which: 'pdf' | 'guitarpro' = 'pdf') {
  const path = which === 'pdf' ? d.file_path : d.extra_path;
  if (!path) return;
  const { data, error } = await supabase.storage.from('docs').createSignedUrl(path, 3600,
    which === 'guitarpro' ? { download: d.extra_name ?? true } : undefined);
  if (error || !data?.signedUrl) {
    Alert.alert("Couldn't open it", docPrice(d) > 0 ? 'Buy it first, or sign in with the account you bought it with.' : 'Check your connection and try again.');
    return;
  }
  await WebBrowser.openBrowserAsync(data.signedUrl, {
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    controlsColor: '#ff00ff',
  });
}

/** Paid scores are bought on the website, signed in; resolves when the sheet closes. */
export async function openDocCheckout(d: Doc) {
  await openWebPage(`/score/${d.doc_id}`);
  await refreshOwnedDocs();
}

export async function confirmDeleteDoc(d: Doc, onDeleted: () => void) {
  const noun = d.doc_kind === 'script' ? 'script' : 'score';
  Alert.alert(`Delete "${d.title}"?`, `This removes the ${noun} from ShowSpot. Anyone who bought it keeps access.`, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive',
      onPress: async () => {
        const { error } = await supabase.rpc('delete_my_doc', { p_doc_id: d.doc_id });
        if (error) Alert.alert("Couldn't delete it", error.message);
        else onDeleted();
      },
    },
  ]);
}

/** Fill in artist/band names for a list of docs. */
export async function withNames(rows: Doc[]): Promise<Doc[]> {
  const artistIds = [...new Set(rows.filter(r => r.artist_id && !r.band_id).map(r => r.artist_id as string))];
  const bandIds = [...new Set(rows.filter(r => r.band_id).map(r => r.band_id as string))];
  const [artists, bands] = await Promise.all([
    artistIds.length ? supabase.from('artists').select('artist_id, artist_name').in('artist_id', artistIds) : Promise.resolve({ data: [] as any[] }),
    bandIds.length ? supabase.from('bands').select('band_id, band_name').in('band_id', bandIds) : Promise.resolve({ data: [] as any[] }),
  ]);
  const an = new Map((artists.data || []).map((a: any) => [a.artist_id, a.artist_name]));
  const bn = new Map((bands.data || []).map((b: any) => [b.band_id, b.band_name]));
  return rows.map(r => ({ ...r, artist_name: an.get(r.artist_id as string), band_name: r.band_id ? bn.get(r.band_id) : undefined }));
}
