import { NativeModules, Platform } from 'react-native';

export type UrlHopResponse = {
  status: number;
  location?: string;
};

type UrlResolverModule = {
  requestHop?: (url: string, allowedHosts: string[], timeoutMs: number) => Promise<UrlHopResponse>;
};

/**
 * Make one HTTPS request without following redirects. Android enforces the
 * same host allowlist and URL safety checks natively before connecting.
 */
export async function requestUrlHop(url: string, allowedHosts: string[], timeoutMs: number): Promise<UrlHopResponse> {
  const resolver = NativeModules.QeematUrlResolver as UrlResolverModule | undefined;
  if (Platform.OS !== 'android' || !resolver?.requestHop) {
    throw new Error('URL resolution is unavailable on this device.');
  }

  const response = await resolver.requestHop(url, allowedHosts, timeoutMs);
  if (!response || typeof response.status !== 'number') {
    throw new Error('The URL resolver returned an invalid response.');
  }
  return {
    status: response.status,
    ...(typeof response.location === 'string' && response.location ? { location: response.location } : {})
  };
}
