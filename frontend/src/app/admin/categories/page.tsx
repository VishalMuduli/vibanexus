'use client';

import React, { useEffect, useState } from 'react';
import { apiClient, type ResourceCategoryItem } from '@/lib/api-client';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<ResourceCategoryItem[]>([]);

  useEffect(() => {
    apiClient.listCategories(false).then(setCategories).catch(() => setCategories([]));
  }, []);

  return (
    <DataTable
      data={categories}
      rowKey={(c) => c.category_id}
      columns={[
        { key: 'name', header: 'Category', render: (c) => c.category_name },
        { key: 'slug', header: 'Slug', render: (c) => <span className="font-mono text-xs">{c.slug}</span> },
        {
          key: 'status',
          header: 'Status',
          render: (c) => (
            <StatusBadge variant={c.is_active ? 'success' : 'neutral'}>
              {c.is_active ? 'Active' : 'Inactive'}
            </StatusBadge>
          ),
        },
      ]}
    />
  );
}
