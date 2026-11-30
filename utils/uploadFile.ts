// One way to upload a picked file (photo, MP3, PDF) to Supabase Storage from the app.
// React Native 0.88 (Expo SDK 58) no longer accepts the old `{ uri, name, type }` object or
// FormData as an upload body ("Unsupported BodyInit type"), so we read the file's real bytes first.
import { File } from 'expo-file-system';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { supabase } from '../lib/supabase';

/** Read a local file (file://, content://, ph://-resolved uri) into an ArrayBuffer. */
export async function readFileBytes(uri: string): Promise<ArrayBuffer> {
  try {
    return await new File(uri).arrayBuffer();
  } catch (e) {
    // Fallback for URIs the File API can't open: read as base64 and decode
    const b64 = await LegacyFileSystem.readAsStringAsync(uri, { encoding: LegacyFileSystem.EncodingType.Base64 });
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }
}

/** Upload a local file to a storage bucket. Returns the stored path; throws on failure. */
export async function uploadLocalFile(
  bucket: string,
  path: string,
  uri: string,
  contentType: string,
  options: { upsert?: boolean; cacheControl?: string } = {}
): Promise<string> {
  const body = await readFileBytes(uri);
  const type = contentType === 'image/jpg' ? 'image/jpeg' : contentType;
  const { data, error } = await supabase.storage.from(bucket).upload(path, body, {
    contentType: type,
    upsert: options.upsert ?? false,
    cacheControl: options.cacheControl ?? '3600',
  });
  if (error) throw error;
  return data.path;
}
