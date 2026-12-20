/** Makes Texta Colour pictures off the main thread, so the screen stays smooth. */
import { createEngine, handleRequest, type Request } from './engine';
import { offscreenIO } from './io';

const engine = createEngine(offscreenIO);

self.onmessage = (e: MessageEvent<Request>) => {
  void handleRequest(engine, e.data, (res) => self.postMessage(res));
};
