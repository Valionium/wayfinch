// The apex has no application data. Keep the target host fixed even for // paths.
export default {
  fetch(request: Request): Response {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const { pathname } = new URL(request.url);
    const location = pathname === '/app' || pathname === '/app/'
      ? 'https://app.wayfinch.app/'
      : 'https://www.wayfinch.app' + pathname;
    return new Response(null, {
      status: 302,
      headers: { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
    });
  },
};
