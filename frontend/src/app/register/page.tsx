'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { getFirebaseAuth, isFirebaseConfigured } from '@/lib/firebase';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const firebaseReady = isFirebaseConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const auth = getFirebaseAuth();
    if (!auth) {
      setError('Firebase Web SDK is not configured in .env.local.');
      return;
    }

    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (fullName.trim()) {
        await updateProfile(cred.user, { displayName: fullName.trim() });
      }
      router.push('/profile');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[75vh] items-center justify-center bg-surface-muted px-4 py-12">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <BrandLogo size="lg" />
          <h1 className="mt-4 text-xl font-bold text-navy">Create a ViBa Nexus Account</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Save geospatial resources and manage your discovery preferences.
          </p>
        </div>

        {!firebaseReady ? (
          <div className="mt-5 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            Firebase Web credentials are not set in <code className="font-mono">.env.local</code>.
          </div>
        ) : null}

        {error ? (
          <div className="mt-4 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="reg-name" className="block text-xs font-medium text-navy">
              Full Name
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
              Email Address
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
          <div>
            <label htmlFor="reg-password" className="block text-xs font-medium text-navy">
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm text-ink focus:border-teal focus:outline-none"
            />
          </div>

          <Button type="submit" loading={loading} className="w-full">
            Sign Up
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
