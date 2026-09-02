import { useState } from 'react';
import {
  Alert,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../App';

type Props = NativeStackScreenProps<RootStackParamList, 'Picture'>;

interface SelectedImage {
  uri: string;
  mimeType: string;
  fileExt: string;
}

export default function Picture({ navigation, route }: Props) {
  const [image, setImage] = useState<SelectedImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);

  const isSignupFlow = route.params?.fromSignup === true;

  // During signup, this is a first-run step: move forward into onboarding.
  // Reused from an existing profile ("change my photo"), just return to it.
  const finishAndLeave = () => {
    if (isSignupFlow) {
      navigation.reset({
        index: 0,
        routes: [{ name: 'UserTypeSelection' }],
      });
    } else if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.reset({
        index: 0,
        routes: [{ name: 'BottomTabs' }],
      });
    }
  };

  const pickImage = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission required', 'We need access to your photo library.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images' as any, // TypeScript expects 'Images' but runtime needs 'images'
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets?.length) {
        const asset = result.assets[0];
        const fileExt = asset.uri.split('.').pop()?.toLowerCase() || 'jpg';
        const mimeType = asset.mimeType || `image/${fileExt === 'jpg' ? 'jpeg' : fileExt}`;
        setUploadError(false);
        setImage({ uri: asset.uri, mimeType, fileExt });
      }
    } catch (e) {
      console.error('Image picker error:', e);
      Alert.alert('Error', 'Something went wrong while selecting the image.');
    }
  };

  // Uploads the selected photo. Returns true on success, false on failure.
  // Never throws - failure here should never block account access.
  const tryUploadPhoto = async (): Promise<boolean> => {
    if (!image) return true;

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData?.session?.user;
      if (!user) {
        console.error('No active session when uploading profile picture');
        return false;
      }

      const fileName = `${Date.now()}.${image.fileExt}`;
      const filePath = `${user.id}/${fileName}`;

      // Build multipart form data so Supabase Storage receives real binary
      // content with the correct MIME type, not a JSON body.
      const formData = new FormData();
      formData.append('file', {
        uri: image.uri,
        type: image.mimeType,
        name: fileName,
      } as any);

      const { error: uploadError } = await supabase.storage
        .from('spotter-profile-pictures')
        .upload(filePath, formData, {
          contentType: image.mimeType,
          upsert: true,
        });

      if (uploadError) {
        console.error('Profile picture upload error:', uploadError);
        return false;
      }

      const { data: publicUrlData } = supabase.storage
        .from('spotter-profile-pictures')
        .getPublicUrl(filePath);

      const publicUrl = publicUrlData?.publicUrl;
      if (!publicUrl) {
        console.error('Failed to resolve public URL for uploaded profile picture');
        return false;
      }

      const { error: updateError } = await supabase
        .from('spotters')
        .update({ spotter_profile_picture: publicUrl })
        .eq('id', user.id);

      if (updateError) {
        console.error('Failed to save profile picture URL:', updateError);
        return false;
      }

      return true;
    } catch (err) {
      console.error('Unexpected error uploading profile picture:', err);
      return false;
    }
  };

  const handleContinue = async () => {
    if (!image) {
      finishAndLeave();
      return;
    }

    setUploading(true);
    const success = await tryUploadPhoto();
    setUploading(false);

    if (success) {
      finishAndLeave();
    } else {
      // Optional step failed - let the user retry or move on. Never block signup.
      setUploadError(true);
    }
  };

  const handleSkip = () => {
    finishAndLeave();
  };

  return (
    <LinearGradient
      colors={['#0a0a0f', '#1a1035', '#0a0a0f']}
      locations={[0, 0.5, 1]}
      style={styles.gradient}
    >
      <SafeAreaView style={styles.container}>
        {/* Back Button */}
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={20} color="rgba(255, 255, 255, 0.8)" />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>

        <View style={styles.content}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>Add a profile photo</Text>
            <Text style={styles.subtitle}>
              Help artists, venues and fans recognize you.
            </Text>
          </View>

          {/* Photo picker */}
          <Pressable
            onPress={pickImage}
            style={({ pressed }) => [
              styles.photoWrapper,
              pressed && styles.photoWrapperPressed,
            ]}
          >
            {image ? (
              <Image source={{ uri: image.uri }} style={styles.photo} />
            ) : (
              <View style={styles.photoPlaceholder}>
                <Ionicons name="camera-outline" size={36} color="rgba(255, 255, 255, 0.5)" />
              </View>
            )}
            <View style={styles.photoBadge}>
              <Ionicons name="camera" size={16} color="#ffffff" />
            </View>
          </Pressable>

          <TouchableOpacity onPress={pickImage} style={styles.choosePhotoLink}>
            <Text style={styles.choosePhotoLinkText}>
              {image ? 'Change Photo' : 'Choose Photo'}
            </Text>
          </TouchableOpacity>

          {/* Friendly recoverable-error message */}
          {uploadError && (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>
                We couldn't upload that photo. You can try again or add one later.
              </Text>
              <View style={styles.errorActions}>
                <TouchableOpacity
                  onPress={() => setUploadError(false)}
                  style={styles.errorRetryButton}
                >
                  <Text style={styles.errorRetryText}>Try Again</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={finishAndLeave}
                  style={styles.errorSkipButton}
                >
                  <Text style={styles.errorSkipText}>Skip for Now</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        {/* Bottom actions */}
        <View style={styles.bottomContainer}>
          <Pressable
            onPress={handleContinue}
            disabled={uploading}
            style={({ pressed }) => [
              styles.buttonWrapper,
              pressed && styles.buttonPressed,
              uploading && styles.buttonDisabled,
            ]}
          >
            <LinearGradient
              colors={['#ff00ff', '#8b00ff', '#2a2882']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.primaryButton}
            >
              {uploading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryButtonText}>Continue</Text>
              )}
            </LinearGradient>
          </Pressable>

          <TouchableOpacity
            onPress={handleSkip}
            disabled={uploading}
            style={styles.skipButton}
          >
            <Text style={styles.skipButtonText}>Skip for now</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      {/* Decorative Elements - matching Welcome/Login/Signup */}
      <View style={styles.decorativeContainer}>
        <View style={[styles.decorativeCircle, styles.circle1]} />
        <View style={[styles.decorativeCircle, styles.circle2]} />
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingHorizontal: 24,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingVertical: 10,
    paddingRight: 10,
  },
  backButtonText: {
    fontSize: 15,
    fontFamily: 'Amiko-Regular',
    color: 'rgba(255, 255, 255, 0.8)',
    marginLeft: 2,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 40,
  },
  title: {
    fontSize: 28,
    fontFamily: 'Audiowide-Regular',
    color: '#ffffff',
    marginBottom: 10,
    textAlign: 'center',
    textShadowColor: '#ff00ff',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 15,
  },
  subtitle: {
    fontSize: 15,
    fontFamily: 'Amiko-Regular',
    color: 'rgba(255, 255, 255, 0.6)',
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  photoWrapper: {
    width: 180,
    height: 180,
    borderRadius: 90,
    marginBottom: 16,
  },
  photoWrapperPressed: {
    opacity: 0.85,
  },
  photo: {
    width: 180,
    height: 180,
    borderRadius: 90,
  },
  photoPlaceholder: {
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 0, 255, 0.3)',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoBadge: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#ff00ff',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#0a0a0f',
  },
  choosePhotoLink: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  choosePhotoLinkText: {
    fontSize: 15,
    fontFamily: 'Amiko-SemiBold',
    color: '#ff00ff',
  },
  errorContainer: {
    width: '100%',
    backgroundColor: 'rgba(255, 59, 48, 0.1)',
    borderColor: 'rgba(255, 59, 48, 0.4)',
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginTop: 28,
  },
  errorText: {
    fontSize: 14,
    fontFamily: 'Amiko-Regular',
    color: 'rgba(255, 255, 255, 0.85)',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 12,
  },
  errorActions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  errorRetryButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 0, 255, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255, 0, 255, 0.4)',
  },
  errorRetryText: {
    fontSize: 13,
    fontFamily: 'Amiko-SemiBold',
    color: '#ffffff',
  },
  errorSkipButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  errorSkipText: {
    fontSize: 13,
    fontFamily: 'Amiko-Regular',
    color: 'rgba(255, 255, 255, 0.6)',
  },
  bottomContainer: {
    paddingBottom: 24,
  },
  buttonWrapper: {
    marginBottom: 8,
  },
  buttonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  primaryButton: {
    height: 56,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#ff00ff',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  primaryButtonText: {
    fontSize: 18,
    fontFamily: 'Amiko-Bold',
    color: '#ffffff',
    letterSpacing: 1,
  },
  skipButton: {
    alignSelf: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  skipButtonText: {
    fontSize: 15,
    fontFamily: 'Amiko-Regular',
    color: 'rgba(255, 255, 255, 0.5)',
  },
  decorativeContainer: {
    ...StyleSheet.absoluteFillObject,
    pointerEvents: 'none',
  },
  decorativeCircle: {
    position: 'absolute',
    borderRadius: 999,
    opacity: 0.08,
  },
  circle1: {
    width: 250,
    height: 250,
    backgroundColor: '#ff00ff',
    top: -80,
    right: -80,
  },
  circle2: {
    width: 180,
    height: 180,
    backgroundColor: '#2a2882',
    bottom: 50,
    left: -60,
  },
});
