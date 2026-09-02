import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, ActivityIndicator, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CommonActions } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../App';

type Props = NativeStackScreenProps<RootStackParamList, 'Failure'>;

export default function Failure({ navigation }: Props) {
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let isMounted = true;

    const recover = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (error) {
          console.error('Failure screen: error checking session', error);
        }

        if (!isMounted) return;

        if (data?.session?.user) {
          // Account creation actually succeeded (or the user is logged in from
          // before) - never leave a valid session stranded on an error screen.
          navigation.dispatch(
            CommonActions.reset({
              index: 0,
              routes: [{ name: 'BottomTabs' }],
            })
          );
        } else {
          setChecking(false);
        }
      } catch (e) {
        console.error('Failure screen: unexpected error checking session', e);
        if (isMounted) setChecking(false);
      }
    };

    recover();

    return () => {
      isMounted = false;
    };
  }, [navigation]);

  const goToWelcome = () => {
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: 'Welcome' }],
      })
    );
  };

  const goToLogin = () => {
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: 'Welcome' }, { name: 'Login' }],
      })
    );
  };

  return (
    <LinearGradient
      colors={['#0a0a0f', '#1a1035', '#0a0a0f']}
      locations={[0, 0.5, 1]}
      style={styles.gradient}
    >
      <SafeAreaView style={styles.container}>
        {checking ? (
          <>
            <ActivityIndicator color="#ff00ff" size="large" />
            <Text style={styles.checkingText}>One moment...</Text>
          </>
        ) : (
          <View style={styles.content}>
            <Text style={styles.title}>We hit a snag</Text>
            <Text style={styles.message}>
              We couldn't complete that sign up. Please try again.
            </Text>

            <Pressable
              onPress={goToLogin}
              style={({ pressed }) => [
                styles.primaryButtonWrapper,
                pressed && styles.buttonPressed,
              ]}
            >
              <LinearGradient
                colors={['#ff00ff', '#8b00ff', '#2a2882']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>Back to Log In</Text>
              </LinearGradient>
            </Pressable>

            <Pressable
              onPress={goToWelcome}
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.secondaryButtonText}>Start Over</Text>
            </Pressable>
          </View>
        )}
      </SafeAreaView>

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
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  checkingText: {
    marginTop: 16,
    fontSize: 15,
    fontFamily: 'Amiko-Regular',
    color: 'rgba(255, 255, 255, 0.6)',
  },
  content: {
    width: '100%',
    alignItems: 'center',
  },
  title: {
    fontSize: 26,
    fontFamily: 'Audiowide-Regular',
    color: '#ffffff',
    marginBottom: 12,
    textAlign: 'center',
    textShadowColor: '#ff00ff',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 15,
  },
  message: {
    fontSize: 15,
    fontFamily: 'Amiko-Regular',
    color: 'rgba(255, 255, 255, 0.6)',
    textAlign: 'center',
    marginBottom: 32,
    lineHeight: 22,
  },
  primaryButtonWrapper: {
    width: '100%',
    marginBottom: 12,
  },
  buttonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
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
  secondaryButton: {
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  secondaryButtonText: {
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
