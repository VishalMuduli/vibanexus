'use client';

import React from 'react';
import { useAuth } from '@/context/AuthContext';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminProfilePage() {
  const { user, profile } = useAuth();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy">Administrator Profile</h1>
        <p className="mt-1 text-xs text-ink-muted">
          Authenticated Firebase session and server-verified role details.
        </p>
      </div>

      <Card className="p-6 text-xs">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-ink-muted">Full Name</dt>
            <dd className="mt-1 font-semibold text-navy">{profile?.full_name || user?.displayName || 'Administrator'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Email</dt>
            <dd className="mt-1 font-mono text-navy">{profile?.email || user?.email || '—'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Verified Role</dt>
            <dd className="mt-1">
              <StatusBadge variant="teal">{profile?.role || 'admin'}</StatusBadge>
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">Email Verification</dt>
            <dd className="mt-1">
              <StatusBadge variant={user?.emailVerified ? 'success' : 'warning'}>
                {user?.emailVerified ? 'Verified' : 'Unverified'}
              </StatusBadge>
            </dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}
