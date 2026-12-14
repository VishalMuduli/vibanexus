'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Script from 'next/script';
import {
  Bookmark,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  LogOut,
  Receipt,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Upload,
  User,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type {
  KycProfileRecord,
  KycStatus,
  PlanCode,
  PopupRecord,
  SubscriptionPlanConfig,
  UserDashboardSummary,
} from '@/types';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { DocumentUploadModal } from '@/components/kyc/DocumentUploadModal';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

type ProfileTab = 'personal' | 'verification' | 'subscription' | 'downloads' | 'payments';

interface StagedFile {
  file: File;
  previewUrl: string | null;
}

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayFailedResponse {
  error?: { description?: string; reason?: string };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, handler: (resp: RazorpayFailedResponse) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

function formatKycStatusLabel(status?: KycStatus): string {
  switch (status) {
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'resubmission_required':
      return 'Resubmission Required';
    case 'suspended':
      return 'Suspended';
    case 'documents_submitted':
      return 'Documents Submitted';
    case 'processing':
    case 'manual_review_required':
    case 'pending_verification':
    case 'ai_verification_completed':
    case 'official_verification_pending':
      return 'Pending Verification';
    default:
      return 'Not Submitted';
  }
}

function kycStatusVariant(status?: KycStatus): 'success' | 'danger' | 'warning' | 'neutral' {
  if (status === 'approved') return 'success';
  if (status === 'rejected' || status === 'suspended') return 'danger';
  if (!status || status === 'not_submitted') return 'neutral';
  return 'warning';
}

function ProfileContent() {
  const { user, role, profile, refreshProfile, logout } = useAuth();
  const isAdmin = Boolean(user && (role === 'admin' || role === 'super_admin'));
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialTab = (searchParams.get('tab') as ProfileTab) || 'personal';
  const [activeTab, setActiveTab] = useState<ProfileTab>(
    ['personal', 'verification', 'subscription', 'downloads', 'payments'].includes(initialTab)
      ? initialTab
      : 'personal'
  );

  // Personal Info state
  const [fullName, setFullName] = useState('');
  const [organization, setOrganization] = useState('');
  const [designation, setDesignation] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Backend data state (KYC, Subscription, Usage, Payments)
  const [dashboard, setDashboard] = useState<UserDashboardSummary | null>(null);
  const [kyc, setKyc] = useState<KycProfileRecord | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlanConfig[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Identity Verification state
  const [kycName, setKycName] = useState('');
  const [kycEmail, setKycEmail] = useState('');
  const [kycMobile, setKycMobile] = useState('');
  const [aadhaarOrVid, setAadhaarOrVid] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [pdfPassword, setPdfPassword] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<Record<string, StagedFile>>({});
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [submittingKyc, setSubmittingKyc] = useState(false);
  const [kycMsg, setKycMsg] = useState<string | null>(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadPopupConfig, setUploadPopupConfig] = useState<PopupRecord | null>(null);

  // Subscription & Razorpay state
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'debit_card' | 'credit_card' | 'net_banking'>('upi');
  const [processingPlan, setProcessingPlan] = useState<PlanCode | null>(null);
  const [subMsg, setSubMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Record<string, unknown> | null>(null);

  const loadAccountData = useCallback(async () => {
    setLoadingData(true);
    setGlobalError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const [dash, kycRec, planList, activePopups] = await Promise.all([
        apiClient.subscriptions.getDashboard(token).catch(() => null),
        apiClient.kyc.getMe(token).catch(() => null),
        apiClient.subscriptions.listPlans().catch(() => []),
        apiClient.popups.getActive(token).catch(() => []),
      ]);
      setUploadPopupConfig(activePopups.find((p) => p.category === 'identity_document_upload') || null);
      setDashboard(dash);
      setKyc(kycRec || dash?.kyc_profile || null);
      setPlans(planList);

      const effectiveKyc = kycRec || dash?.kyc_profile;
      if (effectiveKyc) {
        setKycName(effectiveKyc.full_name);
        setKycEmail(effectiveKyc.email);
        setKycMobile(effectiveKyc.mobile_number);
        if (effectiveKyc.date_of_birth) setDateOfBirth(effectiveKyc.date_of_birth);
      } else {
        setKycName(profile?.full_name || user?.displayName || '');
        setKycEmail(user?.email || profile?.email || '');
      }
    } catch (err) {
      setGlobalError(err instanceof ApiClientError ? err.message : 'Unable to load account details.');
    } finally {
      setLoadingData(false);
    }
  }, [user, profile]);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setOrganization(profile.organization || '');
      setDesignation(profile.designation || '');
    } else if (user) {
      setFullName(user.displayName || '');
    }
  }, [profile, user]);

  useEffect(() => {
    void loadAccountData();
  }, [loadAccountData]);

  useEffect(() => {
    const t = searchParams.get('tab') as ProfileTab | null;
    if (t && ['personal', 'verification', 'subscription', 'downloads', 'payments'].includes(t)) {
      setActiveTab(t);
    }
  }, [searchParams]);

  const saveProfileToBackend = useCallback(
    async (isAutoSave = false) => {
      if (!fullName.trim() || fullName.trim().length < 2) {
        if (!isAutoSave) setProfileError('Full name must be at least 2 characters.');
        return;
      }
      setSavingProfile(true);
      setProfileError(null);
      if (!isAutoSave) setProfileMsg(null);
      try {
        await apiClient.users.updateMe({
          full_name: fullName.trim(),
          organization: organization.trim() || undefined,
          designation: designation.trim() || undefined,
        });
        await refreshProfile();
        setProfileMsg(isAutoSave ? 'Auto-saved to Firebase.' : 'Profile saved to Firebase.');
      } catch (err) {
        setProfileError(err instanceof ApiClientError ? err.message : 'Unable to save profile changes.');
      } finally {
        setSavingProfile(false);
      }
    },
    [designation, fullName, organization, refreshProfile]
  );

  useEffect(() => {
    if (!profile || activeTab !== 'personal') return;
    const isDirty =
      fullName.trim() !== (profile.full_name || '').trim() ||
      organization.trim() !== (profile.organization || '').trim() ||
      designation.trim() !== (profile.designation || '').trim();
    if (!isDirty || fullName.trim().length < 2) return;
    const timer = setTimeout(() => {
      void saveProfileToBackend(true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [activeTab, designation, fullName, organization, profile, saveProfileToBackend]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveProfileToBackend(false);
  };

  const handleStageFile = (docType: string, file: File | undefined) => {
    if (!file) return;
    setGlobalError(null);
    const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    setStagedFiles((prev) => {
      if (prev[docType]?.previewUrl) URL.revokeObjectURL(prev[docType].previewUrl!);
      return { ...prev, [docType]: { file, previewUrl } };
    });
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError(null);
    setKycMsg(null);

    if (!consentAccepted) {
      setGlobalError('Please accept the identity verification consent checkbox before submitting.');
      return;
    }

    setSubmittingKyc(true);
    try {
      const token = (await user?.getIdToken()) || undefined;
      if (!kyc || kyc.status !== 'approved') {
        const saved = await apiClient.kyc.submit(
          {
            full_name: kycName.trim(),
            mobile_number: kycMobile.trim(),
            email: kycEmail.trim(),
            aadhaar_or_vid: aadhaarOrVid.trim() || kyc?.aadhaar_masked || '',
            pan_number: panNumber.trim().toUpperCase(),
            date_of_birth: dateOfBirth.trim() || undefined,
            consent_accepted: consentAccepted,
          },
          token
        );
        setKyc(saved);
        const missingDocs =
          !(saved.aadhaar_front_uploaded || saved.e_aadhaar_uploaded) ||
          !(saved.pan_card_uploaded || saved.e_pan_uploaded);
        if (missingDocs) {
          setKycMsg('Identity details saved. Please upload your Aadhaar and PAN documents below.');
          setUploadModalOpen(true);
          return;
        }
      }

      await loadAccountData();
      setKycMsg(
        'Your identity documents have been submitted successfully and are awaiting verification. Your documents will be reviewed by our team within 24 hours.'
      );
    } catch (err) {
      setGlobalError(err instanceof ApiClientError ? err.message : 'Identity verification submission failed.');
    } finally {
      setSubmittingKyc(false);
    }
  };

  const handleActivateFreeTrial = async () => {
    setGlobalError(null);
    setSubMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const sub = await apiClient.subscriptions.activateFreeTrial(token);
      setSubMsg(`Free Trial activated until ${sub.expires_at.slice(0, 10)} (${sub.daily_download_limit} download/day).`);
      await loadAccountData();
    } catch (err) {
      setGlobalError(err instanceof ApiClientError ? err.message : 'Identity approval is required before activating Free Trial.');
    }
  };

  const handlePurchasePlan = async (plan: SubscriptionPlanConfig) => {
    setGlobalError(null);
    setSubMsg(null);

    if (plan.plan_code === 'free_trial') {
      await handleActivateFreeTrial();
      return;
    }

    if ((kyc?.status || dashboard?.kyc_status) !== 'approved') {
      setGlobalError(
        'Identity verification approval is required before activating a paid subscription. Complete Aadhaar & PAN verification in the Identity Verification tab first.'
      );
      return;
    }

    if (!window.Razorpay) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load Razorpay Checkout script.'));
        document.body.appendChild(script);
      }).catch(() => undefined);
    }

    if (!window.Razorpay) {
      setGlobalError('Razorpay Checkout script failed to load. Please refresh and try again.');
      return;
    }

    setProcessingPlan(plan.plan_code);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const order = await apiClient.razorpay.createOrder(
        {
          amount: Math.round(plan.price_inr * 100),
          currency: 'INR',
          plan_code: plan.plan_code,
          payment_method: paymentMethod,
        },
        token
      );

      const razorpayKey = order.key_id || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
      if (!razorpayKey) {
        setProcessingPlan(null);
        setGlobalError('Razorpay Key ID is not configured on the server.');
        return;
      }

      const rzp = new window.Razorpay({
        key: razorpayKey,
        amount: order.amount,
        currency: order.currency,
        name: 'ViBa Nexus',
        description: `${plan.name} Subscription (${plan.validity_days} days)`,
        order_id: order.order_id,
        prefill: {
          name: profile?.full_name || user?.displayName || undefined,
          email: user?.email || undefined,
        },
        theme: { color: '#0095FF' },
        modal: {
          ondismiss: () => {
            setProcessingPlan(null);
            setGlobalError('Payment checkout was cancelled.');
          },
        },
        handler: async (response: RazorpaySuccessResponse) => {
          try {
            const freshToken = (await user?.getIdToken()) || token;
            const verified = await apiClient.razorpay.verifyPayment(
              {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                internal_order_id: order.internal_order_id,
              },
              freshToken
            );
            if (verified.subscription && verified.payment) {
              await loadAccountData();
              setSubMsg(
                `Payment verified! ${verified.subscription.plan_name} is now active until ${verified.subscription.expires_at.slice(0, 10)}.`
              );
            } else {
              setGlobalError('Payment verification did not return an active subscription.');
            }
          } catch (err) {
            const reason = err instanceof ApiClientError ? err.message : 'Payment signature verification failed.';
            router.push(`/subscriptions/payment-failed?reason=${encodeURIComponent(reason)}`);
          } finally {
            setProcessingPlan(null);
          }
        },
      });

      rzp.on('payment.failed', (resp: RazorpayFailedResponse) => {
        setProcessingPlan(null);
        const reason = resp.error?.description || resp.error?.reason || 'Razorpay payment failed.';
        router.push(`/subscriptions/payment-failed?reason=${encodeURIComponent(reason)}`);
      });

      rzp.open();
    } catch (err) {
      setProcessingPlan(null);
      setGlobalError(err instanceof ApiClientError ? err.message : 'Unable to start Razorpay checkout.');
    }
  };

  const handleViewReceipt = async (transactionId: string) => {
    try {
      const token = (await user?.getIdToken()) || undefined;
      setReceipt(await apiClient.subscriptions.getReceipt(transactionId, token));
    } catch (err) {
      setGlobalError(err instanceof ApiClientError ? err.message : 'Unable to load payment receipt.');
    }
  };

  const renderUploadSlot = (docType: string, label: string, alreadyUploaded: boolean) => {
    const staged = stagedFiles[docType];
    const pct = uploadProgress[docType];
    return (
      <div key={docType} className="rounded-lg border border-surface-border bg-surface-muted p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-navy">{label}</span>
          <StatusBadge variant={staged ? 'warning' : alreadyUploaded ? 'success' : 'neutral'}>
            {staged ? 'Selected' : alreadyUploaded ? 'Uploaded' : 'Pending'}
          </StatusBadge>
        </div>
        {staged && (
          <div className="mt-2 rounded border border-surface-border bg-white p-2">
            {staged.previewUrl ? (
              <img src={staged.previewUrl} alt={`${label} preview`} className="max-h-28 w-full rounded object-contain" />
            ) : (
              <div className="flex items-center gap-1.5 text-[11px] text-navy">
                <FileText className="h-3.5 w-3.5 text-teal" />
                <span className="truncate font-mono">{staged.file.name}</span>
              </div>
            )}
          </div>
        )}
        {pct !== undefined && (
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-border">
            <div className="h-full bg-teal transition-all" style={{ width: `${pct}%` }} />
          </div>
        )}
        <label className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded border border-surface-border bg-white px-2.5 py-1 text-[11px] font-medium text-navy hover:border-teal">
          <Upload className="h-3 w-3 text-teal" />
          {staged || alreadyUploaded ? 'Replace File' : 'Upload PDF / JPG / PNG'}
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.pdf"
            onChange={(e) => handleStageFile(docType, e.target.files?.[0])}
            className="hidden"
          />
        </label>
      </div>
    );
  };

  const effectiveStatus = kyc?.status || dashboard?.kyc_status || 'not_submitted';
  const activeSub = dashboard?.subscription || null;
  const latestPaidTx = dashboard?.payments?.find((p) => p.payment_status === 'paid') || dashboard?.payments?.[0];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'User Profile' }]} />
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadAccountData()}>
            <RefreshCw className="mr-1 h-3.5 w-3.5" /> Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={logout}>
            <LogOut className="mr-1 h-3.5 w-3.5" /> Logout
          </Button>
        </div>
      </div>

      <h1>User Profile</h1>
      <p className="mt-1 text-sm text-ink-muted">
        Manage your personal information, Aadhaar &amp; PAN verification, subscription plans, daily download usage, and payment history.
      </p>

      {globalError && (
        <div className="mt-4">
          <ErrorMessage message={globalError} />
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-4">
        {/* Left Sidebar Summary */}
        <Card className="h-fit p-5 lg:col-span-1">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-navy/10 text-navy">
              <User className="h-6 w-6 text-teal" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-semibold text-navy">{profile?.full_name || user?.displayName || 'User'}</p>
              <p className="truncate text-xs text-ink-muted">{user?.email}</p>
            </div>
          </div>

          <dl className="mt-5 space-y-2.5 border-t border-surface-border pt-4 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-ink-muted">Identity KYC:</dt>
              <dd>
                <StatusBadge variant={kycStatusVariant(effectiveStatus)}>
                  {formatKycStatusLabel(effectiveStatus)}
                </StatusBadge>
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-ink-muted">Account Status:</dt>
              <dd className="font-medium text-navy uppercase">{dashboard?.account_status || profile?.account_status || 'active'}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-ink-muted">Active Plan:</dt>
              <dd className="font-medium text-navy">{isAdmin ? 'Admin Unlimited' : activeSub ? activeSub.plan_name : 'None'}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-ink-muted">Today Quota:</dt>
              <dd className="font-mono font-semibold text-teal">
                {isAdmin ? 'Unlimited' : dashboard ? `${dashboard.remaining_today} / ${dashboard.daily_limit} left` : '—'}
              </dd>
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
              <Settings className="h-3.5 w-3.5 text-teal" /> Account Settings &amp; Password
            </Link>
          </div>
        </Card>

        {/* Right Main Content with 5 Tabs */}
        <div className="space-y-4 lg:col-span-3">
          <div className="flex flex-wrap gap-1.5 rounded-lg border border-surface-border bg-white p-1.5">
            {(
              [
                { id: 'personal', label: '1. Personal Information', icon: User },
                { id: 'verification', label: '2. Identity Verification', icon: ShieldCheck },
                { id: 'subscription', label: '3. Subscription & Plans', icon: CreditCard },
                { id: 'downloads', label: '4. Download Usage', icon: Download },
                { id: 'payments', label: '5. Payment History', icon: Receipt },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors ${isActive ? 'bg-navy text-white' : 'text-ink hover:bg-surface-muted hover:text-navy'
                    }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${isActive ? 'text-teal-light' : 'text-teal'}`} />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: Personal Information */}
          {activeTab === 'personal' && (
            <Card className="p-6 text-xs">
              <h2 className="text-base font-semibold text-navy">Personal Information</h2>
              <div className="mt-4 grid gap-3 rounded-lg border border-surface-border bg-surface-muted p-4 sm:grid-cols-2">
                <div>
                  <span className="text-ink-muted">Full Name</span>
                  <p className="font-semibold text-navy">{profile?.full_name || user?.displayName || '—'}</p>
                </div>
                <div>
                  <span className="text-ink-muted">Email Address</span>
                  <p className="font-semibold text-navy">{user?.email || profile?.email || '—'}</p>
                </div>
                <div>
                  <span className="text-ink-muted">Mobile Number</span>
                  <p className="font-semibold text-navy">{dashboard?.mobile_number || kyc?.mobile_number || '—'}</p>
                </div>
                <div>
                  <span className="text-ink-muted">Account Registration Date</span>
                  <p className="font-mono font-semibold text-navy">
                    {user?.metadata?.creationTime
                      ? new Date(user.metadata.creationTime).toISOString().slice(0, 10)
                      : profile?.created_at?.slice(0, 10) || '—'}
                  </p>
                </div>
                <div>
                  <span className="text-ink-muted">Account Status</span>
                  <p className="font-semibold uppercase text-navy">
                    {dashboard?.account_status || profile?.account_status || 'active'}
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveProfile} className="mt-6 space-y-4">
                <h3 className="text-sm font-semibold text-navy">Update Profile Details</h3>
                <div>
                  <label className="block font-medium text-navy">Full Name</label>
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
                    <label className="block font-medium text-navy">Organization</label>
                    <input
                      type="text"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      className="mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-navy">Designation</label>
                    <input
                      type="text"
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      className="mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="submit" loading={savingProfile}>
                    {savingProfile ? 'Saving...' : 'Save Profile Changes'}
                  </Button>
                  {savingProfile && <span className="text-xs text-ink-muted">Saving to Firebase...</span>}
                </div>
                {profileError && (
                  <p className="rounded-md border border-rose-200 bg-rose-50 p-3 text-rose-700">{profileError}</p>
                )}
                {profileMsg && (
                  <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-emerald-800">{profileMsg}</p>
                )}
              </form>
            </Card>
          )}

          {/* TAB 2: Identity Verification (Aadhaar & PAN) */}
          {activeTab === 'verification' && (
            <div className="space-y-4">
              <Card className="p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-navy">Identity Verification Status</h2>
                    <p className="mt-0.5 text-ink-muted">
                      Approved Aadhaar &amp; PAN verification unlocks your 14-day Free Trial and resource downloads. Uploads never consume download credits.
                    </p>
                  </div>
                  <StatusBadge variant={kycStatusVariant(effectiveStatus)}>
                    {formatKycStatusLabel(effectiveStatus)}
                  </StatusBadge>
                </div>

                {kyc && (
                  <div className="mt-4 space-y-3">
                    <div className="grid gap-3 rounded-lg border border-surface-border bg-surface-muted p-3 sm:grid-cols-4">
                      <div>
                        <span className="text-ink-muted">Aadhaar Document</span>
                        <p className="font-semibold text-navy">
                          {kyc.aadhaar_front_uploaded || kyc.e_aadhaar_uploaded ? 'Uploaded' : 'Not Uploaded'}
                        </p>
                      </div>
                      <div>
                        <span className="text-ink-muted">PAN Document</span>
                        <p className="font-semibold text-navy">
                          {kyc.pan_card_uploaded || kyc.e_pan_uploaded ? 'Uploaded' : 'Not Uploaded'}
                        </p>
                      </div>
                      <div>
                        <span className="text-ink-muted">Verification Status</span>
                        <p className="font-semibold text-navy">
                          {formatKycStatusLabel(kyc.status)}
                        </p>
                      </div>
                      <div>
                        <span className="text-ink-muted">Submitted Date &amp; Time</span>
                        <p className="font-semibold text-navy">
                          {new Date(kyc.updated_at || kyc.submitted_at).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    {(kyc.aadhaar_front_uploaded || kyc.e_aadhaar_uploaded || kyc.pan_card_uploaded || kyc.e_pan_uploaded) &&
                      ['processing', 'documents_submitted', 'manual_review_required', 'pending_verification', 'ai_verification_completed', 'official_verification_pending'].includes(
                        kyc.status
                      ) && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                          <p className="font-semibold">
                            Your identity documents have been submitted successfully and are awaiting verification. Your documents will be reviewed by our team within 24 hours.
                          </p>
                          <p className="mt-1 text-[11px] text-emerald-800">
                            Status: Pending Verification · Submitted on {new Date(kyc.updated_at || kyc.submitted_at).toLocaleString()}
                          </p>
                        </div>
                      )}
                  </div>
                )}

                {kyc &&
                  kyc.status !== 'approved' &&
                  kyc.status !== 'rejected' &&
                  kyc.status !== 'resubmission_required' &&
                  kyc.status !== 'suspended' &&
                  (kyc.aadhaar_front_uploaded || kyc.e_aadhaar_uploaded || kyc.pan_card_uploaded || kyc.e_pan_uploaded) && (
                    <p className="mt-3 rounded border border-surface-border bg-white p-2.5 text-ink-muted">
                      Your identity documents have been submitted successfully and are awaiting verification.
                    </p>
                  )}

                {kyc?.rejection_remarks && (
                  <p className="mt-3 rounded border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                    <strong>Reviewer Remarks / Rejection Reason:</strong> {kyc.rejection_remarks}
                  </p>
                )}
              </Card>

              {kycMsg && (
                <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{kycMsg}</Card>
              )}

              <form onSubmit={handleSubmitVerification} className="space-y-4">
                <Card className="p-5 text-xs">
                  <h3 className="text-sm font-semibold text-navy">Identity Details</h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-medium text-navy">Full Name *</label>
                      <input
                        type="text"
                        required
                        value={kycName}
                        onChange={(e) => setKycName(e.target.value)}
                        className="w-full rounded-md border border-surface-border px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium text-navy">Email *</label>
                      <input
                        type="email"
                        required
                        value={kycEmail}
                        onChange={(e) => setKycEmail(e.target.value)}
                        className="w-full rounded-md border border-surface-border px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium text-navy">Mobile Number *</label>
                      <input
                        type="text"
                        required
                        value={kycMobile}
                        onChange={(e) => setKycMobile(e.target.value)}
                        placeholder="10-digit mobile"
                        className="w-full rounded-md border border-surface-border px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium text-navy">Date of Birth (Optional)</label>
                      <input
                        type="text"
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        placeholder="DD/MM/YYYY"
                        className="w-full rounded-md border border-surface-border px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium text-navy">Aadhaar / Masked Aadhaar / VID *</label>
                      <input
                        type="text"
                        required={!kyc?.aadhaar_masked}
                        value={aadhaarOrVid}
                        onChange={(e) => setAadhaarOrVid(e.target.value)}
                        placeholder={kyc?.aadhaar_masked || 'XXXX-XXXX-1234 or 12-digit Aadhaar'}
                        className="w-full rounded-md border border-surface-border px-3 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium text-navy">PAN Number *</label>
                      <input
                        type="text"
                        required
                        maxLength={10}
                        value={panNumber}
                        onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                        placeholder="ABCDE1234F"
                        className="w-full rounded-md border border-surface-border px-3 py-2 font-mono uppercase"
                      />
                    </div>
                  </div>
                </Card>

                <Card className="p-5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-navy">Aadhaar &amp; PAN Documents</h3>
                      <p className="mt-0.5 text-ink-muted">
                        Upload Aadhaar Front, Aadhaar Back (if required), and PAN Card (PDF, JPG, JPEG, PNG).
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={effectiveStatus === 'approved' || !kyc}
                      onClick={() => setUploadModalOpen(true)}
                    >
                      <Upload className="mr-1.5 h-3.5 w-3.5" />
                      Upload Documents
                    </Button>
                  </div>
                  {!kyc && (
                    <p className="mt-2 text-[11px] text-amber-800">
                      Save your identity details below first, then click Upload Documents to open the secure upload modal.
                    </p>
                  )}
                </Card>

                <Card className="p-5 text-xs">
                  <label className="flex items-start gap-2 text-ink-muted">
                    <input
                      type="checkbox"
                      checked={consentAccepted}
                      onChange={(e) => setConsentAccepted(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I consent to ViBa Nexus collecting, encrypting, and verifying my Aadhaar and PAN documents for identity verification and download authorization. Documents are encrypted at rest and never exposed publicly.
                    </span>
                  </label>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="submit" disabled={submittingKyc || effectiveStatus === 'approved'}>
                      {submittingKyc
                        ? 'Submitting...'
                        : effectiveStatus === 'approved'
                          ? 'Verification Approved'
                          : effectiveStatus === 'resubmission_required' || effectiveStatus === 'rejected'
                            ? 'Resubmit for Verification'
                            : 'Save Identity Details'}
                    </Button>
                    {kyc && effectiveStatus !== 'approved' && (
                      <Button type="button" variant="outline" onClick={() => setUploadModalOpen(true)}>
                        <Upload className="mr-1.5 h-3.5 w-3.5" />
                        Upload Documents
                      </Button>
                    )}
                  </div>
                </Card>
              </form>
            </div>
          )}

          {/* TAB 3: Subscription & Plans */}
          {activeTab === 'subscription' && (
            <div className="space-y-4">
              {isAdmin ? (
                <Card className="border-emerald-200 bg-emerald-50/70 p-5 text-xs text-emerald-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-navy">Administrator Unlimited Access</h2>
                    <StatusBadge variant="success">UNRESTRICTED</StatusBadge>
                  </div>
                  <p className="mt-2">
                    Admin and Super Admin accounts do not require KYC verification, an active subscription plan, or daily download quotas.
                  </p>
                </Card>
              ) : activeSub ? (
                <Card className="border-emerald-200 bg-emerald-50/50 p-5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-navy">Current Subscription: {activeSub.plan_name}</h2>
                    <StatusBadge variant="success">{activeSub.status.toUpperCase()}</StatusBadge>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    <p>Activated: <strong className="font-mono text-navy">{activeSub.started_at.slice(0, 10)}</strong></p>
                    <p>Expires: <strong className="font-mono text-navy">{activeSub.expires_at.slice(0, 10)}</strong></p>
                    <p>Remaining Days: <strong className="text-navy">{Math.max(0, Math.ceil((new Date(activeSub.expires_at).getTime() - Date.now()) / 86400000))} days</strong></p>
                    <p>Payment Status: <strong className="text-navy">{latestPaidTx ? latestPaidTx.payment_status.toUpperCase() : 'FREE TRIAL'}</strong></p>
                    <p>Transaction ID: <strong className="font-mono text-navy">{activeSub.payment_transaction_id || latestPaidTx?.transaction_id || '—'}</strong></p>
                    <p>Daily Limit: <strong className="text-navy">{activeSub.daily_download_limit} downloads/day</strong></p>
                  </div>
                </Card>
              ) : (
                <Card className="border-amber-200 bg-amber-50/60 p-4 text-xs text-amber-900">
                  <p className="flex items-center gap-2 font-semibold">
                    <ShieldAlert className="h-4 w-4 text-amber-700" />
                    No active subscription. {effectiveStatus === 'approved' ? 'Choose a plan below.' : 'Complete Identity Verification to unlock your 14-day Free Trial or purchase a paid plan.'}
                  </p>
                </Card>
              )}

              {subMsg && (
                <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{subMsg}</Card>
              )}

              <Card className="flex flex-wrap items-center gap-2 p-4 text-xs">
                <span className="font-semibold text-navy">Payment Method:</span>
                {(['upi', 'debit_card', 'credit_card', 'net_banking'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`rounded border px-2.5 py-1 font-medium ${paymentMethod === m ? 'border-navy bg-navy text-white' : 'border-surface-border bg-white text-ink'
                      }`}
                  >
                    {m.replace('_', ' ').toUpperCase()}
                  </button>
                ))}
              </Card>

              <div className="grid gap-4 sm:grid-cols-2">
                {plans.map((p) => {
                  const isFree = p.plan_code === 'free_trial';
                  const isCurrent = activeSub?.plan_code === p.plan_code;
                  return (
                    <Card key={p.plan_code} className="flex flex-col justify-between p-5 text-xs">
                      <div>
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-bold text-navy">{p.name}</h3>
                          {isCurrent && <StatusBadge variant="success">Current Plan</StatusBadge>}
                        </div>
                        <p className="mt-2 text-2xl font-bold text-navy">₹{p.price_inr}</p>
                        <p className="mt-1 font-medium text-teal">
                          {p.validity_days === 90 ? '3 Months' : p.validity_days === 365 ? '1 Year' : `${p.validity_days} Days`} · {p.daily_download_limit} Download{p.daily_download_limit > 1 ? 's' : ''}/Day
                        </p>
                        <p className="mt-2 text-ink-muted">{p.description}</p>
                      </div>
                      <div className="mt-4">
                        <Button
                          className="w-full"
                          variant={isFree ? 'outline' : 'primary'}
                          disabled={processingPlan === p.plan_code || (isFree && Boolean(dashboard?.free_trial_used))}
                          onClick={() => void handlePurchasePlan(p)}
                        >
                          {isFree
                            ? dashboard?.free_trial_used
                              ? 'Free Trial Claimed'
                              : 'Activate Free Trial'
                            : processingPlan === p.plan_code
                              ? 'Processing Razorpay...'
                              : isCurrent
                                ? 'Renew / Extend Now'
                                : 'Purchase Now'}
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: Download Usage */}
          {activeTab === 'downloads' && (
            <Card className="p-6 text-xs">
              <h2 className="text-base font-semibold text-navy">Daily Download Usage</h2>
              {loadingData ? (
                <p className="mt-3 text-ink-muted">Loading download usage...</p>
              ) : (
                <>
                  <div className="mt-4 grid gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border border-surface-border bg-surface-muted p-3">
                      <span className="text-ink-muted">Daily Allowance</span>
                      <p className="mt-1 text-xl font-bold text-navy">{dashboard?.daily_limit ?? 0}</p>
                    </div>
                    <div className="rounded-lg border border-surface-border bg-surface-muted p-3">
                      <span className="text-ink-muted">Used Today</span>
                      <p className="mt-1 text-xl font-bold text-navy">{dashboard?.downloads_used_today ?? 0}</p>
                    </div>
                    <div className="rounded-lg border border-surface-border bg-surface-muted p-3">
                      <span className="text-ink-muted">Remaining Today</span>
                      <p className="mt-1 text-xl font-bold text-teal">{dashboard?.remaining_today ?? 0}</p>
                    </div>
                    <div className="rounded-lg border border-surface-border bg-surface-muted p-3">
                      <span className="text-ink-muted">Daily Reset Time</span>
                      <p className="mt-1 font-semibold text-navy">12:00 AM IST</p>
                    </div>
                  </div>

                  <h3 className="mt-6 text-sm font-semibold text-navy">Recent Download History</h3>
                  {!dashboard?.download_history?.length ? (
                    <p className="mt-2 text-ink-muted">No downloads recorded yet.</p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {dashboard.download_history.map((d, i) => (
                        <div key={String(d.download_id || i)} className="flex flex-wrap items-center justify-between gap-2 rounded border border-surface-border p-2.5">
                          <span className="font-medium text-navy">{String(d.resource_title || d.file_name || d.resource_id)}</span>
                          <span className="font-mono text-[11px] text-ink-muted">
                            {String(d.timestamp || '').slice(0, 19).replace('T', ' ')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </Card>
          )}

          {/* TAB 5: Payment History */}
          {activeTab === 'payments' && (
            <Card className="p-6 text-xs">
              <h2 className="text-base font-semibold text-navy">Payment History</h2>
              {!dashboard?.payments?.length ? (
                <p className="mt-3 text-ink-muted">No payment transactions recorded yet.</p>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {dashboard.payments.map((p) => (
                    <div key={p.transaction_id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-surface-border p-3">
                      <div>
                        <p className="font-semibold text-navy">
                          {p.plan_code.toUpperCase()} · ₹{p.amount_inr} ({p.payment_method.toUpperCase()})
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                          Tx: {p.transaction_id} · Status: {p.payment_status.toUpperCase()} · {p.created_at.slice(0, 19).replace('T', ' ')}
                        </p>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => void handleViewReceipt(p.transaction_id)}>
                        View Receipt
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {receipt && (
                <div className="mt-4 rounded-lg border border-surface-border bg-surface-muted p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 font-semibold text-navy">
                      <CheckCircle2 className="h-4 w-4 text-teal" /> Payment Receipt
                    </h3>
                    <button type="button" onClick={() => setReceipt(null)} className="text-ink-muted hover:text-navy">
                      Close
                    </button>
                  </div>
                  <pre className="mt-2 overflow-auto text-[11px] text-navy">{JSON.stringify(receipt, null, 2)}</pre>
                </div>
              )}
            </Card>
          )}
        </div>
      </div>

      <DocumentUploadModal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        kyc={kyc}
        popupConfig={uploadPopupConfig}
        onSuccess={(updated) => {
          setKyc(updated);
          setKycMsg(
            'Your identity documents have been submitted successfully and are awaiting verification. Your documents will be reviewed by our team within 24 hours.'
          );
          void loadAccountData();
        }}
      />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <RequireAuth>
      <Suspense fallback={<div className="p-8 text-sm text-ink-muted">Loading profile...</div>}>
        <ProfileContent />
      </Suspense>
    </RequireAuth>
  );
}
