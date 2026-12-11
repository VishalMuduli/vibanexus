'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { sendEmailVerification } from 'firebase/auth';
import { CheckCircle2, Mail } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function VerifyEmailPage() {
  const router = useRouter();
  const { user, refreshProfile } = useAuth();
  const [cooldown, setCooldown] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleResend = async () => {
    if (!user || cooldown > 0) return;
    setError(null);
    setStatusMsg(null);
    try {
      await sendEmailVerification(user);
      setCooldown(60);
      setStatusMsg('Verification email sent. Please check your inbox and spam folder.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to resend verification email.');
    }
  };

  const handleRefresh = async () => {
    if (!user) return;
    setChecking(true);
    setError(null);
    try {
      await refreshProfile();
      if (user.emailVerified) {
        setStatusMsg('Email verified! Redirecting to your profile...');
        setTimeout(() => router.push('/profile'), 1000);
      } else {
        setError('Your email is still marked as unverified. Please click the link in your inbox first.');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="flex min-h-[75vh] items-center justify-center bg-surface-muted px-4 py-12">
      <Card className="w-full max-w-md p-6 text-center sm:p-8">
        <div className="flex justify-center">
          <BrandLogo size="md" />
        </div>

        <div className="mx-auto mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-teal/10 text-teal">
          {user?.emailVerified ? <CheckCircle2 className="h-6 w-6" /> : <Mail className="h-6 w-6" />}
        </div>

        <h1 className="mt-4 text-xl font-bold text-navy">
          {user?.emailVerified ? 'Email Verified' : 'Verify Your Email Address'}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          {user
            ? `A verification link has been sent to ${user.email}.`
            : 'Please sign in to verify your email address.'}
        </p>

        {statusMsg ? (
          <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            {statusMsg}
          </div>
        ) : null}

        {error ? (
          <div className="mt-4 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            {error}
          </div>
        ) : null}

        {user && !user.emailVerified ? (
          <div className="mt-6 space-y-3">
            <Button onClick={handleRefresh} loading={checking} className="w-full">
              I&apos;ve Verified — Refresh Status
            </Button>
            <Button
              variant="outline"
              onClick={handleResend}
              disabled={cooldown > 0}
              className="w-full"
            >
              {cooldown > 0 ? `Resend Available in ${cooldown}s` : 'Resend Verification Email'}
            </Button>
          </div>
        ) : (
          <div className="mt-6">
            <Link
              href={user ? '/profile' : '/login'}
              className="inline-flex w-full justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
            >
              {user ? 'Continue to Profile' : 'Go to Sign In'}
            </Link>
          </div>
        )}
      </Card>
    </div>
  );
}
