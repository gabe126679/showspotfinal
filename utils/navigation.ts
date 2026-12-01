// App-wide back-button rule: Back never returns you to an editing screen
// (photo upload, signup, wizard). If the screen behind you is one, Back goes home instead.
export const EDITOR_SCREENS = new Set([
  'Picture', 'ArtistPicture', 'VenuePicture', 'BandPicture',
  'Signup', 'ArtistSignup', 'VenueSignup', 'UserTypeSelection',
  'VenueAcceptanceWizard', 'Success', 'Failure',
]);

export function safeBack(navigation: any) {
  const state = navigation.getState?.();
  const routes = state?.routes ?? [];
  const prev = routes[(state?.index ?? routes.length - 1) - 1];
  if (!prev || EDITOR_SCREENS.has(prev.name)) {
    goHome(navigation);
  } else {
    navigation.goBack();
  }
}

export function goHome(navigation: any) {
  navigation.reset({ index: 0, routes: [{ name: 'BottomTabs' }] });
}

/** Leave an editing screen for a result screen; Back from there goes home. */
export function finishTo(navigation: any, name: string, params?: object) {
  navigation.reset({ index: 1, routes: [{ name: 'BottomTabs' }, { name, params }] });
}
