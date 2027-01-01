import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleOaWeatherRequest } from '../lib/server/oaWeatherHandler.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const rawAction = req.query?.action;
  const actionHint = Array.isArray(rawAction) ? rawAction[0] : typeof rawAction === 'string' ? rawAction : undefined;
  const result = await handleOaWeatherRequest({
    httpMethod: (req.method || 'GET').toUpperCase(),
    headers: req.headers as Record<string, string | string[] | undefined>,
    body: req.body,
    query: req.query as Record<string, string | string[] | undefined>,
    actionHint,
  });

  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
  }
  return res.status(result.statusCode).send(result.body);
}
