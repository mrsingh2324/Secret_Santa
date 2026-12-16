import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSanta } from '../context/SantaContext';
import ParticipantForm from '../components/ParticipantForm';
import { PartyPopper } from 'lucide-react';

const JoinPage = () => {
    const { groupId } = useParams();
    const navigate = useNavigate();
    const invitationToken = new URLSearchParams(window.location.hash.slice(1)).get('invite');
    const {
        fetchGroup,
        currentGroup,
        addParticipant,
        withdrawParticipant,
        error,
        loading,
    } = useSanta();
    const [joined, setJoined] = useState(false);
    const [withdrawn, setWithdrawn] = useState(false);
    const [actionError, setActionError] = useState('');

    useEffect(() => {
        if (groupId) fetchGroup(groupId, invitationToken || '');
    }, [groupId, fetchGroup, invitationToken]);

    const handleJoin = async (data) => {
        await addParticipant(groupId, invitationToken, data);
        setJoined(true);
    };

    const handleWithdraw = async () => {
        setActionError('');
        try {
            await withdrawParticipant(groupId);
            setJoined(false);
            setWithdrawn(true);
        } catch (err) {
            setActionError(err?.message || 'Could not withdraw from this exchange.');
        }
    };

    if (error) return <div className="text-center text-red-200 mt-10">{error}</div>;
    if (!currentGroup) return <div className="text-center text-white mt-10">Loading snow...</div>;

    if (joined) {
        return (
            <div className="glass-panel p-8 rounded-xl text-center max-w-lg mx-auto animate-fade-in">
                <PartyPopper size={64} className="mx-auto text-santa-gold mb-4" />
                <h2 className="text-3xl font-holiday text-santa-gold">You're In!</h2>
                <p className="text-white/80 my-4">
                    Sit tight! The Admin will shuffle the names soon.
                </p>
                <div className="bg-white/10 p-4 rounded-lg text-sm text-left">
                    <p className="font-bold text-santa-gold mb-2">Next Steps:</p>
                    <ul className="list-disc list-inside space-y-1">
                        <li>The host will generate matches.</li>
                        <li>You will use your <strong>Secret Code</strong> to reveal your match.</li>
                        <li>Keep the Reveal Link safe!</li>
                    </ul>
                </div>
                <button 
                    onClick={() => navigate(`/reveal/${groupId}`)}
                    className="mt-6 text-white/50 hover:text-white underline text-sm"
                >
                    Go to Reveal Page (Wait here)
                </button>
                {currentGroup.status === 'open' && (
                    <button
                        type="button"
                        onClick={handleWithdraw}
                        disabled={loading}
                        className="block mx-auto mt-3 text-red-200/70 hover:text-red-100 underline text-sm disabled:opacity-50"
                    >
                        {loading ? 'Withdrawing...' : 'Withdraw from this exchange'}
                    </button>
                )}
                {actionError && <p role="alert" className="text-red-100 mt-3">{actionError}</p>}
            </div>
        );
    }

    if (withdrawn) {
        return (
            <div className="glass-panel p-8 rounded-xl text-center max-w-lg mx-auto">
                <h2 className="text-2xl font-bold text-santa-gold">You have withdrawn</h2>
                <p className="text-white/80 mt-3">You are no longer participating in this exchange.</p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="text-center space-y-2">
                <h2 className="text-2xl font-bold text-white">Join {currentGroup.name}</h2>
                <p className="text-white/70">Enter your details to join the exchange.</p>
            </div>

            {!invitationToken && currentGroup.status === 'open' && (
                <p role="alert" className="text-center text-red-100">
                    This link is missing its invitation token. Ask the organizer for a current invite link.
                </p>
            )}
            <ParticipantForm
                onAdd={handleJoin}
                isLocked={currentGroup.status !== 'open' || !invitationToken}
            />
            
            {currentGroup.status === 'matched' && (
                 <div className="bg-red-500/20 border border-red-500/50 p-4 rounded text-center text-red-200">
                    Entries are closed! The matches have already been generated.
                 </div>
            )}
            {currentGroup.status === 'cancelled' && (
                 <div role="status" className="bg-red-500/20 border border-red-500/50 p-4 rounded text-center text-red-200">
                    This exchange has been cancelled. You cannot join it.
                 </div>
            )}
        </div>
    );
};

export default JoinPage;
