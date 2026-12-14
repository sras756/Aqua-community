import crypto from 'node:crypto';
import { Router } from 'express';
import { optionalAuth, requireAuth, type AuthRequest } from '../auth.ts';
import { sqlite, withTransaction } from '../db.ts';
import {
  AD_CAMPAIGN_PLANS,
  POST_PUBLISH_PLANS,
  type AdCampaignTier,
  type PostPublishTier,
} from '../../src/shared/pricing.ts';
import {
  chargeFeeSchema,
  createPaymentMethodSchema,
  googlePayConfigSchema,
  updatePaymentMethodSchema,
} from '../../src/shared/validators.ts';
import type {
  CreatorEarningsCurrencyTotal,
  CreatorEarningsSummary,
  CreatorSeriesEarningItem,
  CreatorUnlockReceiptItem,
  GooglePayEnvironment,
  GooglePayGateway,
  GooglePayMerchantConfig,
  MangaCurrency,
  PaymentMethodRecord,
  PaymentMethodType,
  PaymentTransactionPurpose,
  PaymentTransactionRecord,
} from '../../src/shared/types.ts';

export const paymentRoutes = Router();

export class PaymentError extends Error {
  status: number;
  constructor(message: string, status = 402) {
    super(message);
    this.status = status;
  }
}

export function getServerTierAmountCents(purpose: PaymentTransactionPurpose, tier: string): number {
  if (purpose === 'sponsored_ad') {
    const plan = AD_CAMPAIGN_PLANS[tier as AdCampaignTier];
    if (!plan) {
      throw new PaymentError('Invalid sponsored ad campaign tier.', 400);
    }
    return plan.priceCents;
  }
  if (purpose === 'post_publish_fee') {
    const plan = POST_PUBLISH_PLANS[tier as PostPublishTier];
    if (!plan) {
      throw new PaymentError('Invalid post publishing tier.', 400);
    }
    return plan.priceCents;
  }
  throw new PaymentError('Unsupported fee purpose.', 400);
}

function mapPaymentMethodRow(row: Record<string, any>): PaymentMethodRecord {
  return {
    id: String(row.id),
    ownerUid: String(row.owner_uid),
    type: (['card', 'google_pay', 'upi', 'bank_account'].includes(row.type)
      ? row.type
      : 'card') as PaymentMethodType,
    label: String(row.label || ''),
    brand: String(row.brand || ''),
    last4: String(row.last4 || ''),
    upiId: row.upi_id ? String(row.upi_id) : undefined,
    expMonth: row.exp_month !== null && row.exp_month !== undefined ? Number(row.exp_month) : null,
    expYear: row.exp_year !== null && row.exp_year !== undefined ? Number(row.exp_year) : null,
    billingName: String(row.billing_name || ''),
    isDefault: Boolean(row.is_default),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function mapTransactionRow(row: Record<string, any>): PaymentTransactionRecord {
  const purpose = ['sponsored_ad', 'post_publish_fee', 'manga_series_unlock'].includes(row.purpose)
    ? (row.purpose as PaymentTransactionPurpose)
    : 'sponsored_ad';
  return {
    id: String(row.id),
    userUid: String(row.user_uid),
    purpose,
    tier: String(row.tier || 'standard'),
    targetId: String(row.target_id || ''),
    description: String(row.description || ''),
    amountCents: Number(row.amount_cents || 0),
    currency: (row.currency || 'USD') as MangaCurrency,
    paymentMethodId: String(row.payment_method_id || ''),
    paymentType: (['card', 'google_pay', 'upi', 'bank_account'].includes(row.payment_type)
      ? row.payment_type
      : 'card') as PaymentMethodType,
    brand: String(row.brand || ''),
    last4: String(row.last4 || ''),
    paymentReference: String(row.payment_reference || ''),
    status: row.status === 'refunded' ? 'refunded' : 'paid',
    createdAt: String(row.created_at || ''),
  };
}

function mapGatewayConfigRow(row?: Record<string, any>): GooglePayMerchantConfig {
  if (!row) {
    return {
      enabled: true,
      environment: 'TEST',
      merchantId: '',
      merchantName: 'Aqua Community',
      gateway: 'example',
      gatewayMerchantId: '',
      countryCode: 'US',
      upiEnabled: true,
      upiVpa: '',
      upiMerchantName: '',
      updatedAt: '',
    };
  }
  return {
    enabled: Boolean(row.enabled),
    environment: (row.environment === 'PRODUCTION' ? 'PRODUCTION' : 'TEST') as GooglePayEnvironment,
    merchantId: String(row.merchant_id || ''),
    merchantName: String(row.merchant_name || 'Aqua Community'),
    gateway: (row.gateway || 'example') as GooglePayGateway,
    gatewayMerchantId: String(row.gateway_merchant_id || ''),
    countryCode: String(row.country_code || 'US'),
    upiEnabled: row.upi_enabled === undefined ? true : Boolean(row.upi_enabled),
    upiVpa: String(row.upi_vpa || ''),
    upiMerchantName: String(row.upi_merchant_name || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

/**
 * Executes an atomic charge inside an active SQLite transaction using server-derived amount & currency.
 */
export function chargeAmountTx(params: {
  userUid: string;
  purpose: PaymentTransactionPurpose;
  tier: string;
  amountCents: number;
  currency?: MangaCurrency;
  targetId?: string;
  description: string;
  paymentMethodId?: string;
  googlePayReceipt?: {
    paymentNetwork?: string;
    paymentLast4?: string;
    paymentReference: string;
  };
}): PaymentTransactionRecord {
  const now = new Date().toISOString();
  const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
  const currency: MangaCurrency = params.currency || 'USD';

  let resolvedMethodId = '';
  let resolvedType: PaymentMethodType = 'card';
  let resolvedBrand = '';
  let resolvedLast4 = '';
  let resolvedReference = '';

  if (params.googlePayReceipt?.paymentReference && params.googlePayReceipt.paymentReference.trim().length >= 3) {
    const net = params.googlePayReceipt.paymentNetwork?.trim() || 'Google Pay';
    const isUpiFlow = net.toUpperCase().includes('UPI');
    resolvedMethodId = isUpiFlow ? 'google_pay_upi' : 'google_pay_direct';
    resolvedType = isUpiFlow ? 'upi' : 'google_pay';
    resolvedBrand = net;
    resolvedLast4 = params.googlePayReceipt.paymentLast4?.trim().slice(-16) || '';
    resolvedReference = params.googlePayReceipt.paymentReference.trim();
  } else if (params.paymentMethodId && params.paymentMethodId.trim()) {
    const methodRow = sqlite
      .prepare('SELECT * FROM payment_methods WHERE id = ? AND owner_uid = ?')
      .get(params.paymentMethodId.trim(), params.userUid) as Record<string, any> | undefined;
    if (!methodRow) {
      throw new PaymentError(
        'Selected payment method was not found for your account. Add or select a valid payment method.',
        402,
      );
    }
    resolvedMethodId = String(methodRow.id);
    resolvedType = (['card', 'google_pay', 'upi', 'bank_account'].includes(methodRow.type)
      ? methodRow.type
      : 'card') as PaymentMethodType;
    resolvedBrand = String(methodRow.brand || methodRow.label || 'Card');
    resolvedLast4 = String(methodRow.upi_id || methodRow.last4 || '');
    resolvedReference = `pm_${crypto.randomBytes(8).toString('hex')}`;
  } else {
    throw new PaymentError(
      'Payment required: select a saved payment method (Card, UPI, Bank) or complete Google Pay checkout.',
      402,
    );
  }

  sqlite
    .prepare(
      `INSERT INTO payment_transactions (
        id, user_uid, purpose, tier, target_id, description,
        amount_cents, currency, payment_method_id, payment_type,
        brand, last4, payment_reference, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?)`,
    )
    .run(
      txId,
      params.userUid,
      params.purpose,
      params.tier,
      params.targetId || '',
      params.description.slice(0, 200),
      params.amountCents,
      currency,
      resolvedMethodId,
      resolvedType,
      resolvedBrand,
      resolvedLast4,
      resolvedReference,
      now,
    );

  const row = sqlite.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(txId) as Record<string, any>;
  return mapTransactionRow(row);
}

/**
 * Executes an atomic payment fee charge inside an active SQLite transaction.
 * Derives fee amounts strictly from the server-side pricing catalog.
 */
export function chargeUserFeeTx(params: {
  userUid: string;
  purpose: PaymentTransactionPurpose;
  tier: string;
  targetId?: string;
  description?: string;
  paymentMethodId?: string;
  googlePayReceipt?: {
    paymentNetwork?: string;
    paymentLast4?: string;
    paymentReference: string;
  };
}): PaymentTransactionRecord {
  const amountCents = getServerTierAmountCents(params.purpose, params.tier);
  const defaultDesc =
    params.purpose === 'sponsored_ad'
      ? `Sponsored Ad (${AD_CAMPAIGN_PLANS[params.tier as AdCampaignTier]?.name || params.tier})`
      : `Post Publishing Fee (${POST_PUBLISH_PLANS[params.tier as PostPublishTier]?.name || params.tier})`;

  return chargeAmountTx({
    userUid: params.userUid,
    purpose: params.purpose,
    tier: params.tier,
    amountCents,
    currency: 'USD',
    targetId: params.targetId,
    description: params.description || defaultDesc,
    paymentMethodId: params.paymentMethodId,
    googlePayReceipt: params.googlePayReceipt,
  });
}



/**
 * Verifies a pre-charged transaction ID (used when client pays before calling Firestore post creation)
 * and binds it to the newly created target ID.
 */
export function verifyAndBindTransactionTx(params: {
  transactionId: string;
  userUid: string;
  purpose: PaymentTransactionPurpose;
  tier: string;
  targetId: string;
}): PaymentTransactionRecord {
  const expectedAmount = getServerTierAmountCents(params.purpose, params.tier);
  const row = sqlite
    .prepare('SELECT * FROM payment_transactions WHERE id = ? AND user_uid = ?')
    .get(params.transactionId.trim(), params.userUid) as Record<string, any> | undefined;

  if (!row) {
    throw new PaymentError('Payment transaction was not found for your account.', 402);
  }
  if (row.status !== 'paid') {
    throw new PaymentError('Payment transaction is no longer active or was refunded.', 402);
  }
  if (row.purpose !== params.purpose || row.tier !== params.tier || Number(row.amount_cents) !== expectedAmount) {
    throw new PaymentError('Payment transaction does not match the selected publishing tier.', 402);
  }
  if (row.target_id && row.target_id !== params.targetId) {
    throw new PaymentError('Payment transaction has already been redeemed for another item.', 409);
  }

  sqlite
    .prepare('UPDATE payment_transactions SET target_id = ? WHERE id = ?')
    .run(params.targetId, row.id);

  const updated = sqlite.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(row.id) as Record<string, any>;
  return mapTransactionRow(updated);
}

paymentRoutes.get('/payments/pricing', (_req, res) => {
  res.json({
    adPlans: Object.values(AD_CAMPAIGN_PLANS),
    postPlans: Object.values(POST_PUBLISH_PLANS),
  });
});

paymentRoutes.get('/payments/methods', requireAuth, (req: AuthRequest, res) => {
  const rows = sqlite
    .prepare('SELECT * FROM payment_methods WHERE owner_uid = ? ORDER BY is_default DESC, created_at DESC')
    .all(req.currentUser!.uid) as Array<Record<string, any>>;
  res.json({ methods: rows.map(mapPaymentMethodRow) });
});

paymentRoutes.post('/payments/methods', requireAuth, (req: AuthRequest, res) => {
  const parsed = createPaymentMethodSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment method details.' });
  }

  const d = parsed.data;
  const uid = req.currentUser!.uid;
  const now = new Date().toISOString();
  const id = `pm_${crypto.randomBytes(6).toString('hex')}`;

  const created = withTransaction(() => {
    const existingCountRow = sqlite
      .prepare('SELECT COUNT(*) as c FROM payment_methods WHERE owner_uid = ?')
      .get(uid) as { c: number };
    const shouldBeDefault = d.setAsDefault || Number(existingCountRow?.c || 0) === 0;

    if (shouldBeDefault) {
      sqlite
        .prepare('UPDATE payment_methods SET is_default = 0, updated_at = ? WHERE owner_uid = ?')
        .run(now, uid);
    }

    const normalizedUpiId = d.type === 'upi' ? d.upiId.trim().toLowerCase() : '';
    const upiSuffix = normalizedUpiId.includes('@') ? `@${normalizedUpiId.split('@')[1].slice(0, 14)}` : '';
    const brand =
      d.type === 'upi'
        ? d.brand.trim() || 'Google Pay UPI'
        : d.type === 'google_pay'
          ? 'Google Pay'
          : d.brand.trim() || (d.type === 'bank_account' ? 'Bank Account' : 'Card');
    const last4 = d.type === 'upi' ? upiSuffix : d.type === 'google_pay' ? d.last4 || '' : d.last4 || '';
    const resolvedBillingName =
      d.billingName.trim() || req.currentUser!.display_name || req.currentUser!.username || 'Account Holder';
    const resolvedLabel =
      d.label.trim() ||
      (d.type === 'upi'
        ? 'Google Pay UPI'
        : d.type === 'google_pay'
          ? 'Google Pay Wallet'
          : last4
            ? `${brand} ••${last4}`
            : brand);

    sqlite
      .prepare(
        `INSERT INTO payment_methods (
          id, owner_uid, type, label, brand, last4, upi_id, exp_month, exp_year,
          billing_name, is_default, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        uid,
        d.type,
        resolvedLabel,
        brand,
        last4,
        normalizedUpiId,
        d.type === 'card' ? d.expMonth : null,
        d.type === 'card' ? d.expYear : null,
        resolvedBillingName,
        shouldBeDefault ? 1 : 0,
        now,
        now,
      );

    return sqlite.prepare('SELECT * FROM payment_methods WHERE id = ?').get(id) as Record<string, any>;
  });

  res.status(201).json({ method: mapPaymentMethodRow(created) });
});

paymentRoutes.patch('/payments/methods/:id/default', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id || '').trim();
  const existing = sqlite.prepare('SELECT * FROM payment_methods WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!existing) {
    return res.status(404).json({ error: 'Payment method not found.' });
  }
  if (existing.owner_uid !== req.currentUser!.uid) {
    return res.status(403).json({ error: 'You do not own this payment method.' });
  }

  const now = new Date().toISOString();
  const updated = withTransaction(() => {
    sqlite
      .prepare('UPDATE payment_methods SET is_default = 0, updated_at = ? WHERE owner_uid = ?')
      .run(now, req.currentUser!.uid);
    sqlite
      .prepare('UPDATE payment_methods SET is_default = 1, updated_at = ? WHERE id = ?')
      .run(now, id);
    return sqlite.prepare('SELECT * FROM payment_methods WHERE id = ?').get(id) as Record<string, any>;
  });

  res.json({ method: mapPaymentMethodRow(updated) });
});

paymentRoutes.patch('/payments/methods/:id', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id || '').trim();
  const existing = sqlite.prepare('SELECT * FROM payment_methods WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!existing) {
    return res.status(404).json({ error: 'Payment method not found.' });
  }
  if (existing.owner_uid !== req.currentUser!.uid) {
    return res.status(403).json({ error: 'You do not own this payment method.' });
  }

  const parsed = updatePaymentMethodSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment method update.' });
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  const nextLabel = d.label !== undefined ? d.label : String(existing.label || '');
  const nextBillingName = d.billingName !== undefined ? d.billingName : String(existing.billing_name || '');

  let nextUpiId = String(existing.upi_id || '');
  let nextLast4 = String(existing.last4 || '');
  if (existing.type === 'upi' && d.upiId !== undefined && d.upiId.trim()) {
    nextUpiId = d.upiId.trim().toLowerCase();
    nextLast4 = nextUpiId.includes('@') ? `@${nextUpiId.split('@')[1].slice(0, 14)}` : nextLast4;
  }

  const nextExpMonth =
    existing.type === 'card' && d.expMonth !== undefined ? d.expMonth : existing.exp_month;
  const nextExpYear =
    existing.type === 'card' && d.expYear !== undefined ? d.expYear : existing.exp_year;

  sqlite
    .prepare(
      `UPDATE payment_methods
       SET label = ?, billing_name = ?, upi_id = ?, last4 = ?, exp_month = ?, exp_year = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(nextLabel, nextBillingName, nextUpiId, nextLast4, nextExpMonth, nextExpYear, now, id);

  const updated = sqlite.prepare('SELECT * FROM payment_methods WHERE id = ?').get(id) as Record<string, any>;
  res.json({ method: mapPaymentMethodRow(updated) });
});

paymentRoutes.delete('/payments/methods/:id', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id || '').trim();
  const existing = sqlite.prepare('SELECT * FROM payment_methods WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!existing) {
    return res.status(404).json({ error: 'Payment method not found.' });
  }
  if (existing.owner_uid !== req.currentUser!.uid && req.currentUser!.role !== 'admin') {
    return res.status(403).json({ error: 'You do not own this payment method.' });
  }

  withTransaction(() => {
    sqlite.prepare('DELETE FROM payment_methods WHERE id = ?').run(id);
    if (existing.is_default) {
      const next = sqlite
        .prepare('SELECT id FROM payment_methods WHERE owner_uid = ? ORDER BY created_at DESC LIMIT 1')
        .get(existing.owner_uid) as { id: string } | undefined;
      if (next) {
        sqlite
          .prepare('UPDATE payment_methods SET is_default = 1, updated_at = ? WHERE id = ?')
          .run(new Date().toISOString(), next.id);
      }
    }
  });

  res.json({ deleted: true });
});

paymentRoutes.get('/payments/transactions', requireAuth, (req: AuthRequest, res) => {
  const rows = sqlite
    .prepare('SELECT * FROM payment_transactions WHERE user_uid = ? ORDER BY created_at DESC LIMIT 100')
    .all(req.currentUser!.uid) as Array<Record<string, any>>;
  res.json({ transactions: rows.map(mapTransactionRow) });
});

paymentRoutes.get('/payments/earnings', requireAuth, (req: AuthRequest, res) => {
  const uid = req.currentUser!.uid;
  const seriesRows = sqlite
    .prepare(
      `SELECT id, slug, title, pricing_type, price_cents, currency
       FROM manga_series
       WHERE author_uid = ?
       ORDER BY updated_at DESC`,
    )
    .all(uid) as Array<Record<string, any>>;

  const unlockRows = sqlite
    .prepare(
      `SELECT u.id, u.series_id, s.slug AS series_slug, s.title AS series_title,
              u.amount_cents, u.currency, u.payment_method, u.payment_reference, u.created_at
       FROM manga_series_unlocks u
       INNER JOIN manga_series s ON s.id = u.series_id
       WHERE s.author_uid = ?
       ORDER BY u.created_at DESC
       LIMIT 100`,
    )
    .all(uid) as Array<Record<string, any>>;

  const currencyMap = new Map<MangaCurrency, { grossCents: number; unlockCount: number }>();
  const seriesAgg = new Map<string, { unlockCount: number; grossCents: number }>();

  for (const row of unlockRows) {
    const cur = (row.currency || 'USD') as MangaCurrency;
    const amt = Number(row.amount_cents || 0);
    const prevCur = currencyMap.get(cur) || { grossCents: 0, unlockCount: 0 };
    prevCur.grossCents += amt;
    prevCur.unlockCount += 1;
    currencyMap.set(cur, prevCur);

    const sid = String(row.series_id);
    const prevS = seriesAgg.get(sid) || { unlockCount: 0, grossCents: 0 };
    prevS.unlockCount += 1;
    prevS.grossCents += amt;
    seriesAgg.set(sid, prevS);
  }

  const totalsByCurrency: CreatorEarningsCurrencyTotal[] = Array.from(currencyMap.entries()).map(
    ([currency, stats]) => ({
      currency,
      grossCents: stats.grossCents,
      unlockCount: stats.unlockCount,
    }),
  );

  const seriesBreakdown: CreatorSeriesEarningItem[] = seriesRows
    .filter((s) => s.pricing_type === 'paid' || (seriesAgg.get(String(s.id))?.unlockCount || 0) > 0)
    .map((s) => {
      const sid = String(s.id);
      const agg = seriesAgg.get(sid) || { unlockCount: 0, grossCents: 0 };
      return {
        seriesId: sid,
        slug: String(s.slug || sid),
        title: String(s.title || 'Untitled Series'),
        pricingType: s.pricing_type === 'paid' ? 'paid' : 'free',
        priceCents: Number(s.price_cents || 0),
        currency: (s.currency || 'USD') as MangaCurrency,
        unlocksCount: agg.unlockCount,
        grossCents: agg.grossCents,
      };
    });

  const recentUnlocks: CreatorUnlockReceiptItem[] = unlockRows.slice(0, 30).map((u) => ({
    id: String(u.id),
    seriesId: String(u.series_id),
    seriesSlug: String(u.series_slug || u.series_id),
    seriesTitle: String(u.series_title || 'Manga Series'),
    amountCents: Number(u.amount_cents || 0),
    currency: (u.currency || 'USD') as MangaCurrency,
    paymentMethod: String(u.payment_method || 'card'),
    paymentReference: String(u.payment_reference || ''),
    createdAt: String(u.created_at || ''),
  }));

  const earnings: CreatorEarningsSummary = {
    totalUnlocks: unlockRows.length,
    paidSeriesCount: seriesRows.filter((s) => s.pricing_type === 'paid').length,
    totalsByCurrency,
    seriesBreakdown,
    recentUnlocks,
  };

  res.json({ earnings });
});

paymentRoutes.post('/payments/charge', requireAuth, (req: AuthRequest, res) => {
  const user = req.currentUser!;
  if (user.is_suspended) {
    return res.status(403).json({ error: 'Account is suspended from paid publishing.' });
  }

  const parsed = chargeFeeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid charge payload.' });
  }

  try {
    const transaction = withTransaction(() =>
      chargeUserFeeTx({
        userUid: user.uid,
        purpose: parsed.data.purpose,
        tier: parsed.data.tier,
        targetId: parsed.data.targetId,
        description: parsed.data.description,
        paymentMethodId: parsed.data.paymentMethodId,
        googlePayReceipt: parsed.data.googlePayReceipt,
      }),
    );
    return res.status(201).json({ transaction });
  } catch (err: any) {
    if (err instanceof PaymentError) {
      return res.status(err.status).json({ error: err.message });
    }
    return res.status(500).json({ error: err?.message || 'Unable to complete payment.' });
  }
});

paymentRoutes.post('/payments/transactions/:id/refund', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id || '').trim();
  const row = sqlite.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!row) {
    return res.status(404).json({ error: 'Payment transaction not found.' });
  }
  if (row.user_uid !== req.currentUser!.uid && req.currentUser!.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  if (row.status !== 'refunded') {
    sqlite.prepare("UPDATE payment_transactions SET status = 'refunded' WHERE id = ?").run(id);
  }
  const updated = sqlite.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(id) as Record<string, any>;
  res.json({ transaction: mapTransactionRow(updated) });
});

paymentRoutes.get('/payments/gateway-config', optionalAuth, (req: AuthRequest, res) => {
  let row: Record<string, any> | undefined;
  if (req.currentUser?.uid) {
    row = sqlite
      .prepare('SELECT * FROM google_pay_configs WHERE seller_uid = ?')
      .get(req.currentUser.uid) as Record<string, any> | undefined;
  }
  if (!row) {
    row = sqlite
      .prepare('SELECT * FROM google_pay_configs WHERE seller_uid = ?')
      .get('platform_default') as Record<string, any> | undefined;
  }
  res.json({ config: mapGatewayConfigRow(row) });
});

paymentRoutes.put('/payments/gateway-config', requireAuth, (req: AuthRequest, res) => {
  const parsed = googlePayConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Google Pay configuration.' });
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  const uid = req.currentUser!.uid;

  sqlite
    .prepare(
      `INSERT INTO google_pay_configs (
        seller_uid, enabled, environment, merchant_id, merchant_name,
        gateway, gateway_merchant_id, country_code, upi_enabled, upi_vpa, upi_merchant_name, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(seller_uid) DO UPDATE SET
        enabled = excluded.enabled,
        environment = excluded.environment,
        merchant_id = excluded.merchant_id,
        merchant_name = excluded.merchant_name,
        gateway = excluded.gateway,
        gateway_merchant_id = excluded.gateway_merchant_id,
        country_code = excluded.country_code,
        upi_enabled = excluded.upi_enabled,
        upi_vpa = excluded.upi_vpa,
        upi_merchant_name = excluded.upi_merchant_name,
        updated_at = excluded.updated_at`,
    )
    .run(
      uid,
      d.enabled ? 1 : 0,
      d.environment,
      d.merchantId,
      d.merchantName,
      d.gateway,
      d.gatewayMerchantId,
      d.countryCode,
      d.upiEnabled ? 1 : 0,
      (d.upiVpa || '').trim().toLowerCase(),
      (d.upiMerchantName || d.merchantName || '').trim(),
      now,
    );

  const row = sqlite.prepare('SELECT * FROM google_pay_configs WHERE seller_uid = ?').get(uid) as Record<string, any>;
  res.json({ config: mapGatewayConfigRow(row) });
});
