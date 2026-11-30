import type { DriveAttachment } from '../shared/types';
import { isSafeHttpUrl } from '../shared/validators';

interface GooglePickerDocument {
  id?: string;
  name?: string;
  mimeType?: string;
  url?: string;
  sizeBytes?: number;
}

interface GooglePickerResponse {
  action?: string;
  docs?: GooglePickerDocument[];
}

interface GooglePickerApi {
  Action: {
    PICKED: string;
    CANCEL: string;
  };
  ViewId: {
    DOCS: unknown;
  };
  DocsUploadView: new () => unknown;
  PickerBuilder: new () => {
    addView: (view: unknown) => GooglePickerBuilder;
    setOAuthToken: (token: string) => GooglePickerBuilder;
    setCallback: (cb: (data: GooglePickerResponse) => void) => GooglePickerBuilder;
    setOrigin: (origin: string) => GooglePickerBuilder;
    setTitle: (title: string) => GooglePickerBuilder;
    build: () => { setVisible: (visible: boolean) => void };
  };
}

type GooglePickerBuilder = InstanceType<GooglePickerApi['PickerBuilder']>;

declare global {
  interface Window {
    gapi?: {
      load: (
        apiName: string,
        options:
          | (() => void)
          | {
              callback: () => void;
              onerror?: () => void;
              timeout?: number;
              ontimeout?: () => void;
            },
      ) => void;
    };
    google?: {
      picker?: GooglePickerApi;
    };
  }
}

let pickerLoadPromise: Promise<GooglePickerApi> | null = null;

function ensureGapiScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Picker is only available in the browser.'));
  }
  if (window.gapi) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://apis.google.com/js/api.js"]',
    );

    const onLoaded = () => {
      if (window.gapi) resolve();
      else reject(new Error('Google API client loaded without gapi namespace.'));
    };
    const onFailed = () => reject(new Error('Failed to load Google API script.'));

    if (existing) {
      if (window.gapi) {
        resolve();
        return;
      }
      existing.addEventListener('load', onLoaded, { once: true });
      existing.addEventListener('error', onFailed, { once: true });
      window.setTimeout(() => {
        if (window.gapi) resolve();
      }, 2500);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = onLoaded;
    script.onerror = onFailed;
    document.head.appendChild(script);
  });
}

export async function ensureGooglePickerLoaded(): Promise<GooglePickerApi> {
  if (typeof window !== 'undefined' && window.google?.picker) {
    return window.google.picker;
  }
  if (pickerLoadPromise) {
    return pickerLoadPromise;
  }

  pickerLoadPromise = (async () => {
    await ensureGapiScript();
    return new Promise<GooglePickerApi>((resolve, reject) => {
      if (!window.gapi) {
        reject(new Error('Google API script unavailable.'));
        return;
      }
      window.gapi.load('picker', {
        callback: () => {
          if (window.google?.picker) {
            resolve(window.google.picker);
          } else {
            reject(new Error('Google Picker library failed to initialize.'));
          }
        },
        onerror: () => reject(new Error('Failed to load Google Picker library.')),
        timeout: 10000,
        ontimeout: () => reject(new Error('Timed out while loading Google Picker.')),
      });
    });
  })().catch((err) => {
    pickerLoadPromise = null;
    throw err;
  });

  return pickerLoadPromise;
}

export async function openGooglePicker(accessToken: string): Promise<DriveAttachment | null> {
  if (!accessToken.trim()) {
    throw new Error('Google Drive authorization token is missing. Please sign in with Google.');
  }

  const pickerApi = await ensureGooglePickerLoaded();

  const pickerOrigin =
    window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
      ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
      : window.location.origin;

  return new Promise<DriveAttachment | null>((resolve) => {
    const picker = new pickerApi.PickerBuilder()
      .addView(pickerApi.ViewId.DOCS)
      .addView(new pickerApi.DocsUploadView())
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin)
      .setTitle('Select a Google Drive file')
      .setCallback((data: GooglePickerResponse) => {
        if (data.action === pickerApi.Action.PICKED && data.docs && data.docs.length > 0) {
          const doc = data.docs[0];
          const fileId = String(doc.id || '').trim();
          if (!fileId) {
            resolve(null);
            return;
          }
          const rawUrl = typeof doc.url === 'string' ? doc.url : '';
          resolve({
            fileId,
            name: String(doc.name || 'Google Drive File'),
            mimeType: String(doc.mimeType || 'application/octet-stream'),
            webViewLink: isSafeHttpUrl(rawUrl)
              ? rawUrl
              : `https://drive.google.com/file/d/${fileId}/view`,
            sizeBytes: typeof doc.sizeBytes === 'number' ? doc.sizeBytes : undefined,
          });
          return;
        }
        if (data.action === pickerApi.Action.CANCEL) {
          resolve(null);
        }
      })
      .build();

    picker.setVisible(true);
  });
}
