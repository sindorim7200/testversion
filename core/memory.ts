import type { Entry, Store } from './service.ts';
import { initialState } from './state.ts';

/** 저장하지 않는 저장소. 서버 없이 여는 시연 화면과 테스트에서 쓴다. */
export function memoryStore(): Store {
  const entries: Entry[] = [];
  return {
    seed: () => initialState,
    entries: () => [...entries],
    append: (entry) => entries.push({ ...entry, seq: entries.length + 1 }),
    atomic: (work) => work(),
  };
}
