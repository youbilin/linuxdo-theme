/**
 * credit.linux.do sits behind Cloudflare. A logged-in page still includes the
 * passive JS-detection script, which is not an interstitial. GM_xmlhttpRequest
 * also cannot solve Turnstile itself: when the API really is challenged, the
 * theme opens the real Credit page and reads the session from there.
 */

/** postMessage channel. Not a CSS class, so it must not use an `ld-*` token. */
export const CREDIT_BRIDGE_SOURCE = 'linuxdo-credit-bridge';
export const CREDIT_BRIDGE_PARAM = 'ld_credit_bridge';

export interface CreditBridgePayload {
  userText: string;
  dailyText: string;
  rankText: string;
}

const CHALLENGE_TITLE =
  /just a moment|attention required|checking your browser|verify you are human|请稍候|稍等片刻/i;

/**
 * True only for an active Cloudflare interstitial.
 * Passive `/cdn-cgi/challenge-platform/scripts/jsd/main.js` on a normal page is ignored.
 */
export function isActiveCreditChallenge(text: string, headerBlob = ''): boolean {
  if (/cf-mitigated\s*[:=]\s*challenge/i.test(headerBlob)) return true;
  const trimmed = text.trim();
  if (!trimmed || trimmed.startsWith('{') || trimmed.startsWith('[')) return false;
  const head = trimmed.slice(0, 8000);
  const title = /<title[^>]*>([^<]{0,160})<\/title>/i.exec(head)?.[1] || '';
  if (CHALLENGE_TITLE.test(title)) return true;
  if (/id=["'](?:challenge-running|challenge-form|challenge-stage|cf-wrapper|turnstile-wrapper)["']/i.test(head)) {
    return true;
  }
  return false;
}

let bridgeWindow: Window | null = null;

export function openCreditBridge(): Window | null {
  const url = `https://credit.linux.do/home?${CREDIT_BRIDGE_PARAM}=1&_t=${Date.now()}`;
  try {
    bridgeWindow = window.open(url, 'ld_credit_bridge', 'width=480,height=760');
  } catch {
    bridgeWindow = null;
  }
  return bridgeWindow;
}

export function closeCreditBridge(): void {
  try {
    bridgeWindow?.close();
  } catch {
    /* the page may already be closed */
  }
  bridgeWindow = null;
}

export function waitForCreditBridge(
  timeoutMs = 90_000,
  signal?: AbortSignal
): Promise<CreditBridgePayload | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (payload: CreditBridgePayload | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      signal?.removeEventListener('abort', onAbort);
      resolve(payload);
    };
    const onAbort = () => finish(null);
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://credit.linux.do') return;
      const data = event.data as { source?: string; payload?: CreditBridgePayload } | null;
      if (!data || data.source !== CREDIT_BRIDGE_SOURCE || !data.payload?.userText) return;
      finish(data.payload);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    window.addEventListener('message', onMessage);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
