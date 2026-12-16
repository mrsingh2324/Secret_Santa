import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { auth, functions } from '../firebaseConfig';

const SantaContext = createContext();

export const useSanta = () => useContext(SantaContext);

export const SantaProvider = ({ children }) => {
  const [currentGroup, setCurrentGroup] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [participantTokens, setParticipantTokens] = useState({});

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  const getFunctionError = (err) => err?.message || 'The request could not be completed.';

  const fetchGroup = useCallback(async (groupId, invitationToken = '') => {
    setLoading(true);
    setError(null);
    try {
      const getExchange = httpsCallable(functions, 'getExchange');
      const participantAccessToken = participantTokens[groupId] ||
        localStorage.getItem(`santa-participant:${groupId}`) || '';
      const payload = { exchangeId: groupId };
      if (invitationToken) payload.invitationToken = invitationToken;
      if (participantAccessToken) payload.participantAccessToken = participantAccessToken;
      const result = await getExchange(payload);
      setCurrentGroup({
        _id: result.data.exchangeId,
        name: result.data.name,
        status: result.data.status,
        participants: (result.data.participants || []).map((participant) => ({
          _id: participant.id,
          name: participant.name,
          email: participant.email,
        })),
        participantCount: result.data.participantCount,
        isOwner: Boolean(result.data.isOwner),
        isParticipant: Boolean(result.data.isParticipant),
      });
    } catch (err) {
      setError(getFunctionError(err));
      setCurrentGroup(null);
    } finally {
      setLoading(false);
    }
  }, [participantTokens]);

  const createGroup = async (name) => {
    setLoading(true);
    setError(null);
    try {
      const createExchange = httpsCallable(functions, 'createExchange');
      const result = await createExchange({ name });
      const group = {
        _id: result.data.exchangeId,
        name,
        participants: [],
        participantCount: 0,
        status: 'open',
        isOwner: true,
      };
      setCurrentGroup(group);
      return group;
    } catch (err) {
      setError(getFunctionError(err));
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const addParticipant = async (groupId, invitationToken, data) => {
    setLoading(true);
    setError(null);
    try {
      const joinExchange = httpsCallable(functions, 'joinExchange');
      const result = await joinExchange({
        exchangeId: groupId,
        invitationToken,
        name: data.name,
        email: data.email,
        wishlist: data.wishlist,
        revealCode: data.code,
      });
      const participantAccessToken = result.data.participantAccessToken;
      setParticipantTokens((tokens) => ({ ...tokens, [groupId]: participantAccessToken }));
      localStorage.setItem(`santa-participant:${groupId}`, participantAccessToken);
      return result.data.memberId;
    } finally {
      setLoading(false);
    }
  };

  const createInvitation = async (groupId) => {
    const createExchangeInvitation = httpsCallable(functions, 'createExchangeInvitation');
    const result = await createExchangeInvitation({ exchangeId: groupId });
    return result.data;
  };

  const generateMatches = async (groupId) => {
    setLoading(true);
    setError(null);
    try {
      const finalizeMatching = httpsCallable(functions, 'finalizeMatching');
      await finalizeMatching({ exchangeId: groupId });
      await fetchGroup(groupId);
    } catch (err) {
      setError(getFunctionError(err));
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const revealMatch = async (groupId, revealCode) => {
    const participantAccessToken = participantTokens[groupId] ||
      localStorage.getItem(`santa-participant:${groupId}`);
    if (!participantAccessToken) {
      throw new Error('Join this exchange on this browser before revealing your match.');
    }
    const revealAssignment = httpsCallable(functions, 'revealAssignment');
    const result = await revealAssignment({
      exchangeId: groupId,
      revealCode,
      participantAccessToken,
    });
    return result.data.recipient;
  };

  const hasParticipantAccess = (groupId) => Boolean(
    participantTokens[groupId] ||
    localStorage.getItem(`santa-participant:${groupId}`),
  );

  const withdrawParticipant = async (groupId) => {
    setLoading(true);
    setError(null);
    try {
      const withdraw = httpsCallable(functions, 'withdrawParticipant');
      const participantAccessToken = participantTokens[groupId] ||
        localStorage.getItem(`santa-participant:${groupId}`);
      if (!participantAccessToken) {
        throw new Error('Join this exchange on this browser before withdrawing.');
      }
      await withdraw({ exchangeId: groupId, participantAccessToken });
      await fetchGroup(groupId);
    } catch (err) {
      setError(getFunctionError(err));
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const cancelExchange = async (groupId) => {
    setLoading(true);
    setError(null);
    try {
      const cancel = httpsCallable(functions, 'cancelExchange');
      await cancel({ exchangeId: groupId });
      await fetchGroup(groupId);
    } catch (err) {
      setError(getFunctionError(err));
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const signUp = async (email, password) => {
    setError(null);
    await createUserWithEmailAndPassword(auth, email, password);
  };

  const signIn = async (email, password) => {
    setError(null);
    await signInWithEmailAndPassword(auth, email, password);
  };

  const logOut = async () => {
    await signOut(auth);
    setCurrentGroup(null);
  };

  return (
    <SantaContext.Provider value={{
      currentGroup,
      loading,
      error,
      user,
      authLoading,
      signUp,
      signIn,
      logOut,
      fetchGroup,
      createGroup,
      addParticipant,
      createInvitation,
      generateMatches,
      revealMatch,
      hasParticipantAccess,
      withdrawParticipant,
      cancelExchange,
    }}>
      {children}
    </SantaContext.Provider>
  );
};
export default SantaProvider;
