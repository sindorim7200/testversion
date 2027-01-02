import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { Service } from '../core/service.ts';
import { createApi } from './api.ts';
import { sqliteStore } from './db.ts';

const root = resolve(import.meta.dirname, '../dist');
const file = process.env.DB_FILE ?? resolve(import.meta.dirname, '../data/quotes.db');
const port = Number(process.env.PORT ?? 3000);
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };

const api = createApi(new Service(sqliteStore(file)));

const server = createServer(async (req, res) => {
  if (await api(req, res)) return;
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  const path = join(root, pathname === '/' ? 'index.html' : pathname);
  try {
    if (!path.startsWith(root + sep)) throw new Error('밖의 파일');
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('없는 주소입니다.');
  }
});
server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EADDRINUSE' ? `${port}번 포트를 이미 쓰고 있습니다. PORT로 다른 번호를 정해 주세요.` : error);
  process.exit(1);
});
// 로그인이 없으므로 이 컴퓨터에서만 접속할 수 있게 한다.
server.listen(port, '127.0.0.1', () => console.log(`http://localhost:${port} 에서 열 수 있습니다. 기록은 ${file} 에 저장합니다.`));
