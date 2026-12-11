'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { Eye, EyeOff } from 'lucide-react';
import { getFirebaseAuth, getGoogleAuthProvider, isFirebaseConfigured } from '@/lib/firebase';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function RegisterPage() {
  const router = useRouter();
  const { refreshProfile } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [organization, setOrganization] = useState('');
  const [designation, setDesignation] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const firebaseReady = isFirebaseConfigured();

  const validate = (): string | null => {
    if (fullName.trim().length < 2) return 'Please enter your full name (at least 2 characters).';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Please enter a valid email address.';
    if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      return 'Password must be at least 8 characters and include uppercase, lowercase, and a number.';
    }
    if (password !== confirmPassword) return 'Passwords do not match.';
    if (!agreeTerms || !agreePrivacy) {
      return 'You must agree to both the Terms and Conditions and Privacy Policy.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    const auth = getFirebaseAuth();
    if (!auth) {
      setError('Firebase Web SDK is not configured.');
      return;
    }

    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: fullName.trim() });
      await sendEmailVerification(cred.user);

      // Initialize Firestore user profile via backend (always assigns public_user role)
      try {
        const token = await cred.user.getIdToken();
        await apiClient.users.updateMe(
          {
            full_name: fullName.trim(),
            organization: organization.trim() || undefined,
            designation: designation.trim() || undefined,
          },
          token
        );
        await refreshProfile();
      } catch {
        // Backend profile sync will retry on next authenticated call
      }

      router.push('/verify-email');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Registration failed.';
      if (msg.includes('email-already-in-use')) {
        setError('An account with this email address already exists.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignup = async () => {
    setError(null);
    const auth = getFirebaseAuth();
    if (!auth) {
      setError('Firebase Web SDK is not configured.');
      return;
    }
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, getGoogleAuthProvider());
      try {
        const token = await cred.user.getIdToken();
        await apiClient.users.getMe(token);
        await refreshProfile();
      } catch {
        // Profile sync will retry on next request
      }
      router.push('/profile');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Sign-Up failed.';
      setError(msg.includes('popup-closed-by-user') ? 'Google sign-up was cancelled.' : msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[80vh] items-center justify-center bg-surface-muted px-4 py-12">
      <Card className="w-full max-w-lg p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <BrandLogo size="lg" />
          <h1 className="mt-4 text-xl font-bold text-navy">Create a ViBa Nexus Account</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Register to save geospatial resources, track downloads, and manage your profile.
          </p>
        </div>

        {!firebaseReady ? (
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            Firebase Web credentials are not configured. Add <code className="font-mono">NEXT_PUBLIC_FIREBASE_*</code> in <code className="font-mono">frontend/.env.local</code> (local) or Vercel Project Settings &rarr; Environment Variables (production), then restart/redeploy.
          </div>
        ) : null}

        {error ? (
          <div role="alert" className="mt-4 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            {error}
          </div>
        ) : null}

        <div className="mt-5">
          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleSignup}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-surface-border bg-white px-4 py-2.5 text-sm font-medium text-navy hover:border-teal hover:bg-surface-muted disabled:opacity-50"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
              <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
            </svg>
            Continue with Google
          </button>

          <div className="my-4 flex items-center gap-3 text-xs text-ink-muted">
            <span className="h-px flex-1 bg-surface-border" />
            <span>or register with email</span>
            <span className="h-px flex-1 bg-surface-border" />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="reg-name" className="block text-xs font-medium text-navy">
              Full Name *
            </label>
            <input
              id="reg-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm text-ink focus:border-teal focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-medium text-navy">
              Email Address *
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm text-ink focus:border-teal focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="reg-org" className="block text-xs font-medium text-navy">
                Organization (Optional)
              </label>
              <input
                id="reg-org"
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                className="mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm text-ink focus:border-teal focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="reg-desig" className="block text-xs font-medium text-navy">
                Designation (Optional)
              </label>
              <input
                id="reg-desig"
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm text-ink focus:border-teal focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-xs font-medium text-navy">
              Password *
            </label>
            <div className="relative mt-1">
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars, upper, lower, number"
                className="w-full rounded-md border border-surface-border bg-white py-2 pl-3 pr-10 text-sm text-ink focus:border-teal focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-2.5 text-ink-muted hover:text-navy"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="reg-confirm" className="block text-xs font-medium text-navy">
              Confirm Password *
            </label>
            <input
              id="reg-confirm"
              type={showPassword ? 'text' : 'password'}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm text-ink focus:border-teal focus:outline-none"
            />
          </div>

          <div className="space-y-2 pt-1 text-xs text-ink-muted">
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={agreeTerms}
                onChange={(e) => setAgreeTerms(e.target.checked)}
                className="mt-0.5 rounded border-surface-border text-teal focus:ring-teal"
              />
              <span>
                I agree to the{' '}
                <Link href="/about#transparency" className="text-teal-dark hover:underline">
                  Terms and Conditions
                </Link>
                .
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={agreePrivacy}
                onChange={(e) => setAgreePrivacy(e.target.checked)}
                className="mt-0.5 rounded border-surface-border text-teal focus:ring-teal"
              />
              <span>
                I agree to the{' '}
                <Link href="/about#attribution" className="text-teal-dark hover:underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
          </div>

          <Button type="submit" loading={loading} className="w-full">
            Create Account
          </Button>
        </form>

        <div className="mt-5 flex items-center justify-between border-t border-surface-border pt-4 text-xs text-ink-muted">
          <Link href="/login" className="font-medium text-teal-dark hover:underline">
            Already have an account? Sign In
          </Link>
          <Link href="/" className="hover:text-navy">
            Back to Home
          </Link>
        </div>
      </Card>
    </div>
  );
}
