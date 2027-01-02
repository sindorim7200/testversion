import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Service } from '../core/service.ts';
import { createApi } from './api.ts';
import { sqliteStore } from './db.ts';

const dir = mkdtempSync(join(tmpdir(), 'quotes-'));
const file = join(dir, 'test.db');
let store: ReturnType<typeof sqliteStore>;
let server: Server;
let base: string;
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-actor': 'staff-1', ...headers }, body: JSON.stringify(body) });

beforeAll(async () => {
  store = sqliteStore(file);
  const api = createApi(new Service(store));
  server = createServer((req, res) => void api(req, res));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/`;
});
afterAll(() => {
  server.close();
  store.close();
  rmSync(dir, { recursive: true });
});

describe('서버와 DB', () => {
  it('저장한 기록은 DB를 다시 열어도 남는다', async () => {
    const saved = await post('act', { command: { type: 'check', id: 'Q-0104' }, revision: 0, seconds: 42 });
    expect(saved.status).toBe(200);
    const again = sqliteStore(file);
    expect(new Service(again).view().rows.find((r) => r.request.id === 'Q-0104')!.checked).toBe(true);
    expect(again.entries()[0]).toMatchObject({ actor: 'staff-1', quotes: ['Q-0104'], seconds: 42, version: 1 });
    again.close();
  });

  it('바뀐 것이 없으면 내용을 다시 보내지 않는다', async () => {
    expect(await (await fetch(`${base}view?since=1`)).json()).toBeNull();
    expect(await (await fetch(`${base}view`)).json()).toMatchObject({ revision: 1 });
  });

  it('충돌과 권한 오류를 상태 코드로 알린다', async () => {
    expect((await post('act', { command: { type: 'check', id: 'Q-0104' }, revision: 0 }, { 'x-actor': 'staff-2' })).status).toBe(409);
    expect((await post('act', { command: { type: 'revertRules', version: 1 }, revision: 1 })).status).toBe(403);
    expect((await post('act', { command: { type: 'check', id: 'Q-0117' }, revision: 1 }, { 'x-actor': 'nobody' })).status).toBe(403);
  });

  it('다른 사이트에서 보낼 수 있는 형식과 다른 주소의 요청을 막는다', async () => {
    expect((await post('undo', { seq: 1 }, { 'content-type': 'text/plain' })).status).toBe(400);
    const code = await new Promise((done) => {
      request(`${base}view`, { headers: { host: 'evil.example' } }, (res) => { res.resume(); done(res.statusCode); }).end();
    });
    expect(code).toBe(403);
  });

  it('DB가 기록의 수정과 삭제를 막는다', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(file);
    expect(() => db.exec("UPDATE events SET actor = 'x'")).toThrow('고칠 수 없습니다');
    expect(() => db.exec('DELETE FROM events')).toThrow();
    db.close();
  });
});
