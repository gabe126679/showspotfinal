// Report and block (Apple guideline 1.2 for apps with user content).
// openSafetyMenu shows "Report" and "Block" for a profile, show, song or message.
import { ActionSheetIOS, Alert, Platform } from 'react-native';
import { supabase } from '../lib/supabase';

export type SafetyTarget = {
  type: 'artist' | 'band' | 'venue' | 'show' | 'song' | 'message' | 'spotter' | 'doc' | 'still' | 'post' | 'short';
  id: string;
  name?: string;
};

const REASONS = ['Spam or scam', 'Harassment or hate', 'Sexual content', 'Violence or threats', 'Stolen or copyrighted art', 'Impersonation or stolen content', 'Something else'];

function pick(title: string, options: string[], destructiveIndex?: number): Promise<number | null> {
  return new Promise((resolve) => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { title, options: [...options, 'Cancel'], cancelButtonIndex: options.length, destructiveButtonIndex: destructiveIndex },
        (i) => resolve(i === options.length ? null : i)
      );
    } else {
      Alert.alert(title, undefined, [
        ...options.map((o, i) => ({ text: o, onPress: () => resolve(i), style: i === destructiveIndex ? ('destructive' as const) : undefined })),
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
      ]);
    }
  });
}

export async function reportContent(t: SafetyTarget) {
  const i = await pick('Why are you reporting this?', REASONS);
  if (i === null) return;
  const send = async (details?: string) => {
    const { data, error } = await supabase.functions.invoke('report-content', {
      body: { target_type: t.type, target_id: t.id, target_name: t.name ?? null, reason: REASONS[i], details: details ?? null },
    });
    if (error || (data as any)?.error) {
      Alert.alert("Couldn't send the report", (data as any)?.error || 'Please try again.');
      return;
    }
    Alert.alert('Thanks for reporting', "We'll review it within 24 hours. You can also block this account so you don't see it.");
  };
  if (REASONS[i] === 'Something else' && Platform.OS === 'ios') {
    Alert.prompt('Tell us more', 'What is wrong with this?', (text) => send(text), 'plain-text');
  } else {
    await send();
  }
}

export function blockContentOwner(t: SafetyTarget, onBlocked?: () => void) {
  Alert.alert(
    `Block ${t.name ?? 'this account'}?`,
    "You won't see their profiles, songs or messages, and they can't message you. You can unblock them later in your profile.",
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Block',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.rpc('block_content_owner', { p_type: t.type, p_id: t.id });
          if (error) { Alert.alert("Couldn't block", error.message); return; }
          clearBlockedCache();
          onBlocked?.();
        },
      },
    ]
  );
}

export async function openSafetyMenu(t: SafetyTarget, onBlocked?: () => void) {
  const i = await pick(t.name ?? 'Options', ['Report', 'Block'], 1);
  if (i === 0) await reportContent(t);
  if (i === 1) blockContentOwner(t, onBlocked);
}

// Ids (accounts, artists, venues, bands) of people I've blocked; cached for a minute
let cache: { at: number; ids: Set<string> } | null = null;
export function clearBlockedCache() { cache = null; }
export async function getBlockedIds(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < 60_000) return cache.ids;
  const { data: s } = await supabase.auth.getSession();
  if (!s?.session) return new Set();
  const { data } = await supabase.rpc('my_blocked_ids');
  cache = { at: Date.now(), ids: new Set(((data as string[]) || []).map(String)) };
  return cache.ids;
}
export async function unblockAll() {
  const { data: s } = await supabase.auth.getSession();
  if (!s?.session) return;
  await supabase.from('user_blocks').delete().eq('blocker_id', s.session.user.id);
  clearBlockedCache();
}
