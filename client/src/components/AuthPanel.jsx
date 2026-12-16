import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { LogIn, LogOut, UserPlus } from 'lucide-react';
import { useSanta } from '../context/SantaContext';

const AuthPanel = () => {
  const { user, authLoading, signIn, signUp, logOut } = useSanta();
  const { pathname } = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState('signin');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage('');
    try {
      if (mode === 'signup') {
        await signUp(email, password);
        setMessage('Account created.');
      } else {
        await signIn(email, password);
        setMessage('Signed in.');
      }
      setPassword('');
    } catch (err) {
      setMessage(err?.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading || pathname.startsWith('/join/') || pathname.startsWith('/reveal/')) return null;

  if (user) {
    return (
      <div className="flex items-center justify-center gap-3 mb-4">
        <span className="text-xs text-white/70">{user.email}</span>
        <button
          type="button"
          onClick={logOut}
          className="text-xs text-santa-gold hover:text-white inline-flex items-center gap-1"
        >
          <LogOut size={14} /> Sign out
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="glass-panel p-4 rounded-xl mb-6 max-w-xl mx-auto">
      <p className="text-xs text-white/70 mb-3">Organizer account</p>
      <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3">
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="Email"
          autoComplete="email"
          required
          className="p-3 rounded-lg input-field text-santa-green"
        />
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Password"
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          minLength={6}
          required
          className="p-3 rounded-lg input-field text-santa-green"
        />
        <button
          type="submit"
          disabled={submitting}
          className="btn-primary rounded-lg px-4 font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {mode === 'signup' ? <UserPlus size={18} /> : <LogIn size={18} />}
          {submitting ? 'Please wait...' : mode === 'signup' ? 'Create account' : 'Sign in'}
        </button>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-xs">
        <button
          type="button"
          onClick={() => setMode(mode === 'signup' ? 'signin' : 'signup')}
          className="text-santa-gold underline"
        >
          {mode === 'signup' ? 'Already have an account?' : 'Create an account'}
        </button>
        {message && <span role="status" className="text-white/80">{message}</span>}
      </div>
    </form>
  );
};

export default AuthPanel;
