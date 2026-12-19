import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions, Image, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMusicPlayer } from './player';
import { stillUrl } from '../utils/stills';
import { LinearGradient } from 'expo-linear-gradient';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { PanGestureHandler, State } from 'react-native-gesture-handler';

import HomeIcon from "../assets/home-icon.svg";
import SearchIcon from "../assets/search-icon.svg";
import CreateIcon from "../assets/create-icon.svg";
import PlayerIcon from "../assets/player-icon.svg";
import ProfileIcon from "../assets/profile-icon.svg";

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface CustomTabBarProps extends BottomTabBarProps {
  profileData?: {
    name: string;
    type: 'spotter' | 'artist' | 'venue';
  };
  onGesturePress?: () => void;
  onSwipeUp?: () => void;
}

const CustomTabBar: React.FC<CustomTabBarProps> = ({
  state,
  descriptors,
  navigation,
  profileData = { name: 'Profile', type: 'spotter' },
  onGesturePress,
  onSwipeUp
}) => {
  const { currentSong, isPlaying, isLoading, pauseSong, closePlayer, progress, duration } = useMusicPlayer();
  const isProfileScreen = state.routes[state.index].name === 'Profile';
  const isPlayerScreen = state.routes[state.index].name === 'Player';

  // Hide footer completely when on Player screen for full immersion
  if (isPlayerScreen) {
    return null;
  }
  
  const handleGestureEvent = (event: any) => {
    if (event.nativeEvent.state === State.END) {
      const { translationY, velocityY } = event.nativeEvent;
      
      // Detect swipe up gesture (very sensitive for better UX)
      if (translationY < -20 || velocityY < -200) {
        console.log('Swipe up detected!');
        onSwipeUp?.();
      }
    }
  };
  
  const getIconComponent = (routeName: string, color: string) => {
    const iconProps = { width: 28, height: 28, fill: color };

    switch (routeName) {
      case 'MapHome':
        return <HomeIcon {...iconProps} />;
      case 'Search':
        return <SearchIcon {...iconProps} />;
      case 'Create':
        return <CreateIcon {...iconProps} />;
      case 'Player':
        return <PlayerIcon {...iconProps} />;
      case 'Profile':
        return <ProfileIcon {...iconProps} />;
      default:
        return null;
    }
  };

  const getTabLabel = (routeName: string) => {
    switch (routeName) {
      case 'MapHome':
        return 'Home';
      case 'Search':
        return 'Search';
      case 'Create':
        return 'Create';
      case 'Player':
        return 'Player';
      case 'Profile':
        return 'Profile';
      default:
        return '';
    }
  };

  return (
    <View style={styles.container}>
      {/* Now playing: a bar above the footer whenever the Player has a song or sample loaded. Tap it to open the Player. */}
      {currentSong ? (
        <TouchableOpacity
          activeOpacity={0.9}
          style={styles.nowBar}
          onPress={() => navigation.navigate('Player')}
          accessibilityLabel={`Now playing ${currentSong.song_title}. Open the Player`}
        >
          {currentSong.song_image ? (
            <Image source={{ uri: stillUrl(currentSong.song_image) ?? undefined }} style={styles.nowArt} />
          ) : (
            <View style={[styles.nowArt, styles.nowArtEmpty]}><Ionicons name="musical-notes" size={16} color="#fff" /></View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.nowTitle} numberOfLines={1}>{currentSong.song_title}</Text>
            {(currentSong.song_type === 'band' ? currentSong.band_name : currentSong.artist_name) ? (
              <Text style={styles.nowSub} numberOfLines={1}>{currentSong.song_type === 'band' ? currentSong.band_name : currentSong.artist_name}</Text>
            ) : null}
          </View>
          <TouchableOpacity onPress={() => pauseSong()} hitSlop={12} style={styles.nowBtn} disabled={isLoading}>
            {isLoading ? <ActivityIndicator color="#fff" size="small" /> : (
              <Ionicons name={isPlaying ? 'pause' : 'play'} size={24} color="#fff" />
            )}
          </TouchableOpacity>
          <TouchableOpacity onPress={closePlayer} hitSlop={12} style={styles.nowBtn} accessibilityLabel="Stop and close the Player">
            <Ionicons name="close" size={22} color="rgba(255,255,255,0.8)" />
          </TouchableOpacity>
          <View style={[styles.nowProgress, { width: `${duration > 0 ? Math.min(100, (progress / duration) * 100) : 0}%` }]} />
        </TouchableOpacity>
      ) : null}
      {/* Modern Compact Footer */}
      <LinearGradient
        colors={profileData.type === 'venue' 
          ? ['rgba(255, 215, 0, 0.95)', 'rgba(80, 200, 120, 0.95)'] 
          : ['rgba(255, 0, 255, 0.95)', 'rgba(42, 40, 130, 0.95)']
        }
        style={styles.modernFooter}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
      >
        {/* Gesture handler for profile screen */}
        {isProfileScreen && (
          <PanGestureHandler onHandlerStateChange={handleGestureEvent}>
            <View style={styles.gestureSection}>
              <View style={styles.modernGestureHandle} />
              <View style={styles.profileInfo}>
                <Text style={styles.profileNameCompact}>{profileData.name}</Text>
                <View style={styles.profileTypeBadge}>
                  <Text style={styles.profileTypeBadgeText}>
                    {profileData.type === 'spotter' ? '👤' : 
                     profileData.type === 'artist' ? '🎵' : '🏢'}
                  </Text>
                </View>
              </View>
            </View>
          </PanGestureHandler>
        )}

        {/* Tab Navigation */}
        <View style={styles.modernTabContainer}>
          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key];
            const isFocused = state.index === index;

            const onPress = () => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });

              if (!isFocused && !event.defaultPrevented) {
                navigation.navigate(route.name);
              }
            };

            return (
              <TouchableOpacity
                key={route.key}
                onPress={onPress}
                style={[
                  styles.modernTabButton,
                  isFocused && styles.activeTabButton
                ]}
                activeOpacity={0.7}
              >
                <View style={[
                  styles.iconWrapper,
                  isFocused && styles.activeIconWrapper
                ]}>
                  {getIconComponent(
                    route.name,
                    isFocused ? '#ffffff' : 'rgba(255, 255, 255, 0.6)'
                  )}
                </View>
                <Text style={[
                  styles.tabLabel,
                  isFocused && styles.tabLabelActive
                ]}>
                  {getTabLabel(route.name)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </LinearGradient>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'transparent',
  },
  nowBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 8,
    marginBottom: 6,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(20, 18, 46, 0.94)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 10,
  },
  nowArt: { width: 36, height: 36, borderRadius: 6, backgroundColor: '#2a2882' },
  nowArtEmpty: { alignItems: 'center', justifyContent: 'center' },
  nowTitle: { color: '#fff', fontWeight: '700', fontSize: 14 },
  nowSub: { color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 1 },
  nowBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  nowProgress: { position: 'absolute', left: 0, bottom: 0, height: 2, backgroundColor: '#ff00ff' },
  modernFooter: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.4,
    shadowRadius: 15,
    elevation: 20,
    paddingBottom: 10,
    marginTop: 0,
  },
  gestureSection: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 30,
  },
  modernGestureHandle: {
    width: 50,
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.6)',
    borderRadius: 2,
    alignSelf: 'center',
  },
  profileInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  profileNameCompact: {
    fontSize: 18,
    fontWeight: '600',
    color: '#ffffff',
    textShadowColor: 'rgba(0, 0, 0, 0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  profileTypeBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  profileTypeBadgeText: {
    fontSize: 16,
  },
  modernTabContainer: {
    flexDirection: 'row',
    paddingHorizontal: 15,
    paddingVertical: 8,
    justifyContent: 'space-evenly',
    alignItems: 'center',
    minHeight: 50,
    width: '100%',
  },
  modernTabButton: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 4,
    borderRadius: 12,
    flex: 1,
    minWidth: 60,
    maxWidth: 75,
  },
  activeTabButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    transform: [{ scale: 1.05 }],
  },
  iconWrapper: {
    padding: 6,
    borderRadius: 14,
  },
  activeIconWrapper: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    shadowColor: '#ffffff',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
    elevation: 4,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.6)',
    marginTop: 2,
    textAlign: 'center',
  },
  tabLabelActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
});

export default CustomTabBar;