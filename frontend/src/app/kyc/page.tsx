'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import type { KycProfileRecord } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function KycVerificationPage() {
  const { user, role } = useAuth();
  const isAdmin = Boolean(user && (role === 'admin' || role === 'super_admin'));
  const [kyc, setKyc] = useState<KycProfileRecord | null>(null);
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [aadhaarOrVid, setAadhaarOrVid] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [pdfPassword, setPdfPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [mobileVerified, setMobileVerified] = useState(false);
  const [emailOtp, setEmailOtp] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(true);
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const me = await apiClient.kyc.getMe();
      setKyc(me);
      if (me) {
        setFullName(me.full_name);
        setMobileNumber(me.mobile_number);
        setEmail(me.email);
        setMobileVerified(me.mobile_verified);
        setEmailVerified(me.email_verified);
      }
    } catch {
      // user may not be signed in yet
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSendOtp = async () => {
    setError(null);
    setMsg(null);
    try {
      await apiClient.kyc.sendOtp(mobileNumber);
      setMsg('Mobile OTP sent.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to send OTP. Sign in first.');
    }
  };

  const handleVerifyOtp = async () => {
    setError(null);
    try {
      await apiClient.kyc.verifyOtp(otp);
      setMobileVerified(true);
      setMsg('Mobile number verified.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Invalid OTP.');
    }
  };

  const handleSendEmailOtp = async () => {
    setError(null);
    setMsg(null);
    try {
      await apiClient.kyc.sendEmailOtp(email);
      setMsg('Email OTP sent.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to send Email OTP. Sign in first.');
    }
  };

  const handleVerifyEmailOtp = async () => {
    setError(null);
    try {
      await apiClient.kyc.verifyEmailOtp(emailOtp);
      setEmailVerified(true);
      setMsg('Email address verified.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Invalid Email OTP.');
    }
  };

  const handleSubmitKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentAccepted) {
      setError('You must accept the identity verification and data protection consent.');
      return;
    }
    setSaving(true);
    setError(null);
    setMsg(null);
    try {
      const saved = await apiClient.kyc.submit({
        full_name: fullName.trim(),
        mobile_number: mobileNumber.trim(),
        email: email.trim(),
        aadhaar_or_vid: aadhaarOrVid.trim(),
        pan_number: panNumber.trim().toUpperCase(),
        date_of_birth: dateOfBirth.trim() || undefined,
        consent_accepted: consentAccepted,
      });
      setKyc(saved);
      setMsg('KYC details submitted successfully for Admin review.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'KYC submission failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadDoc = async (docType: string, file: File | undefined) => {
    if (!file) return;
    setError(null);
    setMsg(null);
    setUploadProgress((prev) => ({ ...prev, [docType]: 35 }));
    try {
      const updated = await apiClient.kyc.uploadDocument(docType, file, undefined, docType === 'e_aadhaar' ? pdfPassword.trim() || undefined : undefined);
      setUploadProgress((prev) => ({ ...prev, [docType]: 100 }));
      setKyc(updated);
      setMsg(
        'Your identity documents have been submitted successfully and are awaiting verification. Your documents will be reviewed by our team within 24 hours.'
      );
    } catch (err) {
      setUploadProgress((prev) => {
        const next = { ...prev };
        delete next[docType];
        return next;
      });
      setError(err instanceof ApiClientError ? err.message : 'Document upload failed.');
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'KYC Verification' }]} />
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>Individual KYC Verification</h1>
          <p className="mt-1 text-xs text-ink-muted">
            One Person – One Account policy. Masked Aadhaar/VID and PAN are hashed securely to prevent duplicate accounts and are never displayed publicly.
          </p>
        </div>
        <Link href="/dashboard">
          <Button variant="outline" size="sm">My Dashboard</Button>
        </Link>
      </div>

      {error && (
        <div className="mb-4">
          <ErrorMessage message={error} />
        </div>
      )}
      {msg && (
        <Card className="mb-4 border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{msg}</Card>
      )}

      {isAdmin && (
        <Card className="mb-4 border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-900">
          <p className="font-semibold">
            Administrator Account — Identity (KYC) verification is not required for Admin/Super Admin accounts. You have unrestricted access to all platform downloads and features.
          </p>
        </Card>
      )}

      {kyc && (
        <Card className="mb-6 p-5 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
              <ShieldCheck className="h-4 w-4 text-teal" /> Current KYC Status
            </h2>
            <StatusBadge
              variant={
                kyc.status === 'approved'
                  ? 'success'
                  : kyc.status === 'rejected'
                    ? 'danger'
                    : 'warning'
              }
            >
              {kyc.status.replace(/_/g, ' ').toUpperCase()}
            </StatusBadge>
          </div>
          <p className="mt-2 text-ink-muted">
            Masked Aadhaar: <strong className="font-mono text-navy">{kyc.aadhaar_masked}</strong> · Masked PAN:{' '}
            <strong className="font-mono text-navy">{kyc.pan_masked}</strong>
          </p>
          {kyc.rejection_remarks && (
            <p className="mt-2 rounded bg-amber-50 p-2 text-amber-900">
              Reviewer Remarks: {kyc.rejection_remarks}
            </p>
          )}
        </Card>
      )}

      <Card className="mb-6 p-6 text-xs">
        <h2 className="text-sm font-semibold text-navy">1. Identity & Mobile OTP Verification</h2>
        <form onSubmit={handleSubmitKyc} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Full Name (as per ID) *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Email Address *</label>
              <div className="flex gap-2">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="flex-1 rounded-md border border-surface-border px-3 py-2"
                />
                <Button type="button" variant="outline" size="sm" onClick={() => void handleSendEmailOtp()}>
                  Send Email OTP
                </Button>
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Verify Email OTP</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={emailOtp}
                  onChange={(e) => setEmailOtp(e.target.value)}
                  placeholder="Enter Email OTP"
                  className="flex-1 rounded-md border border-surface-border px-3 py-2"
                />
                <Button type="button" variant="outline" size="sm" onClick={() => void handleVerifyEmailOtp()}>
                  {emailVerified ? 'Verified' : 'Verify Email'}
                </Button>
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Mobile Number *</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="10-digit mobile"
                  className="flex-1 rounded-md border border-surface-border px-3 py-2"
                />
                <Button type="button" variant="outline" size="sm" onClick={() => void handleSendOtp()}>
                  Send OTP
                </Button>
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Verify Mobile OTP</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="Enter OTP"
                  className="flex-1 rounded-md border border-surface-border px-3 py-2"
                />
                <Button type="button" variant="outline" size="sm" onClick={() => void handleVerifyOtp()}>
                  {mobileVerified ? 'Verified' : 'Verify OTP'}
                </Button>
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Aadhaar / Masked Aadhaar / VID *</label>
              <input
                type="password"
                required
                value={aadhaarOrVid}
                onChange={(e) => setAadhaarOrVid(e.target.value)}
                placeholder="XXXX-XXXX-1234, 12-digit Aadhaar, or 16-digit VID"
                className="w-full rounded-md border border-surface-border px-3 py-2"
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
            <div>
              <label className="mb-1 block font-medium text-navy">Date of Birth (Optional, DD/MM/YYYY)</label>
              <input
                type="text"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                placeholder="DD/MM/YYYY"
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
          </div>

          <label className="flex items-start gap-2 rounded-md border border-surface-border bg-surface-muted p-3 text-[11px] text-ink-muted">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              I consent to ViBa Nexus verifying my identity (masked Aadhaar/VID & PAN) under the One Person – One Account policy. Sensitive documents are encrypted at rest, never exposed via public URLs, and retained only for compliance and audit purposes.
            </span>
          </label>

          <Button type="submit" disabled={saving || kyc?.status === 'approved'}>
            {saving ? 'Submitting...' : kyc?.status === 'approved' ? 'Identity Verified' : 'Submit KYC Details'}
          </Button>
        </form>
      </Card>

      {kyc && (
        <Card className="p-6 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-navy">2. Upload Identity Documents (JPG, JPEG, PNG, PDF)</h2>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Document uploads and verification never consume your download credits.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                value={pdfPassword}
                onChange={(e) => setPdfPassword(e.target.value)}
                placeholder="e-Aadhaar PDF password (if locked)"
                className="rounded border border-surface-border px-2.5 py-1 text-[11px]"
              />
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {[
              { key: 'aadhaar_front', label: 'Aadhaar Card Front (Image/PDF)', done: kyc.aadhaar_front_uploaded },
              { key: 'aadhaar_back', label: 'Aadhaar Card Back (Image/PDF)', done: kyc.aadhaar_back_uploaded },
              { key: 'e_aadhaar', label: 'e-Aadhaar / Masked Aadhaar PDF', done: Boolean(kyc.e_aadhaar_uploaded) },
              { key: 'pan_card', label: 'PAN Card (Image/PDF)', done: kyc.pan_card_uploaded },
              { key: 'e_pan', label: 'e-PAN PDF', done: Boolean(kyc.e_pan_uploaded) },
              { key: 'photo', label: 'User Photograph (Optional)', done: kyc.photo_uploaded },
            ].map((doc) => {
              const pct = uploadProgress[doc.key];
              return (
                <label
                  key={doc.key}
                  className="flex cursor-pointer flex-col gap-2 rounded-md border border-dashed border-surface-border bg-surface-muted p-3 hover:border-teal"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-medium text-navy">
                      <Upload className="h-3.5 w-3.5 text-teal" /> {doc.label}
                    </span>
                    <StatusBadge variant={doc.done ? 'success' : 'neutral'}>
                      {doc.done ? 'Uploaded' : 'Select File'}
                    </StatusBadge>
                  </div>
                  {pct !== undefined && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-border">
                      <div className="h-full bg-teal transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  )}
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf"
                    onChange={(e) => void handleUploadDoc(doc.key, e.target.files?.[0])}
                    className="hidden"
                  />
                </label>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
