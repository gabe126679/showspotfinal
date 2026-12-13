import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
  FlatList,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Dimensions,
  Modal,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../App';

// Route params type for pre-selected artist/band promotion
type CreateRouteParams = {
  Create: {
    preSelectedArtist?: {
      artist_id: string;
      artist_name: string;
    };
    preSelectedBand?: {
      band_id: string;
      band_name: string;
    };
  };
};
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { supabase } from '../lib/supabase';
import { notificationService } from '../services/notificationService';
import DocUploadForm from './DocUploadForm';
import StillUploadForm from './StillUploadForm';
import ShortUploadForm from './ShortUploadForm';
import PostComposer from './PostComposer';
import SongUploadForm from './SongUploadForm';
import { ToastManager } from './Toast';
import { colors, fonts, spacing, borderRadius } from '../lib/theme';

const { width } = Dimensions.get('window');

interface Artist {
  artist_id: string;
  artist_name: string;
  artist_profile_image?: string;
  main_instrument?: string;
}

interface SelectedMember {
  artist_id: string;
  artist_name: string;
}

interface Venue {
  venue_id: string;
  venue_name: string;
  venue_address?: string | { address?: string; formatted_address?: string; city?: string; latitude?: number; longitude?: number } | null;
}

interface Band {
  band_id: string;
  band_name: string;
}

interface ShowMember {
  show_member_id: string;
  show_member_type: 'artist' | 'band';
  show_member_name: string;
  show_member_position: string;
  show_member_decision: boolean;
  show_member_consensus: null | Array<{
    show_band_member_id: string;
    show_band_member_decision: boolean;
  }>;
}

interface CombinedArtistBand {
  id: string;
  name: string;
  type: 'artist' | 'band';
}

const Create = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<CreateRouteParams, 'Create'>>();

  // Get pre-selected artist/band from navigation params (for "Promote this artist" feature)
  const preSelectedArtist = route.params?.preSelectedArtist;
  const preSelectedBand = route.params?.preSelectedBand;

  // App flow states - determines which screen to show
  const [currentFlow, setCurrentFlow] = useState<'selection' | 'band_wizard' | 'show_wizard'>('selection');
  // Song / sample upload sheet (null = closed)
  const [uploadKind, setUploadKind] = useState<'song' | 'sample' | null>(null);
  const [docKind, setDocKind] = useState<'script' | 'score' | null>(null);
  const [stillOpen, setStillOpen] = useState(false);
  const [shortOpen, setShortOpen] = useState(false);
  const [postOpen, setPostOpen] = useState(false);
  
  // Band formation states
  const [bandName, setBandName] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<SelectedMember[]>([]);
  // Members who aren't on ShowSpot yet: linked automatically when they sign up with this email
  const [offAppMembers, setOffAppMembers] = useState<{ name: string; role: string; email: string }[]>([]);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('');
  const [creatorRole, setCreatorRole] = useState<string | null>(null); // null = use main instrument
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Artist[]>([]);
  const [loading, setLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [currentArtist, setCurrentArtist] = useState<Artist | null>(null);
  const [isArtist, setIsArtist] = useState(false);
  
  // User type states
  const [userType, setUserType] = useState<'spotter' | 'artist' | 'venue' | null>(null);
  
  // Show creation states
  const [showVenue, setShowVenue] = useState<Venue | null>(null);
  const [showMembers, setShowMembers] = useState<ShowMember[]>([]);
  const [showDate, setShowDate] = useState('');
  const [showTime, setShowTime] = useState('');
  const [venueSearch, setVenueSearch] = useState('');
  const [venueResults, setVenueResults] = useState<Venue[]>([]);
  const [performerSearch, setPerformerSearch] = useState('');
  const [performerResults, setPerformerResults] = useState<CombinedArtistBand[]>([]);
  const [searchingVenues, setSearchingVenues] = useState(false);
  const [searchingPerformers, setSearchingPerformers] = useState(false);
  const [showLoading, setShowLoading] = useState(false);

  // Date/Time picker states
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [selectedTime, setSelectedTime] = useState<Date>(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);

  // Wizard step management
  const [currentStep, setCurrentStep] = useState(1);
  const [bandStep, setBandStep] = useState(1);

  const totalSteps = 4;
  const totalBandSteps = 2;

  // Check if current user is an artist
  useEffect(() => {
    checkIfArtist();
  }, []);

  // Handle pre-selected artist/band from "Promote this artist/band" navigation
  useEffect(() => {
    if (preSelectedArtist) {
      // Prevent duplicate additions
      const alreadyAdded = showMembers.some(m => m.show_member_id === preSelectedArtist.artist_id);
      if (alreadyAdded) return;

      // Start show wizard with pre-selected performer
      setCurrentFlow('show_wizard');
      setCurrentStep(1); // Start at venue selection

      const newMember: ShowMember = {
        show_member_id: preSelectedArtist.artist_id,
        show_member_type: 'artist',
        show_member_name: preSelectedArtist.artist_name,
        show_member_position: 'headliner',
        show_member_decision: false,
        show_member_consensus: null
      };
      setShowMembers([newMember]);
      ToastManager.success(`Promoting ${preSelectedArtist.artist_name}! Now select a venue.`);
    } else if (preSelectedBand) {
      // Prevent duplicate additions
      const alreadyAdded = showMembers.some(m => m.show_member_id === preSelectedBand.band_id);
      if (alreadyAdded) return;

      // Start show wizard with pre-selected performer
      setCurrentFlow('show_wizard');
      setCurrentStep(1); // Start at venue selection

      const newMember: ShowMember = {
        show_member_id: preSelectedBand.band_id,
        show_member_type: 'band',
        show_member_name: preSelectedBand.band_name,
        show_member_position: 'headliner',
        show_member_decision: false,
        show_member_consensus: null
      };
      setShowMembers([newMember]);
      ToastManager.success(`Promoting ${preSelectedBand.band_name}! Now select a venue.`);
    }
  }, [preSelectedArtist?.artist_id, preSelectedBand?.band_id]);

  const checkIfArtist = async () => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData?.session?.user;
      if (!user) return;

      // Check if user is an artist
      const { data: spotterData } = await supabase
        .from('spotters')
        .select('is_artist')
        .eq('id', user.id)
        .single();

      // Check if user has a venue profile
      const { data: venueData } = await supabase
        .from('venues')
        .select('venue_id, venue_name')
        .eq('spotter_id', user.id)
        .single();

      if (spotterData?.is_artist) {
        setIsArtist(true);
        setUserType('artist');
        
        // Get artist details
        const { data: artistData } = await supabase
          .from('artists')
          .select('artist_id, artist_name, artist_profile_image, main_instrument')
          .eq('spotter_id', user.id)
          .single();

        if (artistData) {
          setCurrentArtist(artistData);
          // Add current artist as first member
          setSelectedMembers([{
            artist_id: artistData.artist_id,
            artist_name: artistData.artist_name
          }]);
        }
      } else if (venueData) {
        setIsArtist(false);
        setUserType('venue');
        setCurrentFlow('show_wizard'); // Venues go directly to show wizard
      } else {
        setIsArtist(false);
        setUserType('spotter');
        setCurrentFlow('show_wizard'); // Spotters go directly to show wizard
      }
    } catch (error) {
      console.error('Error checking artist status:', error);
    }
  };

  // Search for artists (band formation)
  useEffect(() => {
    const searchArtists = async () => {
      if (searchQuery.length < 2) {
        setSearchResults([]);
        return;
      }

      setSearching(true);
      try {
        const { data, error } = await supabase
          .from('artists')
          .select('artist_id, artist_name, artist_profile_image')
          .ilike('artist_name', `%${searchQuery}%`)
          .order('artist_name', { ascending: true })
          .limit(20);

        if (error) {
          console.error('🔍 Search error:', error);
          throw error;
        }

        // Filter out already selected members
        const filteredResults = (data || []).filter(artist => 
          !selectedMembers.some(member => member.artist_id === artist.artist_id)
        );

        setSearchResults(filteredResults);
      } catch (error) {
        console.error('🔍 Error searching artists:', error);
        ToastManager.error('Could not search for artists. Please try again.');
      } finally {
        setSearching(false);
      }
    };

    const delayedSearch = setTimeout(searchArtists, 300);
    return () => clearTimeout(delayedSearch);
  }, [searchQuery, selectedMembers]);

  // Search for venues
  useEffect(() => {
    const searchVenues = async () => {
      if (venueSearch.length < 2) {
        setVenueResults([]);
        return;
      }

      setSearchingVenues(true);
      try {
        const { data, error } = await supabase
          .from('venues')
          .select('venue_id, venue_name, venue_address')
          .ilike('venue_name', `%${venueSearch}%`)
          .order('venue_name', { ascending: true })
          .limit(20);

        if (error) {
          console.error('🔍 Venue search error:', error);
          throw error;
        }

        setVenueResults(data || []);
      } catch (error) {
        console.error('🔍 Error searching venues:', error);
        ToastManager.error('Could not search for venues. Please try again.');
      } finally {
        setSearchingVenues(false);
      }
    };

    const delayedSearch = setTimeout(searchVenues, 300);
    return () => clearTimeout(delayedSearch);
  }, [venueSearch]);

  // Search for performers (artists and bands combined)
  useEffect(() => {
    const searchPerformers = async () => {
      if (performerSearch.length < 2) {
        setPerformerResults([]);
        return;
      }

      setSearchingPerformers(true);
      try {
        // Search artists and bands in parallel
        const [artistsResult, bandsResult] = await Promise.all([
          supabase
            .from('artists')
            .select('artist_id, artist_name')
            .ilike('artist_name', `%${performerSearch}%`)
            .limit(10),
          supabase
            .from('bands')
            .select('band_id, band_name')
            .ilike('band_name', `%${performerSearch}%`)
            .eq('band_status', 'active')
            .limit(10)
        ]);

        if (artistsResult.error) throw artistsResult.error;
        if (bandsResult.error) throw bandsResult.error;

        // Combine and format results
        const combinedResults: CombinedArtistBand[] = [
          ...(artistsResult.data || []).map(artist => ({
            id: artist.artist_id,
            name: artist.artist_name,
            type: 'artist' as const
          })),
          ...(bandsResult.data || []).map(band => ({
            id: band.band_id,
            name: band.band_name,
            type: 'band' as const
          }))
        ];

        // Filter out already selected members and sort alphabetically
        const filteredResults = combinedResults
          .filter(performer => 
            !showMembers.some(member => member.show_member_id === performer.id)
          )
          .sort((a, b) => a.name.localeCompare(b.name));

        setPerformerResults(filteredResults);
      } catch (error) {
        console.error('🔍 Error searching performers:', error);
        ToastManager.error('Could not search for performers. Please try again.');
      } finally {
        setSearchingPerformers(false);
      }
    };

    const delayedSearch = setTimeout(searchPerformers, 300);
    return () => clearTimeout(delayedSearch);
  }, [performerSearch, showMembers]);

  const addMember = (artist: Artist) => {
    if (!selectedMembers.some(member => member.artist_id === artist.artist_id)) {
      setSelectedMembers([...selectedMembers, {
        artist_id: artist.artist_id,
        artist_name: artist.artist_name
      }]);
    }
    setSearchQuery('');
    setSearchResults([]);
  };

  const removeMember = (artistId: string) => {
    // Don't allow removing the creator (first member)
    if (selectedMembers[0]?.artist_id === artistId) {
      ToastManager.info('You cannot remove the band creator');
      return;
    }
    setSelectedMembers(selectedMembers.filter(member => member.artist_id !== artistId));
  };

  // Show creation helper functions
  const addVenue = (venue: Venue) => {
    setShowVenue(venue);
    setVenueSearch('');
    setVenueResults([]);
  };

  const addPerformerToShow = (performer: CombinedArtistBand) => {
    const position = showMembers.length === 0 ? 'headliner' : (showMembers.length + 1).toString();
    const newMember: ShowMember = {
      show_member_id: performer.id,
      show_member_type: performer.type,
      show_member_name: performer.name,
      show_member_position: position,
      show_member_decision: false,
      show_member_consensus: null
    };
    setShowMembers([...showMembers, newMember]);
    setPerformerSearch('');
    setPerformerResults([]);
  };

  const removeShowMember = (memberId: string) => {
    setShowMembers(showMembers.filter(member => member.show_member_id !== memberId));
  };

  const moveShowMember = (fromIndex: number, toIndex: number) => {
    const newMembers = [...showMembers];
    const [movedMember] = newMembers.splice(fromIndex, 1);
    newMembers.splice(toIndex, 0, movedMember);
    
    // Update positions
    const updatedMembers = newMembers.map((member, index) => ({
      ...member,
      show_member_position: index === 0 ? 'headliner' : (index + 1).toString()
    }));
    
    setShowMembers(updatedMembers);
  };

  // Step navigation functions
  const nextStep = () => {
    if (currentStep < totalSteps) {
      setCurrentStep(currentStep + 1);
    }
  };

  const prevStep = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  const canProceedFromStep = (step: number): boolean => {
    switch (step) {
      case 1: return !!showVenue;
      case 2: return showMembers.length >= 2;
      case 3: return !!(showDate && showTime);
      case 4: return true; // Review step
      default: return false;
    }
  };

  // Band wizard step navigation
  const nextBandStep = () => {
    if (bandStep < totalBandSteps) {
      setBandStep(bandStep + 1);
    }
  };

  const prevBandStep = () => {
    if (bandStep > 1) {
      setBandStep(bandStep - 1);
    }
  };

  const canProceedFromBandStep = (step: number): boolean => {
    switch (step) {
      case 1: return bandName.trim().length >= 2;
      case 2: return selectedMembers.length + offAppMembers.length >= 2;
      default: return false;
    }
  };

  const resetBandWizard = () => {
    setBandStep(1);
    setBandName('');
    setSelectedMembers(currentArtist ? [{
      artist_id: currentArtist.artist_id,
      artist_name: currentArtist.artist_name
    }] : []);
    setSearchQuery('');
    setSearchResults([]);
    setOffAppMembers([]);
    setNewMemberName('');
    setNewMemberRole('');
    setNewMemberEmail('');
    setCreatorRole(null);
  };

  const addOffAppMember = () => {
    const name = newMemberName.trim();
    const email = newMemberEmail.trim().toLowerCase();
    if (name.length < 2) {
      ToastManager.warning("Enter the member's name");
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      ToastManager.warning('That email doesn\'t look right');
      return;
    }
    setOffAppMembers([...offAppMembers, { name, role: newMemberRole.trim(), email }]);
    setNewMemberName('');
    setNewMemberRole('');
    setNewMemberEmail('');
  };

  const resetShowWizard = () => {
    setCurrentStep(1);
    setShowVenue(null);
    setShowMembers([]);
    setShowDate('');
    setShowTime('');
    setVenueSearch('');
    setPerformerSearch('');
    setSelectedDate(new Date());
    setSelectedTime(new Date());
  };

  // Date/Time picker handlers
  const handleDateChange = (event: any, date?: Date) => {
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
    }
    if (date) {
      setSelectedDate(date);
      // Format as YYYY-MM-DD
      const formattedDate = date.toISOString().split('T')[0];
      setShowDate(formattedDate);
    }
  };

  const handleTimeChange = (event: any, time?: Date) => {
    if (Platform.OS === 'android') {
      setShowTimePicker(false);
    }
    if (time) {
      setSelectedTime(time);
      // Format as HH:MM
      const hours = time.getHours().toString().padStart(2, '0');
      const minutes = time.getMinutes().toString().padStart(2, '0');
      setShowTime(`${hours}:${minutes}`);
    }
  };

  const formatDisplayDate = (date: Date) => {
    return date.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const formatDisplayTime = (time: Date) => {
    return time.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  };

  const handleCreateShow = async () => {
    setShowLoading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData?.session?.user;
      if (!user) {
        ToastManager.error('You must be logged in to create a show');
        return;
      }

      // Process show members to handle band consensus
      const processedShowMembers = await Promise.all(
        showMembers.map(async (member) => {
          if (member.show_member_type === 'band') {
            // Fetch band members for this band
            const { data: bandData, error: bandError } = await supabase
              .from('bands')
              .select('band_members')
              .eq('band_id', member.show_member_id)
              .single();

            if (bandError || !bandData) {
              console.error('Error fetching band members:', bandError);
              return member; // Return as-is if error
            }

            // Create consensus array for band members
            const bandMemberConsensus = bandData.band_members.map((memberId: string) => ({
              show_band_member_id: memberId,
              show_band_member_decision: false
            }));

            // Return member with consensus array
            return {
              ...member,
              show_member_consensus: bandMemberConsensus
            };
          }
          
          // For artists, keep consensus as null
          return member;
        })
      );

      const showData = {
        show_members: processedShowMembers,
        show_venue: showVenue!.venue_id,
        show_promoter: user.id,
        show_preferred_date: showDate,
        show_preferred_time: showTime,
        show_status: 'pending'
      };

      console.log('📅 Creating show with data:', showData);

      const { data, error } = await supabase
        .from('shows')
        .insert(showData)
        .select()
        .single();

      if (error) {
        console.error('❌ Show creation failed:', error);
        throw error;
      }

      console.log('✅ Show created successfully:', data);

      // Send notifications to all performers and venue
      try {
        // Get promoter name
        const { data: promoterData } = await supabase
          .from('spotters')
          .select('full_name')
          .eq('id', user.id)
          .single();
        
        const promoterName = promoterData?.full_name || 'Show Promoter';

        // Get venue details including spotter_id
        const { data: venueData } = await supabase
          .from('venues')
          .select('venue_id, venue_name, spotter_id')
          .eq('venue_id', showVenue!.venue_id)
          .single();

        if (venueData) {
          // Send all show invitations
          const notificationResult = await notificationService.sendShowInvitations(
            data.show_id,
            user.id,
            promoterName,
            processedShowMembers,
            venueData.venue_id,
            venueData.venue_name,
            venueData.spotter_id,
            {
              venue_name: venueData.venue_name,
              preferred_date: showDate,
              preferred_time: showTime,
              show_members: processedShowMembers.map(m => ({
                name: m.show_member_name,
                type: m.show_member_type,
                position: m.show_member_position
              }))
            }
          );

          console.log('📧 Notification results:', notificationResult);
        }
      } catch (notificationError) {
        console.error('Error sending notifications:', notificationError);
        // Don't fail the whole operation if notifications fail
      }

      ToastManager.success('Show created! Invitations sent to all performers and venue.');

      // Show options dialog after brief delay
      setTimeout(() => {
        Alert.alert(
          'Show Created!',
          'What would you like to do next?',
          [
            {
              text: 'Create Another',
              onPress: () => {
                resetShowWizard();
              }
            },
            {
              text: 'View Show',
              onPress: () => {
                resetShowWizard();
                setCurrentFlow('selection');
                navigation.navigate('ShowBill', { show_id: data.show_id });
              }
            },
            {
              text: 'Done',
              style: 'cancel',
              onPress: () => {
                resetShowWizard();
                setCurrentFlow('selection');
              }
            }
          ]
        );
      }, 500);

    } catch (error) {
      console.error('Error creating show:', error);
      ToastManager.error('Could not create show. Please try again.');
    } finally {
      setShowLoading(false);
    }
  };

  const handleCreateBand = async () => {
    if (bandName.trim().length < 2) {
      ToastManager.warning('Please enter a band name');
      return;
    }
    if (selectedMembers.length + offAppMembers.length < 2) {
      ToastManager.warning('Add at least one other member');
      return;
    }
    if (!currentArtist) {
      ToastManager.error('Create your artist profile first');
      return;
    }

    setLoading(true);
    try {
      // Band is active right away. ShowSpot artists get an Accept/Decline request;
      // members not on ShowSpot are linked automatically when they sign up with their email.
      const { data: bandId, error } = await supabase.rpc('create_band', {
        p_name: bandName.trim(),
        p_artist_ids: selectedMembers.filter(m => m.artist_id !== currentArtist.artist_id).map(m => m.artist_id),
        p_invites: offAppMembers.map(m => ({ name: m.name, role: m.role, email: m.email })),
        p_creator_role: (creatorRole ?? currentArtist.main_instrument ?? '').trim() || null,
      });
      if (error || !bandId) throw error ?? new Error('No band id returned');

      if (offAppMembers.some(m => m.email)) {
        // Let members who aren't on ShowSpot know they've been added. Not critical if it fails.
        supabase.functions
          .invoke('web-tickets', { body: { action: 'band-invite-emails', band_id: bandId } })
          .catch(e => console.warn('Band invite emails failed:', e));
      }

      const name = bandName.trim();
      ToastManager.success(`${name} is on ShowSpot!`);
      resetBandWizard();
      setCurrentFlow('selection');
      Alert.alert(
        `${name} is live`,
        'Your bandmates will get a request to confirm. What next?',
        [
          { text: 'Add Pictures', onPress: () => navigation.navigate('BandPicture', { band_id: bandId }) },
          { text: 'View Profile', onPress: () => navigation.navigate('BandPublicProfile', { band_id: bandId }) },
          { text: 'Done', style: 'cancel' },
        ]
      );
    } catch (error: any) {
      console.error('Error creating band:', error);
      ToastManager.error(error?.message || 'Could not create band. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Render selection screen for artists
  const renderSelectionScreen = () => {
    return (
      <ScrollView style={styles.selectionScrollContainer} showsVerticalScrollIndicator={false}>
        <View style={styles.selectionContainer}>
          <Text style={styles.selectionTitle}>What would you like to do?</Text>
          <Text style={styles.selectionSubtitle}>Choose your next step</Text>

          <View style={styles.optionsContainer}>
            <TouchableOpacity
              style={styles.optionCard}
              onPress={() => setCurrentFlow('band_wizard')}
              activeOpacity={0.75}
            >
              <LinearGradient
                colors={[colors.primary.magenta, colors.primary.purple]}
                style={styles.optionIconBadge}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <Ionicons name="people-outline" size={24} color="#fff" />
              </LinearGradient>
              <View style={styles.optionTextGroup}>
                <Text style={styles.optionTitle}>Add Your Band</Text>
                <Text style={styles.optionDescription}>
                  Put your band on ShowSpot. Bandmates can join later
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.text.tertiary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionCard}
              onPress={() => setCurrentFlow('show_wizard')}
              activeOpacity={0.75}
            >
              <LinearGradient
                colors={[colors.primary.magenta, colors.primary.purple]}
                style={styles.optionIconBadge}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <Ionicons name="megaphone-outline" size={24} color="#fff" />
              </LinearGradient>
              <View style={styles.optionTextGroup}>
                <Text style={styles.optionTitle}>Promote a Show</Text>
                <Text style={styles.optionDescription}>
                  Organize a live music event and build the lineup
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.text.tertiary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionCard}
              onPress={() => setUploadKind('song')}
              activeOpacity={0.75}
            >
              <LinearGradient
                colors={[colors.primary.magenta, colors.primary.purple]}
                style={styles.optionIconBadge}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <Ionicons name="musical-note-outline" size={24} color="#fff" />
              </LinearGradient>
              <View style={styles.optionTextGroup}>
                <Text style={styles.optionTitle}>Upload a Song</Text>
                <Text style={styles.optionDescription}>
                  Release a track at your own price. You keep the money
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.text.tertiary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionCard}
              onPress={() => setUploadKind('sample')}
              activeOpacity={0.75}
            >
              <LinearGradient
                colors={[colors.primary.magenta, colors.primary.purple]}
                style={styles.optionIconBadge}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <Ionicons name="pulse-outline" size={24} color="#fff" />
              </LinearGradient>
              <View style={styles.optionTextGroup}>
                <Text style={styles.optionTitle}>Upload a Sample</Text>
                <Text style={styles.optionDescription}>
                  A short clip of your music, usually 1 to 2 minutes
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.text.tertiary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.optionCard}
              onPress={() => setDocKind('score')}
              activeOpacity={0.75}
            >
              <LinearGradient
                colors={[colors.primary.magenta, colors.primary.purple]}
                style={styles.optionIconBadge}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <Ionicons name="musical-notes-outline" size={24} color="#fff" />
              </LinearGradient>
              <View style={styles.optionTextGroup}>
                <Text style={styles.optionTitle}>Upload a Score</Text>
                <Text style={styles.optionDescription}>
                  Sheet music, tabs or Guitar Pro files. Free or paid
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.text.tertiary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.optionCard}
              onPress={() => setDocKind('script')}
              activeOpacity={0.75}
            >
              <LinearGradient
                colors={[colors.primary.magenta, colors.primary.purple]}
                style={styles.optionIconBadge}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <Ionicons name="document-text-outline" size={24} color="#fff" />
              </LinearGradient>
              <View style={styles.optionTextGroup}>
                <Text style={styles.optionTitle}>Upload a Script</Text>
                <Text style={styles.optionDescription}>
                  Lyrics, poetry, short stories or screenplays as a PDF
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.text.tertiary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionCard}
              onPress={() => setPostOpen(true)}
              activeOpacity={0.75}
            >
              <LinearGradient
                colors={[colors.primary.magenta, colors.primary.purple]}
                style={styles.optionIconBadge}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <Ionicons name="sparkles-outline" size={24} color="#fff" />
              </LinearGradient>
              <View style={styles.optionTextGroup}>
                <Text style={styles.optionTitle}>Make a post</Text>
                <Text style={styles.optionDescription}>
                  One of your Stills, full screen on the Home feed, with a Sample and a caption
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.text.tertiary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionCard}
              onPress={() => setStillOpen(true)}
              activeOpacity={0.75}
            >
              <LinearGradient
                colors={[colors.primary.magenta, colors.primary.purple]}
                style={styles.optionIconBadge}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <Ionicons name="image-outline" size={24} color="#fff" />
              </LinearGradient>
              <View style={styles.optionTextGroup}>
                <Text style={styles.optionTitle}>Upload a Still</Text>
                <Text style={styles.optionDescription}>
                  Art you made, for flyers and covers. Always credited to you
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.text.tertiary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionCard}
              onPress={() => setShortOpen(true)}
              activeOpacity={0.75}
            >
              <LinearGradient
                colors={[colors.primary.magenta, colors.primary.purple]}
                style={styles.optionIconBadge}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <Ionicons name="videocam-outline" size={24} color="#fff" />
              </LinearGradient>
              <View style={styles.optionTextGroup}>
                <Text style={styles.optionTitle}>Upload a Short</Text>
                <Text style={styles.optionDescription}>
                  A video up to 60 seconds. Trim a longer one to the part you want
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.text.tertiary} />
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    );
  };

  // Band Wizard Step 1: Band Details
  const renderBandDetailsStep = () => (
    <View style={styles.bandStepContent}>
      <View style={styles.bandInputGroup}>
        <Text style={styles.bandInputLabel}>Band Name</Text>
        <TextInput
          style={styles.bandTextInput}
          placeholder="Enter your band name..."
          placeholderTextColor="rgba(255,255,255,0.5)"
          value={bandName}
          onChangeText={setBandName}
          autoFocus
        />
        {bandName.trim().length > 0 && bandName.trim().length < 2 && (
          <Text style={styles.bandInputHint}>Name must be at least 2 characters</Text>
        )}
      </View>

      <View style={styles.bandTipBox}>
        <Text style={styles.bandTipTitle}>Tips for a great band name:</Text>
        <Text style={styles.bandTipText}>• Make it memorable and unique</Text>
        <Text style={styles.bandTipText}>• Consider your genre and style</Text>
        <Text style={styles.bandTipText}>• Check if the name is available online</Text>
      </View>
    </View>
  );

  // Band Wizard Step 2: Add Members
  const renderBandMembersStep = () => (
    <View style={styles.bandStepContent}>
      {/* Current Members List */}
      <View style={styles.bandMembersList}>
        <Text style={styles.bandMembersHeader}>
          Band Members ({selectedMembers.length})
        </Text>
        {selectedMembers.map((member, index) => (
          <View key={member.artist_id} style={styles.bandMemberCard}>
            <View style={styles.bandMemberInfo}>
              <View style={[
                styles.bandMemberBadge,
                index === 0 && styles.bandMemberBadgeCreator
              ]}>
                <Ionicons
                  name={index === 0 ? 'star' : 'musical-note'}
                  size={16}
                  color="#fff"
                />
              </View>
              <View style={styles.bandMemberDetails}>
                <Text style={styles.bandMemberName}>{member.artist_name}</Text>
                {index === 0 ? (
                  <TextInput
                    style={styles.bandCreatorRoleInput}
                    value={creatorRole ?? currentArtist?.main_instrument ?? ''}
                    onChangeText={setCreatorRole}
                    placeholder="Your role in this band (e.g. Bass)"
                    placeholderTextColor="rgba(255,255,255,0.45)"
                    maxLength={40}
                  />
                ) : (
                  <Text style={styles.bandMemberRole}>On ShowSpot: gets a request to confirm</Text>
                )}
              </View>
            </View>
            {index !== 0 && (
              <TouchableOpacity
                style={styles.bandMemberRemove}
                onPress={() => removeMember(member.artist_id)}
              >
                <Text style={styles.bandMemberRemoveText}>×</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}
      </View>

      {/* Search Section */}
      <View style={styles.bandSearchSection}>
        <Text style={styles.bandSearchTitle}>Bandmates on ShowSpot</Text>
        <TextInput
          style={styles.bandTextInput}
          placeholder="Search artist names..."
          placeholderTextColor="rgba(255,255,255,0.5)"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />

        {searching && (
          <View style={styles.bandSearchLoading}>
            <ActivityIndicator size="small" color={colors.primary.magenta} />
            <Text style={styles.bandSearchLoadingText}>Searching...</Text>
          </View>
        )}

        {searchQuery.length >= 2 && !searching && searchResults.length === 0 && (
          <View style={styles.bandSearchEmpty}>
            <Text style={styles.bandSearchEmptyText}>
              No artists found for "{searchQuery}"
            </Text>
          </View>
        )}

        {searchResults.length > 0 && (
          <View style={styles.bandSearchResults}>
            {searchResults.slice(0, 5).map((artist) => (
              <TouchableOpacity
                key={artist.artist_id}
                style={styles.bandSearchResultCard}
                onPress={() => addMember(artist)}
              >
                <View style={styles.bandSearchResultInfo}>
                  <Text style={styles.bandSearchResultName}>{artist.artist_name}</Text>
                  <Text style={styles.bandSearchResultType}>Artist</Text>
                </View>
                <View style={styles.bandSearchResultAdd}>
                  <Text style={styles.bandSearchResultAddText}>+ Add</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* Members not on ShowSpot yet */}
      <View style={styles.bandSearchSection}>
        <Text style={styles.bandSearchTitle}>Not on ShowSpot yet?</Text>
        <Text style={styles.bandInputHint}>
          Add them by name. With their email, they'll be linked to the band automatically when they join.
        </Text>
        {offAppMembers.map((m, i) => (
          <View key={`${m.name}-${i}`} style={styles.bandMemberCard}>
            <View style={styles.bandMemberInfo}>
              <View style={styles.bandMemberBadge}>
                <Ionicons name="person-add-outline" size={16} color="#fff" />
              </View>
              <View style={styles.bandMemberDetails}>
                <Text style={styles.bandMemberName}>{m.name}{m.role ? ` · ${m.role}` : ''}</Text>
                <Text style={styles.bandMemberRole}>{m.email ? `Invite goes to ${m.email}` : 'No email: add it later to link them'}</Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.bandMemberRemove}
              onPress={() => setOffAppMembers(offAppMembers.filter((_, j) => j !== i))}
            >
              <Text style={styles.bandMemberRemoveText}>×</Text>
            </TouchableOpacity>
          </View>
        ))}
        <TextInput
          style={[styles.bandTextInput, { marginTop: 8 }]}
          placeholder="Name"
          placeholderTextColor="rgba(255,255,255,0.5)"
          value={newMemberName}
          onChangeText={setNewMemberName}
        />
        <TextInput
          style={[styles.bandTextInput, { marginTop: 8 }]}
          placeholder="Instrument (optional)"
          placeholderTextColor="rgba(255,255,255,0.5)"
          value={newMemberRole}
          onChangeText={setNewMemberRole}
        />
        <TextInput
          style={[styles.bandTextInput, { marginTop: 8 }]}
          placeholder="Email (optional)"
          placeholderTextColor="rgba(255,255,255,0.5)"
          value={newMemberEmail}
          onChangeText={setNewMemberEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <TouchableOpacity style={[styles.bandSearchResultAdd, { alignSelf: 'flex-start', marginTop: 8 }]} onPress={addOffAppMember}>
          <Text style={styles.bandSearchResultAddText}>+ Add member</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={[
          styles.bandCreateButton,
          (loading || selectedMembers.length + offAppMembers.length < 2) && styles.bandCreateButtonDisabled
        ]}
        onPress={handleCreateBand}
        disabled={loading || selectedMembers.length + offAppMembers.length < 2}
      >
        {loading ? (
          <ActivityIndicator color="#fff" size="small" />
        ) : (
          <>
            <Text style={styles.bandCreateButtonText}>Add {bandName.trim() || 'Band'}</Text>
            <Text style={styles.bandCreateButtonSubtext}>
              {selectedMembers.length + offAppMembers.length < 2
                ? 'Add at least one bandmate'
                : `${selectedMembers.length + offAppMembers.length} members · live right away`}
            </Text>
          </>
        )}
      </TouchableOpacity>
    </View>
  );

  // Render full-screen band wizard
  const renderBandWizard = () => {
    const stepTitles = ['Band Name', 'Members'];
    const stepIcons: (keyof typeof Ionicons.glyphMap)[] = [
      'people-outline',
      'mic-outline',
      'checkmark-circle-outline',
    ];

    return (
      <LinearGradient
        colors={[colors.primary.deepPurple, colors.primary.purple, colors.primary.magenta]}
        style={styles.bandWizardGradient}
      >
        <ScrollView
          style={styles.bandWizardScroll}
          contentContainerStyle={styles.bandWizardScrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.bandWizardHeader}>
            <TouchableOpacity
              style={styles.bandWizardBackBtn}
              onPress={() => {
                if (bandStep > 1) {
                  prevBandStep();
                } else {
                  resetBandWizard();
                  setCurrentFlow('selection');
                }
              }}
            >
              <Text style={styles.bandWizardBackText}>
                {bandStep > 1 ? '← Previous' : '← Back'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Title Section */}
          <View style={styles.bandWizardTitleSection}>
            <View style={styles.bandWizardIconBadge}>
              <Ionicons name={stepIcons[bandStep - 1]} size={28} color="#fff" />
            </View>
            <Text style={styles.bandWizardTitle}>Add Your Band</Text>
            <Text style={styles.bandWizardSubtitle}>
              Step {bandStep} of {totalBandSteps}: {stepTitles[bandStep - 1]}
            </Text>
          </View>

          {/* Progress Bar */}
          <View style={styles.bandProgressContainer}>
            <View style={styles.bandProgressBar}>
              <View
                style={[
                  styles.bandProgressFill,
                  { width: `${(bandStep / totalBandSteps) * 100}%` }
                ]}
              />
            </View>
            <View style={styles.bandProgressSteps}>
              {stepTitles.map((title, index) => (
                <View
                  key={index}
                  style={[
                    styles.bandProgressDot,
                    index < bandStep && styles.bandProgressDotActive,
                    index === bandStep - 1 && styles.bandProgressDotCurrent
                  ]}
                >
                  <Text style={[
                    styles.bandProgressDotText,
                    index < bandStep && styles.bandProgressDotTextActive
                  ]}>
                    {index + 1}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* Step Content */}
          <View style={styles.bandStepContainer}>
            {bandStep === 1 && renderBandDetailsStep()}
            {bandStep === 2 && renderBandMembersStep()}
          </View>

          {/* Navigation Footer */}
          {bandStep < 2 && (
            <View style={styles.bandNavFooter}>
              <TouchableOpacity
                style={[
                  styles.bandNavButton,
                  styles.bandNavButtonPrimary,
                  !canProceedFromBandStep(bandStep) && styles.bandNavButtonDisabled
                ]}
                onPress={nextBandStep}
                disabled={!canProceedFromBandStep(bandStep)}
              >
                <Text style={styles.bandNavButtonText}>
                  Continue
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </LinearGradient>
    );
  };

  // Render full-screen show wizard
  const renderShowWizard = () => {
    const stepTitles = ['Pick a Venue', 'Build the Lineup', 'Date & Time', 'Review & Send'];
    const stepIcons: (keyof typeof Ionicons.glyphMap)[] = [
      'location-outline',
      'musical-notes-outline',
      'calendar-outline',
      'checkmark-done-outline',
    ];

    return (
      <LinearGradient
        colors={[colors.primary.deepPurple, colors.primary.purple, colors.primary.magenta]}
        style={styles.showWizardGradient}
      >
        <ScrollView
          style={styles.showWizardScroll}
          contentContainerStyle={styles.showWizardScrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.showWizardHeader}>
            <TouchableOpacity
              style={styles.showWizardBackBtn}
              onPress={() => {
                if (currentStep === 1 && userType === 'artist') {
                  resetShowWizard();
                  setCurrentFlow('selection');
                } else if (currentStep > 1) {
                  prevStep();
                } else {
                  navigation.goBack();
                }
              }}
            >
              <Text style={styles.showWizardBackText}>
                {currentStep > 1 ? '← Previous' : '← Back'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Title Section */}
          <View style={styles.showWizardTitleSection}>
            <View style={styles.showWizardIconBadge}>
              <Ionicons name={stepIcons[currentStep - 1]} size={28} color="#fff" />
            </View>
            <Text style={styles.showWizardTitle}>Promote a Show</Text>
            <Text style={styles.showWizardSubtitle}>
              Step {currentStep} of {totalSteps}: {stepTitles[currentStep - 1]}
            </Text>
          </View>

          {/* Progress Bar with Dots */}
          <View style={styles.showProgressContainer}>
            <View style={styles.showProgressBar}>
              <View
                style={[
                  styles.showProgressFill,
                  { width: `${(currentStep / totalSteps) * 100}%` }
                ]}
              />
            </View>
            <View style={styles.showProgressSteps}>
              {stepTitles.map((title, index) => (
                <View
                  key={index}
                  style={[
                    styles.showProgressDot,
                    index < currentStep && styles.showProgressDotActive,
                    index === currentStep - 1 && styles.showProgressDotCurrent
                  ]}
                >
                  <Text style={[
                    styles.showProgressDotText,
                    index < currentStep && styles.showProgressDotTextActive
                  ]}>
                    {index + 1}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* Step Content */}
          <View style={styles.showStepContainer}>

            {currentStep === 1 && renderVenueStep()}
            {currentStep === 2 && renderLineupStep()}
            {currentStep === 3 && renderDateTimeStep()}
            {currentStep === 4 && (
              <>
                {renderReviewStep()}
                {renderSubmitStep()}
              </>
            )}
          </View>

          {/* Navigation Footer */}
          {currentStep < 4 && (
            <View style={styles.showNavFooter}>
              <TouchableOpacity
                style={[
                  styles.showNavButton,
                  styles.showNavButtonPrimary,
                  !canProceedFromStep(currentStep) && styles.showNavButtonDisabled
                ]}
                onPress={nextStep}
                disabled={!canProceedFromStep(currentStep)}
              >
                <Text style={styles.showNavButtonText}>
                  Continue
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </LinearGradient>
    );
  };

  // Step 1: Venue Selection
  const renderVenueStep = () => (
    <View style={styles.showStepContent}>
      {showVenue ? (
        <View style={styles.showSelectedCard}>
          <View style={styles.showSelectedHeader}>
            <View style={styles.showSelectedTitleRow}>
              <Ionicons name="checkmark-circle" size={16} color={colors.status.success} />
              <Text style={styles.showSelectedTitle}>Venue Selected</Text>
            </View>
            <TouchableOpacity style={styles.showChangeButton} onPress={() => setShowVenue(null)}>
              <Text style={styles.showChangeButtonText}>Change</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.showSelectedName}>{showVenue.venue_name}</Text>
          {showVenue.venue_address && (
            <Text style={styles.showSelectedAddress}>
              {typeof showVenue.venue_address === 'string'
                ? showVenue.venue_address
                : showVenue.venue_address.address || showVenue.venue_address.formatted_address || ''
              }
            </Text>
          )}
        </View>
      ) : (
        <View style={styles.showSearchContainer}>
          <Text style={styles.showSearchInstructions}>Search for a venue to host your show</Text>
          <TextInput
            style={styles.showTextInput}
            placeholder="Type venue name..."
            placeholderTextColor="rgba(255,255,255,0.5)"
            value={venueSearch}
            onChangeText={setVenueSearch}
          />
          {searchingVenues && (
            <View style={styles.showSearchLoading}>
              <ActivityIndicator size="small" color={colors.primary.magenta} />
              <Text style={styles.showSearchLoadingText}>Searching...</Text>
            </View>
          )}
          {venueResults.length === 0 && venueSearch.length >= 2 && !searchingVenues && (
            <View style={styles.showSearchEmpty}>
              <Text style={styles.showSearchEmptyText}>No venues found for "{venueSearch}"</Text>
            </View>
          )}
          {venueResults.map((venue) => (
            <TouchableOpacity
              key={venue.venue_id}
              style={styles.showResultCard}
              onPress={() => addVenue(venue)}
            >
              <View style={styles.showResultInfo}>
                <Text style={styles.showResultName}>{venue.venue_name}</Text>
                {venue.venue_address && (
                  <Text style={styles.showResultAddress}>
                    {typeof venue.venue_address === 'string'
                      ? venue.venue_address
                      : venue.venue_address.address || 'Address available'
                    }
                  </Text>
                )}
              </View>
              <View style={styles.showSelectButton}>
                <Text style={styles.showSelectButtonText}>Select</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );

  // Step 2: Lineup Building
  const renderLineupStep = () => (
    <View style={styles.showStepContent}>
      <Text style={styles.showSearchInstructions}>
        Add at least 2 performers (artists or bands)
      </Text>

      {/* Current Lineup */}
      {showMembers.length > 0 && (
        <View style={styles.showLineupList}>
          <Text style={styles.showLineupHeader}>Current Lineup ({showMembers.length})</Text>
          {showMembers.map((member, index) => (
            <View key={`lineup-${member.show_member_type}-${member.show_member_id}`} style={styles.showLineupCard}>
              <View style={styles.showLineupInfo}>
                <View style={[
                  styles.showPositionBadge,
                  member.show_member_position === 'headliner' && styles.showPositionBadgeHeadliner
                ]}>
                  {member.show_member_position === 'headliner' ? (
                    <Ionicons name="star" size={14} color="#fff" />
                  ) : (
                    <Text style={styles.showPositionText}>{index + 1}</Text>
                  )}
                </View>
                <View style={styles.showLineupDetails}>
                  <Text style={styles.showLineupName}>{member.show_member_name}</Text>
                  <View style={styles.showLineupTypeRow}>
                    <Ionicons
                      name={member.show_member_type === 'band' ? 'people-outline' : 'mic-outline'}
                      size={12}
                      color="rgba(255, 255, 255, 0.6)"
                    />
                    <Text style={styles.showLineupType}>
                      {member.show_member_type === 'band' ? 'Band' : 'Artist'}
                      {member.show_member_position === 'headliner' ? ' • Headliner' : ''}
                    </Text>
                  </View>
                </View>
              </View>
              <View style={styles.showLineupActions}>
                {index > 0 && (
                  <TouchableOpacity
                    style={styles.showMoveBtn}
                    onPress={() => moveShowMember(index, index - 1)}
                  >
                    <Text style={styles.showMoveBtnText}>↑</Text>
                  </TouchableOpacity>
                )}
                {index < showMembers.length - 1 && (
                  <TouchableOpacity
                    style={styles.showMoveBtn}
                    onPress={() => moveShowMember(index, index + 1)}
                  >
                    <Text style={styles.showMoveBtnText}>↓</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.showRemoveBtn}
                  onPress={() => removeShowMember(member.show_member_id)}
                >
                  <Text style={styles.showRemoveBtnText}>×</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Minimum members hint */}
      {showMembers.length < 2 && (
        <View style={styles.showMinHint}>
          <Text style={styles.showMinHintText}>
            Add {2 - showMembers.length} more performer{showMembers.length === 1 ? '' : 's'} to continue
          </Text>
        </View>
      )}

      {/* Add Performers Search */}
      <View style={styles.showAddPerformers}>
        <Text style={styles.showAddPerformersTitle}>Add Performers</Text>
        <TextInput
          style={styles.showTextInput}
          placeholder="Search artists and bands..."
          placeholderTextColor="rgba(255,255,255,0.5)"
          value={performerSearch}
          onChangeText={setPerformerSearch}
        />
        {searchingPerformers && (
          <View style={styles.showSearchLoading}>
            <ActivityIndicator size="small" color={colors.primary.magenta} />
            <Text style={styles.showSearchLoadingText}>Searching...</Text>
          </View>
        )}
        {performerResults.map((performer) => (
          <TouchableOpacity
            key={`${performer.type}-${performer.id}`}
            style={styles.showResultCard}
            onPress={() => addPerformerToShow(performer)}
          >
            <View style={styles.showResultInfo}>
              <Text style={styles.showResultName}>{performer.name}</Text>
              <View style={styles.showLineupTypeRow}>
                <Ionicons
                  name={performer.type === 'band' ? 'people-outline' : 'mic-outline'}
                  size={12}
                  color="rgba(255, 255, 255, 0.6)"
                />
                <Text style={styles.showResultType}>
                  {performer.type === 'band' ? 'Band' : 'Artist'}
                </Text>
              </View>
            </View>
            <View style={styles.showSelectButton}>
              <Text style={styles.showSelectButtonText}>+ Add</Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  // Step 3: Date & Time
  const renderDateTimeStep = () => (
    <View style={styles.showStepContent}>
      <Text style={styles.showSearchInstructions}>
        When would you like to have this show?
      </Text>

      <View style={styles.showDateTimeContainer}>
        {/* Date Picker */}
        <View style={styles.showDateInputSection}>
          <View style={[styles.showLineupTypeRow, styles.showDateTimeLabelRow]}>
            <Ionicons name="calendar-outline" size={14} color="#fff" />
            <Text style={styles.showDateTimeLabel}>Date</Text>
          </View>
          <TouchableOpacity
            style={styles.showPickerButton}
            onPress={() => setShowDatePicker(true)}
            activeOpacity={0.8}
          >
            <Text style={[
              styles.showPickerButtonText,
              !showDate && styles.showPickerButtonPlaceholder
            ]}>
              {showDate ? formatDisplayDate(selectedDate) : 'Tap to select date'}
            </Text>
            <Ionicons name="calendar-outline" size={20} color="rgba(255, 255, 255, 0.7)" />
          </TouchableOpacity>
        </View>

        {/* Time Picker */}
        <View style={styles.showTimeInputSection}>
          <View style={[styles.showLineupTypeRow, styles.showDateTimeLabelRow]}>
            <Ionicons name="time-outline" size={14} color="#fff" />
            <Text style={styles.showDateTimeLabel}>Time</Text>
          </View>
          <TouchableOpacity
            style={styles.showPickerButton}
            onPress={() => setShowTimePicker(true)}
            activeOpacity={0.8}
          >
            <Text style={[
              styles.showPickerButtonText,
              !showTime && styles.showPickerButtonPlaceholder
            ]}>
              {showTime ? formatDisplayTime(selectedTime) : 'Tap to select time'}
            </Text>
            <Ionicons name="time-outline" size={20} color="rgba(255, 255, 255, 0.7)" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Preview when both selected */}
      {showDate && showTime && (
        <View style={styles.showDatePreview}>
          <Text style={styles.showDatePreviewLabel}>Show scheduled for:</Text>
          <Text style={styles.showDatePreviewText}>
            {formatDisplayDate(selectedDate)}
          </Text>
          <Text style={styles.showDatePreviewTime}>
            at {formatDisplayTime(selectedTime)}
          </Text>
        </View>
      )}

      {/* Date Picker Modal/Component */}
      {showDatePicker && (
        Platform.OS === 'ios' ? (
          <Modal
            transparent
            animationType="slide"
            visible={showDatePicker}
            onRequestClose={() => setShowDatePicker(false)}
          >
            <View style={styles.pickerModalOverlay}>
              <View style={styles.pickerModalContent}>
                <View style={styles.pickerModalHeader}>
                  <Text style={styles.pickerModalTitle}>Select Date</Text>
                  <TouchableOpacity
                    style={styles.pickerModalDone}
                    onPress={() => setShowDatePicker(false)}
                  >
                    <Text style={styles.pickerModalDoneText}>Done</Text>
                  </TouchableOpacity>
                </View>
                <DateTimePicker
                  value={selectedDate}
                  mode="date"
                  display="spinner"
                  onChange={handleDateChange}
                  minimumDate={new Date()}
                  textColor="#000"
                  style={styles.iosPicker}
                />
              </View>
            </View>
          </Modal>
        ) : (
          <DateTimePicker
            value={selectedDate}
            mode="date"
            display="default"
            onChange={handleDateChange}
            minimumDate={new Date()}
          />
        )
      )}

      {/* Time Picker Modal/Component */}
      {showTimePicker && (
        Platform.OS === 'ios' ? (
          <Modal
            transparent
            animationType="slide"
            visible={showTimePicker}
            onRequestClose={() => setShowTimePicker(false)}
          >
            <View style={styles.pickerModalOverlay}>
              <View style={styles.pickerModalContent}>
                <View style={styles.pickerModalHeader}>
                  <Text style={styles.pickerModalTitle}>Select Time</Text>
                  <TouchableOpacity
                    style={styles.pickerModalDone}
                    onPress={() => setShowTimePicker(false)}
                  >
                    <Text style={styles.pickerModalDoneText}>Done</Text>
                  </TouchableOpacity>
                </View>
                <DateTimePicker
                  value={selectedTime}
                  mode="time"
                  display="spinner"
                  onChange={handleTimeChange}
                  textColor="#000"
                  style={styles.iosPicker}
                />
              </View>
            </View>
          </Modal>
        ) : (
          <DateTimePicker
            value={selectedTime}
            mode="time"
            display="default"
            onChange={handleTimeChange}
          />
        )
      )}
    </View>
  );

  // Step 4: Review
  const renderReviewStep = () => (
    <View style={styles.showStepContent}>
      <Text style={styles.showSearchInstructions}>
        Review your show details before creating
      </Text>

      {/* Venue Review */}
      <View style={styles.showReviewCard}>
        <View style={styles.showReviewLabelRow}>
          <Ionicons name="location-outline" size={13} color="rgba(255, 255, 255, 0.6)" />
          <Text style={styles.showReviewLabel}>Venue</Text>
        </View>
        <Text style={styles.showReviewValue}>{showVenue?.venue_name}</Text>
      </View>

      {/* Lineup Review */}
      <View style={styles.showReviewCard}>
        <View style={styles.showReviewLabelRow}>
          <Ionicons name="musical-notes-outline" size={13} color="rgba(255, 255, 255, 0.6)" />
          <Text style={styles.showReviewLabel}>Lineup ({showMembers.length} performers)</Text>
        </View>
        {showMembers.map((member, index) => (
          <View key={`review-${member.show_member_type}-${member.show_member_id}`} style={styles.showReviewMember}>
            {member.show_member_position === 'headliner' ? (
              <Ionicons name="star" size={14} color="#fff" style={styles.showReviewMemberIcon} />
            ) : (
              <Text style={styles.showReviewMemberIcon}>{index + 1}.</Text>
            )}
            <Text style={styles.showReviewMemberName}>{member.show_member_name}</Text>
            <Text style={styles.showReviewMemberType}>
              {member.show_member_type === 'band' ? 'Band' : 'Artist'}
            </Text>
          </View>
        ))}
      </View>

      {/* Date Review */}
      <View style={styles.showReviewCard}>
        <View style={styles.showReviewLabelRow}>
          <Ionicons name="calendar-outline" size={13} color="rgba(255, 255, 255, 0.6)" />
          <Text style={styles.showReviewLabel}>Date & Time</Text>
        </View>
        <Text style={styles.showReviewValue}>{showDate} at {showTime}</Text>
      </View>

      {/* Promoter Benefits */}
      <View style={styles.showPromoterInfo}>
        <View style={styles.showReviewLabelRow}>
          <Ionicons name="trending-up-outline" size={15} color="#fff" />
          <Text style={styles.showPromoterTitle}>Promoter Benefits</Text>
        </View>
        <Text style={styles.showPromoterText}>
          Building your promoter reputation with every show!
        </Text>
        <View style={styles.showPromoterUpgradeRow}>
          <Ionicons name="diamond-outline" size={13} color={colors.primary.magenta} />
          <Text style={styles.showPromoterUpgrade}>
            Promote 10 successful shows for a promoter upgrade!
          </Text>
        </View>
      </View>
    </View>
  );

  // Step 5: Submit
  const renderSubmitStep = () => (
    <View style={styles.showStepContent}>
      <View style={styles.showSubmitContainer}>
        <View style={styles.showSubmitIconBadge}>
          <Ionicons name="checkmark-done-outline" size={36} color="#fff" />
        </View>
        <Text style={styles.showSubmitTitle}>Send it to the venue</Text>
        <Text style={styles.showSubmitDescription}>
          The venue gets your request first and sets the ticket price. Once they say yes,
          every act is asked to confirm, and the show goes live when they all accept.
        </Text>

        <TouchableOpacity
          style={[
            styles.showCreateButton,
            showLoading && styles.showCreateButtonDisabled
          ]}
          onPress={handleCreateShow}
          disabled={showLoading}
        >
          {showLoading ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <>
              <Text style={styles.showCreateButtonText}>Send to Venue</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );

  // Main render logic
  const renderCurrentFlow = () => {
    switch (currentFlow) {
      case 'selection':
        return renderSelectionScreen();
      case 'band_wizard':
        return renderBandWizard();
      case 'show_wizard':
        return renderShowWizard();
      default:
        return renderSelectionScreen();
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        {renderCurrentFlow()}
      </KeyboardAvoidingView>

      {/* Song / sample upload, same form the artist profile uses */}
      <SongUploadForm
        visible={uploadKind !== null}
        kind={uploadKind ?? 'song'}
        artistData={currentArtist}
        onClose={() => setUploadKind(null)}
      />
      <PostComposer
        visible={postOpen}
        artistData={currentArtist}
        onClose={() => setPostOpen(false)}
      />
      <StillUploadForm
        visible={stillOpen}
        artistData={currentArtist}
        onClose={() => setStillOpen(false)}
      />
      <ShortUploadForm
        visible={shortOpen}
        artistData={currentArtist}
        onClose={() => setShortOpen(false)}
      />
      <DocUploadForm
        visible={docKind !== null}
        kind={docKind ?? 'score'}
        artistData={currentArtist}
        onClose={() => setDocKind(null)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.primary.deepPurple,
  },
  keyboardView: {
    flex: 1,
    padding: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#2a2882',
    textAlign: 'center',
    marginBottom: 30,
  },
  section: {
    marginBottom: 20,
  },
  membersSection: {
    flex: 1,
    marginBottom: 20,
  },
  selectedMembersContainer: {
    maxHeight: 120,
    marginBottom: 15,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 10,
  },
  input: {
    backgroundColor: '#f4f4f4',
    borderColor: '#fafafa',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 12,
    fontSize: 16,
  },
  memberItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#f8f8f8',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    fontSize: 16,
    color: '#333',
    fontWeight: '500',
  },
  creatorLabel: {
    color: '#2a2882',
    fontWeight: '600',
  },
  removeButton: {
    backgroundColor: '#ff4444',
    borderRadius: 12,
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  addMemberSection: {
    marginTop: 15,
  },
  searchInput: {
    backgroundColor: '#f4f4f4',
    borderColor: '#e0e0e0',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 12,
    fontSize: 16,
  },
  searchResultItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  addText: {
    fontSize: 20,
    color: '#2a2882',
    fontWeight: 'bold',
  },
  createButtonContainer: {
    paddingTop: 20,
  },
  createButton: {
    backgroundColor: '#2a2882',
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
  },
  createButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: '#f0f0f0',
    borderRadius: 8,
    padding: 4,
    marginBottom: 20,
  },
  toggleButton: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 6,
    alignItems: 'center',
  },
  toggleButtonActive: {
    backgroundColor: '#2a2882',
  },
  toggleButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#666',
  },
  toggleButtonTextActive: {
    color: '#fff',
  },
  // Wizard styles
  progressHeader: {
    backgroundColor: '#fff',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e9ecef',
  },
  progressContainer: {
    marginBottom: 15,
  },
  progressText: {
    fontSize: 12,
    color: '#6c757d',
    textAlign: 'center',
  },
  stepTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#2a2882',
    textAlign: 'center',
  },
  stepContent: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  stepContainer: {
    padding: 20,
    minHeight: 400,
  },
  searchInstructions: {
    fontSize: 16,
    color: '#6c757d',
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 22,
  },
  wizardInput: {
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#e9ecef',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#333', // Added text color
    marginBottom: 15,
  },
  selectedCard: {
    backgroundColor: '#e8f5e8',
    borderWidth: 2,
    borderColor: '#28a745',
    borderRadius: 12,
    padding: 20,
  },
  selectedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  selectedTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#155724',
  },
  selectedName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#155724',
    marginBottom: 5,
  },
  selectedAddress: {
    fontSize: 14,
    color: '#6c757d',
  },
  searchContainer: {
    flex: 1,
  },
  resultCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  resultInfo: {
    flex: 1,
  },
  resultName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  resultAddress: {
    fontSize: 12,
    color: '#6c757d',
  },
  resultType: {
    fontSize: 12,
    color: '#6c757d',
  },
  selectButton: {
    backgroundColor: '#2a2882',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  selectButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  currentLineup: {
    marginBottom: 20,
  },
  lineupHeader: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 10,
  },
  lineupCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderLeftWidth: 4,
    borderLeftColor: '#2a2882',
  },
  lineupInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  memberType: {
    fontSize: 12,
    color: '#6c757d',
  },
  lineupActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  moveBtn: {
    backgroundColor: '#6c757d',
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 4,
  },
  moveBtnText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  removeBtn: {
    backgroundColor: '#dc3545',
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  addPerformersSection: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
  },
  addPerformersTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  dateTimeInputContainer: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
  },
  dateInputSection: {
    marginBottom: 20,
  },
  timeInputSection: {
    marginBottom: 20,
  },
  dateTimeLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  dateTimeInput: {
    backgroundColor: '#f8f9fa',
    borderWidth: 2,
    borderColor: '#e9ecef',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: '#333', // Added text color
    marginBottom: 5,
  },
  inputHelper: {
    fontSize: 12,
    color: '#6c757d',
    fontStyle: 'italic',
  },
  datePreview: {
    backgroundColor: '#e8f5e8',
    borderRadius: 10,
    padding: 15,
    marginTop: 20,
    alignItems: 'center',
  },
  previewLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#155724',
    marginBottom: 5,
  },
  previewText: {
    fontSize: 16,
    color: '#155724',
    fontWeight: '600',
  },
  reviewSection: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 15,
  },
  reviewSectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2a2882',
    marginBottom: 8,
  },
  reviewText: {
    fontSize: 14,
    color: '#333',
    marginBottom: 4,
  },
  reviewNote: {
    fontSize: 12,
    color: '#6c757d',
    fontStyle: 'italic',
    marginTop: 8,
  },
  upgradeMessage: {
    fontSize: 14,
    color: '#ff00ff',
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 8,
  },
  submitContainer: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 30,
    alignItems: 'center',
  },
  submitTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#2a2882',
    textAlign: 'center',
    marginBottom: 15,
  },
  submitDescription: {
    fontSize: 16,
    color: '#6c757d',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 30,
  },
  finalSubmitButton: {
    backgroundColor: '#28a745',
    paddingHorizontal: 40,
    paddingVertical: 16,
    borderRadius: 25,
    shadowColor: '#28a745',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  finalSubmitButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
  },
  navigationFooter: {
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e9ecef',
    padding: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  nextButton: {
    backgroundColor: '#2a2882',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 25,
  },
  nextButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  changeButton: {
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#28a745',
  },
  changeButtonText: {
    color: '#28a745',
    fontSize: 12,
    fontWeight: '600',
  },
  positionBadge: {
    backgroundColor: '#2a2882',
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  positionText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  // Selection Screen Styles
  selectionScrollContainer: {
    flex: 1,
    backgroundColor: '#2a2882',
  },
  selectionContainer: {
    flex: 1,
    padding: spacing.xl,
    minHeight: '100%',
    justifyContent: 'center',
  },
  selectionTitle: {
    color: colors.text.primary,
    fontSize: fonts.size['2xl'],
    fontFamily: fonts.family.semiBold,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  selectionSubtitle: {
    color: colors.text.secondary,
    fontSize: fonts.size.base,
    fontFamily: fonts.family.regular,
    textAlign: 'center',
    marginBottom: spacing['3xl'],
  },
  optionsContainer: {
    gap: spacing.base,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background.card,
    borderRadius: borderRadius.lg,
    padding: spacing.base,
    borderWidth: 1,
    borderColor: colors.interactive.border,
  },
  optionIconBadge: {
    width: 48,
    height: 48,
    borderRadius: borderRadius.base,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.base,
  },
  optionTextGroup: {
    flex: 1,
    marginRight: spacing.sm,
  },
  optionTitle: {
    color: colors.text.primary,
    fontSize: fonts.size.lg,
    fontFamily: fonts.family.semiBold,
    marginBottom: 2,
  },
  optionDescription: {
    color: colors.text.secondary,
    fontSize: fonts.size.sm,
    fontFamily: fonts.family.regular,
    lineHeight: 18,
  },

  // Wizard Header Styles
  wizardHeader: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'center',
    marginBottom: 20,
    marginTop: 10,
  },
  backButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 20,
  },
  backButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },

  // New Wizard Styles - Following VenueAcceptanceWizard Pattern
  wizardScrollContainer: {
    flex: 1,
    backgroundColor: '#2a2882',
  },
  wizardContainer: {
    flex: 1,
    padding: 20,
    minHeight: '100%',
  },
  wizardTitle: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
    marginTop: 50,
  },
  wizardSubtitle: {
    color: '#fff',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 30,
  },
  progressIndicator: {
    marginBottom: 30,
  },
  progressBar: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    backgroundColor: '#ff00ff',
    height: '100%',
    borderRadius: 2,
  },
  wizardStepContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 15,
    padding: 20,
    marginBottom: 30,
  },
  wizardStepTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 20,
    textAlign: 'center',
  },
  inputContainer: {
    marginBottom: 20,
  },
  inputLabel: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  // Removed duplicate wizardInput style that had white text
  currentMembersContainer: {
    marginBottom: 20,
  },
  membersListTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 15,
    textAlign: 'center',
  },
  memberCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 10,
    padding: 15,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  memberCardInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  memberBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  memberBadgeText: {
    fontSize: 20,
  },
  memberDetails: {
    flex: 1,
  },
  memberCardName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  memberCardRole: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: 14,
  },
  removeMemberButton: {
    backgroundColor: 'rgba(220, 53, 69, 0.8)',
    width: 30,
    height: 30,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeMemberButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  searchSection: {
    marginTop: 10,
  },
  searchSectionTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
  },
  searchingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
  },
  searchingText: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 14,
    marginLeft: 8,
  },
  noResultsContainer: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  noResultsText: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 4,
  },
  noResultsSubtext: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 12,
    textAlign: 'center',
  },
  searchResultsContainer: {
    marginTop: 15,
  },
  searchResultsTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 10,
  },
  searchResultCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 10,
    padding: 15,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  searchResultInfo: {
    flex: 1,
  },
  searchResultName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  searchResultLabel: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: 14,
  },
  addMemberButton: {
    backgroundColor: '#ff00ff',
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addMemberButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  createBandSection: {
    alignItems: 'center',
  },
  createBandInfo: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 22,
  },
  wizardActionButton: {
    backgroundColor: '#ff00ff',
    paddingVertical: 15,
    paddingHorizontal: 30,
    borderRadius: 10,
    minWidth: 200,
  },
  wizardActionButtonDisabled: {
    backgroundColor: '#666',
    opacity: 0.6,
  },
  wizardActionButtonText: {
    color: '#fff',
    textAlign: 'center',
    fontSize: 16,
    fontWeight: 'bold',
  },
  wizardNavigation: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 20,
    paddingBottom: 30,
  },
  wizardNavButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    minWidth: 80,
  },
  wizardNextButton: {
    backgroundColor: '#ff00ff',
  },
  wizardNavButtonDisabled: {
    backgroundColor: '#666',
    opacity: 0.6,
  },
  wizardNavButtonText: {
    color: '#fff',
    textAlign: 'center',
    fontSize: 14,
    fontWeight: 'bold',
  },

  // ============================================
  // NEW BAND WIZARD STYLES
  // ============================================
  bandWizardGradient: {
    flex: 1,
  },
  bandWizardScroll: {
    flex: 1,
  },
  bandWizardScrollContent: {
    padding: spacing.lg,
    paddingBottom: 100,
  },
  bandWizardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
    marginTop: spacing.md,
  },
  bandWizardBackBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.lg,
  },
  bandWizardBackText: {
    color: '#fff',
    fontSize: fonts.size.sm,
    fontWeight: '600',
  },
  bandWizardTitleSection: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  bandWizardIconBadge: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  bandWizardTitle: {
    fontSize: fonts.size['2xl'],
    fontWeight: 'bold',
    color: '#fff',
    fontFamily: fonts.family.display,
    marginBottom: spacing.xs,
  },
  bandWizardSubtitle: {
    fontSize: fonts.size.md,
    color: 'rgba(255, 255, 255, 0.8)',
    fontFamily: fonts.family.regular,
  },

  // Progress Indicator
  bandProgressContainer: {
    marginBottom: spacing.xl,
  },
  bandProgressBar: {
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 2,
    marginBottom: spacing.md,
    overflow: 'hidden',
  },
  bandProgressFill: {
    height: '100%',
    backgroundColor: colors.primary.magenta,
    borderRadius: 2,
  },
  bandProgressSteps: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
  },
  bandProgressDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bandProgressDotActive: {
    backgroundColor: colors.primary.magenta,
  },
  bandProgressDotCurrent: {
    backgroundColor: '#fff',
    borderWidth: 3,
    borderColor: colors.primary.magenta,
  },
  bandProgressDotText: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: fonts.size.sm,
    fontWeight: 'bold',
  },
  bandProgressDotTextActive: {
    color: '#fff',
  },

  // Step Container
  bandStepContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  bandStepContent: {
    // Container for step content
  },

  // Band Details Step (Step 1)
  bandInputGroup: {
    marginBottom: spacing.lg,
  },
  bandInputLabel: {
    color: '#fff',
    fontSize: fonts.size.md,
    fontWeight: '600',
    marginBottom: spacing.sm,
    fontFamily: fonts.family.semiBold,
  },
  bandTextInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: borderRadius.base,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: fonts.size.base,
    color: '#fff',
    fontFamily: fonts.family.regular,
  },
  bandInputHint: {
    color: colors.status.warning,
    fontSize: fonts.size.sm,
    marginTop: spacing.xs,
  },
  bandTipBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary.magenta,
  },
  bandTipTitle: {
    color: '#fff',
    fontSize: fonts.size.sm,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  bandTipText: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: fonts.size.sm,
    marginBottom: spacing.xs,
  },

  // Band Members Step (Step 2)
  bandMembersList: {
    marginBottom: spacing.lg,
  },
  bandMembersHeader: {
    color: '#fff',
    fontSize: fonts.size.md,
    fontWeight: '600',
    marginBottom: spacing.md,
    fontFamily: fonts.family.semiBold,
  },
  bandMemberCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bandMemberInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  bandMemberBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  bandMemberBadgeCreator: {
    backgroundColor: colors.primary.magenta,
  },
  bandMemberDetails: {
    flex: 1,
  },
  bandMemberName: {
    color: '#fff',
    fontSize: fonts.size.base,
    fontWeight: '600',
    marginBottom: 2,
  },
  bandCreatorRoleInput: {
    color: '#fff',
    fontSize: 14,
    marginTop: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    backgroundColor: 'rgba(255,255,255,0.06)',
    minWidth: 180,
  },
  bandMemberRole: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: fonts.size.sm,
  },
  bandMemberRemove: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(220, 53, 69, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bandMemberRemoveText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },

  // Search Section
  bandSearchSection: {
    marginTop: spacing.md,
  },
  bandSearchTitle: {
    color: '#fff',
    fontSize: fonts.size.md,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  bandSearchLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
  },
  bandSearchLoadingText: {
    color: 'rgba(255, 255, 255, 0.7)',
    marginLeft: spacing.sm,
    fontSize: fonts.size.sm,
  },
  bandSearchEmpty: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  bandSearchEmptyText: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: fonts.size.sm,
    textAlign: 'center',
  },
  bandSearchResults: {
    marginTop: spacing.md,
  },
  bandSearchResultCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  bandSearchResultInfo: {
    flex: 1,
  },
  bandSearchResultName: {
    color: '#fff',
    fontSize: fonts.size.base,
    fontWeight: '600',
  },
  bandSearchResultType: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: fonts.size.sm,
  },
  bandSearchResultAdd: {
    backgroundColor: colors.primary.magenta,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.base,
  },
  bandSearchResultAddText: {
    color: '#fff',
    fontSize: fonts.size.sm,
    fontWeight: '600',
  },
  bandMinMembersHint: {
    backgroundColor: 'rgba(255, 193, 7, 0.15)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 193, 7, 0.3)',
  },
  bandMinMembersText: {
    color: colors.status.warning,
    fontSize: fonts.size.sm,
    textAlign: 'center',
    fontWeight: '500',
  },

  // Review Step (Step 3)
  bandReviewCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  bandReviewLabel: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: fonts.size.sm,
    marginBottom: spacing.xs,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  bandReviewValue: {
    color: '#fff',
    fontSize: fonts.size.xl,
    fontWeight: 'bold',
    fontFamily: fonts.family.display,
  },
  bandReviewMember: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  bandReviewMemberIcon: {
    marginRight: spacing.sm,
  },
  bandReviewMemberName: {
    flex: 1,
    color: '#fff',
    fontSize: fonts.size.base,
  },
  bandReviewMemberRole: {
    color: 'rgba(255, 255, 255, 0.5)',
    fontSize: fonts.size.sm,
  },
  bandReviewInfo: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    marginBottom: spacing.lg,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary.magenta,
  },
  bandReviewInfoTitle: {
    color: '#fff',
    fontSize: fonts.size.md,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  bandReviewInfoText: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: fonts.size.sm,
    marginBottom: spacing.xs,
    lineHeight: 20,
  },
  bandCreateButton: {
    backgroundColor: colors.status.success,
    borderRadius: borderRadius.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    shadowColor: colors.status.success,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  bandCreateButtonDisabled: {
    opacity: 0.6,
  },
  bandCreateButtonText: {
    color: '#fff',
    fontSize: fonts.size.lg,
    fontWeight: 'bold',
    fontFamily: fonts.family.bold,
  },
  bandCreateButtonSubtext: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: fonts.size.sm,
    marginTop: spacing.xs,
  },

  // Navigation Footer
  bandNavFooter: {
    paddingTop: spacing.md,
  },
  bandNavButton: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: borderRadius.base,
    alignItems: 'center',
  },
  bandNavButtonPrimary: {
    backgroundColor: colors.primary.magenta,
  },
  bandNavButtonDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    opacity: 0.6,
  },
  bandNavButtonText: {
    color: '#fff',
    fontSize: fonts.size.base,
    fontWeight: 'bold',
  },

  // ============================================
  // POLISHED SHOW WIZARD STYLES
  // ============================================
  showWizardGradient: {
    flex: 1,
  },
  showWizardScroll: {
    flex: 1,
  },
  showWizardScrollContent: {
    flexGrow: 1, // gradient fills the screen even when a step is short
    padding: spacing.lg,
    paddingBottom: 100,
  },
  showWizardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
    marginTop: spacing.md,
  },
  showWizardBackBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.lg,
  },
  showWizardBackText: {
    color: '#fff',
    fontSize: fonts.size.sm,
    fontWeight: '600',
  },
  showWizardTitleSection: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  showWizardIconBadge: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  showWizardTitle: {
    fontSize: fonts.size['2xl'],
    fontWeight: 'bold',
    color: '#fff',
    fontFamily: fonts.family.display,
    marginBottom: spacing.xs,
  },
  showWizardSubtitle: {
    fontSize: fonts.size.md,
    color: 'rgba(255, 255, 255, 0.8)',
    fontFamily: fonts.family.regular,
  },

  // Show Progress Indicator
  showProgressContainer: {
    marginBottom: spacing.xl,
  },
  showProgressBar: {
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 2,
    marginBottom: spacing.md,
    overflow: 'hidden',
  },
  showProgressFill: {
    height: '100%',
    backgroundColor: colors.primary.magenta,
    borderRadius: 2,
  },
  showProgressSteps: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
  },
  showProgressDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  showProgressDotActive: {
    backgroundColor: colors.primary.magenta,
  },
  showProgressDotCurrent: {
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: colors.primary.magenta,
  },
  showProgressDotText: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: fonts.size.xs,
    fontWeight: 'bold',
  },
  showProgressDotTextActive: {
    color: '#fff',
  },

  // Show Step Container
  showStepContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  showStepTitle: {
    color: '#fff',
    fontSize: fonts.size.lg,
    fontWeight: 'bold',
    marginBottom: spacing.lg,
    textAlign: 'center',
    fontFamily: fonts.family.semiBold,
  },

  // Show Navigation Footer
  showNavFooter: {
    paddingTop: spacing.md,
  },
  showNavButton: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: borderRadius.base,
    alignItems: 'center',
  },
  showNavButtonPrimary: {
    backgroundColor: colors.primary.magenta,
  },
  showNavButtonDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    opacity: 0.6,
  },
  showNavButtonText: {
    color: '#fff',
    fontSize: fonts.size.base,
    fontWeight: 'bold',
  },

  // Show Step Content Styles
  showStepContent: {
    // Container for step content
  },
  showSearchContainer: {
    // Search container
  },
  showSearchInstructions: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: fonts.size.md,
    textAlign: 'center',
    marginBottom: spacing.lg,
    lineHeight: 22,
  },
  showTextInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: borderRadius.base,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: fonts.size.base,
    color: '#fff',
    marginBottom: spacing.md,
  },
  showSearchLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
  },
  showSearchLoadingText: {
    color: 'rgba(255, 255, 255, 0.7)',
    marginLeft: spacing.sm,
    fontSize: fonts.size.sm,
  },
  showSearchEmpty: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  showSearchEmptyText: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: fonts.size.sm,
    textAlign: 'center',
  },

  // Selected Venue Card
  showSelectedCard: {
    backgroundColor: 'rgba(40, 167, 69, 0.2)',
    borderWidth: 2,
    borderColor: colors.status.success,
    borderRadius: borderRadius.base,
    padding: spacing.md,
  },
  showSelectedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  showSelectedTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  showSelectedTitle: {
    color: colors.status.success,
    fontSize: fonts.size.md,
    fontWeight: '600',
  },
  showChangeButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.base,
  },
  showChangeButtonText: {
    color: '#fff',
    fontSize: fonts.size.sm,
    fontWeight: '600',
  },
  showSelectedName: {
    color: '#fff',
    fontSize: fonts.size.lg,
    fontWeight: 'bold',
  },
  showSelectedAddress: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: fonts.size.sm,
    marginTop: spacing.xs,
  },

  // Result Cards
  showResultCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  showResultInfo: {
    flex: 1,
  },
  showResultName: {
    color: '#fff',
    fontSize: fonts.size.base,
    fontWeight: '600',
  },
  showResultAddress: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: fonts.size.sm,
    marginTop: 2,
  },
  showResultType: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: fonts.size.sm,
  },
  showSelectButton: {
    backgroundColor: colors.primary.magenta,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.base,
  },
  showSelectButtonText: {
    color: '#fff',
    fontSize: fonts.size.sm,
    fontWeight: '600',
  },

  // Lineup Styles
  showLineupList: {
    marginBottom: spacing.lg,
  },
  showLineupHeader: {
    color: '#fff',
    fontSize: fonts.size.md,
    fontWeight: '600',
    marginBottom: spacing.md,
  },
  showLineupCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderLeftWidth: 3,
    borderLeftColor: colors.primary.magenta,
  },
  showLineupInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  showPositionBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  showPositionBadgeHeadliner: {
    backgroundColor: colors.primary.magenta,
  },
  showPositionText: {
    color: '#fff',
    fontSize: fonts.size.sm,
    fontWeight: 'bold',
  },
  showLineupDetails: {
    flex: 1,
  },
  showLineupName: {
    color: '#fff',
    fontSize: fonts.size.base,
    fontWeight: '600',
  },
  showLineupTypeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  showLineupType: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: fonts.size.sm,
  },
  showLineupActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  showMoveBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 4,
  },
  showMoveBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  showRemoveBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(220, 53, 69, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  showRemoveBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  showMinHint: {
    backgroundColor: 'rgba(255, 193, 7, 0.15)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 193, 7, 0.3)',
  },
  showMinHintText: {
    color: colors.status.warning,
    fontSize: fonts.size.sm,
    textAlign: 'center',
    fontWeight: '500',
  },
  showAddPerformers: {
    marginTop: spacing.md,
  },
  showAddPerformersTitle: {
    color: '#fff',
    fontSize: fonts.size.md,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },

  // Date/Time Styles
  showDateTimeContainer: {
    // Container
  },
  showDateInputSection: {
    marginBottom: spacing.lg,
  },
  showTimeInputSection: {
    marginBottom: spacing.md,
  },
  showDateTimeLabelRow: {
    marginBottom: spacing.sm,
  },
  showDateTimeLabel: {
    color: '#fff',
    fontSize: fonts.size.md,
    fontWeight: '600',
  },
  showInputHelper: {
    color: 'rgba(255, 255, 255, 0.5)',
    fontSize: fonts.size.sm,
    fontStyle: 'italic',
    marginTop: -spacing.sm,
  },
  showDatePreview: {
    backgroundColor: 'rgba(40, 167, 69, 0.2)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    marginTop: spacing.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.status.success,
  },
  showDatePreviewLabel: {
    color: colors.status.success,
    fontSize: fonts.size.sm,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  showDatePreviewText: {
    color: '#fff',
    fontSize: fonts.size.lg,
    fontWeight: 'bold',
  },
  showDatePreviewTime: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: fonts.size.md,
    marginTop: spacing.xs,
  },

  // Picker Button Styles
  showPickerButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: borderRadius.base,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  showPickerButtonText: {
    color: '#fff',
    fontSize: fonts.size.base,
    flex: 1,
  },
  showPickerButtonPlaceholder: {
    color: 'rgba(255, 255, 255, 0.5)',
  },

  // Picker Modal Styles (iOS)
  pickerModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  pickerModalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    paddingBottom: 30,
  },
  pickerModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  pickerModalTitle: {
    fontSize: fonts.size.lg,
    fontWeight: '600',
    color: '#333',
  },
  pickerModalDone: {
    backgroundColor: colors.primary.magenta,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.base,
  },
  pickerModalDoneText: {
    color: '#fff',
    fontSize: fonts.size.base,
    fontWeight: '600',
  },
  iosPicker: {
    height: 200,
  },

  // Review Styles
  showReviewCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  showReviewLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  showReviewLabel: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: fonts.size.sm,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  showReviewValue: {
    color: '#fff',
    fontSize: fonts.size.lg,
    fontWeight: 'bold',
  },
  showReviewMember: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  showReviewMemberIcon: {
    color: '#fff',
    fontSize: fonts.size.sm,
    width: 24,
  },
  showReviewMemberName: {
    flex: 1,
    color: '#fff',
    fontSize: fonts.size.base,
  },
  showReviewMemberType: {
    color: 'rgba(255, 255, 255, 0.5)',
    fontSize: fonts.size.sm,
  },
  showPromoterInfo: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary.magenta,
  },
  showPromoterTitle: {
    color: '#fff',
    fontSize: fonts.size.md,
    fontWeight: '600',
  },
  showPromoterText: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: fonts.size.sm,
    marginBottom: spacing.xs,
  },
  showPromoterUpgradeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  showPromoterUpgrade: {
    color: colors.primary.magenta,
    fontSize: fonts.size.sm,
    fontWeight: '600',
    flex: 1,
  },

  // Submit Step Styles
  showSubmitContainer: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  showSubmitIconBadge: {
    width: 72,
    height: 72,
    borderRadius: borderRadius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  showSubmitTitle: {
    color: '#fff',
    fontSize: fonts.size.xl,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: spacing.md,
    fontFamily: fonts.family.display,
  },
  showSubmitDescription: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: fonts.size.md,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: spacing.lg,
  },
  showSubmitSummary: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: borderRadius.base,
    padding: spacing.md,
    marginBottom: spacing.xl,
    width: '100%',
  },
  showSubmitSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  showSubmitSummaryText: {
    color: '#fff',
    fontSize: fonts.size.base,
    textAlign: 'center',
  },
  showCreateButton: {
    backgroundColor: colors.status.success,
    borderRadius: borderRadius.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    shadowColor: colors.status.success,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
    width: '100%',
  },
  showCreateButtonDisabled: {
    opacity: 0.6,
  },
  showCreateButtonText: {
    color: '#fff',
    fontSize: fonts.size.lg,
    fontWeight: 'bold',
    fontFamily: fonts.family.bold,
  },
  showCreateButtonSubtext: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: fonts.size.sm,
    marginTop: spacing.xs,
  },
});

export default Create;