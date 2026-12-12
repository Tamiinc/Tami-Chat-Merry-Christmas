import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleCloudRequest } from '../lib/server/cloudHandler.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const result = await handleCloudRequest({
    httpMethod: (req.method || 'GET').toUpperCase(),
    headers: req.headers as Record<string, string | string[] | undefined>,
    body: req.method === 'GET' ? null : req.body,
    bodyObj: req.method === 'GET' ? undefined : req.body,
    query: req.query as Record<string, string | string[] | undefined>,
  });

  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
  }
  if (result.binaryBody) {
    return res.status(result.statusCode).send(result.binaryBody);
  }
  return res.status(result.statusCode).send(result.body);
}
