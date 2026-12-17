import { app } from '../server.js';

export default function handler(request, response) {
  if (typeof request.url === 'string') {
    const parsed = new URL(request.url, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__vercel_path');
    if (rewrittenPath && rewrittenPath.startsWith('/')) {
      parsed.searchParams.delete('__vercel_path');
      const query = parsed.searchParams.toString();
      request.url = query ? `${rewrittenPath}?${query}` : rewrittenPath;
    }
  }
  return app(request, response);
}
