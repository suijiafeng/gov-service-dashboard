import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Card } from './Card';
import { Modal } from './Modal';
import { QueryState } from './QueryState';
import type { AlertState } from '../hooks/useAlerts';
import { diversionAdvice, diversionPlan, estimateWaitMinutes, queueLevel, QUEUE_THRESHOLDS } from '../utils/alertEngine';

const STATUS_META = {
  busy: { label: '办理中', color: 'var(--gov-text-secondary)' },
  idle: { label: '空闲', color: 'var(--gov-success)' },
  paused: { label: '暂停', color: 'var(--gov-warning)' },
  away: { label: '离席', color: 'var(--gov-warning)' },
};

const LEVEL_COLOR = { red: 'var(--gov-danger)', yellow: 'var(--gov-warning)' };

interface DispatchPanelProps {
  alerts: AlertState;
  onOpenOverdue: (id: string) => void;
}

export function DispatchPanel({ alerts, onOpenOverdue }: DispatchPanelProps) {
  const { queues, queueQuery, windowQuery, windowDetailsQuery, pending, reviewed, markAcknowledged } = alerts;
  const windows = windowQuery.data;
  const windowDetails = windowDetailsQuery.data;
  const [selectedWindow, setSelectedWindow] = useState<string | null>(null);
  const [focusBusiness, setFocusBusiness] = useState<string | null>(null);
  const [showReviewed, setShowReviewed] = useState(false);
  const [lastMarked, setLastMarked] = useState<string | null>(null);
  const lastAlertClick = useRef<{ key: string; x: number; y: number; time: number } | null>(null);
  const undo = reviewed.find(a => a.key === lastMarked);
  const focusedQueue = queues.find(q => q.type === focusBusiness);
  const recommendedId = focusBusiness ? diversionPlan(focusBusiness, windows, alerts.access ?? []).windowId : undefined;
  useEffect(() => {
    if (focusBusiness && !focusedQueue && !queueQuery.loading) setFocusBusiness(null);
  }, [focusBusiness, focusedQueue, queueQuery.loading]);
  const grid = useRef<HTMLDivElement>(null);
  const queueList = useRef<HTMLDivElement>(null);
  const visibleAlerts = showReviewed ? reviewed : pending;
  const longestWait = Math.max(...queues.map(estimateWaitMinutes).filter(Number.isFinite), 1);

  function toggleAlert(event: MouseEvent<HTMLButtonElement>, key: string) {
    // 行移走后，原位置的第二次点击可能落到下一条预警。键盘操作不受影响。
    if (event.detail > 0) {
      const { clientX: x, clientY: y, timeStamp: time } = event;
      const previous = lastAlertClick.current;
      if (previous && previous.key !== key && time - previous.time < 400 &&
        Math.hypot(x - previous.x, y - previous.y) < 10) return;
      lastAlertClick.current = { key, x, y, time };
    }
    markAcknowledged(key, !showReviewed);
    setLastMarked(showReviewed ? null : key);
  }

  function showWindows(business: string, moveFocus = true) {
    setFocusBusiness(business);
    const id = diversionPlan(business, windows, alerts.access ?? []).windowId
      ?? windows.find(w => w.business === business && (w.status === 'busy' || w.status === 'idle'))?.id
      ?? windows.find(w => w.business === business)?.id;
    const target = id ? grid.current?.querySelector<HTMLButtonElement>(`[data-window-id="${CSS.escape(id)}"]`) : null;
    (target ?? grid.current)?.scrollIntoView({ block: 'nearest' });
    if (moveFocus) target?.focus({ preventScroll: true });
  }

  function clearFocus() {
    const selected = queueList.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    setFocusBusiness(null);
    selected?.focus({ preventScroll: true });
    selected?.scrollIntoView({ block: 'nearest' });
  }

  return (
    <div className="side-panel flex h-full w-[28%] min-w-0 flex-col gap-3 pr-2">

      <Card title="业务队列" action={<span className="text-xs text-[var(--gov-text-muted)]">按预计等待时间排序</span>} className="min-h-0 flex-[3]">
        <QueryState query={queueQuery}>
        <div ref={queueList} className="custom-scrollbar flex h-full flex-col justify-between gap-0.5 overflow-y-auto">
          <div className="hall-queue-row text-xs text-[var(--gov-text-muted)]">
            <span>业务</span><span /><span>开放窗口</span><span>排队</span><span>预计等候</span>
          </div>
          {queues.map(q => {
            const wait = estimateWaitMinutes(q);
            const level = queueLevel(q);
            const barColor = level ? LEVEL_COLOR[level] : 'var(--gov-blue-light)';
            const waitLabel = !q.openWindows ? '暂无开放窗口' : !q.waiting ? '无需等待' : `约 ${wait} 分钟`;
            return (
              <button
                key={q.type}
                type="button"
                onClick={() => {
                  if (focusBusiness === q.type) setFocusBusiness(null);
                  else showWindows(q.type, window.matchMedia('(max-width: 1100px)').matches);
                }}
                aria-pressed={focusBusiness === q.type}
                aria-controls="window-grid"
                title={focusBusiness === q.type ? '显示全部窗口' : `高亮${q.type}窗口`}
                className={`gov-btn hall-queue-row min-h-7 rounded-md py-0.5 max-[1100px]:min-h-10 ${
                  focusBusiness === q.type ? 'bg-[rgba(120,175,235,0.16)]' : 'hover:bg-[rgba(120,175,235,0.08)]'
                }`}
              >
                <span className={`truncate text-[13px] ${focusBusiness === q.type ? 'text-[var(--gov-link)]' : 'text-[var(--gov-text-secondary)]'}`}>{q.type}</span>
                <div aria-hidden="true" className="h-1.5 min-w-0 overflow-hidden rounded-sm bg-[rgba(120,175,235,0.16)]">
                  <div
                    className="h-full rounded-sm"
                    style={{ width: Number.isFinite(wait) ? `${(wait / longestWait) * 100}%` : '0%', backgroundColor: barColor }}
                  />
                </div>
                <span className="text-sm text-[var(--gov-text-secondary)]">
                  <span className="sr-only">开放窗口</span>{q.openWindows}<span className="text-xs text-[var(--gov-text-muted)]"> 个</span>
                </span>
                <span className="text-sm text-[var(--gov-text-primary)]">
                  <span className="sr-only">排队</span>
                  {q.waiting}<span className="text-xs font-sans text-[var(--gov-text-muted)]"> 人</span>
                </span>
                <span className="text-[13px]" style={{ color: level ? LEVEL_COLOR[level] : 'var(--gov-text-secondary)' }}>
                  {waitLabel}
                </span>
              </button>
            );
          })}
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 pt-1 text-xs text-[var(--gov-text-muted)]">
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-[#55a6e8]" />正常</span>
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: LEVEL_COLOR.yellow }} />超过 {QUEUE_THRESHOLDS.yellowWaiting} 人或 {QUEUE_THRESHOLDS.yellowMinutes} 分钟</span>
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: LEVEL_COLOR.red }} />超过 {QUEUE_THRESHOLDS.redWaiting} 人或 {QUEUE_THRESHOLDS.redMinutes} 分钟</span>
          </div>
        </div>
        </QueryState>
      </Card>

      <Card title={focusedQueue ? `窗口状态 · ${focusedQueue.type} · 开放 ${focusedQueue.openWindows} 个` : '窗口状态'}
        action={focusedQueue && <button type="button" className="gov-btn min-h-8 px-1 text-xs text-[var(--gov-link)] hover:underline"
          onClick={clearFocus}>显示全部窗口</button>}
        className="min-h-0 flex-[3.5]">
        <QueryState query={windowQuery}>
        <div id="window-grid" ref={grid} className="window-grid custom-scrollbar grid h-full grid-cols-4 gap-1.5 overflow-y-auto py-0.5">
          {windows.map(w => {
            const meta = STATUS_META[w.status];
            const dimmed = Boolean(focusBusiness && w.business !== focusBusiness && w.id !== recommendedId);
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => setSelectedWindow(w.id)}
                data-business={w.business}
                data-window-id={w.id}
                title={`查看 ${w.id} 号窗口详情`}
                className={`gov-btn flex min-w-0 flex-col items-center justify-center rounded-md bg-[#183452] px-1 py-1 text-center hover:bg-[#24496e] ${
                  dimmed ? 'opacity-70 hover:opacity-100 focus:opacity-100' : focusBusiness ? 'ring-1 ring-inset ring-[var(--gov-focus)]' : ''
                }`}
              >
                <span className="flex max-w-full items-baseline gap-1.5">
                  <span className="font-mono text-base font-medium text-[var(--gov-text-primary)]">{w.id}</span>
                  <span className="truncate text-xs text-[var(--gov-text-secondary)]">{w.business}</span>
                </span>
                <span className="text-xs" style={{ color: meta.color }}>
                  {meta.label}{w.status === 'busy' && w.elapsed != null ? ` ${w.elapsed} 分钟` : ''}
                </span>
              </button>
            );
          })}
        </div>
        </QueryState>
      </Card>

      <Card title="预警" className="min-h-0 flex-[3.5]">
        <QueryState query={alerts} ignoreEmpty>
          <div className="flex h-full flex-col">
            <div className="flex items-center gap-4 text-[13px] tabular-nums">
              {[false, true].map(reviewedTab => (
                <button
                  key={String(reviewedTab)}
                  type="button"
                  aria-pressed={showReviewed === reviewedTab}
                  className="gov-btn min-h-8 border-b-2 border-transparent text-[var(--gov-text-muted)] aria-pressed:border-[var(--gov-link)] aria-pressed:text-[var(--gov-text-primary)]"
                  onClick={() => { setShowReviewed(reviewedTab); setLastMarked(null); }}
                >
                  {reviewedTab ? `已知悉 ${reviewed.length}` : `待确认 ${pending.length}`}
                </button>
              ))}
              {undo && !showReviewed && (
                <button className="gov-btn ml-auto min-h-8 text-xs text-[var(--gov-link)] hover:underline"
                  type="button" title={undo.message} aria-label={`撤销知悉，${undo.message}`}
                  onClick={() => { markAcknowledged(undo.key, false); setLastMarked(null); }}>撤销上次知悉</button>
              )}
            </div>
            <div key={String(showReviewed)} className="custom-scrollbar min-h-0 flex-1 divide-y divide-[color:var(--gov-border)] overflow-y-auto">
              {visibleAlerts.length === 0 && (
                <p className="py-4 text-center text-[13px] text-[var(--gov-text-muted)]">
                  {showReviewed ? '暂无已知悉的预警' : '暂无待确认的预警'}
                </p>
              )}
              {visibleAlerts.map(a => {
                const { business, overdueId } = a;
                const open = business ? () => showWindows(business) : overdueId ? () => onOpenOverdue(overdueId) : null;
                const content = (
                  <>
                    <span className="mr-2 text-xs" style={{ color: showReviewed ? 'var(--gov-text-muted)' : LEVEL_COLOR[a.level] }}>{a.source}</span>
                    {a.message}
                    {open && <span className="ml-2 whitespace-nowrap text-xs text-[var(--gov-link)]">{business ? '查看窗口' : '查看办件'}</span>}
                    {a.suggestion && <span className="mt-1 block text-xs text-[var(--gov-text-muted)]">{a.suggestion}</span>}
                  </>
                );
                return (
                  <div key={a.key} className="flex items-center gap-2 py-1 pr-1 text-[13px]">
                    {open ? (
                      <button type="button" className="gov-btn min-h-9 flex-1 rounded px-1 py-1 text-left hover:bg-[#183452]" onClick={open}>
                        {content}
                      </button>
                    ) : <div className="flex-1 px-1 py-1">{content}</div>}
                    <button
                      type="button"
                      onClick={event => toggleAlert(event, a.key)}
                      aria-label={`${showReviewed ? '恢复待确认' : '标记已知悉'}，${a.message}`}
                      className="gov-btn min-h-9 shrink-0 rounded-md border border-[color:var(--gov-border)] px-2 text-xs hover:bg-[#24496e]"
                    >
                      {showReviewed ? '恢复待确认' : '标记已知悉'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </QueryState>
      </Card>

      {selectedWindow && (() => {
        const w = windows.find(x => x.id === selectedWindow);
        const d = windowDetails.find(x => x.id === selectedWindow);
        const meta = w ? STATUS_META[w.status] : null;
        return (
          <Modal
            title={w ? `${w.id} 号窗口` : `${selectedWindow} 号窗口`}
            subtitle={w && d ? `${w.business} · ${d.staff}` : undefined}
            onClose={() => setSelectedWindow(null)}
            width={480}
          >
            <QueryState query={windowDetailsQuery}>
            {!w || !d || !meta ? (
              <div className="py-6 text-center text-[13px] text-[var(--gov-text-muted)]">暂无该窗口详情</div>
            ) : (
            <>
            <div className="mb-3 grid grid-cols-3 gap-px overflow-hidden rounded-md bg-[color:var(--gov-border)]">
              {[
                { label: '今日接待', value: d.todayServed.toLocaleString('zh-CN'), unit: '件' },
                { label: '平均办理', value: String(d.avgMinutes), unit: '分钟' },
                { label: '窗口满意率', value: String(d.satisfaction), unit: '%' },
              ].map(t => (
                <div key={t.label} className="flex flex-col items-center justify-center bg-[var(--gov-bg-panel-strong)] px-2 py-2">
                  <span className="font-mono text-base tabular-nums text-[var(--gov-text-primary)]">
                    {t.value}<span className="ml-1 font-sans text-xs text-[var(--gov-text-muted)]">{t.unit}</span>
                  </span>
                  <span className="mt-0.5 text-xs text-[var(--gov-text-secondary)]">{t.label}</span>
                </div>
              ))}
            </div>
            <dl className="space-y-1.5 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--gov-text-muted)]">当前状态</dt>
                <dd className="text-right" style={{ color: meta.color }}>
                  {meta.label}{w.status === 'busy' && w.elapsed != null ? `，已用时 ${w.elapsed} 分钟` : ''}
                </dd>
              </div>
              {w.item && (
                <div className="flex justify-between gap-3">
                  <dt className="shrink-0 text-[var(--gov-text-muted)]">正在办理</dt>
                  <dd className="min-w-0 truncate text-right text-[var(--gov-text-primary)]">{w.item}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-[var(--gov-text-muted)]">可受理业务</dt>
                <dd className="min-w-0 text-right text-[var(--gov-text-primary)]">{Array.from(new Set(d.authorizedBusinesses)).join(' / ')}</dd>
              </div>
            </dl>
            {w.status === 'busy' && (w.elapsed ?? 0) > 20 && (
              <p className="mt-3 text-[13px] leading-snug text-[var(--gov-warning)]">
                {diversionAdvice(w.business, windows, windowDetails)}
              </p>
            )}
            </>
            )}
            </QueryState>
          </Modal>
        );
      })()}
    </div>
  );
}
