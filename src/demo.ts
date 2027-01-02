import { memoryStore } from '../core/memory.ts';
import { Service } from '../core/service.ts';
import { currentActor, type Api } from './api.ts';

/** 서버와 같은 처리를 브라우저 안에서 한다. 새로고침하면 기록이 사라진다. */
export function demoApi(): Api {
  const service = new Service(memoryStore());
  return {
    async view(since) {
      const view = service.view();
      return view.revision === since ? null : view;
    },
    act: async (command, revision, seconds) => service.act(command, currentActor(), revision, seconds),
    undo: async (seq) => service.undo(seq, currentActor()),
    preview: async (command) => service.preview(command, currentActor()),
    read: async (text, names) => service.read(text, names),
    history: async (quote) => service.history(quote),
    metrics: async () => service.metrics(),
  };
}
