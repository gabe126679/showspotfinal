import React, { useEffect, useState, useRef, useCallback } from "react";
import { safeBack } from '../utils/navigation';
import { PAYMENTS_LIVE } from '../config/stripe';
import { openSafetyMenu } from '../utils/safety';
import { publicPanelMetrics, PANEL_ROW_HEIGHT, headerBoxStyle, imageMarginTop, PANEL_HEADER_MIN_HEIGHT, usePeekFill } from '../utils/slidePanel';
import {
  StyleSheet,
  View,
  Image,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Dimensions,
  Animated,
  PanResponder,
  StatusBar,
  Platform,
  Vibration,
  Modal,
} from "react-native";
// No longer needed - using TouchableOpacity for collapse arrow
// import { PanGestureHandler, State } from 'react-native-gesture-handler';
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, CommonActions } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../App";
import { useRouter } from "expo-router";
import { supabase } from "../lib/supabase";
import { LinearGradient } from "expo-linear-gradient";
import ShowSpotHeader from "./ShowSpotHeader";
import ShowVoteButton from "./ShowVoteButton";
import RatingModal from "./RatingModal";
import { ToastManager } from './Toast';
import { ratingService, RatingInfo } from '../services/ratingService';
import { followerService, FollowerInfo } from '../services/followerService';
import TipModal from "./TipModal";
import PaymentDisclaimer from "./PaymentDisclaimer";
import { formatShowDateTime } from '../utils/showDateDisplay';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

// Responsive dimensions for iPhone 16+ and other modern devices
const DIMS = {
  GESTURE_THRESHOLD: Math.max(50, SCREEN_HEIGHT * 0.06),
  SWIPE_VELOCITY_THRESHOLD: 0.5,
  PANEL_HEADER_HEIGHT: Math.max(65, SCREEN_HEIGHT * 0.08),
  ACTION_BUTTON_SIZE: Math.max(50, SCREEN_WIDTH * 0.12),
};
// iPhone 16 specific dimensions for gesture positioning - matching profile.tsx exactly
const IPHONE_16_HEIGHT = 852; // iPhone 16 screen height
const ACTUAL_TAB_BAR_HEIGHT = 85; // Bottom tab bar height
const GESTURE_AREA_HEIGHT = 95; // Our gesture area height
const HEADER_HEIGHT = 85;
const FOOTER_HEIGHT = 85;
const HANDLE_HEIGHT = 30;
const TAB_HEIGHT = PANEL_ROW_HEIGHT;
const COLLAPSED_HEIGHT = 250; // Moved up 50px per user request
// Closed/open positions and photo size come from the shared panel sizing (fits every iPhone)
const { COLLAPSED_TRANSLATE_Y, EXPANDED_TRANSLATE_Y, IMAGE_SECTION_HEIGHT } = publicPanelMetrics(COLLAPSED_HEIGHT - 50);
// Optimized height for iPhone 16 - focus on images as primary visual

interface TabData {
  id: string;
  title: string;
  expanded: boolean;
  data?: any[];
}

const VENUE_TABS: TabData[] = [
  { id: "activeShows", title: "active shows", expanded: false },
  { id: "pendingShows", title: "pending shows", expanded: false },
  { id: "backliningShows", title: "backlining shows", expanded: false },
  { id: "hostedShows", title: "hosted shows", expanded: false },
  { id: "info", title: "venue info", expanded: false },
];

interface VenueData {
  venue_id: string;
  venue_name: string;
  venue_profile_image: string;
  venue_secondary_images?: string[];
  spotter_id: string;
  venue_bio?: string;
  venue_location?: string;
  venue_capacity?: number;
  venue_address?: string | { address?: string; city?: string; latitude?: number; longitude?: number } | null;
  venue_phone?: string;
  venue_email?: string;
  created_at: string;
}

interface VenuePublicProfileProps {
  route: {
    params: {
      venue_id: string;
    };
  };
}

const VenuePublicProfile: React.FC<VenuePublicProfileProps> = ({ route }) => {
  const { venue_id } = route.params;
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const router = useRouter();

  // Venue data states
  const [venueData, setVenueData] = useState<VenueData | null>(null);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isOwner, setIsOwner] = useState(false);
  
  // Shows data states
  const [activeShows, setActiveShows] = useState<any[]>([]);
  const [pendingShows, setPendingShows] = useState<any[]>([]);
  const [hostedShows, setHostedShows] = useState<any[]>([]);
  
  // Rating states
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [ratingInfo, setRatingInfo] = useState<RatingInfo | null>(null);
  
  // Follower states
  const [followerInfo, setFollowerInfo] = useState<FollowerInfo | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  
  // Tip states
  const [showTipModal, setShowTipModal] = useState(false);
  const [showPaymentDisclaimer, setShowPaymentDisclaimer] = useState(false);
  const [pendingAction, setPendingAction] = useState<{type: string, data?: any} | null>(null);
  
  // Common states - matching profile.tsx exactly
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const expandedRef = useRef(false); // Ref to avoid stale closure in panResponder
  
  // Simple gesture state tracking
  const [scrollY, setScrollY] = useState(0);
  
  // Full-screen image modal - matching profile.tsx exactly
  const [showImageModal, setShowImageModal] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  
  // Handle image press for full-screen view
  const handleImagePress = (imageUri: string) => {
    setSelectedImage(imageUri);
    setShowImageModal(true);
  };

  // Handle edit profile images
  const handleEditImages = () => {
    setShowImageModal(false);
    navigation.navigate('VenuePicture');
  };

  // Tabs state
  const [tabs, setTabs] = useState<TabData[]>(VENUE_TABS);

  // Animation refs - matching bandPublicProfile.tsx exactly
  const panelTranslateY = useRef(new Animated.Value(COLLAPSED_TRANSLATE_Y)).current;
  const peek = usePeekFill(); // closed panel banner always reaches the bottom of the screen
  const handleOpacity = useRef(new Animated.Value(1)).current;
  const nameOpacity = useRef(new Animated.Value(1)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  // Initialize gesture handlers and animations - matching bandPublicProfile.tsx exactly
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => {
        // Never capture when expanded - let ScrollViews handle everything
        return !expandedRef.current;
      },
      onMoveShouldSetPanResponder: (_, gestureState) => {
        // Double-check: never respond when expanded, only upward swipes when collapsed
        if (expandedRef.current) return false;
        return gestureState.dy < -10 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx);
      },
      onPanResponderGrant: () => {
        // No vibration - less annoying for users
      },
      onPanResponderMove: (_, gestureState) => {
        // Only move if collapsed
        if (!expandedRef.current && gestureState.dy < 0) {
          const currentValue = COLLAPSED_TRANSLATE_Y;
          const newValue = currentValue + gestureState.dy;
          // Clamp between 0 (expanded) and COLLAPSED_TRANSLATE_Y (collapsed)
          const constrainedValue = Math.max(EXPANDED_TRANSLATE_Y, Math.min(COLLAPSED_TRANSLATE_Y, newValue));
          panelTranslateY.setValue(constrainedValue);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        // Only handle release if collapsed
        if (!expandedRef.current) {
          const shouldExpand = gestureState.dy < -50 || gestureState.vy < -0.5;

          if (shouldExpand) {
            expandPanel();
          } else {
            // Snap back to collapsed position
            Animated.spring(panelTranslateY, {
              toValue: COLLAPSED_TRANSLATE_Y,
              useNativeDriver: true,
              tension: 100,
              friction: 8,
            }).start();
          }
        }
      },
    })
  ).current;

  const expandPanel = useCallback(() => {
    setExpanded(true);
    expandedRef.current = true; // Keep ref in sync

    Animated.parallel([
      Animated.spring(panelTranslateY, {
        toValue: EXPANDED_TRANSLATE_Y,
        useNativeDriver: true,
        tension: 120,
        friction: 8,
        overshootClamping: false,
      }),
      Animated.timing(handleOpacity, {
        toValue: 0.6,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(nameOpacity, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start();
  }, [panelTranslateY, handleOpacity, nameOpacity]);

  const collapsePanel = useCallback(() => {
    setExpanded(false);
    expandedRef.current = false; // Keep ref in sync

    // Collapse all tabs when panel closes
    setTabs(prevTabs =>
      prevTabs.map(tab => ({ ...tab, expanded: false }))
    );

    Animated.parallel([
      Animated.spring(panelTranslateY, {
        toValue: COLLAPSED_TRANSLATE_Y,
        useNativeDriver: true,
        tension: 110,
        friction: 8,
        overshootClamping: true, // Prevent overshoot for consistent positioning
      }),
      Animated.timing(handleOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(nameOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [panelTranslateY, handleOpacity, nameOpacity]);

  // Handle arrow click to collapse panel
  const handleCollapseArrowPress = useCallback(() => {
    if (expanded) {
      collapsePanel();
    }
  }, [expanded, collapsePanel]);

  const toggleTab = useCallback((tabId: string) => {
    // No vibration - smoother user experience
    
    setTabs(prevTabs => 
      prevTabs.map(tab => ({
        ...tab,
        expanded: tab.id === tabId ? !tab.expanded : false
      }))
    );
  }, []);

  // Fetch venue data
  const fetchVenueData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Get current user
      const { data: sessionData } = await supabase.auth.getSession();
      const session = sessionData.session;
      
      if (session?.user) {
        setCurrentUser(session.user);
        
        // Check if current user owns this venue profile
        const { data: userVenue } = await supabase
          .from('venues')
          .select('venue_id')
          .eq('spotter_id', session.user.id);
        
        const userVenueIds = userVenue?.map(v => v.venue_id) || [];
        setIsOwner(userVenueIds.includes(venue_id));
      }

      // Get venue data
      const { data: venue, error: venueError } = await supabase
        .from('venues')
        .select('*')
        .eq('venue_id', venue_id)
        .single();

      if (venueError) {
        throw new Error(`Failed to fetch venue: ${venueError.message}`);
      }

      if (venue) {
        console.log('Venue data fetched:', {
          venue_name: venue.venue_name,
          venue_profile_image: venue.venue_profile_image,
          venue_secondary_images: venue.venue_secondary_images,
          secondary_images_length: venue.venue_secondary_images?.length || 0
        });
        setVenueData(venue);
      }

      // Fetch shows hosted by this venue
      await fetchVenueShows(venue_id);

      // Fetch rating info for this venue
      await fetchRatingInfo(venue_id, session?.user?.id);

      // Fetch follower info for this venue
      await fetchFollowerInfo(venue_id, session?.user?.id);

      // Fade in animation - matching bandPublicProfile.tsx
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }).start();
      
    } catch (err: any) {
      console.error('Error fetching venue data:', err);
      setError(err.message || 'Failed to load venue data');
    } finally {
      setLoading(false);
    }
  };

  // Fetch rating info for the venue
  const fetchRatingInfo = async (venueId: string, userId?: string) => {
    try {
      const result = await ratingService.getRatingInfo(venueId, 'venue', userId);
      if (result.success && result.data) {
        setRatingInfo(result.data);
      }
    } catch (error) {
      console.error('Error fetching rating info:', error);
    }
  };

  // Handle rating button press
  const handleRatingPress = () => {
    if (!currentUser) {
      ToastManager.error('Please log in to rate this venue');
      return;
    }
    setShowRatingModal(true);
  };

  // Handle rating submitted
  const handleRatingSubmitted = (newRating: RatingInfo) => {
    setRatingInfo(newRating);
  };

  // Fetch follower info for the venue
  const fetchFollowerInfo = async (venueId: string, userId?: string) => {
    try {
      const result = await followerService.getFollowerInfo(venueId, 'venue', userId);
      if (result.success && result.data) {
        setFollowerInfo(result.data);
        setIsFollowing(result.data.userIsFollowing);
      }
    } catch (error) {
      console.error('Error fetching follower info:', error);
    }
  };

  // Handle follow button press
  const handleFollowPress = async () => {
    if (!currentUser) {
      ToastManager.error('Please log in to follow this venue');
      return;
    }

    try {
      const result = await followerService.toggleFollow(venue_id, 'venue', currentUser.id);
      if (result.success && result.data) {
        setFollowerInfo(result.data);
        setIsFollowing(result.data.userIsFollowing);
      } else {
        ToastManager.error(result.error || 'Failed to update follow status');
      }
    } catch (error) {
      console.error('Error toggling follow:', error);
      ToastManager.error('Failed to update follow status');
    }
  };

  // Fetch shows hosted by this venue
  const fetchVenueShows = async (venueId: string) => {
    try {
      console.log('🏛️ Fetching shows for venue:', venueId);
      
      // Get all shows where this venue is the host venue
      const { data: shows, error } = await supabase
        .from('shows')
        .select('*')
        .eq('show_venue', venueId)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching venue shows:', error);
        return;
      }

      console.log('🏛️ Found shows for venue:', shows?.length || 0);

      if (shows) {
        // Separate shows by status
        const active = shows.filter(show => show.show_status === 'active');
        const pending = shows.filter(show => show.show_status === 'pending');
        // Clear hosted shows for now - will be populated later
        const hosted: any[] = [];
        
        setActiveShows(active);
        setPendingShows(pending);
        setHostedShows(hosted);

        console.log('🏛️ Venue shows categorized:', {
          active: active.length,
          pending: pending.length,
          hosted: hosted.length
        });
      }
    } catch (error) {
      console.error('Error fetching venue shows:', error);
    }
  };

  // Payment disclaimer handlers
  const handlePaymentAction = (actionType: string, actionData?: any) => {
    setPendingAction({ type: actionType, data: actionData });
    setShowPaymentDisclaimer(true);
  };

  const handlePaymentProceed = () => {
    setShowPaymentDisclaimer(false);
    
    if (pendingAction) {
      switch (pendingAction.type) {
        case 'tip':
          setShowTipModal(true);
          break;
      }
      setPendingAction(null);
    }
  };

  const handlePaymentCancel = () => {
    setShowPaymentDisclaimer(false);
    setPendingAction(null);
  };

  useEffect(() => {
    fetchVenueData();
  }, [venue_id]);

  // Get current venue data for display
  const getCurrentVenueData = () => {
    if (!venueData) return { name: "Venue", images: [] };
    
    // Ensure URLs are properly formatted
    const formatImageUrl = (url: string) => {
      if (!url) return null;
      // If already a full URL, return as is
      if (url.startsWith('http://') || url.startsWith('https://')) {
        return url;
      }
      // If it's a storage path, construct the full URL
      // This shouldn't be needed if getPublicUrl worked correctly, but just in case
      console.log('Raw image URL from database:', url);
      return url;
    };

    // Get profile image
    const profileImage = formatImageUrl(venueData.venue_profile_image);
    
    // Get secondary images, excluding the profile image to avoid duplicates
    const secondaryImages = (venueData.venue_secondary_images || [])
      .filter(img => img && img !== venueData.venue_profile_image)
      .map(formatImageUrl)
      .filter(Boolean);
    
    // Combine profile image first, then secondary images
    const allImages = profileImage ? [profileImage, ...secondaryImages] : secondaryImages;

    console.log('Venue images for display:', allImages);
    
    return {
      name: venueData.venue_name,
      images: allImages,
    };
  };

  // Render tab content - matching bandPublicProfile.tsx exactly
  const renderTabContent = (tabId?: string) => {
    switch (tabId) {
      case 'activeShows':
        return (
          <View style={styles.tabContent}>
            <ScrollView 
              style={styles.showsContainer}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled={true}
            >
              {activeShows.length > 0 ? (
                activeShows.map((show) => (
                  <TouchableOpacity 
                    key={show.show_id} 
                    style={styles.showItem}
                    onPress={() => navigation.navigate('ShowBill', { show_id: show.show_id })}
                  >
                    <View style={styles.showInfo}>
                      <Text style={styles.showTitle}>Show at {venueData?.venue_name}</Text>
                      <Text style={styles.showDate}>
                        {formatShowDateTime(show.show_date, show.show_time, show.show_preferred_date, show.show_preferred_time)}
                      </Text>
                      <Text style={styles.showStatus}>Status: {show.show_status}</Text>
                      <Text style={styles.showLineup}>
                        {show.show_members?.length || 0} performer(s)
                      </Text>
                    </View>
                    <Text style={styles.showArrow}>→</Text>
                  </TouchableOpacity>
                ))
              ) : (
                <Text style={styles.noShowsText}>No active shows</Text>
              )}
            </ScrollView>
          </View>
        );

      case 'pendingShows':
        return (
          <View style={styles.tabContent}>
            <ScrollView 
              style={styles.showsContainer}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled={true}
            >
              {pendingShows.length > 0 ? (
                pendingShows.map((show) => (
                  <TouchableOpacity 
                    key={show.show_id} 
                    style={styles.showItem}
                    onPress={() => navigation.navigate('ShowBill', { show_id: show.show_id })}
                  >
                    <View style={styles.showInfo}>
                      <Text style={styles.showTitle}>Show at {venueData?.venue_name}</Text>
                      <Text style={styles.showDate}>
                        {formatShowDateTime(show.show_date, show.show_time, show.show_preferred_date, show.show_preferred_time)}
                      </Text>
                      <Text style={styles.showStatus}>Status: {show.show_status}</Text>
                      <Text style={styles.showLineup}>
                        {show.show_members?.length || 0} performer(s)
                      </Text>
                    </View>
                    <View style={styles.voteSection}>
                      <ShowVoteButton 
                        showId={show.show_id}
                        buttonStyle={styles.voteButton}
                        textStyle={styles.voteButtonText}
                        countStyle={styles.voteCountText}
                      />
                    </View>
                    <Text style={styles.showArrow}>→</Text>
                  </TouchableOpacity>
                ))
              ) : (
                <Text style={styles.noShowsText}>No pending shows</Text>
              )}
            </ScrollView>
          </View>
        );

      case 'hostedShows':
        return (
          <View style={styles.tabContent}>
            <Text style={styles.comingSoonText}>
              Hosted shows will appear here after the show date has passed
            </Text>
          </View>
        );

      case 'info':
        return (
          <View style={styles.tabContent}>
            <ScrollView 
              style={styles.infoContainer}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled={true}
            >
              <Text style={styles.infoText}>
                Venue Name: {venueData?.venue_name || 'Unknown'}
              </Text>
              {venueData?.venue_location && (
                <Text style={styles.infoText}>
                  Location: {venueData.venue_location}
                </Text>
              )}
              {venueData?.venue_address && (
                <Text style={styles.infoText}>
                  Address: {(() => {
                    const address = venueData.venue_address;
                    return typeof address === 'object'
                      ? address.address || JSON.stringify(address)
                      : address;
                  })()}
                </Text>
              )}
              {venueData?.venue_capacity && (
                <Text style={styles.infoText}>
                  Capacity: {venueData.venue_capacity} people
                </Text>
              )}
              {venueData?.venue_phone && (
                <Text style={styles.infoText}>
                  Phone: {venueData.venue_phone}
                </Text>
              )}
              {venueData?.venue_email && (
                <Text style={styles.infoText}>
                  Email: {venueData.venue_email}
                </Text>
              )}
              {venueData?.venue_bio && (
                <Text style={styles.infoText}>
                  About: {venueData.venue_bio}
                </Text>
              )}
            </ScrollView>
          </View>
        );

      default:
        return (
          <View style={styles.tabContent}>
            <Text style={styles.comingSoonText}>
              {VENUE_TABS.find(tab => tab.id === tabId)?.title} - Coming Soon
            </Text>
          </View>
        );
    }
  };

  // Render loading state
  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <LinearGradient
          colors={["#2a2882", "#ff00ff"]}
          style={StyleSheet.absoluteFill}
        />
        <ShowSpotHeader 
          showBackButton={true}
          onBackPress={() => safeBack(navigation)}
          onMorePress={isOwner ? undefined : () => openSafetyMenu({ type: 'venue', id: venue_id, name: venueData?.venue_name }, () => safeBack(navigation))}
          onNotificationPress={() => {
            navigation.navigate('NotificationsPage');
          }}
          onMessagePress={() => {
            navigation.navigate('MessagesPage');
          }}
        />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#fff" />
          <Text style={styles.loadingText}>Loading venue profile...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // Render error state
  if (error) {
    return (
      <SafeAreaView style={styles.container}>
        <LinearGradient
          colors={["#2a2882", "#ff00ff"]}
          style={StyleSheet.absoluteFill}
        />
        <ShowSpotHeader 
          showBackButton={true}
          onBackPress={() => safeBack(navigation)}
          onMorePress={isOwner ? undefined : () => openSafetyMenu({ type: 'venue', id: venue_id, name: venueData?.venue_name }, () => safeBack(navigation))}
          onNotificationPress={() => {
            navigation.navigate('NotificationsPage');
          }}
          onMessagePress={() => {
            navigation.navigate('MessagesPage');
          }}
        />
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Error: {error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={fetchVenueData}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const currentData = getCurrentVenueData();

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#2a2882" />
      
      {/* Header */}
      <View style={[styles.headerContainer, headerBoxStyle]}>
        <LinearGradient
          colors={["#2a2882", "#ff00ff"]}
          style={StyleSheet.absoluteFill}
        />
        <ShowSpotHeader 
          showBackButton={true}
          onBackPress={() => safeBack(navigation)}
          onMorePress={isOwner ? undefined : () => openSafetyMenu({ type: 'venue', id: venue_id, name: venueData?.venue_name }, () => safeBack(navigation))}
          onNotificationPress={() => {
            navigation.navigate('NotificationsPage');
          }}
          onMessagePress={() => {
            navigation.navigate('MessagesPage');
          }}
        />
      </View>

      {/* Main content area with conditional pan handlers */}
      <View style={styles.mainContent} {...(!expanded ? panResponder.panHandlers : {})}>
        
        {/* Image section with fixed height */}
        <View style={styles.imageSection}>
          <ScrollView 
            horizontal 
            pagingEnabled 
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustContentInsets={false}
            showsHorizontalScrollIndicator={false}
            style={styles.imageScrollView}
          >
            {currentData.images.length > 0 ? (
              currentData.images.map((imageUri, index) => (
                <View 
                  key={index}
                  style={styles.imageContainer}
                >
                  <TouchableOpacity 
                    style={styles.imageTouch}
                    onPress={() => handleImagePress(imageUri)}
                    activeOpacity={0.9}
                  >
                    <Image 
                      source={{ uri: imageUri }} 
                      style={styles.profileImage}
                      onError={(error) => {
                        console.error(`Image loading error for ${imageUri}:`, error);
                      }}
                      onLoad={() => {
                        console.log(`Image loaded successfully: ${imageUri}`);
                      }}
                    />
                  </TouchableOpacity>
                </View>
              ))
            ) : (
              <View style={styles.imageContainer}>
                <View style={styles.placeholderImage}>
                  <Text style={styles.placeholderText}>No Image</Text>
                </View>
              </View>
            )}
          </ScrollView>
          
        </View>

        {/* Name Overlay - matching bandPublicProfile.tsx exactly */}
        <Animated.View
          style={[styles.nameRatingOverlay, { opacity: nameOpacity }]}
          pointerEvents="box-none"
        >
          {/* Name on bottom left */}
          <View style={styles.nameContainer}>
            <LinearGradient
              colors={["rgba(0, 0, 0, 0.8)", "rgba(0, 0, 0, 0.4)"]}
              style={styles.nameBackground}
            >
              <Text style={styles.profileNameText} numberOfLines={1}>
                {currentData.name}
              </Text>
            </LinearGradient>
          </View>
        </Animated.View>

        {/* Unified profile action bar - Tip / Rating / Follow */}
        <Animated.View style={[styles.profileActionBar, { opacity: nameOpacity }]}>
          {!isOwner && PAYMENTS_LIVE && (
            <TouchableOpacity
              style={styles.profileActionButton}
              onPress={() => handlePaymentAction('tip')}
              activeOpacity={0.7}
            >
              <Ionicons name="cash-outline" size={20} color="#fff" />
              <Text style={styles.profileActionLabel}>Tip</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.profileActionButton}
            onPress={handleRatingPress}
            activeOpacity={0.7}
          >
            <Ionicons name="star-outline" size={20} color="#fff" />
            <Text style={styles.profileActionLabel}>Rating</Text>
            <Text style={styles.profileActionCount}>
              {ratingInfo ? ratingInfo.currentRating.toFixed(1) : '0.0'} • {ratingInfo?.totalRaters || 0}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.profileActionButton, isFollowing && styles.profileActionButtonActive]}
            onPress={handleFollowPress}
            activeOpacity={0.7}
          >
            <Ionicons name={isFollowing ? "checkmark-circle" : "person-add-outline"} size={20} color="#fff" />
            <Text style={styles.profileActionLabel}>{isFollowing ? "Following" : "Follow"}</Text>
            <Text style={styles.profileActionCount}>
              {followerInfo ? followerInfo.followerCount : 0}
            </Text>
          </TouchableOpacity>
        </Animated.View>

        {/* Sliding panel - matching bandPublicProfile.tsx exactly */}
        <Animated.View
          style={[
            styles.scrollablePanel,
            {
              transform: [{ translateY: panelTranslateY }],
            },
          ]}
        >
          {/* Name header inside panel with clickable collapse arrow */}
          <View ref={peek.ref} onLayout={peek.onLayout}>
            <LinearGradient
              colors={["#2a2882", "#ff00ff"]}
              style={[styles.panelHeader, peek.style]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
            >
              {/* Visual handle indicator */}
              <View style={styles.panelHandle} />

              {/* Clickable venue name - collapses when expanded */}
              <TouchableOpacity
                onPress={expanded ? handleCollapseArrowPress : undefined}
                activeOpacity={expanded ? 0.7 : 1}
                style={styles.nameClickableArea}
              >
                <Text style={styles.nameTextInside} numberOfLines={1}>
                  {currentData.name}
                </Text>
              </TouchableOpacity>

              {/* Swipe hint - only show when collapsed */}
              {!expanded && (
                <View style={styles.swipeHintContainer}>
                  <Text style={styles.swipeHintArrow}>▲</Text>
                  <Text style={styles.swipeHintText}>Swipe up for details</Text>
                  <Text style={styles.swipeHintArrow}>▲</Text>
                </View>
              )}

              {/* Clickable collapse arrow - only show when expanded */}
              {expanded && (
                <TouchableOpacity
                  style={styles.collapseArrowButton}
                  onPress={handleCollapseArrowPress}
                  activeOpacity={0.7}
                  hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
                >
                  <Text style={styles.collapseArrowText}>▼</Text>
                </TouchableOpacity>
              )}
            </LinearGradient>
          </View>

          {/* Scrollable tabs */}
          <ScrollView
            style={styles.tabsContainer}
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 100 }}
          >
            {tabs.map((tab, index) => (
              <View key={tab.id} style={styles.tabContainer}>
                <TouchableOpacity
                  style={[
                    styles.dropdownTab,
                    tab.expanded && styles.dropdownTabExpanded,
                    index === tabs.length - 1 && styles.lastTab,
                  ]}
                  onPress={() => toggleTab(tab.id)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.dropdownText}>{tab.title}</Text>
                  <Text style={[styles.arrow, { transform: [{ rotate: tab.expanded ? '180deg' : '0deg' }] }]}>
                    ▼
                  </Text>
                </TouchableOpacity>
                
                {tab.expanded && (
                  <View style={styles.dropdownContent}>
                    {renderTabContent(tab.id)}
                  </View>
                )}
              </View>
            ))}
            
            {/* Venue Rating Footer */}
            <View style={styles.panelFooter}>
              <Text style={styles.ratingTitle}>Venue Rating</Text>
              <View style={styles.starsContainer}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <Text 
                    key={star} 
                    style={[
                      styles.starIcon,
                      {
                        color: star <= Math.round(ratingInfo?.currentRating || 0) 
                          ? '#FFD700' // Gold for filled stars
                          : '#E0E0E0'  // Gray for empty stars
                      }
                    ]}
                  >
                    ★
                  </Text>
                ))}
              </View>
              <Text style={styles.ratingDetails}>
                {ratingInfo ? ratingInfo.currentRating.toFixed(1) : '0.0'} out of 5 • {ratingInfo?.totalRaters || 0} rating{(ratingInfo?.totalRaters || 0) !== 1 ? 's' : ''}
              </Text>
            </View>
          </ScrollView>

        </Animated.View>
      </View>

      {/* Full-screen image modal */}
      <Modal
        visible={showImageModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowImageModal(false)}
      >
        <View style={styles.imageModalContainer}>
          <TouchableOpacity 
            style={styles.imageModalBackground}
            onPress={() => setShowImageModal(false)}
            activeOpacity={1}
          >
            <Image 
              source={{ uri: selectedImage || '' }} 
              style={styles.fullScreenImage}
              resizeMode="contain"
            />
            
            {/* Back button */}
            <TouchableOpacity 
              style={styles.backButton}
              onPress={() => setShowImageModal(false)}
            >
              <LinearGradient
                colors={["rgba(0, 0, 0, 0.8)", "rgba(0, 0, 0, 0.6)"]}
                style={styles.backButtonGradient}
              >
                <Text style={styles.backButtonText}>← Back</Text>
              </LinearGradient>
            </TouchableOpacity>
            
            {/* Edit button - only show for venue owner */}
            {isOwner && (
              <TouchableOpacity 
                style={styles.editImageButton}
                onPress={handleEditImages}
              >
                <LinearGradient
                  colors={["#ff00ff", "#2a2882"]}
                  style={styles.editImageButtonGradient}
                >
                  <Text style={styles.editImageButtonText}>Edit Photos</Text>
                </LinearGradient>
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        </View>
      </Modal>

      {/* Rating Modal */}
      <RatingModal
        visible={showRatingModal}
        onClose={() => setShowRatingModal(false)}
        entityId={venue_id}
        entityType="venue"
        entityName={venueData?.venue_name || 'Venue'}
        onRatingSubmitted={handleRatingSubmitted}
      />

      <TipModal
        visible={showTipModal}
        onClose={() => setShowTipModal(false)}
        recipientId={venue_id}
        recipientType="venue"
        recipientName={venueData?.venue_name || 'Venue'}
      />

      <PaymentDisclaimer
        visible={showPaymentDisclaimer}
        onClose={handlePaymentCancel}
        onProceed={handlePaymentProceed}
        action="tip"
        itemName={venueData?.venue_name}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#2a2882',
    paddingTop: Platform.OS === 'ios' ? 44 : 0, // Status bar height
  },
  headerContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    // sized by the header itself (a fixed height here left an opaque strip over the photo)
    zIndex: 100,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#fff',
    fontSize: 18,
    fontFamily: 'Amiko-Regular',
    marginTop: 16,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    color: '#fff',
    fontSize: 18,
    fontFamily: 'Amiko-Regular',
    textAlign: 'center',
    marginBottom: 20,
  },
  retryButton: {
    backgroundColor: '#ff00ff',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'Amiko-Regular',
    fontWeight: '600',
  },
  mainContent: {
    flex: 1,
  },
  imageSection: {
    height: IMAGE_SECTION_HEIGHT,
    position: 'relative',
    marginTop: imageMarginTop(Platform.OS === 'ios' ? 44 : 0),
  },
  imageScrollView: {
    flex: 1,
  },
  imageContainer: {
    width: SCREEN_WIDTH,
    height: IMAGE_SECTION_HEIGHT,
  },
  imageTouch: {
    width: '100%',
    height: '100%',
  },
  profileImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  placeholderImage: {
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderText: {
    color: '#fff',
    fontSize: 18,
    fontFamily: 'Amiko-Regular',
  },
  scrollablePanel: {
    position: "absolute",
    top: COLLAPSED_HEIGHT - 50,
    left: 0,
    right: 0,
    bottom: EXPANDED_TRANSLATE_Y, // reaches the screen bottom when open
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -5 },
    shadowOpacity: 0.2,
    shadowRadius: 15,
    elevation: 15,
    zIndex: 10,
  },
  panelHeader: {
    paddingVertical: Math.max(32.5, DIMS.PANEL_HEADER_HEIGHT * 0.4),
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    position: 'relative',
    minHeight: Math.max(DIMS.PANEL_HEADER_HEIGHT, PANEL_HEADER_MIN_HEIGHT),
  },
  nameTextInside: {
    fontSize: 24,
    fontFamily: "Audiowide-Regular",
    color: "#fff",
    textAlign: "center",
    textShadowColor: "rgba(0, 0, 0, 0.75)",
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  ownerBadge: {
    backgroundColor: '#ff00ff',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  ownerBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontFamily: 'Amiko-Regular',
    fontWeight: '600',
  },
  tabsContainer: {
    flex: 1,
  },
  tabContainer: {
    backgroundColor: "#fff",
  },
  dropdownTab: {
    height: TAB_HEIGHT,
    borderBottomWidth: 1,
    borderColor: "rgba(0, 0, 0, 0.06)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    backgroundColor: "#fff",
  },
  dropdownTabExpanded: {
    backgroundColor: "rgba(255, 0, 255, 0.04)",
    borderBottomColor: "#ff00ff",
    borderBottomWidth: 2,
  },
  lastTab: {
    borderBottomWidth: 0,
  },
  dropdownText: {
    fontSize: 17,
    fontFamily: "Amiko-SemiBold",
    color: "#2a2882",
    textTransform: "capitalize",
    letterSpacing: 0.5,
  },
  arrow: {
    fontSize: 14,
    color: "#ff00ff",
    fontWeight: "bold",
    width: 28,
    height: 28,
    textAlign: 'center',
    lineHeight: 28,
    backgroundColor: 'rgba(255, 0, 255, 0.1)',
    borderRadius: 14,
    overflow: 'hidden',
  },
  dropdownContent: {
    backgroundColor: "rgba(250, 250, 255, 0.5)",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  tabContent: {
    backgroundColor: "rgba(250, 250, 255, 1)",
    paddingHorizontal: 24,
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderColor: "rgba(255, 0, 255, 0.1)",
    borderLeftWidth: 3,
    borderLeftColor: "rgba(255, 0, 255, 0.3)",
    marginLeft: 12,
    marginRight: 12,
    marginBottom: 8,
    borderRadius: 8,
  },
  infoContainer: {
    flex: 1,
  },
  infoText: {
    fontSize: 16,
    fontFamily: 'Amiko-Regular',
    color: '#333',
    marginBottom: 12,
    lineHeight: 24,
  },
  comingSoonText: {
    fontSize: 16,
    fontFamily: 'Amiko-Regular',
    color: '#666',
    textAlign: 'center',
    fontStyle: 'italic',
    paddingVertical: 40,
  },
  actionButtonsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 20,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  actionButton: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  actionButtonGradient: {
    paddingVertical: 15,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'Amiko-Regular',
    fontWeight: '600',
  },
  imageModalContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageModalBackground: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullScreenImage: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT * 0.8,
  },
  nameContainer: {
    position: 'absolute',
    bottom: 20, // Lowered to match artist/band profiles
    left: 20,
    zIndex: 10,
  },
  nameBackground: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  profileNameText: {
    fontSize: 20,
    fontFamily: 'Audiowide-Regular',
    color: '#fff',
  },
  // Unified profile action bar - shared treatment across Tip / Rating / Promote / Follow
  profileActionBar: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: FOOTER_HEIGHT + 60, // Anchored using the same constant the panel's resting position derives from
    flexDirection: 'row',
    gap: 10,
    zIndex: 1000,
    elevation: 10,
  },
  profileActionButton: {
    flex: 1,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.8)',
    borderRadius: 12,
    paddingVertical: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 8,
  },
  profileActionButtonActive: {
    backgroundColor: 'rgba(76, 175, 80, 0.25)',
    borderColor: '#4CAF50',
  },
  profileActionLabel: {
    fontSize: 11,
    color: '#fff',
    fontWeight: '500',
    fontFamily: 'Amiko-Regular',
    marginTop: 2,
  },
  profileActionCount: {
    fontSize: 10,
    color: '#fff',
    fontFamily: 'Amiko-Regular',
    marginTop: 1,
    opacity: 0.9,
  },
  nameRatingOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: IMAGE_SECTION_HEIGHT,
    paddingBottom: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  // Shows styles
  showsContainer: {
    flex: 1,
  },
  showItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    marginBottom: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(42, 40, 130, 0.08)',
    shadowColor: '#2a2882',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  showInfo: {
    flex: 1,
    marginRight: 10,
  },
  showTitle: {
    fontSize: 17,
    fontFamily: 'Amiko-SemiBold',
    color: '#2a2882',
    marginBottom: 6,
    letterSpacing: 0.3,
  },
  showDate: {
    fontSize: 13,
    fontFamily: 'Amiko-Regular',
    color: '#888',
    marginBottom: 4,
    letterSpacing: 0.2,
  },
  showStatus: {
    fontSize: 12,
    fontFamily: 'Amiko-SemiBold',
    color: '#ff00ff',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  showLineup: {
    fontSize: 12,
    fontFamily: 'Amiko-Regular',
    color: '#999',
    marginTop: 2,
  },
  showArrow: {
    fontSize: 18,
    color: '#2a2882',
    fontWeight: 'bold',
  },
  noShowsText: {
    fontSize: 16,
    fontFamily: 'Amiko-Regular',
    color: '#666',
    textAlign: 'center',
    fontStyle: 'italic',
    paddingVertical: 20,
  },
  
  // Vote section styles
  voteSection: {
    marginLeft: 10,
    justifyContent: 'center',
  },
  voteButton: {
    backgroundColor: '#ff00ff',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
    minWidth: 70,
  },
  voteButtonText: {
    fontSize: 11,
    fontWeight: '600',
  },
  voteCountText: {
    fontSize: 10,
    color: '#666',
  },
  
  // Modal button styles - matching profile.tsx
  backButton: {
    position: 'absolute',
    top: 60,
    left: 20,
    zIndex: 1000,
  },
  backButtonGradient: {
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButtonText: {
    fontSize: 18,
    fontFamily: 'Amiko-Regular',
    color: '#fff',
    fontWeight: '600',
  },
  editImageButton: {
    position: 'absolute',
    bottom: 60,
    right: 20,
    zIndex: 1000,
  },
  editImageButtonGradient: {
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
  },
  editImageButtonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'Amiko-Regular',
    fontWeight: '700',
  },
  
  // New styles for improved UX
  nameClickableArea: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 8,
  },
  venueIcon: {
    fontSize: 18,
    color: "#fff",
    marginLeft: 8,
  },
  panelHandle: {
    position: 'absolute',
    top: 12,
    width: 40,
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: 2,
    alignSelf: 'center',
  },
  collapseArrowButton: {
    paddingVertical: 8,
    paddingHorizontal: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  collapseArrowText: {
    fontSize: 14,
    color: "rgba(255, 255, 255, 0.8)",
    fontWeight: "bold",
  },
  // Swipe hint positioned at bottom of panel header
  swipeHintContainer: {
    position: 'absolute',
    bottom: 8,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  swipeHintText: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.7)',
    fontFamily: 'Amiko-Regular',
    letterSpacing: 0.5,
  },
  swipeHintArrow: {
    fontSize: 10,
    color: 'rgba(255, 255, 255, 0.7)',
  },
  
  // Venue Rating Footer styles - Premium design matching band/artist profiles
  panelFooter: {
    paddingVertical: 28,
    paddingHorizontal: 24,
    alignItems: 'center',
    backgroundColor: 'rgba(42, 40, 130, 0.08)',
    marginTop: 20,
    marginHorizontal: 12,
    marginBottom: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 0, 255, 0.15)',
    shadowColor: '#ff00ff',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },
  ratingTitle: {
    fontSize: 16,
    fontFamily: 'Amiko-SemiBold',
    color: '#2a2882',
    marginBottom: 14,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  starsContainer: {
    flexDirection: 'row',
    marginBottom: 12,
    padding: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.8)',
    borderRadius: 16,
    shadowColor: '#ff00ff',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 3,
  },
  starIcon: {
    fontSize: 28,
    marginHorizontal: 3,
    textShadowColor: 'rgba(255, 0, 255, 0.4)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  ratingDetails: {
    fontSize: 13,
    fontFamily: 'Amiko-Regular',
    color: '#666',
    textAlign: 'center',
  },
});

export default VenuePublicProfile;