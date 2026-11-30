import React, { useEffect, useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  ScrollView, 
  Dimensions,
  ActivityIndicator,
  RefreshControl,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../App';
import { supabase } from '../lib/supabase';
import { notificationService } from '../services/notificationService';
import { albumService } from '../services/albumService';
import { backlinesService } from '../services/backlinesService';
import { useMusicPlayer, Song } from './player';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

interface Notification {
  notification_id: string;
  notification_type: string;
  notification_recipient: string;
  notification_sender: string | null;
  notification_title: string;
  notification_message: string;
  notification_data: any;
  is_read: boolean;
  action_required: boolean;
  expires_at: string | null;
  created_at: string;
  sender_name?: string;
}

interface NotificationsPageProps {
  onClose?: () => void;
}

const NotificationsPage: React.FC<NotificationsPageProps> = ({ onClose }) => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  // Venue's archived show requests (and how many upvotes each has)
  const [showArchived, setShowArchived] = useState(false);
  const [archiveVotes, setArchiveVotes] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const { playSong } = useMusicPlayer();

  useEffect(() => {
    getCurrentUser();
    fetchNotifications();
  }, []);

  const getCurrentUser = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        setCurrentUser(session.user);
      }
    } catch (error) {
      console.error('Error getting current user:', error);
    }
  };

  const fetchNotifications = async () => {
    try {
      setLoading(true);
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session?.user) {
        console.log('No authenticated user found');
        return;
      }

      // Get current user's artist_id(s) since notifications are sent to artist_id
      const { data: artistData } = await supabase
        .from('artists')
        .select('artist_id')
        .eq('spotter_id', session.user.id);
      
      const artistIds = artistData?.map(artist => artist.artist_id) || [];
      
      // Build query to fetch notifications
      let query = supabase
        .from('notifications')
        .select('*');
      
      if (artistIds.length > 0) {
        // User has artist profiles, check both spotter_id and artist_id(s)
        query = query.or(`notification_recipient.eq.${session.user.id},notification_recipient.in.(${artistIds.join(',')})`);
      } else {
        // User has no artist profiles, only check spotter_id
        query = query.eq('notification_recipient', session.user.id);
      }
      
      const { data, error } = await query.order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching notifications:', error);
        return;
      }

      // Process notifications to include sender name
      const processedNotifications = await Promise.all((data || []).map(async (notification) => {
        let sender_name = 'Unknown User';
        
        if (notification.notification_sender) {
          // Try to get sender name from artists table first
          const { data: artistData } = await supabase
            .from('artists')
            .select('artist_name')
            .eq('artist_id', notification.notification_sender)
            .single();
          
          if (artistData?.artist_name) {
            sender_name = artistData.artist_name;
          } else {
            // If not found in artists, try spotters table
            const { data: spotterData } = await supabase
              .from('spotters')
              .select('full_name')
              .eq('id', notification.notification_sender)
              .single();
            
            if (spotterData?.full_name) {
              sender_name = spotterData.full_name;
            }
          }
        }
        
        return {
          ...notification,
          sender_name
        };
      }));

      setNotifications(processedNotifications);
    } catch (error) {
      console.error('Error in fetchNotifications:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const markAsRead = async (notificationId: string) => {
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('notification_id', notificationId);

      if (error) {
        console.error('Error marking notification as read:', error);
        return;
      }

      // Update local state
      setNotifications(prev => 
        prev.map(notification => 
          notification.notification_id === notificationId 
            ? { ...notification, is_read: true }
            : notification
        )
      );
    } catch (error) {
      console.error('Error in markAsRead:', error);
    }
  };

  const markAllAsRead = async () => {
    try {
      if (!currentUser) return;

      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('notification_recipient', currentUser.id)
        .eq('is_read', false);

      if (error) {
        console.error('Error marking all notifications as read:', error);
        return;
      }

      // Update local state
      setNotifications(prev => 
        prev.map(notification => ({ ...notification, is_read: true }))
      );
    } catch (error) {
      console.error('Error in markAllAsRead:', error);
    }
  };

  // Handle artist show invitation acceptance
  // Acts answer a venue-confirmed show in one server call. One band member answers for the band.
  // The show goes live when every act has accepted.
  const respondToShowInvite = async (notification: Notification, accept: boolean) => {
    const showId = notification.notification_data?.show_id;
    if (!showId) {
      Alert.alert('Error', 'Invalid show invitation');
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('respond_show_invite', { p_show_id: showId, p_accept: accept });
      if (error) throw error;
      Alert.alert(
        data === 'active' ? 'Show is live!' : accept ? "You're confirmed" : 'Declined',
        data === 'active'
          ? 'Everyone confirmed. The show is now live.'
          : accept
            ? "You've agreed to play this show. It goes live once every act confirms."
            : "The promoter will be told you can't make it."
      );
      fetchNotifications();
    } catch (error: any) {
      console.error('Error responding to show invitation:', error);
      Alert.alert('Error', error?.message || 'Could not update the invitation');
    } finally {
      setLoading(false);
    }
  };

  const confirmDeclineShow = (notification: Notification) => {
    Alert.alert("Can't make it?", 'The promoter will be told so they can find another act.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Decline', style: 'destructive', onPress: () => respondToShowInvite(notification, false) },
    ]);
  };

  const handleArtistShowInvitationAccept = (notification: Notification) => respondToShowInvite(notification, true);

  // Handle artist show invitation rejection
  const handleArtistShowInvitationReject = (notification: Notification) => confirmDeclineShow(notification);

  const onRefresh = () => {
    setRefreshing(true);
    fetchNotifications();
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffInHours = (now.getTime() - date.getTime()) / (1000 * 60 * 60);

    if (diffInHours < 1) {
      const diffInMinutes = Math.floor(diffInHours * 60);
      return `${diffInMinutes}m ago`;
    } else if (diffInHours < 24) {
      return `${Math.floor(diffInHours)}h ago`;
    } else {
      const diffInDays = Math.floor(diffInHours / 24);
      return `${diffInDays}d ago`;
    }
  };


  // Accept/decline is one server call: it updates the band, clears the request and tells the band creator.
  const respondToBandInvite = async (notification: Notification, accept: boolean) => {
    const bandId = notification.notification_data?.band_id;
    if (!bandId) {
      Alert.alert('Error', 'Invalid band invitation');
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.rpc('respond_band_invite', { p_band_id: bandId, p_accept: accept });
      if (error) throw error;
      Alert.alert(
        accept ? "You're in!" : 'Declined',
        accept
          ? `You're now a member of ${notification.notification_data?.band_name ?? 'the band'}.`
          : 'You were removed from this band.'
      );
      fetchNotifications();
    } catch (error: any) {
      console.error('Error responding to band invitation:', error);
      Alert.alert('Error', error?.message || 'Could not update the invitation');
    } finally {
      setLoading(false);
    }
  };

  const handleBandInvitationAccept = (notification: Notification) => respondToBandInvite(notification, true);

  const handleBandInvitationReject = (notification: Notification) => {
    Alert.alert('Decline?', "You won't be listed as a member of this band.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Decline', style: 'destructive', onPress: () => respondToBandInvite(notification, false) },
    ]);
  };

  const handleSongRequestAccept = async (notification: Notification) => {
    try {
      if (!notification.notification_data?.song_id) {
        Alert.alert('Error', 'Invalid song request');
        return;
      }

      setLoading(true);

      // Get the song data
      const { data: songData, error: songError } = await supabase
        .from('songs')
        .select('*')
        .eq('song_id', notification.notification_data.song_id)
        .single();

      if (songError || !songData) {
        Alert.alert('Error', 'Could not find song information');
        return;
      }

      // Get the band data to access band_members
      const { data: bandData, error: bandError } = await supabase
        .from('bands')
        .select('band_members')
        .eq('band_id', songData.band_id)
        .single();

      if (bandError || !bandData) {
        Alert.alert('Error', 'Could not find band information');
        return;
      }

      // Update song_consensus to accept
      const updatedConsensus = songData.song_consensus.map((member: any) => {
        if (member.member === notification.notification_recipient) {
          return { ...member, accepted: true };
        }
        return member;
      });

      // Check if all members have accepted
      const allAccepted = updatedConsensus.every((member: any) => member.accepted);

      // Update the song
      const { error: updateError } = await supabase
        .from('songs')
        .update({ 
          song_consensus: updatedConsensus,
          song_approved: allAccepted,
          song_status: allAccepted ? 'active' : 'pending'
        })
        .eq('song_id', notification.notification_data.song_id);

      if (updateError) {
        Alert.alert('Error', 'Could not update song status');
        return;
      }

      // If all members approved, send activation notifications
      if (allAccepted) {
        console.log('🎵 All members approved! Sending activation notifications...');
        
        // Send song activation notifications to all band members
        for (const memberArtistId of bandData.band_members) {
          try {
            await notificationService.createNotification({
              notification_type: 'song_approved',
              notification_recipient: memberArtistId,
              notification_sender: songData.uploader_id,
              notification_title: 'Song Activated!',
              notification_message: `"${songData.song_title}" has been approved by all members and is now live!`,
              notification_data: {
                song_id: songData.song_id,
                song_title: songData.song_title,
                band_id: songData.band_id,
                band_name: notification.notification_data.band_name
              },
              is_read: false,
              action_required: false,
            });
          } catch (notifError) {
            console.error('Failed to send activation notification:', notifError);
          }
        }
        
        Alert.alert('Success', `"${songData.song_title}" is now active and available to everyone!`);
      } else {
        Alert.alert('Approved', 'Your approval has been recorded. Waiting for other members to approve.');
      }

      // Mark notification as not requiring action
      await supabase
        .from('notifications')
        .update({ action_required: false, is_read: true })
        .eq('notification_id', notification.notification_id);

      // Send approval notifications to other band members
      const { data: artistData } = await supabase
        .from('artists')
        .select('artist_name')
        .eq('artist_id', notification.notification_recipient)
        .single();

      const approverName = artistData?.artist_name || 'A member';

      // Send notifications to all band members
      for (const memberArtistId of bandData.band_members) {
        if (memberArtistId !== notification.notification_recipient) {
          await notificationService.createSongApprovalNotification(
            notification.notification_recipient,
            approverName,
            memberArtistId,
            notification.notification_data.song_id,
            notification.notification_data.song_title,
            notification.notification_data.band_id,
            notification.notification_data.band_name
          );
        }
      }

      if (allAccepted) {
        Alert.alert('Success', 'Song approved! The song is now live for the band.');
      } else {
        Alert.alert('Success', 'You approved the song. Waiting for other members to approve.');
      }

      fetchNotifications(); // Refresh the list
    } catch (error) {
      console.error('Error approving song request:', error);
      Alert.alert('Error', 'Could not approve song');
    } finally {
      setLoading(false);
    }
  };

  const handleSongRequestReject = async (notification: Notification) => {
    try {
      if (!notification.notification_data?.song_id) {
        Alert.alert('Error', 'Invalid song request');
        return;
      }

      Alert.alert(
        'Reject Song',
        'Are you sure you want to reject this song?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Reject',
            style: 'destructive',
            onPress: async () => {
              setLoading(true);

              // Mark notification as not requiring action
              await supabase
                .from('notifications')
                .update({ action_required: false, is_read: true })
                .eq('notification_id', notification.notification_id);

              // Get rejecting artist's info
              const { data: artistData } = await supabase
                .from('artists')
                .select('artist_name')
                .eq('artist_id', notification.notification_recipient)
                .single();

              const rejecterName = artistData?.artist_name || 'A member';

              // Send rejection notification to song uploader
              await notificationService.createSongRejectionNotification(
                notification.notification_recipient,
                rejecterName,
                notification.notification_sender!,
                notification.notification_data.song_id,
                notification.notification_data.song_title,
                notification.notification_data.band_id,
                notification.notification_data.band_name
              );

              // Optionally, you could delete the song or mark it as rejected
              // For now, we'll just leave it unapproved

              Alert.alert('Success', 'You have rejected the song');
              fetchNotifications();
              setLoading(false);
            },
          },
        ]
      );
    } catch (error) {
      console.error('Error rejecting song request:', error);
      Alert.alert('Error', 'Could not reject song');
      setLoading(false);
    }
  };

  const handleSongPreview = async (notification: Notification) => {
    try {
      const songData = notification.notification_data;
      if (!songData?.song_file) {
        Alert.alert('Error', 'Song file not available for preview');
        return;
      }

      // Create a song object for the player
      const song: Song = {
        song_id: songData.song_id,
        song_title: songData.song_title,
        song_file: songData.song_file,
        song_image: songData.song_image,
        song_price: '0', // Preview is free
        artist_id: notification.notification_sender,
        spotter_id: notification.notification_sender,
        song_status: 'pending',
        song_approved: false,
        song_type: 'band', // This is a band song
        band_id: songData.band_id
      };

      // Play the song
      playSong(song, [song]);
      
      // Show a success message
      Alert.alert('Playing Preview', `Now playing "${songData.song_title}" preview`);
    } catch (error) {
      console.error('Error playing song preview:', error);
      Alert.alert('Error', 'Failed to play song preview');
    }
  };



  // Handle band member show invitation accept
  const handleBandMemberShowInvitationAccept = (notification: Notification) => respondToShowInvite(notification, true);

  const handleBandMemberShowInvitationReject = (notification: Notification) => confirmDeclineShow(notification);

  const handleVenueShowInvitationAccept = async (notification: Notification) => {
    try {
      if (!notification.notification_data?.show_id) {
        Alert.alert('Error', 'Invalid show invitation');
        return;
      }

      // Close the notifications page first
      onClose();
      
      // Small delay to ensure the page closes before navigation
      setTimeout(() => {
        navigation.navigate('VenueAcceptanceWizard', {
          show_id: notification.notification_data.show_id
        });
      }, 100);

      // Mark notification as read
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('notification_id', notification.notification_id);

    } catch (error) {
      console.error('Error handling venue invitation:', error);
      Alert.alert('Error', 'Could not process invitation');
    }
  };

  // Venues don't reject promoted shows; they archive them quietly and can accept later.
  const handleVenueShowInvitationReject = (notification: Notification) => {
    const showId = notification.notification_data?.show_id;
    if (!showId) return;
    Alert.alert(
      'Archive this show?',
      "Nobody is notified. You can find it under Archived and accept it later, for example if it gets a lot of upvotes.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Archive',
          onPress: async () => {
            const { error } = await supabase.rpc('venue_archive_show', { p_show_id: showId });
            if (error) {
              Alert.alert('Error', error.message);
              return;
            }
            fetchNotifications();
          },
        },
      ]
    );
  };

  // Delete notification function
  const deleteNotification = async (notificationId: string) => {
    try {
      Alert.alert(
        'Delete Notification',
        'Are you sure you want to delete this notification?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              const { error } = await supabase
                .from('notifications')
                .delete()
                .eq('notification_id', notificationId);

              if (error) {
                console.error('Error deleting notification:', error);
                Alert.alert('Error', 'Could not delete notification');
                return;
              }

              // Update local state to remove the notification
              setNotifications(prev => 
                prev.filter(notification => notification.notification_id !== notificationId)
              );
            }
          }
        ]
      );
    } catch (error) {
      console.error('Error in deleteNotification:', error);
      Alert.alert('Error', 'Could not delete notification');
    }
  };

  // Handle band album consensus approve
  const handleAlbumConsensusApprove = async (notification: Notification) => {
    try {
      if (!notification.notification_data?.album_id) {
        Alert.alert('Error', 'Invalid album consensus notification');
        return;
      }

      setLoading(true);

      // Update album consensus via albumService
      // Use the artist_id from notification data, not the recipient (which is spotter_id)
      const artistId = notification.notification_data.recipient_artist_id || notification.notification_recipient;
      const result = await albumService.updateAlbumConsensus(
        notification.notification_data.album_id,
        artistId,
        true // approved
      );

      if (!result.success) {
        Alert.alert('Error', result.error || 'Failed to approve album');
        return;
      }

      // Mark notification as handled
      await supabase
        .from('notifications')
        .update({ action_required: false, is_read: true })
        .eq('notification_id', notification.notification_id);

      // Send approval notifications to other band members
      if (notification.notification_data?.band_id) {
        // Get band members
        const { data: bandData } = await supabase
          .from('bands')
          .select('band_members')
          .eq('band_id', notification.notification_data.band_id)
          .single();

        if (bandData?.band_members) {
          // Get approving artist's info
          const { data: artistData } = await supabase
            .from('artists')
            .select('artist_name')
            .eq('artist_id', artistId)
            .single();

          const approverName = artistData?.artist_name || 'A member';

          // Send notifications to all band members except the approver
          for (const memberArtistId of bandData.band_members) {
            if (memberArtistId !== artistId) {
              await notificationService.createAlbumApprovalNotification(
                artistId,
                approverName,
                memberArtistId,
                notification.notification_data.album_id,
                notification.notification_data.album_title,
                notification.notification_data.band_id,
                notification.notification_data.band_name
              );
            }
          }
        }
      }

      // Check if album is now active (all members approved)
      if (result.data?.album_status === 'active') {
        Alert.alert('Success', `Album "${notification.notification_data.album_title}" is now active and available for purchase!`);
      } else {
        Alert.alert('Success', 'Your approval has been recorded. Waiting for other band members to approve.');
      }

      fetchNotifications(); // Refresh the list
    } catch (error) {
      console.error('Error approving album consensus:', error);
      Alert.alert('Error', 'Could not approve album');
    } finally {
      setLoading(false);
    }
  };

  // Handle band album consensus reject
  const handleAlbumConsensusReject = async (notification: Notification) => {
    try {
      if (!notification.notification_data?.album_id) {
        Alert.alert('Error', 'Invalid album consensus notification');
        return;
      }

      Alert.alert(
        'Reject Album',
        'Are you sure you want to reject this album?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Reject',
            style: 'destructive',
            onPress: async () => {
              setLoading(true);

              // Update album consensus via albumService
              // Use the artist_id from notification data, not the recipient (which is spotter_id)
              const artistId = notification.notification_data.recipient_artist_id || notification.notification_recipient;
              const result = await albumService.updateAlbumConsensus(
                notification.notification_data.album_id,
                artistId,
                false // rejected
              );

              if (!result.success) {
                Alert.alert('Error', result.error || 'Failed to reject album');
                setLoading(false);
                return;
              }

              // Mark notification as handled
              await supabase
                .from('notifications')
                .update({ action_required: false, is_read: true })
                .eq('notification_id', notification.notification_id);

              // Get rejecting artist's info
              const { data: artistData } = await supabase
                .from('artists')
                .select('artist_name')
                .eq('artist_id', artistId)
                .single();

              const rejecterName = artistData?.artist_name || 'A member';

              // Send rejection notification to album uploader (if available in notification_data)
              if (notification.notification_sender) {
                await notificationService.createBandAlbumRejectedNotification(
                  artistId,
                  rejecterName,
                  notification.notification_sender,
                  notification.notification_data.album_title,
                  notification.notification_data.band_name
                );
              }

              // Also send rejection notification to other band members
              if (notification.notification_data?.band_id) {
                // Get band members
                const { data: bandData } = await supabase
                  .from('bands')
                  .select('band_members')
                  .eq('band_id', notification.notification_data.band_id)
                  .single();

                if (bandData?.band_members) {
                  // Send notifications to all band members except the rejecter
                  for (const memberArtistId of bandData.band_members) {
                    if (memberArtistId !== artistId && memberArtistId !== notification.notification_sender) {
                      await notificationService.createAlbumRejectionNotification(
                        artistId,
                        rejecterName,
                        memberArtistId,
                        notification.notification_data.album_id,
                        notification.notification_data.album_title,
                        notification.notification_data.band_id,
                        notification.notification_data.band_name
                      );
                    }
                  }
                }
              }

              Alert.alert('Success', 'You have rejected the album');
              fetchNotifications();
              setLoading(false);
            },
          },
        ]
      );
    } catch (error) {
      console.error('Error rejecting album consensus:', error);
      Alert.alert('Error', 'Could not reject album');
      setLoading(false);
    }
  };

  // Handle backline consensus approval
  const handleBacklineConsensusApprove = async (notification: Notification) => {
    try {
      if (!notification.notification_data?.show_id || !notification.notification_data?.band_id) {
        Alert.alert('Error', 'Invalid backline consensus notification');
        return;
      }

      setLoading(true);

      // Update backline consensus via backlinesService
      const artistId = notification.notification_data.recipient_artist_id || notification.notification_recipient;
      const result = await backlinesService.updateBacklineConsensus(
        notification.notification_data.show_id,
        notification.notification_data.band_id,
        artistId,
        true // approved
      );

      if (!result.success) {
        Alert.alert('Error', result.error || 'Failed to approve backline');
        return;
      }

      // Mark notification as handled
      await supabase
        .from('notifications')
        .update({ action_required: false, is_read: true })
        .eq('notification_id', notification.notification_id);

      Alert.alert('Success', 'You have approved the backline request!');
      
      // Refresh notifications
      await fetchNotifications();
    } catch (error) {
      console.error('Error approving backline consensus:', error);
      Alert.alert('Error', 'Could not approve backline');
    } finally {
      setLoading(false);
    }
  };

  // Handle backline consensus rejection
  const handleBacklineConsensusReject = async (notification: Notification) => {
    try {
      if (!notification.notification_data?.show_id || !notification.notification_data?.band_id) {
        Alert.alert('Error', 'Invalid backline consensus notification');
        return;
      }

      setLoading(true);

      // Update backline consensus via backlinesService
      const artistId = notification.notification_data.recipient_artist_id || notification.notification_recipient;
      const result = await backlinesService.updateBacklineConsensus(
        notification.notification_data.show_id,
        notification.notification_data.band_id,
        artistId,
        false // rejected
      );

      if (!result.success) {
        Alert.alert('Error', result.error || 'Failed to reject backline');
        return;
      }

      // Mark notification as handled
      await supabase
        .from('notifications')
        .update({ action_required: false, is_read: true })
        .eq('notification_id', notification.notification_id);

      Alert.alert('Declined', 'You have declined the backline request.');
      
      // Refresh notifications
      await fetchNotifications();
    } catch (error) {
      console.error('Error rejecting backline consensus:', error);
      Alert.alert('Error', 'Could not reject backline');
    } finally {
      setLoading(false);
    }
  };

  // Handle view show bill
  const handleViewShow = (notification: Notification) => {
    if (notification.notification_data?.show_id) {
      navigation.navigate('ShowBill', { show_id: notification.notification_data.show_id });
    }
  };

  const unreadCount = notifications.filter(n => !n.is_read).length;
  const isArchivedInvite = (n: Notification) =>
    n.notification_type === 'venue_show_invitation' && n.notification_data?.archived === true;
  const archivedInvites = notifications.filter(isArchivedInvite);
  const visibleNotifications = showArchived ? archivedInvites : notifications.filter(n => !isArchivedInvite(n));

  // Upvote counts for archived shows, so the venue can see which ones fans want
  useEffect(() => {
    const ids = archivedInvites.map(n => n.notification_data?.show_id).filter(Boolean);
    if (!showArchived || ids.length === 0) return;
    supabase.from('shows').select('show_id, show_voters').in('show_id', ids).then(({ data }) => {
      const counts: Record<string, number> = {};
      (data || []).forEach((r: any) => { counts[r.show_id] = Array.isArray(r.show_voters) ? r.show_voters.length : 0; });
      setArchiveVotes(counts);
    });
  }, [showArchived, notifications]);

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient
        colors={['#ff00ff', '#2a2882']}
        style={styles.header}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
      >
        <TouchableOpacity style={styles.backButton} onPress={onClose || (() => navigation.goBack())}>
          <Text style={styles.backButtonText}>←</Text>
        </TouchableOpacity>
        
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Notifications</Text>
          {unreadCount > 0 && (
            <Text style={styles.unreadCount}>({unreadCount} unread)</Text>
          )}
        </View>
        
        {unreadCount > 0 && (
          <TouchableOpacity style={styles.markAllButton} onPress={markAllAsRead}>
            <Text style={styles.markAllText}>Mark All Read</Text>
          </TouchableOpacity>
        )}
      </LinearGradient>

      <View style={styles.content}>
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#ff00ff" />
            <Text style={styles.loadingText}>Loading notifications...</Text>
          </View>
        ) : (
          <ScrollView
            style={styles.scrollView}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={['#ff00ff']}
              />
            }
          >
            {archivedInvites.length > 0 && (
              <TouchableOpacity
                onPress={() => setShowArchived(!showArchived)}
                style={{ paddingVertical: 12, paddingHorizontal: 16 }}
              >
                <Text style={{ color: '#2a2882', fontWeight: '700' }}>
                  {showArchived ? '← Back to notifications' : `Archived shows (${archivedInvites.length})`}
                </Text>
              </TouchableOpacity>
            )}
            {visibleNotifications.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyTitle}>No notifications yet</Text>
                <Text style={styles.emptyMessage}>
                  When you receive notifications, they'll appear here.
                </Text>
              </View>
            ) : (
              visibleNotifications.map((notification) => (
                <TouchableOpacity
                  key={notification.notification_id}
                  style={[
                    styles.notificationItem,
                    !notification.is_read && styles.unreadNotification
                  ]}
                  onPress={() => {
                    if (!notification.is_read) {
                      markAsRead(notification.notification_id);
                    }
                    
                    // Handle navigation for venue acceptance and show activated notifications
                    if ((notification.notification_type === 'venue_show_acceptance' || 
                         (notification.notification_type === 'general' && notification.notification_data?.notification_subtype === 'show_activated')) && 
                        notification.notification_data?.show_id) {
                      onClose(); // Close notifications page
                      setTimeout(() => {
                        navigation.navigate('ShowBill', {
                          show_id: notification.notification_data.show_id
                        });
                      }, 100);
                    }
                  }}
                >
                  <View style={styles.notificationHeader}>
                    <Text style={styles.notificationTitle}>
                      {notification.notification_title}
                    </Text>
                    <View style={styles.headerRight}>
                      <Text style={styles.notificationTime}>
                        {formatDate(notification.created_at)}
                      </Text>
                      <TouchableOpacity
                        style={styles.deleteButton}
                        onPress={(e) => {
                          e.stopPropagation(); // Prevent notification tap
                          deleteNotification(notification.notification_id);
                        }}
                      >
                        <Text style={styles.deleteButtonText}>×</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  
                  <Text style={styles.notificationMessage}>
                    {notification.notification_message}
                  </Text>
                  
                  {/* Show Bill Link for venue acceptance and show activated notifications */}
                  {(notification.notification_type === 'venue_show_acceptance' || 
                    (notification.notification_type === 'general' && notification.notification_data?.notification_subtype === 'show_activated')) && (
                    <View style={styles.showBillLink}>
                      <Text style={styles.showBillLinkText}>👆 Tap to view show bill</Text>
                    </View>
                  )}
                  
                  {notification.sender_name && (
                    <Text style={styles.senderName}>
                      From: {notification.sender_name}
                    </Text>
                  )}
                  
                  {!notification.is_read && (
                    <View style={styles.unreadDot} />
                  )}
                  
                  {notification.action_required && (
                    <View style={styles.actionRequiredBadge}>
                      <Text style={styles.actionRequiredText}>Action Required</Text>
                    </View>
                  )}
                  
                  {notification.notification_type === 'band_invitation' && notification.action_required && (
                    <View style={styles.actionButtons}>
                      <TouchableOpacity
                        style={styles.acceptButton}
                        onPress={() => handleBandInvitationAccept(notification)}
                      >
                        <Text style={styles.acceptButtonText}>Accept</Text>
                      </TouchableOpacity>
                      
                      <TouchableOpacity
                        style={styles.rejectButton}
                        onPress={() => handleBandInvitationReject(notification)}
                      >
                        <Text style={styles.rejectButtonText}>Reject</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {notification.notification_type === 'song_request' && notification.action_required && (
                    <View style={styles.actionButtonsContainer}>
                      {/* Song Preview Button */}
                      {notification.notification_data?.song_file && (
                        <TouchableOpacity
                          style={styles.previewButton}
                          onPress={() => handleSongPreview(notification)}
                        >
                          <Text style={styles.previewButtonText}>▶️ Preview Song</Text>
                        </TouchableOpacity>
                      )}
                      
                      {/* Action Buttons */}
                      <View style={styles.actionButtons}>
                        <TouchableOpacity
                          style={styles.acceptButton}
                          onPress={() => handleSongRequestAccept(notification)}
                        >
                          <Text style={styles.acceptButtonText}>Approve</Text>
                        </TouchableOpacity>
                        
                        <TouchableOpacity
                          style={styles.rejectButton}
                          onPress={() => handleSongRequestReject(notification)}
                        >
                          <Text style={styles.rejectButtonText}>Reject</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  {/* Artist Show Invitation */}
                  {notification.notification_type === 'artist_show_invitation' && notification.action_required && (
                    <View style={styles.actionButtons}>
                      <TouchableOpacity
                        style={styles.acceptButton}
                        onPress={() => handleArtistShowInvitationAccept(notification)}
                      >
                        <Text style={styles.acceptButtonText}>Accept Show</Text>
                      </TouchableOpacity>
                      
                      <TouchableOpacity
                        style={styles.rejectButton}
                        onPress={() => handleArtistShowInvitationReject(notification)}
                      >
                        <Text style={styles.rejectButtonText}>Decline</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Band Member Show Invitation */}
                  {notification.notification_type === 'band_member_show_invitation' && notification.action_required && (
                    <View style={styles.actionButtons}>
                      <TouchableOpacity
                        style={styles.acceptButton}
                        onPress={() => handleBandMemberShowInvitationAccept(notification)}
                      >
                        <Text style={styles.acceptButtonText}>Accept for Band</Text>
                      </TouchableOpacity>
                      
                      <TouchableOpacity
                        style={styles.rejectButton}
                        onPress={() => handleBandMemberShowInvitationReject(notification)}
                      >
                        <Text style={styles.rejectButtonText}>Decline</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Venue Show Invitation */}
                  {notification.notification_type === 'venue_show_invitation' && (notification.action_required || isArchivedInvite(notification)) && (
                    <View>
                      {isArchivedInvite(notification) && (
                        <Text style={{ color: '#666', marginTop: 6 }}>
                          Archived · {archiveVotes[notification.notification_data?.show_id] ?? 0} upvotes
                        </Text>
                      )}
                      <View style={styles.actionButtons}>
                        <TouchableOpacity
                          style={styles.acceptButton}
                          onPress={() => handleVenueShowInvitationAccept(notification)}
                        >
                          <Text style={styles.acceptButtonText}>Host Show</Text>
                        </TouchableOpacity>

                        {!isArchivedInvite(notification) && (
                          <TouchableOpacity
                            style={styles.rejectButton}
                            onPress={() => handleVenueShowInvitationReject(notification)}
                          >
                            <Text style={styles.rejectButtonText}>Archive</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  )}

                  {/* Band Album Consensus */}
                  {(notification.notification_type === 'band_album_consensus' || 
                    (notification.notification_type === 'general' && notification.notification_data?.notification_subtype === 'band_album_consensus')) 
                    && notification.action_required && (
                    <View style={styles.actionButtons}>
                      <TouchableOpacity
                        style={styles.acceptButton}
                        onPress={() => handleAlbumConsensusApprove(notification)}
                      >
                        <Text style={styles.acceptButtonText}>Approve Album</Text>
                      </TouchableOpacity>
                      
                      <TouchableOpacity
                        style={styles.rejectButton}
                        onPress={() => handleAlbumConsensusReject(notification)}
                      >
                        <Text style={styles.rejectButtonText}>Reject</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Band Backline Consensus */}
                  {(notification.notification_type === 'general' && notification.notification_data?.notification_subtype === 'band_backline_consensus') 
                    && notification.action_required && (
                    <View style={styles.actionButtons}>
                      <TouchableOpacity
                        style={styles.acceptButton}
                        onPress={() => handleBacklineConsensusApprove(notification)}
                      >
                        <Text style={styles.acceptButtonText}>Accept Backline</Text>
                      </TouchableOpacity>
                      
                      <TouchableOpacity
                        style={styles.rejectButton}
                        onPress={() => handleBacklineConsensusReject(notification)}
                      >
                        <Text style={styles.rejectButtonText}>Decline</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.viewShowButton}
                        onPress={() => handleViewShow(notification)}
                      >
                        <Text style={styles.viewShowButtonText}>View Show Bill</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  header: {
    height: 85,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginTop: 50,
  },
  backButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 22,
  },
  backButtonText: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
  },
  unreadCount: {
    color: '#fff',
    fontSize: 14,
    opacity: 0.8,
  },
  markAllButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
  },
  markAllText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  scrollView: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#666',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
    marginTop: 100,
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 16,
  },
  emptyMessage: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    lineHeight: 24,
  },
  notificationItem: {
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginVertical: 8,
    padding: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    position: 'relative',
  },
  unreadNotification: {
    borderLeftWidth: 4,
    borderLeftColor: '#ff00ff',
    backgroundColor: '#fafafa',
  },
  notificationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  notificationTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    flex: 1,
    marginRight: 8,
  },
  notificationTime: {
    fontSize: 12,
    color: '#999',
  },
  notificationMessage: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
    marginBottom: 8,
  },
  senderName: {
    fontSize: 12,
    color: '#999',
    fontStyle: 'italic',
  },
  unreadDot: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ff00ff',
  },
  actionRequiredBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: '#ff4444',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  actionRequiredText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  actionButtons: {
    flexDirection: 'row',
    marginTop: 12,
    gap: 12,
  },
  acceptButton: {
    flex: 1,
    backgroundColor: '#2a2882',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  acceptButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  rejectButton: {
    flex: 1,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  rejectButtonText: {
    color: '#000',
    fontSize: 14,
    fontWeight: '600',
  },
  actionButtonsContainer: {
    marginTop: 12,
  },
  previewButton: {
    backgroundColor: '#ff00ff',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    alignItems: 'center',
    marginBottom: 8,
  },
  previewButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  showBillLink: {
    backgroundColor: 'rgba(255, 0, 255, 0.1)',
    borderColor: '#ff00ff',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 8,
    alignItems: 'center',
  },
  showBillLinkText: {
    color: '#ff00ff',
    fontSize: 12,
    fontWeight: '600',
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  deleteButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 0, 0, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  deleteButtonText: {
    color: '#ff4444',
    fontSize: 18,
    fontWeight: 'bold',
    lineHeight: 20,
  },
  viewShowButton: {
    backgroundColor: '#ff00ff',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    alignItems: 'center',
    marginTop: 8,
  },
  viewShowButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
});

export default NotificationsPage;