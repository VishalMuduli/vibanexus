'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth, type UserRole } from '@/context/AuthContext';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { AccessDenied } from './AccessDenied';

interface RequireAuthProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
  requireVerifiedEmail?: boolean;
}

export function RequireAuth({
  children,
  allowedRoles,
  requireVerifiedEmail = false,
}: RequireAuthProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, role, loading, profileError, refreshProfile } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (requireVerifiedEmail && !user.emailVerified) {
      router.replace('/verify-email');
    }
  }, [loading, pathname, requireVerifiedEmail, router, user]);

  if (loading) {
    return <LoadingScreen message="Verifying authentication..." />;
  }

  if (!user) {
    return <LoadingScreen message="Redirecting to login..." />;
  }

  if (requireVerifiedEmail && !user.emailVerified) {
    return <LoadingScreen message="Redirecting to email verification..." />;
  }

  if (allowedRoles && profileError) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h2 className="text-lg font-semibold text-navy">Unable to Verify Permissions</h2>
        <p className="mt-2 text-sm text-ink-muted">{profileError}</p>
        <button
          type="button"
          onClick={() => void refreshProfile()}
          className="mt-4 rounded-md bg-navy px-4 py-2 text-xs font-medium text-white hover:bg-navy-light"
        >
          Retry Verification
        </button>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return (
      <AccessDenied
        title="Insufficient Permissions"
        message="Your account role does not have access to this administrative section."
      />
    );
  }

  return <>{children}</>;
}
