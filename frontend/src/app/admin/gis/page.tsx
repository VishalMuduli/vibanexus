import { Card } from '@/components/ui/Card';

export default function AdminGisPage() {
  return (
    <Card className="p-6">
      <h2 className="text-base font-semibold text-navy">GIS Services & Engine Status</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Inspect supported vector/raster formats and OGC WMS/WMTS capabilities via{' '}
        <code className="font-mono">/api/v1/gis/capabilities</code>.
      </p>
    </Card>
  );
}
