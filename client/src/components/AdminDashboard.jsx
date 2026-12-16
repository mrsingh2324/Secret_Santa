import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useSanta } from '../context/SantaContext';
import { User, CheckCircle, Gift, Loader } from 'lucide-react';

const AdminDashboard = () => {
  const { groupId } = useParams();
  const {
    currentGroup,
    createInvitation,
    generateMatches,
    cancelExchange,
    fetchGroup,
    loading,
    error,
    user,
  } = useSanta();
  const [inviteUrl, setInviteUrl] = useState('');
  const [inviteExpiresAt, setInviteExpiresAt] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  
  useEffect(() => {
    if (groupId && (!currentGroup || currentGroup._id !== groupId)) {
        fetchGroup(groupId);
    }
  }, [groupId, fetchGroup, user, currentGroup]);

  if (loading && !currentGroup) return <div className="text-white text-center mt-10"><Loader className="animate-spin inline"/> Loading Group...</div>;
  if (error) return <div className="text-red-200 text-center mt-10">{error}</div>;
  if (!currentGroup) return <div className="text-white text-center mt-10">Group not found.</div>;
  if (!currentGroup.isOwner) return <div className="text-red-200 text-center mt-10">Only the exchange organizer can access this page.</div>;

  const handleCreateInvitation = async () => {
    if (inviteUrl && !confirm('Create a new invite link? This will invalidate the previous link.')) {
      return;
    }
    setInviteMessage('');
    try {
      const invitation = await createInvitation(currentGroup._id);
      setInviteUrl(`${window.location.origin}/join/${currentGroup._id}#invite=${encodeURIComponent(invitation.invitationToken)}`);
      setInviteExpiresAt(invitation.expiresAt);
    } catch (err) {
      setInviteMessage(err?.message || 'Could not create an invitation.');
    }
  };

  const handleCopyInvitation = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setInviteMessage('Invite link copied.');
    } catch {
      setInviteMessage('Could not access the clipboard. Select and copy the link above.');
    }
  };

  const handleMatch = async () => {
    if (confirm("Are you sure? This will lock the group and generate matches.")) {
        try {
          await generateMatches(currentGroup._id);
        } catch {
          // The provider exposes the operation error in the dashboard.
        }
    }
  };

  const handleCancel = async () => {
    if (confirm("Cancel this exchange? Participants will no longer be able to join or reveal matches.")) {
      try {
        await cancelExchange(currentGroup._id);
      } catch {
        // The provider exposes the operation error in the dashboard.
      }
    }
  };

  const isLocked = currentGroup?.status === 'matched';

  return (
    <div className="space-y-6">
      <div className="bg-white/10 p-4 rounded-xl text-center">
        <h2 className="text-3xl font-holiday text-santa-gold">{currentGroup.name}</h2>
        <div className="my-4 space-y-2">
            <div className="bg-black/20 p-3 rounded-lg border border-santa-gold/30">
                <label className="text-xs text-santa-gold uppercase tracking-wider font-bold">Invite Link</label>
                {inviteUrl ? (
                  <>
                    <input
                      readOnly
                      value={inviteUrl}
                      aria-label="Invitation link"
                      className="block w-full bg-black/20 p-2 rounded text-white/90 mt-1"
                    />
                    <p className="text-xs text-white/60 mt-1">
                      Expires {new Date(inviteExpiresAt).toLocaleString()}
                    </p>
                    <button
                      type="button"
                      onClick={handleCopyInvitation}
                      className="mt-2 text-sm text-santa-gold underline"
                    >
                      Copy invite link
                    </button>
                  </>
                ) : (
                  <p className="text-xs text-white/70 mt-1">
                    Create a time-limited invite link to let participants join.
                  </p>
                )}
                {currentGroup.status === 'open' && (
                  <button
                    type="button"
                    onClick={handleCreateInvitation}
                    disabled={loading}
                    className="block mt-2 text-sm text-santa-gold underline disabled:opacity-50"
                  >
                    {inviteUrl ? 'Rotate invite link' : 'Create invite link'}
                  </button>
                )}
                {inviteMessage && <p role="status" className="text-xs text-white/80 mt-2">{inviteMessage}</p>}
            </div>
        </div>
        <p className="text-xs mt-2 opacity-60">Owner: {user?.email}</p>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
            <h3 className="text-xl font-bold text-white flex items-center gap-2">
                <User size={20}/> Participants ({currentGroup.participants.length})
            </h3>
            <span className="text-xs text-white/50 bg-white/10 px-2 py-1 rounded">Secure status loaded</span>
        </div>
        
        {currentGroup.participants.length === 0 && (
            <p className="text-white/50 italic text-center py-4">No participants yet. Add some elves!</p>
        )}

        <div className="grid gap-2">
            {currentGroup.participants.map((p) => (
                <div key={p._id} className="bg-white/80 text-santa-green p-3 rounded flex items-center justify-between">
                    <div>
                        <div className="font-bold flex items-center gap-2">
                            {p.name}
                        </div>
                        <div className="text-xs opacity-80">{p.email}</div>
                    </div>
                    {p.assignedTo && <Gift className="text-santa-red" size={20} />}
                </div>
            ))}
        </div>
      </div>

      {!isLocked && currentGroup.participants.length >= 2 && (
          <button 
            onClick={handleMatch}
            disabled={loading}
            className="w-full btn-primary font-bold py-4 rounded-xl text-xl shadow-lg transform hover:scale-105 transition-all flex items-center justify-center gap-3 uppercase tracking-wider"
          >
            {loading ? <Loader className="animate-spin"/> : <Gift size={28}/>} Generate Matches
          </button>
      )}

      {isLocked && (
          <div className="bg-santa-green/20 border border-santa-green p-4 rounded-xl text-center text-green-200">
              <CheckCircle className="inline-block mb-2" size={32} />
              <h3 className="text-xl font-bold">Matches Generated!</h3>
              <p>The Secret Santa has been assigned. Send the link to everyone!</p>
          </div>
      )}

      {['open', 'matched'].includes(currentGroup.status) && (
        <button
          type="button"
          onClick={handleCancel}
          disabled={loading}
          className="w-full border border-red-300/50 text-red-100/80 hover:bg-red-950/30 rounded-lg py-3 disabled:opacity-50"
        >
          Cancel exchange
        </button>
      )}

      {currentGroup.status === 'cancelled' && (
        <div role="status" className="bg-red-900/30 border border-red-300/30 p-4 rounded-xl text-center text-red-100">
          This exchange has been cancelled. Joining and revealing are disabled.
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
