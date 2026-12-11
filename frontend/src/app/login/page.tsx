'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import { Eye, EyeOff } from 'lucide-react';
import { getFirebaseAuth, getGoogleAuthProvider, isFirebaseConfigured } from '@/lib/firebase';
import { apiClient } from '@/lib/api-client';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { LoadingScreen } from '@/components/ui/LoadingScreen';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const firebaseReady = isFirebaseConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const auth = getFirebaseAuth();
    if (!auth) {
      setError('Firebase Web SDK is not configured. Set NEXT_PUBLIC_FIREBASE_* environment variables in .env.local (local) or Vercel Project Settings (production).');
      return;
    }

    setLoading(true);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);

      if (!cred.user.emailVerified) {
        router.push('/verify-email');
        return;
      }

      // Retrieve trusted role from backend
      let target = nextPath || '/';
      try {
        const token = await cred.user.getIdToken();
        const profile = await apiClient.users.getMe(token);
        if (!nextPath && (profile.role === 'admin' || profile.role === 'super_admin')) {
          target = '/admin';
        }
      } catch {
        // Fallback to public redirect if backend is unreachable
      }

      router.push(target);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    const auth = getFirebaseAuth();
    if (!auth) {
      setError('Firebase Web SDK is not configured. Set NEXT_PUBLIC_FIREBASE_* environment variables in .env.local (local) or Vercel Project Settings (production).');
      return;
    }
    setLoading(true);
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      const cred = await signInWithPopup(auth, getGoogleAuthProvider());
      let target = nextPath || '/';
      try {
        const token = await cred.user.getIdToken();
        const profile = await apiClient.users.getMe(token);
        if (!nextPath && (profile.role === 'admin' || profile.role === 'super_admin')) {
          target = '/admin';
        }
      } catch {
        // Fallback to public redirect
      }
      router.push(target);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Google sign-in was cancelled.');
      } else if (msg.includes('account-exists-with-different-credential')) {
        setError('An account already exists with this email using Email/Password. Please sign in with your password.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[75vh] items-center justify-center bg-surface-muted px-4 py-12">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <BrandLogo size="lg" />
          <h1 className="mt-4 text-xl font-bold text-navy">Sign in to ViBa Nexus</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Public discovery is open without an account. Sign in for saved resources and role tools.
          </p>
        </div>

        {!firebaseReady ? (
          <div className="mt-5 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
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
            onClick={handleGoogleSignIn}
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
            <span>or sign in with email</span>
            <span className="h-px flex-1 bg-surface-border" />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-navy">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm text-ink focus:border-teal focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="block text-xs font-medium text-navy">
                Password
              </label>
              <Link href="/forgot-password" className="text-xs text-teal-dark hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative mt-1">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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

          <label className="flex items-center gap-2 text-xs text-ink-muted">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded border-surface-border text-teal focus:ring-teal"
            />
            Remember me on this device
          </label>

          <Button type="submit" loading={loading} className="w-full">
            Sign In
          </Button>
        </form>

        <div className="mt-5 flex items-center justify-between border-t border-surface-border pt-4 text-xs text-ink-muted">
          <Link href="/register" className="font-medium text-teal-dark hover:underline">
            Create an account
          </Link>
          <Link href="/" className="hover:text-navy">
            Back to Home
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingScreen message="Loading sign in..." />}>
      <LoginForm />
    </Suspense>
  );
}
