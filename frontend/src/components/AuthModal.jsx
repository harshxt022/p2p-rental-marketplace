import { useCallback, useEffect, useState } from 'react';
import { X, Sparkles } from 'lucide-react';
import { CITIES } from '../constants';
import { useAuth } from '../context/AuthContext';
import { getErrorMessage } from '../services/api';
import useDismiss from '../hooks/useDismiss';

const DEMO_ACCOUNTS = [
  { label: 'Owner demo (Rahul)', email: 'rahul@demo.com', password: '123456' },
  { label: 'Renter demo (Priya)', email: 'priya@demo.com', password: '123456' }
];

const EMPTY_FORM = { name: '', email: '', password: '', phone: '', city: 'Chandigarh' };

const inputClass =
  'w-full px-3.5 py-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-body-md focus:outline-none focus:border-primary-container';

export default function AuthModal() {
  const { authModalOpen, closeAuthModal, login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const close = useCallback(() => {
    if (!submitting) closeAuthModal();
  }, [submitting, closeAuthModal]);
  useDismiss(authModalOpen, close);

  useEffect(() => {
    if (!authModalOpen) {
      setForm(EMPTY_FORM);
      setError('');
      setMode('login');
    }
  }, [authModalOpen]);

  if (!authModalOpen) return null;

  const switchMode = (next) => {
    setMode(next);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(form.email, form.password);
      } else {
        await register(form);
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Authentication failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
        className="w-full max-w-md max-h-[95vh] overflow-y-auto bg-surface-container-lowest rounded-2xl shadow-[0_20px_32px_-8px_rgba(41,37,36,0.16)] border border-surface-container p-6 relative"
      >
        <button
          type="button"
          aria-label="Close"
          onClick={close}
          className="absolute top-4 right-4 p-1.5 rounded-full text-on-surface-variant hover:bg-surface-container-low"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 mb-4">
          <div className="w-8 h-8 rounded-lg bg-primary-container text-on-primary flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </div>
          <h2 id="auth-title" className="text-headline-md text-on-surface font-bold">
            {mode === 'login' ? 'Welcome back to RentMate' : 'Join RentMate'}
          </h2>
        </div>

        <div className="flex p-1 bg-surface-container rounded-full mb-5">
          {['login', 'register'].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => switchMode(m)}
              className={`flex-1 py-2 rounded-full text-label-md transition-all ${
                mode === m ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant'
              }`}
            >
              {m === 'login' ? 'Login' : 'Sign Up'}
            </button>
          ))}
        </div>

        {error && (
          <div role="alert" className="mb-4 px-3 py-2 rounded-lg bg-error-container text-on-error-container text-body-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className="block text-label-sm uppercase tracking-wider text-on-surface-variant mb-1">
                Full Name
              </label>
              <input
                id="auth-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Rahul Sharma"
                className={inputClass}
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-label-sm uppercase tracking-wider text-on-surface-variant mb-1">
              Email Address
            </label>
            <input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              autoFocus
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="you@example.com"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-label-sm uppercase tracking-wider text-on-surface-variant mb-1">
              Password
            </label>
            <input
              id="auth-password"
              name="password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={mode === 'register' ? 6 : undefined}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="••••••"
              className={inputClass}
            />
            {mode === 'register' && (
              <p className="text-[11px] text-on-surface-variant mt-1">At least 6 characters.</p>
            )}
          </div>

          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="auth-phone" className="block text-label-sm uppercase tracking-wider text-on-surface-variant mb-1">
                  Phone
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  autoComplete="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="9876543210"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="auth-city" className="block text-label-sm uppercase tracking-wider text-on-surface-variant mb-1">
                  City
                </label>
                <select
                  id="auth-city"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className={inputClass}
                >
                  {CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-12 rounded-xl bg-primary-container text-on-primary text-headline-sm shadow-[0_4px_14px_rgba(249,115,22,0.35)] hover:brightness-95 transition-all disabled:opacity-60"
          >
            {submitting ? 'Please wait...' : mode === 'login' ? 'Login' : 'Create Account'}
          </button>
        </form>

        {mode === 'login' && (
          <div className="mt-5 pt-4 border-t border-surface-container">
            <p className="text-label-sm uppercase tracking-wider text-on-surface-variant mb-2">Quick demo login</p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setError('');
                    setForm({ ...EMPTY_FORM, email: acc.email, password: acc.password });
                  }}
                  className="px-3 py-2 rounded-lg border border-outline-variant text-label-sm text-on-surface hover:bg-primary-fixed/40"
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
