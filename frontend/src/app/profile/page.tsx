'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bookmark, Download, LogOut, Settings, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';

function ProfileContent() {
  const { user, profile, role, refreshProfile, logout } = useAuth();
  const [fullName, setFullName] = useState('');
  const [organization, setOrganization] = useState('');
  const [designation, setDesignation] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setOrganization(profile.organization || '');
      setDesignation(profile.designation || '');
    } else if (user) {
      setFullName(user.displayName || '');
    }
  }, [profile, user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await apiClient.users.updateMe({
        full_name: fullName.trim(),
        organization: organization.trim() || undefined,
        designation: designation.trim() || undefined,
      });
      await refreshProfile();
      setMsg('Profile updated successfully.');
    } catch (err) {
      setMsg(err instanceof ApiClientError ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'My Profile' }]} />
        <Button variant="outline" size="sm" onClick={logout}>
          <LogOut className="h-3.5 w-3.5" /> Logout
        </Button>
      </div>

      <h1>User Profile</h1>
      <p className="mt-1 text-sm text-ink-muted">
        Manage your permitted account details and access your saved geospatial resources.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-1">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-navy/10 text-navy">
              <User className="h-6 w-6 text-teal" />
            </div>
            <div>
              <p className="font-semibold text-navy">{profile?.full_name || user?.displayName || 'User'}</p>
              <p className="text-xs text-ink-muted">{user?.email}</p>
            </div>
          </div>

          <dl className="mt-5 space-y-2.5 border-t border-surface-border pt-4 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-ink-muted">Role:</dt>
              <dd><StatusBadge variant="navy">{role}</StatusBadge></dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-ink-muted">Email Status:</dt>
              <dd>
                <StatusBadge variant={user?.emailVerified ? 'success' : 'warning'}>
                  {user?.emailVerified ? 'Verified' : 'Pending'}
                </StatusBadge>
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-ink-muted">Account Status:</dt>
              <dd className="font-medium text-navy">{profile?.account_status || 'active'}</dd>
            </div>
          </dl>

          <div className="mt-5 space-y-2 border-t border-surface-border pt-4 text-xs font-medium">
            <Link href="/saved-resources" className="flex items-center gap-2 text-navy hover:text-teal-dark">
              <Bookmark className="h-3.5 w-3.5 text-teal" /> Saved Resources
            </Link>
            <Link href="/download-history" className="flex items-center gap-2 text-navy hover:text-teal-dark">
              <Download className="h-3.5 w-3.5 text-teal" /> Download History
            </Link>
            <Link href="/account-settings" className="flex items-center gap-2 text-navy hover:text-teal-dark">
              <Settings className="h-3.5 w-3.5 text-teal" /> Account Settings & Password
            </Link>
            {(role === 'admin' || role === 'super_admin') ? (
              <Link href="/admin" className="flex items-center gap-2 text-teal-dark hover:underline">
                <ShieldCheck className="h-3.5 w-3.5" /> Open Admin Dashboard
              </Link>
            ) : null}
          </div>
        </Card>

        <Card className="p-6 lg:col-span-2">
          <h2 className="text-base font-semibold text-navy">Edit Profile</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Role, UID, and verification status are managed securely by the server.
          </p>

          <form onSubmit={handleSave} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-navy">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-navy">Organization</label>
                <input
                  type="text"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  className="mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-navy">Designation</label>
                <input
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
            <Button type="submit" loading={saving}>
              Save Profile Changes
            </Button>
          </form>

          {msg ? (
            <p className="mt-4 rounded-md bg-surface-muted p-3 text-xs text-navy">{msg}</p>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <RequireAuth>
      <ProfileContent />
    </RequireAuth>
  );
}
