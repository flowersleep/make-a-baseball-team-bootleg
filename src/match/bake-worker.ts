import ParkWorker from '../worker/park-worker?worker&inline';
/** One worker, bounded idle lifetime. The stadium queues requests and falls back to its canvas on any failure. */
let worker: Worker | null = null, serial = 0, idle: ReturnType<typeof setTimeout> | undefined;
const jobs = new Map<number, { resolve: (value: Blob) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
export function stopBakeWorker() {
  clearTimeout(idle); worker?.terminate(); worker = null;
  for (const job of jobs.values()) { clearTimeout(job.timer); job.reject(new Error('Relay worker stopped')); }
  jobs.clear();
}
export function bakeInWorker(spec: Record<string, unknown>): Promise<Blob> {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return Promise.reject(new Error('Offscreen rendering unavailable'));
  clearTimeout(idle);
  if (!worker) {
    worker = new ParkWorker();
    worker.onmessage = ({ data }: MessageEvent<{ id: number; blob?: Blob; error?: string }>) => {
      const job = jobs.get(data.id); if (!job) return;
      jobs.delete(data.id); clearTimeout(job.timer);
      if (data.blob) job.resolve(data.blob); else job.reject(new Error(data.error || 'Empty relay image'));
      if (!jobs.size) idle = setTimeout(stopBakeWorker, 30_000);
    };
    worker.onerror = stopBakeWorker;
  }
  return new Promise((resolve, reject) => {
    const id = ++serial;
    const timer = setTimeout(stopBakeWorker, 30_000);
    jobs.set(id, { resolve, reject, timer });
    worker!.postMessage({ id, spec });
  });
}
