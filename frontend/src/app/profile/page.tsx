'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { Bookmark, Clock, Download, Settings, User } from 'lucide-react';
import { getFirebaseAuth } from '@/lib/firebase';
import { apiClient, type DownloadRecordItem, type SavedResourceItem } from '@/lib/api-client';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';

export default function ProfilePage() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [savedItems, setSavedItems] = useState<SavedResourceItem[]>([]);
  const [downloadHistory, setDownloadHistory] = useState<DownloadRecordItem[]>([]);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (auth) {
      const unsub = onAuthStateChanged(auth, async (fbUser) => {
        setUser(fbUser);
        if (fbUser) {
          try {
            const token = await fbUser.getIdToken();
            const [saved, downloads] = await Promise.all([
              apiClient.users.listSavedResources(token),
              apiClient.downloads.history(token),
            ]);
            setSavedItems(saved);
            setDownloadHistory(downloads);
          } catch {
            // Backend may be offline in static preview
          }
        }
      });
      return () => unsub();
    }
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('viba_nexus_recent_searches');
      if (saved) setRecentSearches(JSON.parse(saved));
    } catch {
      // Ignore storage errors
    }
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-4">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'My Profile' }]} />
      </div>

      <h1>User Account & Discovery Profile</h1>
      <p className="mt-1 text-sm text-ink-muted">
        Manage your profile, saved resources, recent searches, and download history.
      </p>

      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <User className="h-4 w-4 text-teal" /> Profile Information
          </h2>
          {user ? (
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-muted">Name:</dt>
                <dd className="font-medium text-navy">{user.displayName || 'Not set'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-muted">Email:</dt>
                <dd className="font-medium text-navy">{user.email}</dd>
              </div>
            </dl>
          ) : (
            <div className="mt-3 text-sm text-ink-muted">
              <p>You are browsing as a guest. Sign in to sync your profile across devices.</p>
              <Link
                href="/login"
                className="mt-3 inline-flex rounded-md bg-navy px-4 py-2 text-xs font-medium text-white hover:bg-navy-light"
              >
                Sign In
              </Link>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <Clock className="h-4 w-4 text-teal" /> Recent Searches
          </h2>
          {recentSearches.length === 0 ? (
            <p className="mt-3 text-sm text-ink-muted">No recent searches recorded in this browser.</p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {recentSearches.map((term) => (
                <Link
                  key={term}
                  href={`/explore?q=${encodeURIComponent(term)}`}
                  className="rounded-full border border-surface-border bg-surface-muted px-3 py-1 text-xs text-navy hover:border-teal"
                >
                  {term}
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <Bookmark className="h-4 w-4 text-teal" /> Saved Resources
          </h2>
          {savedItems.length === 0 ? (
            <p className="mt-3 text-sm text-ink-muted">
              No saved resources yet. Browse the{' '}
              <Link href="/explore" className="font-medium text-teal-dark hover:underline">
                Resource Catalogue
              </Link>{' '}
              to bookmark datasets.
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {savedItems.map((s) => (
                <li key={s.saved_id}>
                  <Link href={`/resource/${s.resource_id}`} className="text-teal-dark hover:underline">
                    Resource {s.resource_id}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <Download className="h-4 w-4 text-teal" /> Download History & Settings
          </h2>
          {downloadHistory.length === 0 ? (
            <p className="mt-3 text-sm text-ink-muted">
              No download records yet. Genuine download events are recorded here when authenticated.
            </p>
          ) : (
            <ul className="mt-3 space-y-1.5 text-xs text-ink-muted">
              {downloadHistory.slice(0, 5).map((d) => (
                <li key={d.download_id}>
                  {d.resource_id} ({d.file_format}) — {d.download_status}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
            <Settings className="h-3.5 w-3.5" /> Connected to Firebase Authentication
          </div>
        </Card>
      </div>
    </div>
  );
}
