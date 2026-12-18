import { createApp } from '../server.ts';

const appPromise = createApp({
  sqlitePath: '/tmp/findit.sqlite',
});

export default async function handler(req: any, res: any) {
  const routePath = req.query.__path;

  if (typeof routePath !== 'string' || !routePath) {
    return res.status(400).json({ error: 'Invalid API path.' });
  }

  const requestUrl = new URL(
    req.url || '/',
    `https://${req.headers.host || 'localhost'}`
  );

  requestUrl.searchParams.delete('__path');

  const query = requestUrl.searchParams.toString();

  req.url = `/api/${routePath}${query ? `?${query}` : ''}`;

  const app = await appPromise;
  return app(req, res);
}
