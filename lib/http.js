import { auth } from './game.js';

export function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

// Wraps a handler: POST only, JSON body, optional pupil authentication.
export function route(handler, { pupil = true } = {}) {
  return async (req, res) => {
    try {
      if (req.method !== 'POST') return send(res, 405, { error: 'method' });
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      let id = null;
      if (pupil) {
        id = await auth(body);
        if (!id) return send(res, 401, { error: 'auth' });
      }
      const out = await handler({ id, body, req });
      return send(res, out && out.status ? out.status : 200, out);
    } catch (e) {
      console.error(e);
      return send(res, 500, { error: 'server' });
    }
  };
}
