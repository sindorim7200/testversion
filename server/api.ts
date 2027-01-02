import type { IncomingMessage, ServerResponse } from 'node:http';
import { Rejected, type Service } from '../core/service.ts';

const LIMIT = 200_000;

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > LIMIT) throw new Rejected(400, '보낸 내용이 너무 큽니다.');
    chunks.push(chunk as Buffer);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object') return body as Record<string, unknown>;
  } catch { /* 아래에서 함께 처리한다 */ }
  throw new Rejected(400, '보낸 내용을 읽을 수 없습니다.');
}

const isLocal = (host = '') => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);

/** /api 요청을 처리한다. 다른 주소의 요청이면 false를 돌려준다. */
export function createApi(service: Service) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return false;
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    try {
      // 로그인이 없으므로 이 컴퓨터에서 연 화면의 요청만 받는다.
      if (!isLocal(req.headers.host)) throw new Rejected(403, '이 컴퓨터에서만 쓸 수 있습니다.');
      const route = `${req.method} ${url.pathname}`;
      if (route === 'GET /api/view') {
        const view = service.view();
        send(200, url.searchParams.get('since') === String(view.revision) ? null : view);
      } else if (route === 'GET /api/history') {
        send(200, service.history(url.searchParams.get('quote') ?? ''));
      } else if (route === 'GET /api/metrics') {
        send(200, service.metrics());
      } else if (req.method === 'POST' && ['/api/act', '/api/undo', '/api/preview', '/api/read'].includes(url.pathname)) {
        // 다른 사이트가 몰래 보내는 요청은 이 형식을 쓸 수 없다.
        if (!req.headers['content-type']?.startsWith('application/json')) throw new Rejected(400, 'JSON으로 보내 주세요.');
        const body = await readBody(req);
        const actor = String(req.headers['x-actor'] ?? '');
        // 내용의 모양은 서비스가 하나씩 확인한다.
        const command = (body.command ?? {}) as Parameters<Service['act']>[0];
        if (url.pathname === '/api/act') send(200, service.act(command, actor, Number(body.revision) || 0, body.seconds as number | undefined));
        else if (url.pathname === '/api/undo') { service.undo(Number(body.seq), actor); send(200, {}); }
        else if (url.pathname === '/api/preview') send(200, service.preview(command, actor));
        else send(200, service.read(body.text as string, body.names as string[] | undefined));
      } else {
        send(404, { error: '없는 주소입니다.' });
      }
    } catch (error) {
      if (error instanceof Rejected) send(error.status, { error: error.message });
      else {
        console.error(error);
        send(500, { error: '서버에서 처리하지 못했습니다.' });
      }
    }
    return true;
  };
}
