import type { Command, HistoryItem, Metrics, QuoteRow, View } from '../core/service.ts';
import { demoApi } from './demo.ts';

export interface Api {
  /** 마지막으로 받은 번호를 주면, 바뀐 것이 없을 때 null을 돌려준다. */
  view(since?: number): Promise<View | null>;
  act(command: Command, revision: number, seconds?: number): Promise<{ seq: number }>;
  undo(seq: number): Promise<void>;
  preview(command: Command): Promise<QuoteRow>;
  read(text: string, names?: string[]): Promise<{ product?: string; qty?: number; specs: Record<string, string> }>;
  history(quote: string): Promise<HistoryItem[]>;
  metrics(): Promise<Metrics>;
}

const KEY = 'quote-actor';
let actor = 'staff-1';
try {
  actor = localStorage.getItem(KEY) ?? actor;
} catch { /* 저장소를 못 쓰면 기본 사용자로 시작한다 */ }

export const currentActor = () => actor;
export function chooseActor(id: string) {
  actor = id;
  try {
    localStorage.setItem(KEY, id);
  } catch { /* 이번 화면에서만 기억한다 */ }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, body === undefined ? undefined : {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-actor': actor },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('서버에 연결하지 못했습니다. 서버가 켜져 있는지 확인해 주세요.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? '서버에서 처리하지 못했습니다.');
  return data as T;
}

const httpApi: Api = {
  view: (since) => call(since === undefined ? 'view' : `view?since=${since}`),
  act: (command, revision, seconds) => call('act', { command, revision, seconds }),
  undo: async (seq) => { await call('undo', { seq }); },
  preview: (command) => call('preview', { command }),
  read: (text, names) => call('read', { text, names }),
  history: (quote) => call(`history?quote=${encodeURIComponent(quote)}`),
  metrics: () => call('metrics'),
};

/** 서버 없이 여는 시연 화면인지. npm run build:demo로 만든 화면만 해당한다. */
export const DEMO = import.meta.env.MODE === 'demo';
export const api: Api = DEMO ? demoApi() : httpApi;
