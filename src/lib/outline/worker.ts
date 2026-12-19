/** Makes outlines off the main thread, so dragging and pinching stay smooth. */
import { createEngine, handleRequest, type Request } from './engine';
import { offscreenIO } from './io';

const engine = createEngine(offscreenIO);
const scope = self as unknown as { postMessage(msg: unknown, transfer: Transferable[]): void };

self.onmessage = (e: MessageEvent<Request>) => {
  void handleRequest(engine, e.data, (res, transfer) => scope.postMessage(res, transfer ?? []));
};
