/** Tracks state-changing asynchronous work, including founding and imported saves. */
export function pendingWork() {
  const jobs = new Set<Promise<unknown>>();
  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      const job = Promise.resolve().then(task);
      jobs.add(job);
      // Both branches handle cleanup without leaving a rejected finally promise behind.
      void job.then(() => jobs.delete(job), () => jobs.delete(job));
      return job;
    },
    async drain(): Promise<void> {
      // A finishing task may have queued one more state change.
      while (jobs.size) await Promise.allSettled([...jobs]);
    },
  };
}
