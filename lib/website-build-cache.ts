// Server-only shared precondition for authorized CMS and nightly publications.
export async function refreshWebsiteBuild(): Promise<boolean> {
  const token = process.env.WEBSITE_BUILD_REFRESH_TOKEN?.trim();
  if (process.env.WEBSITE_BUILD_MODE !== 'sql' || !token || token.length < 32) return false;
  try {
    const base = new URL(process.env.WAREONGO_API_BASE || 'https://wareongo-website-backend.onrender.com');
    const local = base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname);
    if ((!local && base.protocol !== 'https:') || base.username || base.password || base.pathname !== '/' || base.search || base.hash) return false;
    const res = await fetch(new URL('/maintenance/website-build/refresh', base).href, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token }, cache: 'no-store',
      redirect: 'error', signal: AbortSignal.timeout(180_000),
    });
    if (res.status !== 200) {
      console.error('[website-build] refresh refused', res.status);
      return false;
    }
    const ready = await res.json() as { status?: string; id?: string; expiresAt?: string };
    return ready?.status === 'ready' && typeof ready.id === 'string'
      && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(ready.id)
      && typeof ready.expiresAt === 'string' && Date.parse(ready.expiresAt) > Date.now();
  } catch {
    console.error('[website-build] refresh unavailable');
    return false;
  }
}
