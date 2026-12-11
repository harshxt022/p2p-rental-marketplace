import { useEffect, useState } from 'react';
import { BadgeCheck, Star, ShieldCheck, KeyRound } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { CITIES, formatRating } from '../constants';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import SignInPrompt, { PageSkeleton } from '../components/SignInPrompt';

const inputClass =
  'w-full px-4 py-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-body-md focus:outline-none focus:border-primary-container';

function StatusMessage({ status }) {
  if (!status?.text) return null;
  return (
    <div
      role={status.ok ? 'status' : 'alert'}
      className={`p-3 rounded-lg text-body-sm ${
        status.ok
          ? 'bg-secondary-container/50 text-on-secondary-container'
          : 'bg-error-container text-on-error-container'
      }`}
    >
      {status.text}
    </div>
  );
}

export default function AccountPage() {
  const { user, setUser, loading: authLoading } = useAuth();
  const [form, setForm] = useState({ name: '', phone: '', city: CITIES[0], isVerified: false });
  const [profileStatus, setProfileStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwStatus, setPwStatus] = useState(null);
  const [savingPw, setSavingPw] = useState(false);

  useEffect(() => {
    if (user) {
      setForm({
        name: user.name || '',
        phone: user.phone || '',
        city: user.city || CITIES[0],
        isVerified: Boolean(user.isVerified)
      });
    }
  }, [user]);

  const handleSave = async (e) => {
    e.preventDefault();
    setProfileStatus(null);
    setSaving(true);
    try {
      const { data } = await api.put('/auth/profile', form);
      setUser(data.user);
      setProfileStatus({ ok: true, text: 'Profile updated successfully.' });
    } catch (err) {
      setProfileStatus({ ok: false, text: getErrorMessage(err, 'Failed to update profile.') });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwStatus(null);
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwStatus({ ok: false, text: 'New passwords do not match.' });
      return;
    }
    setSavingPw(true);
    try {
      await api.put('/auth/password', {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword
      });
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPwStatus({ ok: true, text: 'Password changed successfully.' });
    } catch (err) {
      setPwStatus({ ok: false, text: getErrorMessage(err, 'Failed to change password.') });
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 pt-28 pb-12 px-margin md:px-margin-tablet">
        <div className="max-w-xl mx-auto space-y-6">
          {authLoading ? (
            <PageSkeleton className="h-96" />
          ) : !user ? (
            <SignInPrompt
              title="Your Account"
              message="Sign in to manage your profile and verification status."
            />
          ) : (
            <>
              <div className="bg-surface-container-lowest rounded-2xl border border-surface-container shadow-[0_1px_3px_rgba(41,37,36,0.04)] p-6 md:p-8">
                <div className="flex items-center gap-4 pb-6 border-b border-surface-container">
                  <div className="w-14 h-14 rounded-2xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center text-headline-lg font-extrabold shrink-0">
                    {user.name?.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-headline-md text-on-surface truncate">{user.name}</h1>
                      {user.isVerified && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-label-sm">
                          <BadgeCheck className="w-3.5 h-3.5" />
                          Verified Peer
                        </span>
                      )}
                    </div>
                    <p className="text-body-sm text-on-surface-variant truncate">{user.email}</p>
                    <div className="flex items-center gap-1 text-body-sm text-on-surface mt-1">
                      <Star className="w-3.5 h-3.5 text-primary fill-primary" />
                      <span>Peer Rating: {formatRating(user)}</span>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleSave} className="mt-6 space-y-4">
                  <StatusMessage status={profileStatus} />

                  <div>
                    <label htmlFor="acc-name" className="block text-label-md text-on-surface mb-1">
                      Full Name
                    </label>
                    <input
                      id="acc-name"
                      type="text"
                      required
                      maxLength={80}
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className={inputClass}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="acc-phone" className="block text-label-md text-on-surface mb-1">
                        Phone
                      </label>
                      <input
                        id="acc-phone"
                        type="tel"
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        placeholder="9876543210"
                        className={inputClass}
                      />
                      <p className="text-[11px] text-on-surface-variant mt-1">
                        Shared with your peer only after a booking is approved.
                      </p>
                    </div>
                    <div>
                      <label htmlFor="acc-city" className="block text-label-md text-on-surface mb-1">
                        City
                      </label>
                      <select
                        id="acc-city"
                        value={form.city}
                        onChange={(e) => setForm({ ...form, city: e.target.value })}
                        className={inputClass}
                      >
                        {CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <label className="flex items-center justify-between p-4 rounded-xl bg-surface-container-low border border-surface-container cursor-pointer">
                    <div className="flex items-center gap-3">
                      <ShieldCheck className="w-5 h-5 text-secondary" />
                      <div>
                        <p className="text-label-md text-on-surface">Verified Peer Badge</p>
                        <p className="text-body-sm text-on-surface-variant">
                          Enable instant demo KYC verification status
                        </p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={form.isVerified}
                      onChange={(e) => setForm({ ...form, isVerified: e.target.checked })}
                      className="w-5 h-5 accent-primary-container"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full h-12 rounded-xl bg-primary-container text-on-primary text-headline-sm shadow-[0_4px_14px_rgba(249,115,22,0.35)] hover:brightness-95 transition-all disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : 'Save Changes'}
                  </button>
                </form>
              </div>

              <div className="bg-surface-container-lowest rounded-2xl border border-surface-container shadow-[0_1px_3px_rgba(41,37,36,0.04)] p-6 md:p-8">
                <h2 className="text-headline-md text-on-surface flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-primary-container" />
                  Change Password
                </h2>
                <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
                  <StatusMessage status={pwStatus} />
                  <div>
                    <label htmlFor="pw-current" className="block text-label-md text-on-surface mb-1">
                      Current Password
                    </label>
                    <input
                      id="pw-current"
                      type="password"
                      autoComplete="current-password"
                      required
                      value={pwForm.currentPassword}
                      onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="pw-new" className="block text-label-md text-on-surface mb-1">
                        New Password
                      </label>
                      <input
                        id="pw-new"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={pwForm.newPassword}
                        onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="pw-confirm" className="block text-label-md text-on-surface mb-1">
                        Confirm New Password
                      </label>
                      <input
                        id="pw-confirm"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={pwForm.confirmPassword}
                        onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingPw}
                    className="px-6 py-2.5 rounded-full border border-outline-variant bg-surface-container-lowest text-label-md text-on-surface hover:bg-primary-fixed/40 disabled:opacity-60"
                  >
                    {savingPw ? 'Updating...' : 'Update Password'}
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
