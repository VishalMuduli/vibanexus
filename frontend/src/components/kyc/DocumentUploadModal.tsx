'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, FileText, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { KycProfileRecord, PopupRecord, UploadSettingsConfig } from '@/types';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';

interface SelectedDoc {
  file: File;
  previewUrl: string | null;
}

interface DocumentUploadModalProps {
  open: boolean;
  onClose: () => void;
  kyc: KycProfileRecord | null;
  onSuccess: (updated: KycProfileRecord) => void;
  token?: string;
  popupConfig?: PopupRecord | null;
}

type SlotKey = 'aadhaar_front' | 'aadhaar_back' | 'pan_card';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentUploadModal({
  open,
  onClose,
  kyc,
  onSuccess,
  token,
  popupConfig,
}: DocumentUploadModalProps) {
  const [uploadConfig, setUploadConfig] = useState<UploadSettingsConfig | null>(null);
  const [selected, setSelected] = useState<Partial<Record<SlotKey, SelectedDoc>>>({});
  const [pdfPassword, setPdfPassword] = useState('');
  const [consentChecked, setConsentChecked] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setProgress(0);
    apiClient.uploadConfig
      .getPublic()
      .then(setUploadConfig)
      .catch(() => setUploadConfig(null));
  }, [open]);

  useEffect(() => {
    return () => {
      Object.values(selected).forEach((item) => {
        if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, [selected]);

  if (!open) return null;

  const getLimits = (slot: SlotKey, ext?: string) => {
    const isPdf = ext === 'pdf';
    const catKey =
      slot === 'pan_card'
        ? isPdf
          ? 'e_pan'
          : 'pan_card'
        : isPdf
          ? 'e_aadhaar'
          : slot;
    const cfg = uploadConfig?.categories?.[catKey];
    const imageMaxMb = Math.min(uploadConfig?.categories?.[slot]?.max_size_mb ?? 3, 3);
    const pdfMaxMb = Math.min(uploadConfig?.categories?.[slot === 'pan_card' ? 'e_pan' : 'e_aadhaar']?.max_size_mb ?? 3, 3);
    const activeMaxMb = Math.min(cfg?.max_size_mb ?? (isPdf ? pdfMaxMb : imageMaxMb), 3);
    const allowedExts = cfg?.allowed_extensions ?? ['pdf', 'jpg', 'jpeg', 'png'];
    return { imageMaxMb, pdfMaxMb, activeMaxMb, allowedExts, enabled: cfg?.enabled ?? true };
  };

  const handleSelectFile = (slot: SlotKey, file: File | undefined) => {
    if (!file) return;
    setError(null);
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const { activeMaxMb, allowedExts, enabled } = getLimits(slot, ext);
    if (!enabled) {
      setError('Uploads for this document category are currently disabled by an administrator.');
      return;
    }
    if (!allowedExts.includes(ext)) {
      setError(`Unsupported format ".${ext}". Allowed formats: ${allowedExts.map((e) => e.toUpperCase()).join(', ')}.`);
      return;
    }
    if (file.size <= 0 || file.size > activeMaxMb * 1024 * 1024) {
      setError(`${file.name} (${formatBytes(file.size)}) exceeds the maximum allowed size of ${activeMaxMb} MB.`);
      return;
    }

    setSelected((prev) => {
      if (prev[slot]?.previewUrl) URL.revokeObjectURL(prev[slot]!.previewUrl!);
      const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
      return { ...prev, [slot]: { file, previewUrl } };
    });
  };

  const handleRemoveFile = (slot: SlotKey) => {
    setSelected((prev) => {
      if (prev[slot]?.previewUrl) URL.revokeObjectURL(prev[slot]!.previewUrl!);
      const next = { ...prev };
      delete next[slot];
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (!consentChecked) {
      setError('You must confirm the identity document verification consent checkbox.');
      return;
    }

    const uploads: Array<{ docType: string; file: File }> = [];
    (['aadhaar_front', 'aadhaar_back', 'pan_card'] as SlotKey[]).forEach((slot) => {
      const item = selected[slot];
      if (!item) return;
      const isPdf = item.file.name.toLowerCase().endsWith('.pdf');
      const docType =
        slot === 'aadhaar_front' && isPdf
          ? 'e_aadhaar'
          : slot === 'pan_card' && isPdf
            ? 'e_pan'
            : slot;
      uploads.push({ docType, file: item.file });
    });

    if (uploads.length === 0) {
      setError('Please select at least one Aadhaar or PAN document to upload.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setProgress(10);

    try {
      let latestKyc = kyc;
      for (let i = 0; i < uploads.length; i += 1) {
        const { docType, file } = uploads[i];
        latestKyc = await apiClient.kyc.uploadDocument(
          docType,
          file,
          token,
          docType === 'e_aadhaar' ? pdfPassword.trim() || undefined : undefined
        );
        setProgress(Math.round(((i + 1) / uploads.length) * 100));
      }
      if (latestKyc) {
        onSuccess(latestKyc);
      }
      setSelected({});
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Document upload failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const slots: Array<{
    key: SlotKey;
    title: string;
    subtitle: string;
    requiredLabel?: string;
    alreadyUploaded: boolean;
  }> = [
    {
      key: 'aadhaar_front',
      title: 'Aadhaar Front (or e-Aadhaar PDF)',
      subtitle: 'PDF, JPG, JPEG, PNG',
      alreadyUploaded: Boolean(kyc?.aadhaar_front_uploaded || kyc?.e_aadhaar_uploaded),
    },
    {
      key: 'aadhaar_back',
      title: 'Aadhaar Back (If Required)',
      subtitle: 'PDF, JPG, JPEG, PNG',
      alreadyUploaded: Boolean(kyc?.aadhaar_back_uploaded),
    },
    {
      key: 'pan_card',
      title: 'PAN Card Document',
      subtitle: 'PDF, JPG, JPEG, PNG',
      alreadyUploaded: Boolean(kyc?.pan_card_uploaded || kyc?.e_pan_uploaded),
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy/60 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-upload-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-surface-border bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-surface-border px-5 py-4">
          <div>
            <h2 id="doc-upload-modal-title" className="text-base font-bold text-navy">
              {popupConfig?.title || 'Identity Document Upload'}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {popupConfig?.description ||
                'Upload your Aadhaar and PAN documents securely for identity verification.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-ink-muted hover:bg-surface-muted hover:text-navy disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
          {popupConfig?.content && (
            <div className="rounded-lg border border-surface-border bg-surface-muted p-3 text-ink-muted">
              {popupConfig.content}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{error}</div>
          )}

          <div className="space-y-3">
            {slots.map((slot) => {
              const item = selected[slot.key];
              const { imageMaxMb, pdfMaxMb } = getLimits(slot.key);
              return (
                <div
                  key={slot.key}
                  className="rounded-lg border border-surface-border bg-surface-muted/50 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-navy">{slot.title}</p>
                      <p className="text-[11px] text-ink-muted">
                        Formats: {slot.subtitle} · Maximum file size: {imageMaxMb} MB
                      </p>
                    </div>
                    {slot.alreadyUploaded && !item && (
                      <StatusBadge variant="success">
                        <CheckCircle2 className="mr-1 h-3 w-3" /> Previously Uploaded
                      </StatusBadge>
                    )}
                  </div>

                  {item ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-surface-border bg-white p-2.5">
                      <div className="flex items-center gap-3">
                        {item.previewUrl ? (
                          <img
                            src={item.previewUrl}
                            alt={item.file.name}
                            className="h-12 w-16 rounded border border-surface-border object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-16 items-center justify-center rounded border border-surface-border bg-surface-muted text-navy">
                            <FileText className="h-5 w-5" />
                          </div>
                        )}
                        <div>
                          <p className="font-medium text-navy">{item.file.name}</p>
                          <p className="text-[11px] text-ink-muted">{formatBytes(item.file.size)}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-surface-border px-2.5 py-1 text-[11px] font-medium text-navy hover:border-teal">
                          <RefreshCw className="h-3 w-3" /> Replace
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png"
                            className="hidden"
                            disabled={submitting}
                            onChange={(e) => {
                              handleSelectFile(slot.key, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleRemoveFile(slot.key)}
                          className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" /> Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-surface-border bg-white px-4 py-3 text-xs font-medium text-navy hover:border-teal">
                      <Upload className="h-4 w-4 text-teal" />
                      <span>{slot.alreadyUploaded ? 'Replace Uploaded File' : 'Choose File to Upload'}</span>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png"
                        className="hidden"
                        disabled={submitting}
                        onChange={(e) => {
                          handleSelectFile(slot.key, e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>

          <div>
            <label className="block font-medium text-navy">
              e-Aadhaar PDF Password (only if uploading password-protected Aadhaar PDF)
            </label>
            <input
              type="password"
              value={pdfPassword}
              disabled={submitting}
              onChange={(e) => setPdfPassword(e.target.value)}
              placeholder="Optional PDF password"
              className="mt-1 w-full rounded-md border border-surface-border px-3 py-2 text-xs"
            />
          </div>

          <label className="flex items-start gap-2 rounded-lg border border-surface-border bg-surface-muted p-3">
            <input
              type="checkbox"
              checked={consentChecked}
              disabled={submitting}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5"
            />
            <span className="text-[11px] text-ink-muted">
              I confirm that these Aadhaar and PAN documents belong to me, are genuine and unedited, and I consent to encrypted storage and identity verification.
            </span>
          </label>

          {submitting && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-ink-muted">
                <span>Uploading documents securely...</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full bg-teal transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-surface-border pt-4">
            <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit for Verification'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
