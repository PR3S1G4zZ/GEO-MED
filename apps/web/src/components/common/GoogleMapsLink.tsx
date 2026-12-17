import { ExternalLink } from 'lucide-react';

export function GoogleMapsLink({ latitude, longitude }: { latitude?: number | null; longitude?: number | null }) {
  if (
    typeof latitude !== 'number' || typeof longitude !== 'number' ||
    !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
    (latitude === 0 && longitude === 0)
  ) return null;

  const params = new URLSearchParams({ api: '1', query: `${latitude},${longitude}` });
  return (
    <a
      href={`https://www.google.com/maps/search/?${params}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 text-sm font-semibold text-accent hover:bg-accent-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue"
    >
      <ExternalLink className="h-4 w-4" aria-hidden="true" />
      Ver en Google Maps
    </a>
  );
}
