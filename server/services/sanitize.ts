/**
 * Strict server-side sanitization helpers to prevent XSS and injection payloads
 * in stored articles, comments, tags, and slugs.
 */

export function sanitizePlainText(input: string, maxLength = 240): string {
  return String(input || '')
    .replace(/\0/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeRichContent(input: string, maxLength = 50000): string {
  let out = String(input || '')
    .replace(/\0/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

  // Strip executable or active HTML/SVG blocks completely
  out = out
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed\b[^>]*\/?>/gi, '')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '')
    .replace(/<form\b[^>]*>[\s\S]*?<\/form>/gi, '')
    .replace(/<meta\b[^>]*\/?>/gi, '')
    .replace(/<link\b[^>]*\/?>/gi, '');

  // Strip remaining raw HTML tags while preserving Markdown content
  out = out.replace(/<\/?[a-zA-Z][^>]*>/g, '');

  // Neutralize dangerous URI schemes inside Markdown links/images or bare strings
  out = out.replace(/\b(javascript|vbscript|data)\s*:/gi, 'blocked:');

  // Strip inline event-handler attributes if present in text fragments
  out = out.replace(/\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  return out.trim().slice(0, maxLength);
}

export function sanitizeTagList(tags: unknown, maxTags = 12): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const item of tags) {
    const tag = sanitizePlainText(String(item || ''), 36)
      .replace(/^#+/, '')
      .replace(/[^a-zA-Z0-9._\-\s]/g, '')
      .trim()
      .toLowerCase();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    cleaned.push(tag);
    if (cleaned.length >= maxTags) break;
  }

  return cleaned;
}

export function normalizeSlug(raw: string): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || 'article';
}

export function sanitizeHttpUrl(raw: unknown, maxLength = 500): string {
  const trimmed = String(raw || '').trim().slice(0, maxLength);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, maxLength);
    }
    return '';
  } catch {
    return '';
  }
}
