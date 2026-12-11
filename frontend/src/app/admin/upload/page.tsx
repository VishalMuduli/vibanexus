'use client';

import React from 'react';
import { Card } from '@/components/ui/Card';

export default function AdminUploadPage() {
  return (
    <Card className="p-6">
      <h2 className="text-base font-semibold text-navy">Upload Verified Official Files</h2>
      <p className="mt-1 text-sm text-slate-600">
        Files uploaded through <code className="font-mono">POST /api/v1/admin/upload</code> are staged
        in Firebase Storage (<code className="font-mono">staging_uploads/</code>) with size validation
        before publication to <code className="font-mono">public_resources/</code>.
      </p>
    </Card>
  );
}
