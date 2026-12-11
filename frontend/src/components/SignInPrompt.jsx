import { useAuth } from '../context/AuthContext';

export function PageSkeleton({ className = 'h-64' }) {
  return (
    <div
      className={`${className} rounded-2xl bg-surface-container-lowest animate-pulse border border-surface-container`}
    />
  );
}

export default function SignInPrompt({ title, message }) {
  const { openAuthModal } = useAuth();
  return (
    <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-12 text-center">
      <h1 className="text-headline-lg text-on-surface">{title}</h1>
      <p className="text-body-md text-on-surface-variant mt-2 mb-5">{message}</p>
      <button
        type="button"
        onClick={openAuthModal}
        className="px-6 py-2.5 rounded-full bg-primary-container text-on-primary text-label-md shadow-[0_4px_14px_rgba(249,115,22,0.35)] hover:brightness-95"
      >
        Login / Sign Up
      </button>
    </div>
  );
}
