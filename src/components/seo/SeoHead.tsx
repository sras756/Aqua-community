import React from 'react';
import { Helmet } from 'react-helmet-async';
import { isSafeAssetOrHttpUrl } from '../../shared/validators';

export interface SeoHeadProps {
  title?: string;
  rawTitle?: boolean;
  description?: string;
  type?: 'website' | 'article' | 'profile';
  image?: string | null;
  noIndex?: boolean;
  structuredData?: Record<string, unknown> | null;
}

const SITE_NAME = 'Aqua Community';
const DEFAULT_TITLE = 'Aqua Community — Entertainment & Tech Creator Hub';
const DEFAULT_DESCRIPTION =
  'Aqua Community by Aqua Studio unites anime, manga, and drama fans with vibe coders, software engineers, and indie game creators.';

function normalizeDescription(raw?: string): string {
  const cleaned = (raw || DEFAULT_DESCRIPTION).replace(/\s+/g, ' ').trim();
  if (!cleaned) return DEFAULT_DESCRIPTION;
  if (cleaned.length <= 165) return cleaned;
  return `${cleaned.slice(0, 162).trimEnd()}...`;
}

function resolveAbsoluteImage(image?: string | null): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const defaultPath = `${normalizedBase}src/assets/images/aqua_hero_banner_1795875406970.jpg`;

  const trimmed = (image || '').trim();
  if (trimmed && isSafeAssetOrHttpUrl(trimmed)) {
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return origin ? `${origin}${path}` : path;
  }

  const relFallback = defaultPath.startsWith('/') ? defaultPath : `/${defaultPath}`;
  return origin ? `${origin}${relFallback}` : relFallback;
}

export function SeoHead({
  title,
  rawTitle = false,
  description,
  type = 'website',
  image,
  noIndex = false,
  structuredData = null,
}: SeoHeadProps) {
  const fullTitle = title
    ? rawTitle
      ? title
      : `${title} — ${SITE_NAME}`
    : DEFAULT_TITLE;
  const cleanDescription = normalizeDescription(description);
  const canonicalUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';
  const resolvedImage = resolveAbsoluteImage(image);

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={cleanDescription} />
      {canonicalUrl && <link rel="canonical" href={canonicalUrl} />}
      {noIndex && <meta name="robots" content="noindex, nofollow" />}

      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:type" content={type} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={cleanDescription} />
      {canonicalUrl && <meta property="og:url" content={canonicalUrl} />}
      {resolvedImage && <meta property="og:image" content={resolvedImage} />}

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={cleanDescription} />
      {resolvedImage && <meta name="twitter:image" content={resolvedImage} />}

      {structuredData && (
        <script type="application/ld+json">{JSON.stringify(structuredData)}</script>
      )}
    </Helmet>
  );
}
