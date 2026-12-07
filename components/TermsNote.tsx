// "By continuing you agree to the Terms and Privacy Policy" line for sign-up and log-in (Apple guideline 1.2).
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

const SITE = 'https://showspot.albanyfirst.org';
const open = (path: string) => WebBrowser.openBrowserAsync(`${SITE}${path}`, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET });

export default function TermsNote({ light = true }: { light?: boolean }) {
  const color = light ? 'rgba(255,255,255,0.8)' : '#555';
  return (
    <Text style={[styles.text, { color }]}>
      By continuing you agree to ShowSpot's{' '}
      <Text style={styles.link} onPress={() => open('/terms')}>Terms</Text> and{' '}
      <Text style={styles.link} onPress={() => open('/privacy')}>Privacy Policy</Text>.
      There's zero tolerance for objectionable content or abusive users.
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 14, paddingHorizontal: 12 },
  link: { textDecorationLine: 'underline', fontWeight: '700' },
});
