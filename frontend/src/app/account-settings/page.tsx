'use client';

import React, { useState } from 'react';
import { updatePassword } from 'firebase/auth';
import { useAuth } from '@/context/AuthContext';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

function AccountSettingsContent() {
  const { user, logout } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setMsg(null);
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setSaving(true);
    try {
      await updatePassword(user, newPassword);
      setNewPassword('');
      setMsg('Password updated successfully.');
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Please sign out and sign in again before changing your password.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-4">
        <Breadcrumb
          items={[
            { label: 'Home', href: '/' },
            { label: 'Profile', href: '/profile' },
            { label: 'Account Settings' },
          ]}
        />
      </div>
      <h1>Account Settings</h1>
      <p className="mt-1 text-sm text-ink-muted">Manage security and session preferences.</p>

      <Card className="mt-6 p-6">
        <h2 className="text-base font-semibold text-navy">Change Password</h2>
        <form onSubmit={handlePasswordChange} className="mt-4 space-y-4">
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 8 characters)"
            className="w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm"
          />
          <Button type="submit" loading={saving}>
            Update Password
          </Button>
        </form>
        {msg ? <p className="mt-3 text-xs text-emerald-700">{msg}</p> : null}
        {error ? <p className="mt-3 text-xs text-rose-700">{error}</p> : null}

        <div className="mt-6 border-t border-surface-border pt-4">
          <Button variant="outline" onClick={logout}>
            Sign Out of All Sessions on This Device
          </Button>
        </div>
      </Card>
    </div>
  );
}

export default function AccountSettingsPage() {
  return (
    <RequireAuth>
      <AccountSettingsContent />
    </RequireAuth>
  );
}
