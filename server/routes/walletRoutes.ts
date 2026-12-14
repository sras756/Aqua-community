import crypto from 'node:crypto';
import { Router } from 'express';
import { optionalAuth, requireAuth, type AuthRequest } from '../auth.ts';
import { sqlite } from '../db.ts';
import {
  createWalletPassSchema,
  isSafeHttpUrl,
  updateWalletIssuerConfigSchema,
  updateWalletPassStateSchema,
} from '../../src/shared/validators.ts';
import type {
  WalletConfigStatus,
  WalletIssuerProfile,
  WalletPassCategory,
  WalletPassRecord,
  WalletVerifyResult,
} from '../../src/shared/types.ts';

export const walletRoutes = Router();

const WALLET_API_BASE = 'https://walletobjects.googleapis.com/walletobjects/v1';
const WALLET_SCOPE = 'https://www.googleapis.com/auth/wallet_object.issuer';

interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  project_id?: string;
}

let cachedServiceAccessToken: { token: string; expiresAt: number } | null = null;

function parseServiceAccount(): ServiceAccountCredentials | null {
  const raw = (process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) return null;
  try {
    const jsonStr = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const parsed = JSON.parse(jsonStr) as Partial<ServiceAccountCredentials>;
    if (
      typeof parsed.client_email === 'string' &&
      parsed.client_email.includes('@') &&
      typeof parsed.private_key === 'string' &&
      parsed.private_key.includes('BEGIN PRIVATE KEY')
    ) {
      return {
        client_email: parsed.client_email,
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
        project_id: parsed.project_id,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function signRs256Jwt(payload: Record<string, unknown>, privateKey: string): string {
  const header = { alg: 'RS256', typ: 'JWT' };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput), privateKey);
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

async function getServiceAccountAccessToken(sa: ServiceAccountCredentials): Promise<string> {
  if (cachedServiceAccessToken && cachedServiceAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedServiceAccessToken.token;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const assertion = signRs256Jwt(
    {
      iss: sa.client_email,
      sub: sa.client_email,
      aud: 'https://oauth2.googleapis.com/token',
      scope: WALLET_SCOPE,
      iat: nowSec,
      exp: nowSec + 3600,
    },
    sa.private_key,
  );

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });

  const data = (await res.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  } | null;

  if (!res.ok || !data?.access_token) {
    throw new Error(
      data?.error_description || data?.error || `Google OAuth token exchange failed (${res.status})`,
    );
  }

  cachedServiceAccessToken = {
    token: data.access_token,
    expiresAt: Date.now() + Math.max(60, Number(data.expires_in || 3500)) * 1000,
  };
  return data.access_token;
}

function resolveConfiguredIssuerId(): string {
  return (process.env.GOOGLE_WALLET_ISSUER_ID || '').trim().replace(/[^0-9]/g, '');
}

function mapIssuerConfigRow(row?: Record<string, any>): WalletIssuerProfile | null {
  if (!row) return null;
  const defaultPassType = ['creator', 'member', 'event'].includes(row.default_pass_type)
    ? (row.default_pass_type as WalletPassCategory)
    : 'creator';
  return {
    issuerId: String(row.issuer_id || ''),
    organizationName: String(row.organization_name || 'Aqua Creator Studio'),
    defaultAccentColor: String(row.default_accent_color || '#0284c7'),
    defaultPassType,
    updatedAt: String(row.updated_at || ''),
  };
}

function getUserIssuerConfig(uid: string): WalletIssuerProfile | null {
  const row = sqlite
    .prepare('SELECT * FROM wallet_issuer_configs WHERE owner_uid = ?')
    .get(uid) as Record<string, any> | undefined;
  return mapIssuerConfigRow(row);
}

function mapWalletPassRow(row: Record<string, any>): WalletPassRecord {
  const passType = ['creator', 'member', 'event'].includes(row.pass_type)
    ? (row.pass_type as WalletPassCategory)
    : 'creator';
  const state = ['ACTIVE', 'COMPLETED', 'EXPIRED'].includes(row.state)
    ? (row.state as 'ACTIVE' | 'COMPLETED' | 'EXPIRED')
    : 'ACTIVE';
  return {
    id: String(row.id),
    ownerUid: String(row.owner_uid),
    issuerId: String(row.issuer_id),
    classId: String(row.class_id),
    objectId: String(row.object_id),
    passType,
    cardTitle: String(row.card_title),
    header: String(row.header),
    subheader: String(row.subheader || ''),
    barcodeValue: String(row.barcode_value),
    heroImageUrl: String(row.hero_image_url || ''),
    hexBackgroundColor: String(row.hex_background_color || '#0284c7'),
    saveUrl: String(row.save_url || ''),
    syncedToGoogle: Boolean(row.synced_to_google),
    state,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function sanitizePassOrigin(reqOrigin: string | undefined): string[] {
  const origins = new Set<string>();
  const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (appUrl && isSafeHttpUrl(appUrl)) origins.add(appUrl);
  if (reqOrigin && isSafeHttpUrl(reqOrigin)) origins.add(reqOrigin.replace(/\/+$/, ''));
  origins.add('http://localhost:3000');
  return Array.from(origins).slice(0, 6);
}

walletRoutes.get('/wallet/status', optionalAuth, (req: AuthRequest, res) => {
  const sa = parseServiceAccount();
  const userConfig = req.currentUser ? getUserIssuerConfig(req.currentUser.uid) : null;
  const issuerId = userConfig?.issuerId || resolveConfiguredIssuerId();
  const status: WalletConfigStatus = {
    serverConfigured: Boolean(sa && issuerId),
    hasServiceAccount: Boolean(sa),
    issuerId,
    apiEndpoint: WALLET_API_BASE,
    userConfig,
  };

  let passes: WalletPassRecord[] = [];
  if (req.currentUser) {
    const rows = sqlite
      .prepare('SELECT * FROM wallet_passes WHERE owner_uid = ? ORDER BY created_at DESC LIMIT 50')
      .all(req.currentUser.uid) as Array<Record<string, any>>;
    passes = rows.map(mapWalletPassRow);
  }

  return res.json({ status, passes });
});

walletRoutes.put('/wallet/config', requireAuth, (req: AuthRequest, res) => {
  const parsed = updateWalletIssuerConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Wallet Issuer profile.' });
  }

  const d = parsed.data;
  const uid = req.currentUser!.uid;
  const now = new Date().toISOString();

  sqlite
    .prepare(
      `INSERT INTO wallet_issuer_configs (
        owner_uid, issuer_id, organization_name, default_accent_color, default_pass_type, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(owner_uid) DO UPDATE SET
        issuer_id = excluded.issuer_id,
        organization_name = excluded.organization_name,
        default_accent_color = excluded.default_accent_color,
        default_pass_type = excluded.default_pass_type,
        updated_at = excluded.updated_at`,
    )
    .run(uid, d.issuerId, d.organizationName, d.defaultAccentColor, d.defaultPassType, now);

  return res.json({ userConfig: getUserIssuerConfig(uid) });
});

walletRoutes.post('/wallet/verify', requireAuth, async (req: AuthRequest, res) => {
  const userConfig = getUserIssuerConfig(req.currentUser!.uid);
  const rawBodyIssuer = typeof req.body?.issuerId === 'string' ? req.body.issuerId.trim().replace(/[^0-9]/g, '') : '';
  const issuerId = rawBodyIssuer || userConfig?.issuerId || resolveConfiguredIssuerId();
  const sa = parseServiceAccount();
  const userWalletToken = String(req.headers['x-google-wallet-token'] || '').trim();
  const authMode: WalletVerifyResult['authMode'] = userWalletToken
    ? 'oauth'
    : sa
      ? 'service_account'
      : 'none';

  const details: string[] = [];

  if (!/^[0-9]{6,30}$/.test(issuerId)) {
    details.push('Issuer ID is missing or not a 6–30 digit numeric Google Wallet Issuer ID.');
    const result: WalletVerifyResult = {
      ok: false,
      authMode,
      issuerId,
      message: 'Save your numeric Google Wallet Issuer ID from pay.google.com/business/console first.',
      details,
    };
    return res.json({ verification: result });
  }
  details.push(`Issuer ID format valid (${issuerId})`);

  if (authMode === 'none') {
    details.push('No Google Wallet OAuth token or server Service Account detected.');
    const result: WalletVerifyResult = {
      ok: false,
      authMode,
      issuerId,
      message: 'Click "Authorize Google Wallet" or configure a server Service Account before verifying.',
      details,
    };
    return res.json({ verification: result });
  }
  details.push(
    authMode === 'oauth'
      ? 'Using browser OAuth issuer token (wallet_object.issuer)'
      : 'Using server Service Account JWT',
  );

  try {
    const bearerToken = userWalletToken || (await getServiceAccountAccessToken(sa!));
    const probeRes = await fetch(
      `${WALLET_API_BASE}/genericClass?issuerId=${encodeURIComponent(issuerId)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${bearerToken}` },
      },
    );

    if (probeRes.ok) {
      details.push('Google Wallet Objects API v1 accepted your Issuer ID and credentials.');
      const result: WalletVerifyResult = {
        ok: true,
        authMode,
        issuerId,
        message: 'Google Wallet connection verified! Ready to issue live Generic Passes.',
        details,
      };
      return res.json({ verification: result });
    }

    const errJson = (await probeRes.json().catch(() => null)) as any;
    const apiErr =
      errJson?.error?.message ||
      `Google Wallet API returned HTTP ${probeRes.status}. Verify Issuer ID ownership and wallet_object.issuer permissions.`;
    details.push(apiErr);
    const result: WalletVerifyResult = {
      ok: false,
      authMode,
      issuerId,
      message: apiErr,
      details,
    };
    return res.json({ verification: result });
  } catch (err: any) {
    const errMsg = err?.message || 'Unable to reach Google Wallet Objects API.';
    details.push(errMsg);
    const result: WalletVerifyResult = {
      ok: false,
      authMode,
      issuerId,
      message: errMsg,
      details,
    };
    return res.json({ verification: result });
  }
});

walletRoutes.post('/wallet/passes', requireAuth, async (req: AuthRequest, res) => {
  const user = req.currentUser!;
  if (user.is_suspended) {
    return res.status(403).json({ error: 'Account is suspended from issuing Wallet passes.' });
  }

  const parsed = createWalletPassSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Wallet pass payload.' });
  }

  const data = parsed.data;
  const userConfig = getUserIssuerConfig(user.uid);
  const issuerId = (data.issuerId || userConfig?.issuerId || resolveConfiguredIssuerId()).trim();
  if (!/^[0-9]{6,30}$/.test(issuerId)) {
    return res.status(400).json({
      error:
        'Provide your numeric Google Wallet Issuer ID from pay.google.com/business/console (or save it in your Wallet Issuer Profile).',
    });
  }

  const sa = parseServiceAccount();
  const userWalletToken = String(req.headers['x-google-wallet-token'] || '').trim();

  if (!sa && !userWalletToken) {
    return res.status(401).json({
      error:
        'Google Wallet authorization required. Click "Connect Google Wallet" to grant issuer access or configure GOOGLE_WALLET_SERVICE_ACCOUNT_JSON on the server.',
    });
  }

  const classSuffix = `aqua_${data.passType}_pass_v1`;
  const classId = `${issuerId}.${classSuffix}`;
  const passId = `wlt_${crypto.randomBytes(6).toString('hex')}`;
  const objectSuffix = `${passId}_${user.uid.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 12) || 'member'}`;
  const objectId = `${issuerId}.${objectSuffix}`;

  const classPayload: Record<string, unknown> = {
    id: classId,
    multipleDevicesAndHoldersAllowedStatus: 'MULTIPLE_HOLDERS',
  };

  const objectPayload: Record<string, unknown> = {
    id: objectId,
    classId,
    state: 'ACTIVE',
    hexBackgroundColor: data.hexBackgroundColor,
    cardTitle: {
      defaultValue: { language: 'en-US', value: data.cardTitle },
    },
    header: {
      defaultValue: { language: 'en-US', value: data.header },
    },
    ...(data.subheader
      ? {
          subheader: {
            defaultValue: { language: 'en-US', value: data.subheader },
          },
        }
      : {}),
    barcode: {
      type: 'QR_CODE',
      value: data.barcodeValue,
      alternateText: data.barcodeValue.slice(0, 40),
    },
    ...(data.heroImageUrl && isSafeHttpUrl(data.heroImageUrl)
      ? {
          heroImage: {
            sourceUri: { uri: data.heroImageUrl },
            contentDescription: {
              defaultValue: { language: 'en-US', value: `${data.cardTitle} cover image` },
            },
          },
        }
      : {}),
    textModulesData: [
      {
        id: 'issuer_platform',
        header: 'Issued By',
        body: 'Aqua Community Studio',
      },
      {
        id: 'pass_category',
        header: 'Credential Type',
        body:
          data.passType === 'creator'
            ? 'Creator Pass'
            : data.passType === 'event'
              ? 'Community Event Pass'
              : 'Member Credential',
      },
    ],
  };

  try {
    const bearerToken = userWalletToken || (await getServiceAccountAccessToken(sa!));

    const classCheckRes = await fetch(
      `${WALLET_API_BASE}/genericClass/${encodeURIComponent(classId)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${bearerToken}` },
      },
    );

    if (classCheckRes.status === 404) {
      const classCreateRes = await fetch(`${WALLET_API_BASE}/genericClass`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(classPayload),
      });
      if (!classCreateRes.ok && classCreateRes.status !== 409) {
        const errJson = (await classCreateRes.json().catch(() => null)) as any;
        throw new Error(
          errJson?.error?.message ||
            `Google Wallet GenericClass creation failed (${classCreateRes.status}). Check your Issuer ID and API permissions.`,
        );
      }
    } else if (!classCheckRes.ok) {
      const errJson = (await classCheckRes.json().catch(() => null)) as any;
      throw new Error(
        errJson?.error?.message ||
          `Google Wallet API rejected GenericClass lookup (${classCheckRes.status}). Verify your Issuer ID and Google Wallet API access.`,
      );
    }

    const objCreateRes = await fetch(`${WALLET_API_BASE}/genericObject`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(objectPayload),
    });

    if (!objCreateRes.ok && objCreateRes.status !== 409) {
      const errJson = (await objCreateRes.json().catch(() => null)) as any;
      throw new Error(
        errJson?.error?.message ||
          `Google Wallet GenericObject creation failed (${objCreateRes.status}).`,
      );
    }

    let saveUrl = '';
    if (sa) {
      const nowSec = Math.floor(Date.now() / 1000);
      const saveJwt = signRs256Jwt(
        {
          iss: sa.client_email,
          aud: 'google',
          origins: sanitizePassOrigin(req.headers.origin),
          typ: 'savetowallet',
          iat: nowSec,
          payload: {
            genericObjects: [{ id: objectId }],
          },
        },
        sa.private_key,
      );
      saveUrl = `https://pay.google.com/gp/v/save/${saveJwt}`;
    }

    const now = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO wallet_passes (
          id, owner_uid, issuer_id, class_id, object_id, pass_type,
          card_title, header, subheader, barcode_value, hero_image_url,
          hex_background_color, save_url, synced_to_google, state, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'ACTIVE', ?, ?)`,
      )
      .run(
        passId,
        user.uid,
        issuerId,
        classId,
        objectId,
        data.passType,
        data.cardTitle,
        data.header,
        data.subheader || '',
        data.barcodeValue,
        data.heroImageUrl || '',
        data.hexBackgroundColor,
        saveUrl,
        now,
        now,
      );

    const created = sqlite.prepare('SELECT * FROM wallet_passes WHERE id = ?').get(passId) as Record<
      string,
      any
    >;
    return res.status(201).json({ pass: mapWalletPassRow(created) });
  } catch (err: any) {
    return res.status(502).json({
      error: err?.message || 'Unable to create pass via Google Wallet API.',
    });
  }
});

walletRoutes.patch('/wallet/passes/:id', requireAuth, async (req: AuthRequest, res) => {
  const user = req.currentUser!;
  const id = String(req.params.id || '').trim();
  const row = sqlite.prepare('SELECT * FROM wallet_passes WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;

  if (!row) {
    return res.status(404).json({ error: 'Wallet pass not found.' });
  }
  if (row.owner_uid !== user.uid && user.role !== 'admin') {
    return res.status(403).json({ error: 'Only the pass creator can update this pass.' });
  }

  const parsed = updateWalletPassStateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid pass state.' });
  }

  const nextState = parsed.data.state;
  const sa = parseServiceAccount();
  const userWalletToken = String(req.headers['x-google-wallet-token'] || '').trim();

  if (row.synced_to_google && (userWalletToken || sa)) {
    try {
      const bearerToken = userWalletToken || (await getServiceAccountAccessToken(sa!));
      const patchRes = await fetch(
        `${WALLET_API_BASE}/genericObject/${encodeURIComponent(String(row.object_id))}`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${bearerToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ state: nextState }),
        },
      );
      if (!patchRes.ok && patchRes.status !== 404) {
        const errJson = (await patchRes.json().catch(() => null)) as any;
        return res.status(502).json({
          error:
            errJson?.error?.message ||
            `Google Wallet API failed to update pass state (${patchRes.status}).`,
        });
      }
    } catch (err: any) {
      return res.status(502).json({
        error: err?.message || 'Unable to sync pass state with Google Wallet API.',
      });
    }
  }

  const now = new Date().toISOString();
  sqlite
    .prepare('UPDATE wallet_passes SET state = ?, updated_at = ? WHERE id = ?')
    .run(nextState, now, id);

  const updated = sqlite.prepare('SELECT * FROM wallet_passes WHERE id = ?').get(id) as Record<
    string,
    any
  >;
  return res.json({ pass: mapWalletPassRow(updated) });
});

walletRoutes.delete('/wallet/passes/:id', requireAuth, (req: AuthRequest, res) => {
  const user = req.currentUser!;
  const id = String(req.params.id || '').trim();
  const row = sqlite.prepare('SELECT owner_uid FROM wallet_passes WHERE id = ?').get(id) as
    | { owner_uid: string }
    | undefined;

  if (!row) {
    return res.status(404).json({ error: 'Wallet pass not found.' });
  }
  if (row.owner_uid !== user.uid && user.role !== 'admin') {
    return res.status(403).json({ error: 'Only the pass creator can delete this pass.' });
  }

  sqlite.prepare('DELETE FROM wallet_passes WHERE id = ?').run(id);
  return res.json({ deleted: true });
});
