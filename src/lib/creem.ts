import { APP_CONFIG } from '../config';
import type { LicenseState } from '../types';
import {
  DEFAULT_LICENSE_STATE,
  getLicenseState,
  getOrCreateInstanceName,
  setLicenseState,
} from './storage';

interface CreemLicenseApiResponse {
  id?: string;
  status?: 'inactive' | 'active' | 'expired' | 'disabled' | string;
  key?: string;
  activation?: number;
  activation_limit?: number;
  expires_at?: string | null;
  product_id?: string;
  productId?: string;
  product?: {
    id?: string;
    name?: string;
  } | null;
  instance?: {
    id?: string;
    name?: string;
    status?: string;
  } | null;
  instance_id?: string;
  valid?: boolean;
  message?: string;
  error?: string;
}

export interface CreemClientConfig {
  proxyBaseUrl?: string;
  expectedProductId?: string;
  allowDevTestKey?: boolean;
  devTestKeys?: readonly string[];
  fetchImpl?: typeof fetch;
}

function getEffectiveConfig(overrides?: CreemClientConfig) {
  return {
    proxyBaseUrl: (overrides?.proxyBaseUrl ?? APP_CONFIG.CREEM_PROXY_BASE_URL).replace(/\/+$/, ''),
    expectedProductId: (overrides?.expectedProductId ?? APP_CONFIG.EXPECTED_PRODUCT_ID).trim(),
    allowDevTestKey: overrides?.allowDevTestKey ?? APP_CONFIG.ALLOW_DEV_TEST_KEY,
    devTestKeys: overrides?.devTestKeys ?? APP_CONFIG.DEV_TEST_LICENSE_KEYS,
    fetchImpl: overrides?.fetchImpl ?? fetch,
  };
}

function extractProductId(data: CreemLicenseApiResponse): string | null {
  return data.product_id || data.productId || data.product?.id || null;
}

function isResponseActive(data: CreemLicenseApiResponse): boolean {
  if (typeof data.status === 'string') {
    return data.status.toLowerCase() === 'active';
  }
  if (typeof data.valid === 'boolean') {
    return data.valid;
  }
  return false;
}

function assertExpectedProduct(
  returnedProductId: string | null,
  expectedProductId: string
): void {
  if (!expectedProductId) return;
  if (!returnedProductId || returnedProductId !== expectedProductId) {
    throw new Error(
      'This license key belongs to a different product and cannot unlock ChatVault Pro.'
    );
  }
}

export function isDevTestKey(
  rawKey: string,
  overrides?: CreemClientConfig
): boolean {
  const cfg = getEffectiveConfig(overrides);
  if (!cfg.allowDevTestKey) return false;
  const normalized = rawKey.trim().toUpperCase();
  return cfg.devTestKeys.some((k) => k.toUpperCase() === normalized);
}

/**
 * Activates a Creem License Key via the Cloudflare Worker proxy:
 *   POST ${CREEM_PROXY_BASE_URL}/activate  { key, instance_name }
 * (or unlocks Pro locally when using a configured dev test key).
 */
export async function activateCreemLicense(
  rawKey: string,
  overrides?: CreemClientConfig
): Promise<LicenseState> {
  const key = rawKey.trim();
  if (!key) {
    throw new Error('Please enter a valid license key.');
  }

  const cfg = getEffectiveConfig(overrides);
  const now = new Date().toISOString();

  // 1. Local Dev Test Key support for immediate QA before connecting live Creem keys
  if (isDevTestKey(key, cfg)) {
    const devState: LicenseState = {
      isPro: true,
      licenseKey: key.toUpperCase(),
      instanceId: 'dev-local-instance',
      instanceName: 'local-dev-browser',
      status: 'dev',
      validatedAt: now,
      expiresAt: null,
      productId: 'dev-pro',
      message: 'Pro unlocked via local development test key.',
    };
    await setLicenseState(devState);
    return devState;
  }

  const instanceName = await getOrCreateInstanceName();

  const response = await cfg.fetchImpl(`${cfg.proxyBaseUrl}/activate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      key,
      instance_name: instanceName,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as CreemLicenseApiResponse;

  if (!response.ok) {
    const errMsg =
      data.message ||
      data.error ||
      `License activation failed (HTTP ${response.status}). Check your key and try again.`;
    throw new Error(errMsg);
  }

  const returnedProductId = extractProductId(data);
  assertExpectedProduct(returnedProductId, cfg.expectedProductId);

  const isActive = isResponseActive(data);
  const state: LicenseState = {
    isPro: isActive,
    licenseKey: data.key || key,
    instanceId: data.instance?.id ?? data.instance_id ?? null,
    instanceName: data.instance?.name ?? instanceName,
    status: isActive ? 'active' : data.status === 'expired' ? 'expired' : 'invalid',
    validatedAt: now,
    expiresAt: data.expires_at ?? null,
    productId: returnedProductId,
    message: isActive
      ? 'ChatVault Pro activated successfully!'
      : `License status is "${data.status ?? 'unknown'}".`,
  };

  await setLicenseState(state);
  if (!isActive) {
    throw new Error(state.message || 'License key is not active.');
  }
  return state;
}

/**
 * Validates an existing stored Creem License Key via the Cloudflare Worker proxy:
 *   POST ${CREEM_PROXY_BASE_URL}/validate  { key, instance_id }
 * Uses a 24-hour cache unless `force = true` and preserves offline grace access
 * if a previously active license cannot reach the network.
 */
export async function validateStoredCreemLicense(
  force = false,
  overrides?: CreemClientConfig
): Promise<LicenseState> {
  const current = await getLicenseState();
  if (!current.licenseKey) {
    return current;
  }

  const cfg = getEffectiveConfig(overrides);

  // Keep dev test license active if still allowed
  if (current.status === 'dev') {
    if (isDevTestKey(current.licenseKey, cfg)) {
      return current;
    }
    const reset = { ...DEFAULT_LICENSE_STATE, message: 'Dev test key disabled in this build.' };
    await setLicenseState(reset);
    return reset;
  }

  // Respect cache interval unless forced
  if (!force && current.validatedAt && current.isPro) {
    const ageMs = Date.now() - new Date(current.validatedAt).getTime();
    if (ageMs < APP_CONFIG.LICENSE_REVALIDATE_INTERVAL_MS) {
      return current;
    }
  }

  try {
    const body: Record<string, string> = { key: current.licenseKey };
    if (current.instanceId) {
      body.instance_id = current.instanceId;
    }

    const response = await cfg.fetchImpl(`${cfg.proxyBaseUrl}/validate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data = (await response.json().catch(() => ({}))) as CreemLicenseApiResponse;

    if (!response.ok) {
      // Explicit 400/403/404 means the key is invalid or revoked
      if (response.status === 400 || response.status === 403 || response.status === 404) {
        const invalidState: LicenseState = {
          ...current,
          isPro: false,
          status: 'invalid',
          validatedAt: new Date().toISOString(),
          message: data.message || data.error || 'License key is no longer valid.',
        };
        await setLicenseState(invalidState);
        return invalidState;
      }
      // Transient 5xx — preserve current state
      return current;
    }

    const returnedProductId = extractProductId(data);
    if (cfg.expectedProductId && returnedProductId !== cfg.expectedProductId) {
      const mismatchState: LicenseState = {
        ...current,
        isPro: false,
        status: 'invalid',
        validatedAt: new Date().toISOString(),
        productId: returnedProductId,
        message: 'License key belongs to a different product.',
      };
      await setLicenseState(mismatchState);
      return mismatchState;
    }

    const isActive = isResponseActive(data);
    const nextState: LicenseState = {
      ...current,
      isPro: isActive,
      status: isActive ? 'active' : data.status === 'expired' ? 'expired' : 'invalid',
      validatedAt: new Date().toISOString(),
      expiresAt: data.expires_at ?? current.expiresAt,
      productId: returnedProductId ?? current.productId,
      message: isActive ? 'License verified.' : `License status: ${data.status ?? 'inactive'}`,
    };
    await setLicenseState(nextState);
    return nextState;
  } catch {
    // Offline grace: do not revoke an already-active Pro license on network failure
    return current;
  }
}

/**
 * Deactivates the license locally (and best-effort calls POST /deactivate if supported by the proxy).
 */
export async function deactivateCreemLicense(
  overrides?: CreemClientConfig
): Promise<LicenseState> {
  const current = await getLicenseState();
  const cfg = getEffectiveConfig(overrides);

  if (current.licenseKey && current.instanceId && current.status !== 'dev') {
    try {
      await cfg.fetchImpl(`${cfg.proxyBaseUrl}/deactivate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: current.licenseKey,
          instance_id: current.instanceId,
        }),
      });
    } catch {
      // Ignore if proxy does not implement /deactivate or network is offline
    }
  }

  const cleared: LicenseState = { ...DEFAULT_LICENSE_STATE };
  await setLicenseState(cleared);
  return cleared;
}
