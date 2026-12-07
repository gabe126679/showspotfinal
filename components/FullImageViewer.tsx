// Full-screen image: black background, pinch to zoom, tap or X to close.
import React from 'react';
import { Image, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = { uri: string | null; caption?: string | null; onClose: () => void };

export default function FullImageViewer({ uri, caption, onClose }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  if (!uri) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.bg}>
        <ScrollView
          maximumZoomScale={4}
          minimumZoomScale={1}
          centerContent
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ width, height, alignItems: 'center', justifyContent: 'center' }}
        >
          <TouchableOpacity activeOpacity={1} onPress={onClose}>
            <Image source={{ uri }} style={{ width, height }} resizeMode="contain" />
          </TouchableOpacity>
        </ScrollView>
        <TouchableOpacity style={[styles.close, { top: insets.top + 10 }]} onPress={onClose} hitSlop={12}>
          <Ionicons name="close" size={30} color="#fff" />
        </TouchableOpacity>
        {caption ? <Text style={[styles.caption, { bottom: insets.bottom + 20 }]}>{caption}</Text> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: '#000' },
  close: { position: 'absolute', right: 18, backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: 20, padding: 4 },
  caption: { position: 'absolute', left: 20, right: 20, color: 'rgba(255,255,255,0.85)', textAlign: 'center' },
});
