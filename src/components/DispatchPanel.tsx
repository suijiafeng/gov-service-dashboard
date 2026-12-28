import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Card } from './Card';
import { Modal } from './Modal';
import { QueryState } from './QueryState';
import type { AlertState } from '../hooks/useAlerts';
import {
  diversionAdvice,
  diversionPlan,
  estimateWaitMinutes,
  queueLevel,
  QUEUE_THRESHOLDS,
  type AlertItem,
} from '../utils/alertEngine';
import {
  analyzeQueueCapacity,
  isWindowOvertime,
  matchesWindowFilter,
  summarizeHallLoad,
  WINDOW_OVERTIME_MINUTES,
  type WindowStatusFilter,
} from '../utils/dispatchPlanner';

const STATUS_META = {
  busy: { label: '办理中', color: 'var(--gov-text-muted)' },
  idle: { label: '空闲', color: 'var(--gov-text-primary)' },
  paused: { label: '暂停', color: 'var(--gov-text-muted)' },
  away: { label: '离席', color: 'var(--gov-text-muted)' },
};

const LEVEL_COLOR = { red: 'var(--gov-danger)', yellow: 'var(--gov-warning)' };

type AlertSourceFilter = 'all' | AlertItem['source'];

const WINDOW_FILTER_LABEL: Record<Exclude<WindowStatusFilter, 'all'>, string> = {
  idle: '空闲',
  overtime: '超时',
  closed: '停办',
};

interface DispatchPanelProps {
  alerts: AlertState;
  focusBusiness: string | null;
  setFocusBusiness: (business: string | null) => void;
  selectedWindow: string | null;
  setSelectedWindow: (id: string | null) => void;
  onOpenOverdue: (id: string) => void;
  onOpenDevice: (deviceName: string) => void;
}

export function DispatchPanel({
  alerts,
  focusBusiness,
  setFocusBusiness,
  selectedWindow,
  setSelectedWindow,
  onOpenOverdue,
  onOpenDevice,
}: DispatchPanelProps) {
  const { queues, queueQuery, windowQuery, windowDetailsQuery, pending, reviewed, markAcknowledged } = alerts;
  const windows = windowQuery.data;
  const windowDetails = windowDetailsQuery.data;
  const [windowFilter, setWindowFilter] = useState<WindowStatusFilter>('all');
  const [showReviewed, setShowReviewed] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<AlertSourceFilter>('all');
  const [lastMarked, setLastMarked] = useState<string | null>(null);
  const lastAlertClick = useRef<{ key: string; x: number; y: number; time: number } | null>(null);
  const undo = reviewed.find(a => a.key === lastMarked);
  const focusedQueue = queues.find(q => q.type === focusBusiness);
  const focusedPlan = focusedQueue ? analyzeQueueCapacity(focusedQueue, windows, alerts.access) : null;
  const needsDiversion = Boolean(focusedPlan && focusedPlan.waiting > 0);
  const hallLoad = summarizeHallLoad(windows);
  const matchedFilterCount =
    windowFilter === 'all' ? windows.length : windows.filter(w => matchesWindowFilter(w, windowFilter)).length;

  useEffect(() => {
    if (focusBusiness && !focusedQueue && !queueQuery.loading) setFocusBusiness(null);
  }, [focusBusiness, focusedQueue, queueQuery.loading, setFocusBusiness]);

  const latestWindows = useRef(windows);
  const latestAccess = useRef(alerts.access);
  const latestQueues = useRef(queues);
  latestWindows.current = windows;
  latestAccess.current = alerts.access;
  latestQueues.current = queues;

  useEffect(() => {
    if (!focusBusiness) return;
    setWindowFilter('all');
    if (grid.current?.contains(document.activeElement)) return;
    const currentWindows = latestWindows.current;
    const targetQueue = latestQueues.current.find(q => q.type === focusBusiness);
    const id = (targetQueue && targetQueue.waiting > 0
      ? diversionPlan(focusBusiness, currentWindows, latestAccess.current ?? []).windowId
      : undefined)
      ?? currentWindows.find(w => w.business === focusBusiness && (w.status === 'busy' || w.status === 'idle'))?.id
      ?? currentWindows.find(w => w.business === focusBusiness)?.id;
    const target = id ? grid.current?.querySelector<HTMLButtonElement>(`[data-window-id="${CSS.escape(id)}"]`) : null;
    (target ?? grid.current)?.scrollIntoView({ block: 'nearest' });
  }, [focusBusiness]);

  const grid = useRef<HTMLDivElement>(null);
  const queueList = useRef<HTMLDivElement>(null);
  const tabAlerts = showReviewed ? reviewed : pending;
  const sourceCounts = {
    排队: tabAlerts.filter(a => a.source === '排队').length,
    设备: tabAlerts.filter(a => a.source === '设备').length,
    时效: tabAlerts.filter(a => a.source === '时效').length,
  };
  const visibleAlerts = sourceFilter === 'all' ? tabAlerts : tabAlerts.filter(a => a.source === sourceFilter);
  const longestWait = Math.max(...queues.map(estimateWaitMinutes).filter(Number.isFinite), 1);

  function toggleAlert(event: MouseEvent<HTMLButtonElement>, alert: AlertItem) {
    // 行移走后，原位置的第二次点击可能落到下一条预警。键盘操作不受影响。
    if (event.detail > 0) {
      const { clientX: x, clientY: y, timeStamp: time } = event;
      const previous = lastAlertClick.current;
      if (previous && previous.key !== alert.key && time - previous.time < 400 &&
        Math.hypot(x - previous.x, y - previous.y) < 10) return;
      lastAlertClick.current = { key: alert.key, x, y, time };
    }
    markAcknowledged(alert.key, !showReviewed, { source: alert.source, message: alert.message });
    setLastMarked(showReviewed ? null : alert.key);
  }

  function showWindows(business: string, moveFocus = true) {
    setWindowFilter('all');
    setFocusBusiness(business);
    const targetQueue = queues.find(q => q.type === business);
    const id = (targetQueue && targetQueue.waiting > 0
      ? diversionPlan(business, windows, alerts.access ?? []).windowId
      : undefined)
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
        <QueryState query={queueQuery} variant="list">
        <div ref={queueList} className="custom-scrollbar flex h-full flex-col justify-between gap-0.5 overflow-y-auto">
          <div className="hall-queue-row text-xs text-[var(--gov-text-muted)]">
            <span>业务</span><span /><span>开放窗口</span><span>排队</span><span>预计等候</span>
          </div>
          {queues.map(q => {
            const wait = estimateWaitMinutes(q);
            const level = queueLevel(q);
            const barColor = level ? LEVEL_COLOR[level] : 'var(--gov-blue-light)';
            const waitLabel = !q.openWindows
              ? '暂无开放窗口'
              : !q.waiting
                ? '无需等待'
                : Number.isFinite(wait)
                  ? `约 ${wait} 分钟`
                  : '超出估算';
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
                title={focusBusiness === q.type ? '显示全部窗口' : `高亮${q.type}窗口并查看分流测算`}
                className={`gov-btn hall-queue-row min-h-6 rounded-md py-0.5 max-[1100px]:min-h-10 ${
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
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 pt-0.5 text-xs text-[var(--gov-text-muted)]">
            <span className="flex items-center gap-1.5"><span className="h-1 w-2.5 rounded-sm bg-[#55a6e8]" />正常</span>
            <span className="flex items-center gap-1.5"><span className="h-1 w-2.5 rounded-sm" style={{ backgroundColor: LEVEL_COLOR.yellow }} />超过 {QUEUE_THRESHOLDS.yellowWaiting} 人或 {QUEUE_THRESHOLDS.yellowMinutes} 分钟</span>
            <span className="flex items-center gap-1.5"><span className="h-1 w-2.5 rounded-sm" style={{ backgroundColor: LEVEL_COLOR.red }} />超过 {QUEUE_THRESHOLDS.redWaiting} 人或 {QUEUE_THRESHOLDS.redMinutes} 分钟</span>
          </div>
        </div>
        </QueryState>
      </Card>

      <Card
        title={focusedQueue ? `窗口状态 · ${focusedQueue.type} · 开放 ${focusedQueue.openWindows} 个` : '窗口状态'}
        action={
          focusedQueue ? (
            <button
              type="button"
              className="gov-btn min-h-7 px-1 text-xs text-[var(--gov-text-secondary)] hover:text-[var(--gov-text-primary)] hover:underline"
              onClick={clearFocus}
            >
              显示全部窗口
            </button>
          ) : !windowQuery.loading && !windowQuery.error && windows.length > 0 ? (
            <div className="flex items-center gap-1 text-xs tabular-nums" role="group" aria-label="按窗口状态筛选">
              {([
                { id: 'all', label: '全部' },
                { id: 'idle', label: `空闲 ${hallLoad.idle}` },
                { id: 'overtime', label: `超时 ${hallLoad.overtime}` },
                { id: 'closed', label: `停办 ${hallLoad.closed}` },
              ] as const).map(item => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={windowFilter === item.id}
                  onClick={() => setWindowFilter(item.id)}
                  className="gov-btn min-h-6 rounded px-1.5 text-[11px] text-[var(--gov-text-muted)] hover:bg-[rgba(120,175,235,0.12)] aria-pressed:bg-[rgba(120,175,235,0.2)] aria-pressed:text-[var(--gov-text-primary)]"
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null
        }
        className="min-h-0 flex-[3.5]"
      >
        <QueryState query={windowQuery} variant="grid">
        <div className="flex h-full flex-col">
          {focusedPlan && (
            <div className="mb-1.5 shrink-0 rounded-md border border-[color:var(--gov-border)] bg-[rgba(10,30,58,0.75)] px-2 py-1 text-xs leading-snug">
              <div className="flex flex-wrap items-center gap-1.5 text-[var(--gov-text-secondary)]">
                {focusedPlan.waiting > 0 ? (
                  <>
                    <span className="rounded bg-[rgba(120,175,235,0.12)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--gov-text-primary)]">
                      {focusedPlan.waitWithOneMore !== null && Number.isFinite(focusedPlan.waitWithOneMore)
                        ? `+1窗 → ${focusedPlan.waitWithOneMore}分`
                        : '+1窗 超限'}
                    </span>
                    {focusedPlan.level === 'red' && focusedPlan.extraWindowsForYellowWait !== null && focusedPlan.extraWindowsForYellowWait > 0 ? (
                      <span
                        className="rounded border border-[color:var(--gov-border)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--gov-text-muted)]"
                        title={`压至 ${QUEUE_THRESHOLDS.redMinutes} 分钟内需增开 ${focusedPlan.extraWindowsForYellowWait} 窗`}
                      >
                        达标 +{focusedPlan.extraWindowsForYellowWait}窗
                      </span>
                    ) : focusedPlan.level === 'yellow' && focusedPlan.extraWindowsForNormalWait !== null && focusedPlan.extraWindowsForNormalWait > 0 ? (
                      <span
                        className="rounded border border-[color:var(--gov-border)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--gov-text-muted)]"
                        title={`压至 ${QUEUE_THRESHOLDS.yellowMinutes} 分钟内需增开 ${focusedPlan.extraWindowsForNormalWait} 窗`}
                      >
                        达标 +{focusedPlan.extraWindowsForNormalWait}窗
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span className="text-[11px] text-[var(--gov-text-muted)]">无人等待</span>
                )}
                {needsDiversion && focusedPlan.idleCandidates.map(c => (
                  <button
                    key={`idle-${c.id}`}
                    type="button"
                    onClick={() => setSelectedWindow(c.id)}
                    title={`查看可分流空闲窗口 ${c.id} 号详情`}
                    className="gov-btn rounded border border-[color:var(--gov-border-strong)] bg-[rgba(120,175,235,0.12)] px-1.5 py-0.5 text-[11px] text-[var(--gov-text-primary)] hover:bg-[rgba(120,175,235,0.22)]"
                  >
                    分流 {c.id}号
                  </button>
                ))}
                {needsDiversion && focusedPlan.recallCandidates.map(c => (
                  <button
                    key={`recall-${c.id}`}
                    type="button"
                    onClick={() => setSelectedWindow(c.id)}
                    title={`查看停办窗口 ${c.id} 号详情`}
                    className="gov-btn rounded border border-[color:var(--gov-border)] bg-[rgba(120,175,235,0.08)] px-1.5 py-0.5 text-[11px] text-[var(--gov-text-secondary)] hover:bg-[rgba(120,175,235,0.18)] hover:text-[var(--gov-text-primary)]"
                  >
                    复开 {c.id}号({c.status === 'paused' ? '暂停' : '离席'})
                  </button>
                ))}
                {focusedPlan.overtimeWindows.map(o => (
                  <button
                    key={`ot-${o.id}`}
                    type="button"
                    onClick={() => setSelectedWindow(o.id)}
                    title={`查看超时窗口 ${o.id} 号详情`}
                    className="gov-btn rounded bg-[rgba(240,185,90,0.14)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--gov-warning)] hover:bg-[rgba(240,185,90,0.24)]"
                  >
                    超时 {o.id}号({o.elapsed}分)
                  </button>
                ))}
                {needsDiversion &&
                  focusedPlan.idleCandidates.length === 0 &&
                  focusedPlan.recallCandidates.length === 0 &&
                  focusedPlan.accessIncomplete && (
                    <span className="text-[11px] text-[var(--gov-warning)]">授权待核实</span>
                  )}
              </div>
            </div>
          )}
          {!focusedPlan && windowFilter !== 'all' && matchedFilterCount === 0 && (
            <div className="mb-1.5 shrink-0 text-center text-xs text-[var(--gov-text-muted)]">
              当前无{WINDOW_FILTER_LABEL[windowFilter]}窗口
            </div>
          )}
          <div id="window-grid" ref={grid} className="window-grid custom-scrollbar grid min-h-0 flex-1 grid-cols-4 gap-1.5 overflow-y-auto py-0.5">
            {windows.map(w => {
              const meta = STATUS_META[w.status];
              const overtime = isWindowOvertime(w);
              const isIdleCandidate = needsDiversion && (focusedPlan?.idleCandidates.some(c => c.id === w.id) ?? false);
              const isRecallCandidate = needsDiversion && (focusedPlan?.recallCandidates.some(c => c.id === w.id) ?? false);
              const isOwnBusiness = Boolean(focusBusiness && w.business === focusBusiness);
              const filterMatched = windowFilter === 'all' || matchesWindowFilter(w, windowFilter);
              const dimmed = focusBusiness
                ? !isOwnBusiness && !isIdleCandidate && !isRecallCandidate
                : !filterMatched;

              const highlightRing = focusBusiness
                ? !dimmed
                  ? 'ring-1 ring-inset ring-[var(--gov-focus)]'
                  : ''
                : windowFilter !== 'all' && filterMatched
                  ? windowFilter === 'overtime'
                    ? 'ring-1 ring-inset ring-[var(--gov-warning)]'
                    : 'ring-1 ring-inset ring-[var(--gov-focus)]'
                  : overtime
                    ? 'ring-1 ring-inset ring-[rgba(240,185,90,0.45)]'
                    : '';

              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setSelectedWindow(w.id)}
                  data-business={w.business}
                  data-window-id={w.id}
                  title={
                    overtime
                      ? `查看 ${w.id} 号窗口详情（当前办理已超 ${WINDOW_OVERTIME_MINUTES} 分钟）`
                      : `查看 ${w.id} 号窗口详情`
                  }
                  className={`gov-btn flex min-w-0 flex-col items-center justify-center rounded-md bg-[#183452] px-1 py-1 text-center hover:bg-[#24496e] ${
                    dimmed ? 'opacity-50 hover:opacity-100 focus:opacity-100' : highlightRing
                  }`}
                >
                  <span className="flex max-w-full items-baseline gap-1.5">
                    <span className="font-mono text-base font-medium text-[var(--gov-text-primary)]">{w.id}</span>
                    <span className="truncate text-xs text-[var(--gov-text-secondary)]">{w.business}</span>
                  </span>
                  <span
                    className="text-xs tabular-nums"
                    style={{ color: overtime ? 'var(--gov-warning)' : meta.color }}
                  >
                    {overtime
                      ? `超时 ${w.elapsed} 分钟`
                      : `${meta.label}${w.status === 'busy' && w.elapsed != null ? ` ${w.elapsed} 分钟` : ''}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        </QueryState>
      </Card>

      <Card
        title="预警"
        action={
          !alerts.loading && !alerts.error ? (
            <div className="flex items-center gap-1 text-xs tabular-nums" role="group" aria-label="按预警类别筛选">
              {([
                { id: 'all', label: '全部' },
                { id: '排队', label: `排队 ${sourceCounts.排队}` },
                { id: '设备', label: `设备 ${sourceCounts.设备}` },
                { id: '时效', label: `时效 ${sourceCounts.时效}` },
              ] as const).map(item => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={sourceFilter === item.id}
                  onClick={() => setSourceFilter(item.id)}
                  className="gov-btn min-h-6 rounded px-1.5 text-[11px] text-[var(--gov-text-muted)] hover:bg-[rgba(120,175,235,0.12)] aria-pressed:bg-[rgba(120,175,235,0.2)] aria-pressed:text-[var(--gov-text-primary)]"
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null
        }
        className="min-h-0 flex-[3.5]"
      >
        <QueryState query={alerts} variant="list" ignoreEmpty>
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
                <button className="gov-btn ml-auto min-h-8 text-xs text-[var(--gov-text-secondary)] hover:text-[var(--gov-text-primary)] hover:underline"
                  type="button" title={undo.message} aria-label={`撤销知悉，${undo.message}`}
                  onClick={() => {
                    markAcknowledged(undo.key, false, { source: undo.source, message: undo.message });
                    setLastMarked(null);
                  }}>撤销上次知悉</button>
              )}
            </div>
            <div key={`${String(showReviewed)}-${sourceFilter}`} className="custom-scrollbar min-h-0 flex-1 divide-y divide-[color:var(--gov-border)] overflow-y-auto">
              {visibleAlerts.length === 0 && (
                <p className="py-4 text-center text-[13px] text-[var(--gov-text-muted)]">
                  {sourceFilter === 'all'
                    ? (showReviewed ? '暂无已知悉的预警' : '暂无待确认的预警')
                    : (showReviewed ? `暂无已知悉的${sourceFilter}预警` : `暂无待确认的${sourceFilter}预警`)}
                </p>
              )}
              {visibleAlerts.map(a => {
                const { business, deviceName, overdueId } = a;
                const open = business
                  ? () => showWindows(business)
                  : deviceName
                    ? () => onOpenDevice(deviceName)
                    : overdueId
                      ? () => onOpenOverdue(overdueId)
                      : null;
                const openLabel = business ? '查看窗口' : deviceName ? '查看设备' : '查看办件';
                const content = (
                  <>
                    <span className="mr-2 text-xs" style={{ color: showReviewed ? 'var(--gov-text-muted)' : LEVEL_COLOR[a.level] }}>{a.source}</span>
                    {a.message}
                    {open && <span className="ml-2 whitespace-nowrap text-xs text-[var(--gov-text-muted)] group-hover:text-[var(--gov-text-primary)]">{openLabel}</span>}
                    {a.suggestion && <span className="mt-1 block text-xs text-[var(--gov-text-muted)]">{a.suggestion}</span>}
                  </>
                );
                return (
                  <div key={a.key} className="flex items-center gap-2 py-1 pr-1 text-[13px]">
                    {open ? (
                      <button type="button" className="group gov-btn min-h-9 flex-1 rounded px-1 py-1 text-left hover:bg-[#183452]" onClick={open}>
                        {content}
                      </button>
                    ) : <div className="flex-1 px-1 py-1">{content}</div>}
                    <button
                      type="button"
                      onClick={event => toggleAlert(event, a)}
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
        const bizQueue = w ? queues.find(q => q.type === w.business) : undefined;
        const bizPlan = bizQueue ? analyzeQueueCapacity(bizQueue, windows, alerts.access) : null;
        const overtime = w ? isWindowOvertime(w) : false;
        return (
          <Modal
            title={w ? `${w.id} 号窗口` : `${selectedWindow} 号窗口`}
            subtitle={w && d ? `${w.business} · ${d.staff}` : undefined}
            onClose={() => setSelectedWindow(null)}
            width={480}
          >
            <QueryState query={windowDetailsQuery} variant="detail">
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
                <dd className="text-right tabular-nums" style={{ color: overtime ? 'var(--gov-warning)' : meta.color }}>
                  {meta.label}{w.status === 'busy' && w.elapsed != null ? `，已用时 ${w.elapsed} 分钟` : ''}
                </dd>
              </div>
              {w.item && (
                <div className="flex justify-between gap-3">
                  <dt className="shrink-0 text-[var(--gov-text-muted)]">正在办理</dt>
                  <dd className="min-w-0 truncate text-right text-[var(--gov-text-primary)]">{w.item}</dd>
                </div>
              )}
              {bizQueue && (
                <div className="flex justify-between gap-3">
                  <dt className="shrink-0 text-[var(--gov-text-muted)]">所属队列</dt>
                  <dd className="min-w-0 text-right tabular-nums text-[var(--gov-text-secondary)]">
                    {bizQueue.waiting} 人排队 · {!bizQueue.openWindows
                      ? '暂无开放窗口'
                      : !bizQueue.waiting
                        ? '无需等待'
                        : Number.isFinite(estimateWaitMinutes(bizQueue))
                          ? `预计约 ${estimateWaitMinutes(bizQueue)} 分钟`
                          : '等待时长超出可估算范围'}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-[var(--gov-text-muted)]">可受理业务</dt>
                <dd className="min-w-0 text-right text-[var(--gov-text-primary)]">{Array.from(new Set(d.authorizedBusinesses)).join(' / ')}</dd>
              </div>
            </dl>
            {overtime && (
              <div className="mt-3 rounded-md border border-[rgba(240,185,90,0.35)] bg-[rgba(240,185,90,0.08)] p-2.5 text-[13px] leading-snug">
                <p className="text-[var(--gov-warning)]">
                  单件办理已超 {WINDOW_OVERTIME_MINUTES} 分钟。{diversionAdvice(w.business, windows, windowDetails)}
                </p>
                {bizPlan && (bizPlan.idleCandidates.length > 0 || bizPlan.recallCandidates.length > 0) && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {bizPlan.idleCandidates.map(c => (
                      <button
                        key={`modal-idle-${c.id}`}
                        type="button"
                        onClick={() => setSelectedWindow(c.id)}
                        className="gov-btn rounded border border-[color:var(--gov-border-strong)] px-2 py-0.5 text-xs text-[var(--gov-text-primary)] hover:bg-[rgba(120,175,235,0.16)]"
                      >
                        查看空闲 {c.id} 号窗
                      </button>
                    ))}
                    {bizPlan.recallCandidates.map(c => (
                      <button
                        key={`modal-recall-${c.id}`}
                        type="button"
                        onClick={() => setSelectedWindow(c.id)}
                        className="gov-btn rounded border border-[color:var(--gov-border)] px-2 py-0.5 text-xs text-[var(--gov-text-secondary)] hover:bg-[rgba(120,175,235,0.14)] hover:text-[var(--gov-text-primary)]"
                      >
                        查看停办 {c.id} 号窗（{c.status === 'paused' ? '暂停' : '离席'}）
                      </button>
                    ))}
                  </div>
                )}
              </div>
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
