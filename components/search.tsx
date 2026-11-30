import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Image,
  ActivityIndicator,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  Animated,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../App";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";
import { colors, fonts, spacing, borderRadius } from "../lib/theme";
import EmptyState from "./EmptyState";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

type ResultType = 'artist' | 'band' | 'venue';

interface SearchResult {
  id: string;
  name: string;
  type: ResultType;
  image?: string;
  location?: string;
  memberCount?: number;
  capacity?: number;
  bio?: string;
}

const RESULT_LIMIT = 10;

const Search = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  // Search states
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  // Discovery (browse) states
  const [activeFilter, setActiveFilter] = useState<'all' | ResultType>('all');
  const [artists, setArtists] = useState<SearchResult[]>([]);
  const [bands, setBands] = useState<SearchResult[]>([]);
  const [venues, setVenues] = useState<SearchResult[]>([]);
  const [browseLoading, setBrowseLoading] = useState(true);

  // Animation refs
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const searchRef = useRef<TextInput>(null);

  const isSearching = searchQuery.trim().length > 1;

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();
  }, []);

  // Load default browse lists once on mount, reusing the same table/column
  // shape as performSearch below (no parallel data layer).
  useEffect(() => {
    loadBrowseLists();
  }, []);

  const loadBrowseLists = async () => {
    setBrowseLoading(true);
    try {
      const [artistsRes, bandsRes, venuesRes] = await Promise.all([
        supabase
          .from('artists')
          .select('artist_id, artist_name, artist_profile_image, main_instrument')
          .limit(RESULT_LIMIT),
        supabase
          .from('bands')
          .select('band_id, band_name, band_profile_picture, band_description, band_members, band_status')
          .limit(RESULT_LIMIT),
        supabase
          .from('venues')
          .select('venue_id, venue_name, venue_profile_image, venue_address, venue_max_cap, venue_owner')
          .limit(RESULT_LIMIT),
      ]);

      if (!artistsRes.error && artistsRes.data) {
        setArtists(artistsRes.data.map(mapArtist));
      }
      if (!bandsRes.error && bandsRes.data) {
        setBands(bandsRes.data.map(mapBand));
      }
      if (!venuesRes.error && venuesRes.data) {
        setVenues(venuesRes.data.map(mapVenue));
      }
    } catch (error) {
      console.error('Error loading discovery lists:', error);
    } finally {
      setBrowseLoading(false);
    }
  };

  const mapArtist = (artist: any): SearchResult => ({
    id: artist.artist_id,
    name: artist.artist_name,
    type: 'artist',
    image: artist.artist_profile_image,
    bio: artist.main_instrument ? `Plays ${artist.main_instrument}` : undefined,
  });

  const mapBand = (band: any): SearchResult => ({
    id: band.band_id,
    name: band.band_name,
    type: 'band',
    image: band.band_profile_picture,
    bio: band.band_description || `Status: ${band.band_status}`,
    memberCount: band.band_members?.length || 0,
  });

  const mapVenue = (venue: any): SearchResult => ({
    id: venue.venue_id,
    name: venue.venue_name,
    type: 'venue',
    image: venue.venue_profile_image,
    location: venue.venue_address?.address || venue.venue_address?.city || 'Location TBD',
    capacity: parseInt(venue.venue_max_cap) || undefined,
    bio: venue.venue_owner ? `Owned by ${venue.venue_owner}` : undefined,
  });

  // Debounced search
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      if (isSearching) {
        performSearch(searchQuery.trim());
      } else {
        setSearchResults([]);
      }
    }, 300);

    return () => clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, activeFilter]);

  const performSearch = async (query: string) => {
    setSearchLoading(true);

    try {
      const results: SearchResult[] = [];

      if (activeFilter === 'all' || activeFilter === 'artist') {
        const { data: artistsData, error: artistError } = await supabase
          .from('artists')
          .select('artist_id, artist_name, artist_profile_image, main_instrument')
          .ilike('artist_name', `%${query}%`)
          .limit(RESULT_LIMIT);

        if (!artistError && artistsData) {
          results.push(...artistsData.map(mapArtist));
        }
      }

      if (activeFilter === 'all' || activeFilter === 'band') {
        const { data: bandsData, error: bandError } = await supabase
          .from('bands')
          .select('band_id, band_name, band_profile_picture, band_description, band_members, band_status')
          .ilike('band_name', `%${query}%`)
          .limit(RESULT_LIMIT);

        if (!bandError && bandsData) {
          results.push(...bandsData.map(mapBand));
        }
      }

      if (activeFilter === 'all' || activeFilter === 'venue') {
        const { data: venuesData, error: venueError } = await supabase
          .from('venues')
          .select('venue_id, venue_name, venue_profile_image, venue_address, venue_max_cap, venue_owner')
          .ilike('venue_name', `%${query}%`)
          .limit(RESULT_LIMIT);

        if (!venueError && venuesData) {
          results.push(...venuesData.map(mapVenue));
        }
      }

      setSearchResults(results);
    } catch (error) {
      console.error('Search error:', error);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleResultPress = useCallback((result: SearchResult) => {
    switch (result.type) {
      case 'artist':
        navigation.navigate('ArtistPublicProfile', { artist_id: result.id });
        break;
      case 'band':
        navigation.navigate('BandPublicProfile', { band_id: result.id });
        break;
      case 'venue':
        navigation.navigate('VenuePublicProfile', { venue_id: result.id });
        break;
    }
  }, [navigation]);

  const clearSearch = () => {
    setSearchQuery("");
    setSearchResults([]);
    searchRef.current?.focus();
  };

  const renderFilterButton = (filter: typeof activeFilter, label: string) => (
    <TouchableOpacity
      key={filter}
      style={[
        styles.filterButton,
        activeFilter === filter && styles.activeFilterButton
      ]}
      onPress={() => setActiveFilter(filter)}
      activeOpacity={0.75}
    >
      <Text style={[
        styles.filterButtonText,
        activeFilter === filter && styles.activeFilterButtonText
      ]}>
        {label}
      </Text>
    </TouchableOpacity>
  );

  const renderResultRow = (result: SearchResult) => (
    <TouchableOpacity
      key={`${result.type}-${result.id}`}
      style={styles.resultItem}
      onPress={() => handleResultPress(result)}
      activeOpacity={0.75}
    >
      <Image
        source={{
          uri: result.image || 'https://showspot.albanyfirst.org/icon.png'
        }}
        style={styles.resultImage}
      />
      <View style={styles.resultInfo}>
        <View style={styles.resultHeader}>
          <Text style={styles.resultName} numberOfLines={1}>
            {result.name}
          </Text>
          <View style={[
            styles.typeTag,
            { backgroundColor:
              result.type === 'artist' ? colors.primary.magenta :
              result.type === 'band' ? colors.primary.deepPurple : colors.status.success
            }
          ]}>
            <Text style={styles.typeTagText}>
              {result.type.toUpperCase()}
            </Text>
          </View>
        </View>

        {result.location && (
          <View style={styles.resultDetailRow}>
            <Ionicons name="location-outline" size={13} color={colors.text.tertiary} />
            <Text style={styles.resultDetails} numberOfLines={1}>{result.location}</Text>
          </View>
        )}

        {result.memberCount !== undefined && (
          <View style={styles.resultDetailRow}>
            <Ionicons name="people-outline" size={13} color={colors.text.tertiary} />
            <Text style={styles.resultDetails}>{result.memberCount} members</Text>
          </View>
        )}

        {result.capacity && (
          <View style={styles.resultDetailRow}>
            <Ionicons name="business-outline" size={13} color={colors.text.tertiary} />
            <Text style={styles.resultDetails}>Capacity: {result.capacity}</Text>
          </View>
        )}

        {result.bio && (
          <Text style={styles.resultBio} numberOfLines={2}>
            {result.bio}
          </Text>
        )}
      </View>

      <Ionicons name="chevron-forward" size={20} color={colors.text.tertiary} />
    </TouchableOpacity>
  );

  const renderBrowseSection = (title: string, icon: keyof typeof Ionicons.glyphMap, items: SearchResult[]) => {
    if (items.length === 0) return null;
    return (
      <View style={styles.browseSection} key={title}>
        <View style={styles.browseSectionHeader}>
          <Ionicons name={icon} size={16} color={colors.text.secondary} />
          <Text style={styles.browseSectionTitle}>{title}</Text>
        </View>
        {items.map(renderResultRow)}
      </View>
    );
  };

  const renderDiscoveryContent = () => {
    if (browseLoading) {
      return (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary.magenta} />
          <Text style={styles.loadingText}>Loading discovery feed...</Text>
        </View>
      );
    }

    const hasAny = artists.length > 0 || bands.length > 0 || venues.length > 0;

    if (!hasAny) {
      return (
        <EmptyState
          icon="search"
          title="Nothing to Discover Yet"
          subtitle="Artists, bands, and venues will show up here as they join ShowSpot."
          compact
          style={styles.emptyStateContainer}
        />
      );
    }

    if (activeFilter === 'artist') {
      return artists.length > 0
        ? artists.map(renderResultRow)
        : <EmptyState icon="music" title="No Artists Yet" compact style={styles.emptyStateContainer} />;
    }
    if (activeFilter === 'band') {
      return bands.length > 0
        ? bands.map(renderResultRow)
        : <EmptyState icon="band" title="No Bands Yet" compact style={styles.emptyStateContainer} />;
    }
    if (activeFilter === 'venue') {
      return venues.length > 0
        ? venues.map(renderResultRow)
        : <EmptyState icon="venue" title="No Venues Yet" compact style={styles.emptyStateContainer} />;
    }

    return (
      <>
        {renderBrowseSection('Artists', 'mic-outline', artists)}
        {renderBrowseSection('Bands', 'people-outline', bands)}
        {renderBrowseSection('Venues', 'business-outline', venues)}
      </>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.background.dark} />

      {/* Header with gradient */}
      <LinearGradient
        colors={colors.gradients.header}
        style={styles.header}
      >
        <Text style={styles.headerTitle}>Discover</Text>
        <Text style={styles.headerSubtitle}>Find artists, bands & venues</Text>
      </LinearGradient>

      <KeyboardAvoidingView
        style={styles.content}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <Animated.View style={[styles.searchSection, { opacity: fadeAnim }]}>
          {/* Search Bar */}
          <View style={styles.searchBarContainer}>
            <View style={styles.searchBar}>
              <Ionicons name="search" size={20} color={colors.text.tertiary} style={styles.searchIcon} />
              <TextInput
                ref={searchRef}
                style={styles.searchInput}
                placeholder="Search artists, bands, venues..."
                placeholderTextColor={colors.text.tertiary}
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoCorrect={false}
                autoCapitalize="none"
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={clearSearch} style={styles.clearButton}>
                  <Ionicons name="close-circle" size={18} color={colors.text.tertiary} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Filter Buttons */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filtersContainer}
            contentContainerStyle={styles.filtersContent}
          >
            {renderFilterButton('all', 'All')}
            {renderFilterButton('artist', 'Artists')}
            {renderFilterButton('band', 'Bands')}
            {renderFilterButton('venue', 'Venues')}
          </ScrollView>
        </Animated.View>

        {/* Results or Discovery feed */}
        <ScrollView
          style={styles.resultsContainer}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {isSearching ? (
            searchLoading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={colors.primary.magenta} />
                <Text style={styles.loadingText}>Searching...</Text>
              </View>
            ) : searchResults.length > 0 ? (
              <>
                <Text style={styles.sectionTitle}>
                  {searchResults.length} result{searchResults.length !== 1 ? 's' : ''} for "{searchQuery}"
                </Text>
                {searchResults.map(renderResultRow)}
              </>
            ) : (
              <EmptyState
                icon="search"
                title="No Results Found"
                subtitle={`We couldn't find anything matching "${searchQuery}". Try adjusting your search or explore different categories.`}
                actionLabel="Clear Search"
                onAction={clearSearch}
                compact
                style={styles.emptyStateContainer}
              />
            )
          ) : (
            <View style={styles.discoveryContainer}>
              {renderDiscoveryContent()}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.dark,
  },
  header: {
    paddingTop: Platform.OS === 'ios' ? 20 : 30,
    paddingBottom: 20,
    paddingHorizontal: spacing.xl,
    borderBottomLeftRadius: borderRadius['2xl'],
    borderBottomRightRadius: borderRadius['2xl'],
  },
  headerTitle: {
    fontSize: fonts.size['2xl'],
    fontFamily: fonts.family.semiBold,
    color: colors.text.primary,
    textAlign: 'center',
  },
  headerSubtitle: {
    fontSize: fonts.size.base,
    color: 'rgba(255, 255, 255, 0.8)',
    textAlign: 'center',
    marginTop: 5,
    fontFamily: fonts.family.regular,
  },
  content: {
    flex: 1,
  },
  searchSection: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.sm,
    backgroundColor: colors.background.dark,
    borderBottomWidth: 1,
    borderBottomColor: colors.interactive.border,
  },
  searchBarContainer: {
    marginBottom: spacing.base,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background.card,
    borderRadius: borderRadius.xl,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderColor: colors.interactive.border,
  },
  searchIcon: {
    marginRight: spacing.md,
  },
  searchInput: {
    flex: 1,
    fontSize: fonts.size.base,
    color: colors.text.primary,
    fontFamily: fonts.family.regular,
  },
  clearButton: {
    padding: spacing.xs,
  },
  filtersContainer: {
    marginBottom: spacing.xs,
  },
  filtersContent: {
    paddingRight: spacing.xl,
  },
  filterButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    marginRight: spacing.sm,
    borderRadius: borderRadius.xl,
    backgroundColor: colors.background.card,
    borderWidth: 1,
    borderColor: colors.interactive.border,
  },
  activeFilterButton: {
    backgroundColor: colors.primary.magenta,
    borderColor: colors.primary.magenta,
  },
  filterButtonText: {
    fontSize: fonts.size.md,
    color: colors.text.secondary,
    fontFamily: fonts.family.semiBold,
  },
  activeFilterButtonText: {
    color: colors.text.primary,
  },
  resultsContainer: {
    flex: 1,
    paddingHorizontal: spacing.xl,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 100,
  },
  loadingText: {
    fontSize: fonts.size.base,
    color: colors.text.secondary,
    marginTop: spacing.base,
    fontFamily: fonts.family.regular,
  },
  sectionTitle: {
    fontSize: fonts.size.lg,
    fontFamily: fonts.family.semiBold,
    color: colors.text.primary,
    marginVertical: spacing.xl,
  },
  discoveryContainer: {
    paddingTop: spacing.base,
    paddingBottom: 100,
  },
  browseSection: {
    marginBottom: spacing.lg,
  },
  browseSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  browseSectionTitle: {
    fontSize: fonts.size.md,
    fontFamily: fonts.family.semiBold,
    color: colors.text.secondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  resultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background.card,
    padding: spacing.base,
    marginBottom: spacing.sm,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.interactive.border,
  },
  resultImage: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginRight: spacing.base,
  },
  resultInfo: {
    flex: 1,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  resultName: {
    fontSize: fonts.size.lg,
    fontFamily: fonts.family.semiBold,
    color: colors.text.primary,
    flex: 1,
    marginRight: spacing.sm,
  },
  typeTag: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: borderRadius.md,
  },
  typeTagText: {
    fontSize: fonts.size.xs,
    color: colors.text.primary,
    fontFamily: fonts.family.bold,
  },
  resultDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: 3,
  },
  resultDetails: {
    fontSize: fonts.size.sm,
    color: colors.text.secondary,
    fontFamily: fonts.family.regular,
  },
  resultBio: {
    fontSize: fonts.size.sm,
    color: colors.text.tertiary,
    marginTop: spacing.xs,
    fontStyle: 'italic',
    fontFamily: fonts.family.regular,
  },
  emptyStateContainer: {
    paddingTop: 40,
    paddingBottom: 40,
  },
});

export default Search;
