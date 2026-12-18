import { useEffect, useState } from 'preact/hooks';
import { onChanged } from '../../store/changed.ts';
import { due, localDay, readLog, type Log } from '../../store/service-log.ts';

export function useService(bike: string | null, now: () => Date) {
  const [record, setRecord] = useState<{ bike: string; log: Log | null; failed?: boolean }>();
  const [revision, refresh] = useState(0);
  const retry = () => refresh((r) => r + 1);
  useEffect(() => {
    if (!bike) return;
    let active = true;
    void readLog(bike).then((log) => {
      if (active) setRecord({ bike, log });
    }, () => { if (active) setRecord({ bike, log: null, failed: true }); });
    const cancel = onChanged((key) => { if (key === 'profile' || key === 'all') retry(); });
    const visible = () => { if (!document.hidden) retry(); };
    document.addEventListener('visibilitychange', visible);
    const date = new Date(now());
    const start = +date;
    const timer = setTimeout(retry, date.setHours(24, 0, 0, 0) - start + 100);
    return () => { active = false; clearTimeout(timer); cancel(); document.removeEventListener('visibilitychange', visible); };
  }, [bike, revision]);
  const today = localDay(now());
  const current = record?.bike === bike ? record : undefined;
  const log = current?.log;
  const count = log?.tasks.filter((t) => due(t, log.km, today)).length ?? 0;
  return { log, today, count, retry, failed: current?.failed, saved: (next: Log) => { setRecord({ bike: next.bike, log: next }); retry(); } };
}
