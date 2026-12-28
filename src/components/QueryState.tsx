import { ReactNode } from 'react';
import { combineQueries, type QueryResult } from '../hooks/useData';

export type QuerySlice = Pick<QueryResult<unknown>, 'loading' | 'error' | 'empty' | 'retry'>;
export type SkeletonVariant = 'list' | 'grid' | 'kpi' | 'chart' | 'map' | 'split' | 'detail' | 'brief';

function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`gov-skeleton rounded ${className}`} />;
}

function QuerySkeleton({ variant }: { variant: SkeletonVariant }) {
  if (variant === 'kpi') {
    return (
      <div className="stat-grid-4 grid h-full min-h-[72px] grid-cols-4 gap-px overflow-hidden rounded-md bg-[color:var(--gov-border)]">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="flex flex-col items-center justify-center gap-1.5 bg-[var(--gov-bg-panel)] px-2 py-2.5">
            <SkeletonBlock className="h-5 w-14" />
            <SkeletonBlock className="h-3 w-12" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'grid') {
    return (
      <div className="window-grid grid h-full min-h-[220px] grid-cols-4 gap-1.5 py-0.5">
        {Array.from({ length: 16 }, (_, i) => (
          <div key={i} className="flex flex-col items-center justify-center gap-1.5 rounded-md bg-[#183452] px-1 py-2">
            <SkeletonBlock className="h-4 w-14" />
            <SkeletonBlock className="h-3 w-11" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'chart') {
    return (
      <div className="flex h-full min-h-[160px] flex-col justify-between gap-2 max-[1100px]:min-h-[200px]">
        <div className="flex justify-end gap-3">
          <SkeletonBlock className="h-3 w-14" />
          <SkeletonBlock className="h-3 w-14" />
        </div>
        <div className="flex flex-1 items-end justify-around gap-3 border-b border-[color:var(--gov-border)] px-3 pt-4 pb-1">
          {['48%', '76%', '62%', '88%', '54%'].map((h, i) => (
            <div key={i} aria-hidden="true" className="gov-skeleton w-5 rounded-t" style={{ height: h }} />
          ))}
        </div>
        <div className="flex justify-around gap-2 px-2">
          {[0, 1, 2, 3, 4].map(i => (
            <SkeletonBlock key={i} className="h-2.5 w-8" />
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'map') {
    return (
      <div className="relative flex h-full min-h-[320px] flex-col justify-between p-3">
        <div className="flex items-start justify-between gap-3">
          <SkeletonBlock className="h-8 w-28" />
          <SkeletonBlock className="h-12 w-44" />
        </div>
        <div className="my-4 flex flex-1 items-center justify-center">
          <SkeletonBlock className="h-44 w-56 rounded-xl" />
        </div>
        <div className="flex items-end justify-between">
          <SkeletonBlock className="h-16 w-4" />
          <SkeletonBlock className="h-24 w-44" />
        </div>
      </div>
    );
  }

  if (variant === 'split') {
    return (
      <div className="split-row flex h-full min-h-[112px] items-stretch gap-3">
        <div className="grid flex-1 grid-cols-3 gap-px overflow-hidden rounded-md bg-[color:var(--gov-border)]">
          {[0, 1, 2].map(i => (
            <div key={i} className="flex flex-col items-center justify-center gap-1.5 bg-[var(--gov-bg-panel)] px-2 py-3">
              <SkeletonBlock className="h-5 w-12" />
              <SkeletonBlock className="h-3 w-14" />
            </div>
          ))}
        </div>
        <div className="flex flex-1 flex-col justify-center gap-2 px-1">
          <SkeletonBlock className="h-4 w-3/4" />
          <SkeletonBlock className="h-4 w-5/6" />
          <SkeletonBlock className="h-4 w-2/3" />
        </div>
      </div>
    );
  }

  if (variant === 'detail') {
    return (
      <div className="space-y-3 py-1">
        <div className="stat-grid-4 grid grid-cols-4 gap-px overflow-hidden rounded-md bg-[color:var(--gov-border)]">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="flex flex-col items-center justify-center gap-1.5 bg-[var(--gov-bg-panel)] px-2 py-2.5">
              <SkeletonBlock className="h-4 w-10" />
              <SkeletonBlock className="h-3 w-12" />
            </div>
          ))}
        </div>
        <div className="space-y-2">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="flex items-center justify-between gap-4 py-1">
              <SkeletonBlock className="h-3.5 w-20" />
              <SkeletonBlock className="h-3.5 w-40" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'brief') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-[color:var(--gov-border)] pb-2.5">
          <div className="flex gap-4">
            <SkeletonBlock className="h-5 w-16" />
            <SkeletonBlock className="h-5 w-16" />
          </div>
          <div className="flex gap-2">
            <SkeletonBlock className="h-7 w-20" />
            <SkeletonBlock className="h-7 w-24" />
            <SkeletonBlock className="h-7 w-24" />
          </div>
        </div>
        <div className="stat-grid-4 grid grid-cols-4 gap-px overflow-hidden rounded-md bg-[color:var(--gov-border)]">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="flex flex-col items-center justify-center gap-1.5 bg-[var(--gov-bg-panel)] px-2 py-3">
              <SkeletonBlock className="h-5 w-12" />
              <SkeletonBlock className="h-3 w-14" />
              <SkeletonBlock className="h-2.5 w-20" />
            </div>
          ))}
        </div>
        <div className="space-y-2">
          {[0, 1, 2].map(i => (
            <div key={i} className="space-y-1.5 rounded-md border border-[color:var(--gov-border)] bg-[var(--gov-bg-panel)] px-3 py-2.5">
              <SkeletonBlock className="h-3.5 w-2/3" />
              <SkeletonBlock className="h-3 w-5/6" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 min-[640px]:grid-cols-2">
          {[0, 1].map(i => (
            <div key={i} className="space-y-2 rounded-md border border-[color:var(--gov-border)] bg-[var(--gov-bg-panel)] p-3">
              <SkeletonBlock className="h-3.5 w-20" />
              <SkeletonBlock className="h-3 w-full" />
              <SkeletonBlock className="h-3 w-4/5" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-[120px] flex-col justify-around gap-2 py-1">
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="flex items-center gap-3">
          <SkeletonBlock className="h-3.5 w-16 shrink-0" />
          <SkeletonBlock className="h-2.5 flex-1" />
          <SkeletonBlock className="h-3.5 w-12 shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function QueryState({
  query,
  children,
  ignoreEmpty = false,
  variant = 'list',
}: {
  query: QuerySlice | QuerySlice[];
  children: ReactNode;
  /** 空列表本身是有效业务结果（例如无预警）时，仍渲染子节点 */
  ignoreEmpty?: boolean;
  /** 骨架屏结构变体，需与加载完成后的真实布局保持一致 */
  variant?: SkeletonVariant;
}) {
  const state = Array.isArray(query) ? combineQueries(query) : query;

  if (state.loading) {
    return (
      <div className="query-state h-full w-full" role="status" aria-busy="true">
        <span className="sr-only">数据加载中</span>
        <QuerySkeleton variant={variant} />
      </div>
    );
  }

  if (state.error) {
    return (
      <div className="query-state flex h-full min-h-[120px] flex-col items-center justify-center gap-2 px-3 text-center" role="alert">
        <span className="text-[13px] text-[var(--gov-danger)]">数据加载失败</span>
        <span className="max-w-[280px] break-words text-[13px] text-[var(--gov-text-muted)]">{state.error.message}</span>
        <button
          type="button"
          onClick={state.retry}
          className="gov-btn mt-1 rounded-md border border-[color:var(--gov-border-strong)] px-3 py-1 text-[13px] text-[var(--gov-text-primary)] hover:bg-[rgba(46,123,209,0.35)]"
        >
          重新加载
        </button>
      </div>
    );
  }

  if (!ignoreEmpty && state.empty) {
    return (
      <div className="query-state flex h-full min-h-[120px] items-center justify-center text-[13px] tracking-normal text-[var(--gov-text-muted)]">
        暂无数据
      </div>
    );
  }

  return <>{children}</>;
}
