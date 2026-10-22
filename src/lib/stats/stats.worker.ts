// Runs computeStats off the main thread: ao1000 over 10k solves takes a moment.
import { type Time, computeStats } from "./averages";

self.onmessage = (e: MessageEvent<{ id: number; times: Time[] }>) => {
  self.postMessage({ id: e.data.id, result: computeStats(e.data.times) });
};
