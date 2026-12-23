export interface Site {
  /** The name the passkey belongs to. */
  host: string;
  url: string;
  /** What we ask the browser for: this one address. */
  permission: string;
}

/** Turns what a person types into one exact address. Undefined when it is not one. */
export function readSite(typed: string): Site | undefined {
  const text = typed.trim();
  if (!text || /\s/.test(text)) return undefined;
  let url: URL;
  try { url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`); } catch { return undefined; }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return undefined;
  const host = url.hostname;
  if (host === 'localhost') return { host, url: `http://${url.host}/`, permission: 'http://localhost/*' };
  // Only a plain name. A star here would ask for every site at once.
  const isName = /^([a-z0-9-]+\.)+[a-z0-9-]*[a-z][a-z0-9-]*$/.test(host);
  if (!isName || url.port) return undefined;
  return { host, url: `https://${host}/`, permission: `https://${host}/*` };
}

export type SiteAnswer = { kind: 'silent' } | { kind: 'error'; status: number } | { kind: 'up' };

/**
 * Asks the site for its first page. Only a site that still answers needs the
 * warning. We never say that a site is gone for sure.
 */
export async function checkSite(site: Site, get: typeof fetch = fetch, wait = 8000): Promise<SiteAnswer> {
  try {
    const res = await get(site.url, {
      cache: 'no-store', credentials: 'omit', redirect: 'manual', signal: AbortSignal.timeout(wait),
    });
    return res.status >= 400 ? { kind: 'error', status: res.status } : { kind: 'up' };
  } catch {
    return { kind: 'silent' };
  }
}
