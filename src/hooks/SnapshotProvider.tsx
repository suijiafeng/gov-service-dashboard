import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { fetchSnapshot, MAX_AGE_MS, type Snapshot } from '../api/snapshot';

const endpoint = import.meta.env.VITE_DASHBOARD_SNAPSHOT_URL?.trim() ?? '';
export const hasSnapshotSource = Boolean(endpoint);
const Source = createContext<Snapshot | null>(null);
export const useSnapshot = () => useContext(Source);

export function SnapshotProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(0);
  useEffect(() => {
    if (!endpoint) return;
    let mounted = true;
    let request: AbortController;
    let timer: number;
    let expiry: number;
    function fail(reason: string) {
      setSnapshot(null);
      setError(reason);
    }
    async function refresh() {
      request = new AbortController();
      const timeout = window.setTimeout(() => request.abort(), 8000);
      try {
        const next = await fetchSnapshot(endpoint, request.signal);
        if (!mounted) return;
        if (next.generatedAt < latest.current) throw new Error('收到较早的快照');
        latest.current = next.generatedAt;
        setSnapshot(next);
        setError('');
        clearTimeout(expiry);
        expiry = window.setTimeout(() => fail('数据已超过 60 秒未更新'), next.generatedAt + MAX_AGE_MS - Date.now());
      } catch (e) {
        if (!mounted) return;
        clearTimeout(expiry);
        fail(request.signal.aborted ? '数据服务响应超时' : e instanceof SyntaxError ? '快照不是有效的 JSON'
          : e instanceof TypeError ? '无法连接数据服务' : e instanceof Error ? e.message : '数据加载失败');
      } finally {
        clearTimeout(timeout);
        if (mounted) timer = window.setTimeout(refresh, 15_000);
      }
    }
    void refresh();
    return () => {
      mounted = false;
      request.abort();
      clearTimeout(timer);
      clearTimeout(expiry);
    };
  }, [attempt]);

  if (!endpoint) return children;
  if (snapshot) return <Source.Provider value={snapshot}>{children}</Source.Provider>;
  return (
    <main className="grid min-h-screen place-content-center gap-4 text-center">
      <h1 className="text-xl">政务服务大厅</h1>
      <p role={error ? 'alert' : 'status'}>{error || '正在读取大厅数据'}</p>
      {error && <button type="button" className="gov-btn rounded border px-4 py-2" onClick={() => {
        setError('');
        setAttempt(n => n + 1);
      }}>重新加载数据</button>}
    </main>
  );
}
