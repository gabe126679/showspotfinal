import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { supabase } from './supabase';
import { makeRedirectUri } from 'expo-auth-session';

// Required for web browser auth session to complete properly
WebBrowser.maybeCompleteAuthSession();

// Create redirect URI for OAuth
const redirectUri = makeRedirectUri({
  scheme: 'showspot',
  path: 'auth-callback',
});

console.log('===========================================');
console.log('OAUTH REDIRECT URI:', redirectUri);
console.log('===========================================');

export type OAuthProvider = 'google' | 'facebook';

interface OAuthResult {
  success: boolean;
  error?: string;
  needsProfile?: boolean;
}

/**
 * Ensure a spotters row exists for this auth user, creating one from OAuth
 * metadata if this is their first sign-in (OAuth never creates this row on
 * its own, unlike the email/password signup flow).
 */
async function ensureSpotterRow(userId: string, email: string | undefined, fullName: string | null): Promise<void> {
  try {
    const { error } = await supabase
      .from('spotters')
      .select('id')
      .eq('id', userId)
      .single();

    if (error && error.code === 'PGRST116') {
      await supabase.from('spotters').upsert(
        {
          id: userId,
          full_name: fullName || email?.split('@')[0] || 'Unnamed Spotter',
          email: email || '',
        },
        { onConflict: 'id' }
      );
      console.log('Created spotters row for OAuth user:', userId);
    }
  } catch (e) {
    console.error('Error ensuring spotter row for OAuth user:', e);
  }
}

/**
 * Set the user's profile picture from OAuth provider if they don't have one
 */
async function setOAuthProfilePicture(userId: string, avatarUrl: string | null): Promise<void> {
  if (!avatarUrl) return;

  try {
    const { data: spotter } = await supabase
      .from('spotters')
      .select('spotter_profile_picture')
      .eq('id', userId)
      .single();

    if (!spotter?.spotter_profile_picture) {
      await supabase
        .from('spotters')
        .update({ spotter_profile_picture: avatarUrl })
        .eq('id', userId);
      console.log('Set OAuth profile picture:', avatarUrl);
    }
  } catch (e) {
    console.error('Error setting OAuth profile picture:', e);
  }
}

/**
 * Check if user needs to complete their profile
 */
async function checkNeedsProfile(userId: string): Promise<boolean> {
  const { data: spotter } = await supabase
    .from('spotters')
    .select('spotter_profile_picture')
    .eq('id', userId)
    .single();

  return !spotter?.spotter_profile_picture;
}

/**
 * Google OAuth configuration
 * You need to create OAuth credentials in Google Cloud Console:
 * 1. Web client ID (for Expo Go / development)
 * 2. iOS client ID (for standalone iOS builds)
 * 3. Android client ID (for standalone Android builds)
 */
export const googleConfig = {
  // Web Client ID - also used as expoClientId for Expo Go development
  webClientId: '207007720216-0qrg54t8pi0lqvov9kp83okea7frhr0v.apps.googleusercontent.com',
  // iOS Client ID - for iOS devices
  iosClientId: '207007720216-0ot539v7sb5vlrbu89i589hbhl0m9u4t.apps.googleusercontent.com',
  // Android Client ID - for standalone Android app
  androidClientId: undefined as string | undefined,
};

/**
 * Hook to get Google auth request - use this in your component
 */
export function useGoogleAuth() {
  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: googleConfig.webClientId,
    iosClientId: googleConfig.iosClientId,
    androidClientId: googleConfig.androidClientId,
    scopes: ['profile', 'email'],
  });

  return { request, response, promptAsync };
}

/**
 * Sign in with Google using ID token (more reliable for mobile)
 */
export async function signInWithGoogleToken(idToken: string): Promise<OAuthResult> {
  try {
    console.log('Signing in with Google ID token...');

    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: idToken,
    });

    if (error) {
      console.error('Supabase signInWithIdToken error:', error);
      return { success: false, error: error.message };
    }

    if (data.user) {
      const avatarUrl = data.user.user_metadata?.avatar_url ||
                       data.user.user_metadata?.picture ||
                       null;
      const fullName = data.user.user_metadata?.full_name ||
                      data.user.user_metadata?.name ||
                      null;

      await ensureSpotterRow(data.user.id, data.user.email, fullName);
      await setOAuthProfilePicture(data.user.id, avatarUrl);
      const needsProfile = await checkNeedsProfile(data.user.id);

      console.log('Google sign in successful!');
      return { success: true, needsProfile };
    }

    return { success: false, error: 'No user returned' };
  } catch (error) {
    console.error('Google token sign in error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'An unexpected error occurred'
    };
  }
}

/**
 * Sign in with Apple (native sheet). Apple requires this alongside Google sign-in.
 * Sends a hashed nonce to Apple and the raw nonce to Supabase so the token can't be replayed.
 */
export async function signInWithApple(): Promise<OAuthResult> {
  try {
    const AppleAuthentication = await import('expo-apple-authentication');
    const Crypto = await import('expo-crypto');
    const rawNonce = Crypto.randomUUID();
    const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
    if (!credential.identityToken) return { success: false, error: 'Apple did not return a sign-in token' };

    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
      nonce: rawNonce,
    });
    if (error) return { success: false, error: error.message };
    if (!data.user) return { success: false, error: 'No user returned' };

    // Apple only shares the name the first time someone signs in, so save it then
    const given = credential.fullName?.givenName ?? '';
    const family = credential.fullName?.familyName ?? '';
    const fullName = `${given} ${family}`.trim() || data.user.user_metadata?.full_name || null;
    if (fullName && !data.user.user_metadata?.full_name) {
      await supabase.auth.updateUser({ data: { full_name: fullName } }).catch(() => {});
    }
    await ensureSpotterRow(data.user.id, data.user.email, fullName);
    const needsProfile = await checkNeedsProfile(data.user.id);
    return { success: true, needsProfile };
  } catch (e: any) {
    if (e?.code === 'ERR_REQUEST_CANCELED') return { success: false, error: '' }; // user closed the sheet
    console.error('Apple sign in error:', e);
    return { success: false, error: e?.message || 'Apple sign in failed' };
  }
}

/**
 * Legacy OAuth flow using WebBrowser (fallback)
 * This has issues with redirect on iOS Expo Go
 */
export async function signInWithOAuth(provider: OAuthProvider): Promise<OAuthResult> {
  try {
    console.log('=== OAUTH DEBUG ===');
    console.log('Provider:', provider);
    console.log('Redirect URI:', redirectUri);

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: redirectUri,
        skipBrowserRedirect: true,
      },
    });

    if (error) {
      console.error('OAuth error:', error);
      return { success: false, error: error.message };
    }

    if (!data?.url) {
      return { success: false, error: 'No OAuth URL returned' };
    }

    console.log('Opening auth URL...');

    const result = await WebBrowser.openAuthSessionAsync(
      data.url,
      redirectUri,
      {
        showInRecents: true,
        preferEphemeralSession: false,
      }
    );

    console.log('WebBrowser result:', result.type);

    if (result.type === 'success' && result.url) {
      // Parse tokens from URL
      const url = result.url;
      let accessToken: string | null = null;
      let refreshToken: string | null = null;

      const hashIndex = url.indexOf('#');
      if (hashIndex !== -1) {
        const hashParams = new URLSearchParams(url.substring(hashIndex + 1));
        accessToken = hashParams.get('access_token');
        refreshToken = hashParams.get('refresh_token');
      }

      if (accessToken) {
        const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken || '',
        });

        if (sessionError) {
          return { success: false, error: sessionError.message };
        }

        if (sessionData.user) {
          const avatarUrl = sessionData.user.user_metadata?.avatar_url ||
                           sessionData.user.user_metadata?.picture ||
                           null;
          const fullName = sessionData.user.user_metadata?.full_name ||
                          sessionData.user.user_metadata?.name ||
                          null;
          await ensureSpotterRow(sessionData.user.id, sessionData.user.email, fullName);
          await setOAuthProfilePicture(sessionData.user.id, avatarUrl);
          const needsProfile = await checkNeedsProfile(sessionData.user.id);
          return { success: true, needsProfile };
        }
      }
    }

    if (result.type === 'cancel') {
      return { success: false, error: 'Sign in was cancelled' };
    }

    return { success: false, error: 'Could not complete sign in. Please try again.' };
  } catch (error) {
    console.error('OAuth exception:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'An unexpected error occurred'
    };
  }
}

export function getRedirectUri(): string {
  return redirectUri;
}
