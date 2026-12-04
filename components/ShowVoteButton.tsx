import React, { useState, useEffect, useRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  TouchableOpacity,
  Text,
  View,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Animated,
} from 'react-native';
import { supabase } from '../lib/supabase';
import { showVotingService, VoteResult } from '../services/showVotingService';

const TRANSITION_DURATION = 250;

interface ShowVoteButtonProps {
  showId: string;
  onVoteUpdate?: (voteResult: VoteResult) => void;
  style?: any;
  buttonStyle?: any;
  textStyle?: any;
  countStyle?: any;
}

const ShowVoteButton: React.FC<ShowVoteButtonProps> = ({
  showId,
  onVoteUpdate,
  style,
  buttonStyle,
  textStyle,
  countStyle,
}) => {
  const [voteInfo, setVoteInfo] = useState<VoteResult>({ hasVoted: false, voteCount: 0 });
  const [loading, setLoading] = useState(true);
  const [voting, setVoting] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [showCheck, setShowCheck] = useState(false);

  // 0 = showing the vote button/count, 1 = showing the confirmation check
  const crossFade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadVoteInfo();
  }, [showId]);

  const loadVoteInfo = async () => {
    try {
      setLoading(true);

      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      setCurrentUser(user);

      if (!user) {
        setVoteInfo({ hasVoted: false, voteCount: 0 });
        return;
      }

      const result = await showVotingService.getVoteInfo(showId, user.id);

      if (result.success && result.data) {
        setVoteInfo(result.data);
        onVoteUpdate?.(result.data);

        // If the user already voted, render the check state directly (no animation)
        if (result.data.hasVoted) {
          setShowCheck(true);
          crossFade.setValue(1);
        } else {
          setShowCheck(false);
          crossFade.setValue(0);
        }
      } else {
        console.error('Error loading vote info:', result.error);
        setVoteInfo({ hasVoted: false, voteCount: 0 });
      }
    } catch (error) {
      console.error('Error loading vote info:', error);
      setVoteInfo({ hasVoted: false, voteCount: 0 });
    } finally {
      setLoading(false);
    }
  };

  const animateTo = (toValue: number) => {
    Animated.timing(crossFade, {
      toValue,
      duration: TRANSITION_DURATION,
      useNativeDriver: true,
    }).start();
  };

  const handleVote = async () => {
    if (!currentUser) {
      Alert.alert('Login Required', 'You must be logged in to vote for shows');
      return;
    }

    if (voteInfo.hasVoted) {
      return;
    }

    // Optimistically show the confirmation state right away
    setVoting(true);
    setShowCheck(true);
    animateTo(1);

    try {
      const result = await showVotingService.voteForShow(showId, currentUser.id);

      if (result.success && result.data && result.data.voteAdded) {
        setVoteInfo(result.data);
        onVoteUpdate?.(result.data);
      } else {
        // Vote wasn't recorded (already voted server-side, or failed) - revert
        setShowCheck(false);
        animateTo(0);
        if (!(result.success && result.data)) {
          Alert.alert('Vote Failed', result.error || 'Something went wrong while voting');
        }
      }
    } catch (error) {
      console.error('Error voting:', error);
      setShowCheck(false);
      animateTo(0);
      Alert.alert('Error', 'Something went wrong while voting');
    } finally {
      setVoting(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, style]}>
        <ActivityIndicator size="small" color="#ff00ff" />
      </View>
    );
  }

  const buttonOpacity = crossFade.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0],
  });
  const checkOpacity = crossFade;

  return (
    <View style={[styles.container, style]}>
      <View style={styles.stack}>
        <Animated.View
          style={[styles.stackLayer, { opacity: buttonOpacity }]}
          pointerEvents={showCheck ? 'none' : 'auto'}
        >
          <TouchableOpacity
            style={[styles.voteButton, voting && styles.votingButton, buttonStyle]}
            onPress={handleVote}
            disabled={voteInfo.hasVoted || voting || !currentUser}
          >
            {voting ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={[styles.voteButtonText, textStyle]}>Vote</Text>
            )}
          </TouchableOpacity>

          <Text style={[styles.voteCount, countStyle]}>
            {voteInfo.voteCount} vote{voteInfo.voteCount !== 1 ? 's' : ''}
          </Text>
        </Animated.View>

        <Animated.View
          style={[styles.stackLayer, styles.checkLayer, { opacity: checkOpacity }]}
          pointerEvents="none"
        >
          <View style={styles.checkCircle}>
            <Ionicons name="checkmark" size={18} color="#fff" />
          </View>
        </Animated.View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stack: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 80,
    minHeight: 44,
  },
  stackLayer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  voteButton: {
    backgroundColor: '#ff00ff',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 4,
    minWidth: 80,
    alignItems: 'center',
  },
  votingButton: {
    opacity: 0.7,
  },
  voteButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  voteCount: {
    fontSize: 11,
    color: '#666',
    textAlign: 'center',
  },
  checkCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#28a745',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
});

export default ShowVoteButton;