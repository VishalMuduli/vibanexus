'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, FileText, ShieldCheck, Upload } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { KycProfileRecord } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

interface StagedFile {
  file: File;
  previewUrl: string | null;
}

export default function IdentityVerificationPage() {
  const { user, profile } = useAuth();
  const [kyc, setKyc] = useState<KycProfileRecord | null>(null);
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [aadhaarOrVid, setAadhaarOrVid] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [pdfPassword, setPdfPassword] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [stagedFiles, setStagedFiles] = useState<Record<string, StagedFile>>({});
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const token = (await user?.getIdToken()) || undefined;
      const me = await apiClient.kyc.getMe(token);
      setKyc(me);
      if (me) {
        setFullName(me.full_name);
        setMobileNumber(me.mobile_number);
        setEmail(me.email);
        if (me.date_of_birth) setDateOfBirth(me.date_of_birth);
      } else {
        setFullName(profile?.full_name || user?.displayName || '');
        setEmail(user?.email || profile?.email || '');
      }
    } catch {
      setFullName(profile?.full_name || user?.displayName || '');
      setEmail(user?.email || profile?.email || '');
    }
  }, [user, profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStageFile = (docType: string, file: File | undefined) => {
    if (!file) return;
    setError(null);
    const isImage = file.type.startsWith('image/');
    const previewUrl = isImage ? URL.createObjectURL(file) : null;
    setStagedFiles((prev) => {
      if (prev[docType]?.previewUrl) {
        URL.revokeObjectURL(prev[docType].previewUrl!);
      }
      return { ...prev, [docType]: { file, previewUrl } };
    });
  };

  const handleSubmitForVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentAccepted) {
      setError('Please accept the identity verification consent checkbox before submitting.');
      return;
    }

    const hasAadhaarDoc =
      Boolean(stagedFiles.aadhaar_front || stagedFiles.e_aadhaar) ||
      Boolean(kyc?.aadhaar_front_uploaded || kyc?.e_aadhaar_uploaded);
    const hasPanDoc =
      Boolean(stagedFiles.pan_card || stagedFiles.e_pan) ||
      Boolean(kyc?.pan_card_uploaded || kyc?.e_pan_uploaded);

    if (!hasAadhaarDoc || !hasPanDoc) {
      setError('Please select or upload both an Aadhaar document and a PAN document before submitting.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      // 1. Save identity profile if not yet approved
      if (!kyc || kyc.status !== 'approved') {
        const saved = await apiClient.kyc.submit(
          {
            full_name: fullName.trim(),
            mobile_number: mobileNumber.trim(),
            email: email.trim(),
            aadhaar_or_vid: aadhaarOrVid.trim() || kyc?.aadhaar_masked || '',
            pan_number: panNumber.trim().toUpperCase(),
            date_of_birth: dateOfBirth.trim() || undefined,
            consent_accepted: consentAccepted,
          },
          token
        );
        setKyc(saved);
      }

      // 2. Upload all staged files sequentially with real progress state
      let latestKyc = kyc;
      for (const [docType, staged] of Object.entries(stagedFiles)) {
        setUploadProgress((prev) => ({ ...prev, [docType]: 35 }));
        latestKyc = await apiClient.kyc.uploadDocument(
          docType,
          staged.file,
          token,
          docType === 'e_aadhaar' ? pdfPassword.trim() || undefined : undefined
        );
        setUploadProgress((prev) => ({ ...prev, [docType]: 100 }));
      }

      // 3. Trigger explicit AI/ML verification evaluation
      const evaluated = await apiClient.kyc.evaluate(token);
      setKyc(evaluated || latestKyc);
      setStagedFiles({});
      setMsg(
        'Identity documents encrypted, uploaded, and analyzed by the AI/ML verification workflow. Track live progress on Verification Status.'
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Verification submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderUploadSlot = (docType: string, label: string, alreadyUploaded: boolean) => {
    const staged = stagedFiles[docType];
    const pct = uploadProgress[docType];
    const statusLabel = staged ? 'Ready to Submit' : alreadyUploaded ? 'Uploaded' : 'Not Uploaded';
    const badgeVariant = staged ? 'warning' : alreadyUploaded ? 'success' : 'neutral';

    return (
      <div key={docType} className="rounded-lg border border-surface-border bg-surface-muted p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-navy">{label}</span>
          <StatusBadge variant={badgeVariant}>{statusLabel}</StatusBadge>
        </div>

        {staged && (
          <div className="mt-3 rounded border border-surface-border bg-white p-2.5">
            {staged.previewUrl ? (
              <img
                src={staged.previewUrl}
                alt={`${label} preview`}
                className="max-h-36 w-full rounded object-contain"
              />
            ) : (
              <div className="flex items-center gap-2 text-xs text-navy">
                <FileText className="h-4 w-4 text-teal" />
                <span className="truncate font-mono">{staged.file.name}</span>
                <span className="text-ink-muted">({Math.round(staged.file.size / 1024)} KB)</span>
              </div>
            )}
          </div>
        )}

        {pct !== undefined && (
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-border">
            <div className="h-full bg-teal transition-all" style={{ width: `${pct}%` }} />
          </div>
        )}

        <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy hover:border-teal">
          <Upload className="h-3.5 w-3.5 text-teal" />
          {staged || alreadyUploaded ? 'Replace File' : 'Select PDF / JPG / PNG'}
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

  return (
    <div className="space-y-6">
      <Breadcrumb
        items={[
          { label: 'Home', href: '/' },
          { label: 'My Dashboard', href: '/dashboard' },
          { label: 'Aadhaar & PAN Verification' },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>Aadhaar &amp; PAN Verification</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Upload your Aadhaar and PAN documents for AI/ML authenticity verification. Document uploads never consume download credits.
          </p>
        </div>
        <Link href="/dashboard/verification-status">
          <Button variant="outline" size="sm">View Verification Status</Button>
        </Link>
      </div>

      {error && <ErrorMessage message={error} />}
      {msg && (
        <Card className="border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" /> {msg}
            </span>
            <Link href="/dashboard/verification-status">
              <Button size="sm">Track Verification Status →</Button>
            </Link>
          </div>
        </Card>
      )}

      {kyc && (
        <Card className="p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-navy">
              <ShieldCheck className="h-4 w-4 text-teal" /> Current Status
            </span>
            <StatusBadge
              variant={
                kyc.status === 'approved'
                  ? 'success'
                  : kyc.status === 'rejected' || kyc.status === 'suspended'
                    ? 'danger'
                    : 'warning'
              }
            >
              {kyc.status.replace(/_/g, ' ').toUpperCase()}
            </StatusBadge>
          </div>
          {kyc.ai_explanation && (
            <p className="mt-2 text-ink-muted">{kyc.ai_explanation}</p>
          )}
        </Card>
      )}

      <form onSubmit={handleSubmitForVerification} className="space-y-6">
        <Card className="p-6 text-xs">
          <h2 className="text-sm font-semibold text-navy">Applicant Identity Details</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Full Name (as per Aadhaar / PAN) *</label>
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
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Mobile Number *</label>
              <input
                type="text"
                required
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full rounded-md border border-surface-border px-3 py-2"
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
            <div>
              <label className="mb-1 block font-medium text-navy">Aadhaar / Masked Aadhaar / VID *</label>
              <input
                type="text"
                required={!kyc?.aadhaar_masked}
                value={aadhaarOrVid}
                onChange={(e) => setAadhaarOrVid(e.target.value)}
                placeholder={kyc?.aadhaar_masked || 'XXXX-XXXX-1234, 12-digit Aadhaar, or 16-digit VID'}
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

        {/* Section A: Aadhaar Upload */}
        <Card className="p-6 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-navy">Aadhaar Upload</h2>
              <p className="mt-0.5 text-ink-muted">
                Upload Aadhaar front &amp; back images or an e-Aadhaar / Masked Aadhaar PDF (PDF, JPG, JPEG, PNG).
              </p>
            </div>
            <input
              type="password"
              value={pdfPassword}
              onChange={(e) => setPdfPassword(e.target.value)}
              placeholder="e-Aadhaar PDF password (if locked)"
              className="rounded-md border border-surface-border px-3 py-1.5 text-xs"
            />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {renderUploadSlot('aadhaar_front', 'Aadhaar Front Image / PDF', Boolean(kyc?.aadhaar_front_uploaded))}
            {renderUploadSlot('aadhaar_back', 'Aadhaar Back Image / PDF (Optional)', Boolean(kyc?.aadhaar_back_uploaded))}
            {renderUploadSlot('e_aadhaar', 'e-Aadhaar / Masked Aadhaar PDF', Boolean(kyc?.e_aadhaar_uploaded))}
          </div>
        </Card>

        {/* Section B: PAN Upload */}
        <Card className="p-6 text-xs">
          <h2 className="text-sm font-semibold text-navy">PAN Upload</h2>
          <p className="mt-0.5 text-ink-muted">
            Upload your PAN card image or e-PAN PDF (PDF, JPG, JPEG, PNG).
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {renderUploadSlot('pan_card', 'PAN Card Image / PDF', Boolean(kyc?.pan_card_uploaded))}
            {renderUploadSlot('e_pan', 'e-PAN PDF (Optional)', Boolean(kyc?.e_pan_uploaded))}
          </div>
        </Card>

        {/* Consent & Submit */}
        <Card className="p-6 text-xs">
          <label className="flex items-start gap-2.5 text-ink-muted">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              I explicitly consent to ViBa Nexus collecting, encrypting, and verifying my Aadhaar (or masked Aadhaar/VID) and PAN documents for identity verification, duplicate-account prevention, and download authorization. Documents are encrypted at rest, never exposed publicly, never used to train AI models, and never consume download credits.
            </span>
          </label>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={submitting || kyc?.status === 'approved'}>
              {submitting
                ? 'Uploading & Running AI Verification...'
                : kyc?.status === 'approved'
                  ? 'Identity Already Approved'
                  : 'Submit for Verification'}
            </Button>
            <Link href="/dashboard/verification-status">
              <Button type="button" variant="outline">Check Verification Status</Button>
            </Link>
          </div>
        </Card>
      </form>
    </div>
  );
}
