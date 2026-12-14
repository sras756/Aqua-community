import type { GooglePayEnvironment, GooglePayMerchantConfig, MangaCurrency } from '../shared/types';

interface GooglePaymentsClient {
  isReadyToPay: (req: Record<string, unknown>) => Promise<{ result: boolean }>;
  loadPaymentData: (req: Record<string, unknown>) => Promise<Record<string, any>>;
}

interface GooglePaymentsWindow {
  google?: {
    payments?: {
      api?: {
        PaymentsClient?: new (opts: { environment: GooglePayEnvironment }) => GooglePaymentsClient;
      };
    };
  };
}

function getGooglePaymentsClientCtor() {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as GooglePaymentsWindow).google?.payments?.api?.PaymentsClient;
}

const GOOGLE_PAY_JS_URL = 'https://pay.google.com/gp/p/js/pay.js';

let loadPromise: Promise<void> | null = null;

export function loadGooglePayScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Pay requires a browser environment.'));
  }
  if (getGooglePaymentsClientCtor()) {
    return Promise.resolve();
  }
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GOOGLE_PAY_JS_URL}"]`) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Pay SDK.')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = GOOGLE_PAY_JS_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loadPromise = null;
      reject(new Error('Unable to load https://pay.google.com/gp/p/js/pay.js.'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}

const BASE_CARD_PAYMENT_METHOD = {
  type: 'CARD',
  parameters: {
    allowedAuthMethods: ['PAN_ONLY', 'CRYPTOGRAM_3DS'],
    allowedCardNetworks: ['AMEX', 'DISCOVER', 'JCB', 'MASTERCARD', 'VISA'],
  },
};

function buildTokenizationSpecification(config: GooglePayMerchantConfig) {
  if (config.gateway === 'stripe') {
    return {
      type: 'PAYMENT_GATEWAY',
      parameters: {
        gateway: 'stripe',
        'stripe:version': '2024-06-20',
        'stripe:publishableKey': config.gatewayMerchantId || 'pk_test_example',
      },
    };
  }
  return {
    type: 'PAYMENT_GATEWAY',
    parameters: {
      gateway: config.gateway === 'upi_direct' ? 'example' : config.gateway || 'example',
      gatewayMerchantId: config.gatewayMerchantId || 'exampleGatewayMerchantId',
    },
  };
}

export async function isGooglePayReady(config: GooglePayMerchantConfig): Promise<boolean> {
  if (!config.enabled) return false;
  try {
    await loadGooglePayScript();
    const Client = getGooglePaymentsClientCtor();
    if (!Client) return false;
    const client = new Client({ environment: config.environment });
    const response = await client.isReadyToPay({
      apiVersion: 2,
      apiVersionMinor: 0,
      allowedPaymentMethods: [BASE_CARD_PAYMENT_METHOD],
    });
    return Boolean(response?.result);
  } catch {
    return false;
  }
}

export interface GooglePayCheckoutReceipt {
  paymentMethod: 'google_pay' | 'upi';
  paymentNetwork: string;
  paymentLast4: string;
  paymentEnvironment: GooglePayEnvironment;
  paymentReference: string;
  canceled?: boolean;
}

function formatGooglePayPrice(cents: number, currency: MangaCurrency): string {
  if (currency === 'JPY') {
    return String(Math.max(1, Math.round(cents / 100)));
  }
  return (Math.max(0, cents) / 100).toFixed(2);
}

/**
 * Builds a standards-compliant NPCI UPI deep link (`upi://pay?...`) using strict URLSearchParams encoding.
 */
export function buildUpiPaymentUri(params: {
  vpa: string;
  merchantName: string;
  amountCents: number;
  currency?: MangaCurrency;
  transactionNote?: string;
  transactionRef?: string;
}): string {
  const qs = new URLSearchParams({
    pa: params.vpa.trim(),
    pn: (params.merchantName || 'Aqua Community').trim().slice(0, 60),
    am: formatGooglePayPrice(params.amountCents, params.currency || 'INR'),
    cu: 'INR',
    tn: (params.transactionNote || 'Aqua Payment').trim().slice(0, 80),
  });
  if (params.transactionRef?.trim()) {
    qs.set('tr', params.transactionRef.trim().slice(0, 35));
  }
  return `upi://pay?${qs.toString()}`;
}

export async function requestGooglePayPayment(
  config: GooglePayMerchantConfig,
  order: {
    totalCents: number;
    currency: MangaCurrency;
    label: string;
  },
): Promise<GooglePayCheckoutReceipt> {
  await loadGooglePayScript();
  const Client = getGooglePaymentsClientCtor();
  if (!Client) {
    throw new Error('Google Pay SDK is unavailable in this browser.');
  }

  const client = new Client({ environment: config.environment });
  const paymentDataRequest: Record<string, unknown> = {
    apiVersion: 2,
    apiVersionMinor: 0,
    allowedPaymentMethods: [
      {
        ...BASE_CARD_PAYMENT_METHOD,
        tokenizationSpecification: buildTokenizationSpecification(config),
      },
    ],
    merchantInfo: {
      ...(config.merchantId ? { merchantId: config.merchantId } : {}),
      merchantName: config.merchantName || 'Aqua Manga Storefront',
    },
    transactionInfo: {
      totalPriceStatus: 'FINAL',
      totalPriceLabel: order.label,
      totalPrice: formatGooglePayPrice(order.totalCents, order.currency),
      currencyCode: order.currency,
      countryCode: config.countryCode || 'US',
    },
  };

  try {
    const paymentData = await client.loadPaymentData(paymentDataRequest);
    const info = paymentData?.paymentMethodData?.info || {};
    const tokenRaw = String(paymentData?.paymentMethodData?.tokenizationData?.token || '');
    const tokenRef = tokenRaw
      ? `gpay_${config.gateway}_${tokenRaw.length}_${Date.now().toString(36)}`
      : `gpay_${config.gateway}_${Date.now().toString(36)}`;

    return {
      paymentMethod: 'google_pay',
      paymentNetwork: String(info.cardNetwork || 'CARD'),
      paymentLast4: String(info.cardDetails || '').slice(-4),
      paymentEnvironment: config.environment,
      paymentReference: tokenRef,
    };
  } catch (err: any) {
    if (err?.statusCode === 'CANCELED') {
      return {
        paymentMethod: 'google_pay',
        paymentNetwork: '',
        paymentLast4: '',
        paymentEnvironment: config.environment,
        paymentReference: '',
        canceled: true,
      };
    }
    throw new Error(
      err?.statusMessage || err?.message || 'Google Pay checkout could not be completed.',
    );
  }
}
