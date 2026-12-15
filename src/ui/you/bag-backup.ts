// The planner owns its storage and its import rules, even when opened in the background.
export type BagBackup = {
  exportData: () => Promise<string>;
  importData: (text: string, bikeId: string | null) => Promise<{ complete: boolean; bikeId?: string | null }>;
  deleteData: (id: string) => boolean;
};

export async function withBagPlanner<T>(use: (planner: BagBackup) => T | Promise<T>): Promise<T> {
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.src = '/tools/bags/#wayfinch-backup';
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const planner = await new Promise<BagBackup>((resolve, reject) => {
      const unavailable = () => reject(new Error('Bag planner storage is unavailable'));
      timeout = setTimeout(unavailable, 8_000);
      frame.onload = () => {
        try {
          const ready = (frame.contentWindow as (Window & { wayfinchBackup?: Promise<BagBackup> }) | null)?.wayfinchBackup;
          if (ready) void ready.then(resolve, reject);
          else unavailable();
        } catch { unavailable(); }
      };
      frame.onerror = unavailable;
      document.body.append(frame);
    });
    return await use(planner);
  } finally {
    clearTimeout(timeout);
    frame.remove();
  }
}
