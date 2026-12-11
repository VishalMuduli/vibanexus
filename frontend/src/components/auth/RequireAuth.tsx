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
  const { user, role, loading } = useAuth();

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
