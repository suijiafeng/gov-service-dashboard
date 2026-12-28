import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Copy, Download, RefreshCw } from 'lucide-react';
import { Modal } from './Modal';
import { QueryState } from './QueryState';
import { useSnapshot } from '../hooks/SnapshotProvider';
import type { AlertState } from '../hooks/useAlerts';
import { useEfficiencyStats, useSatisfactionStats, useSiteData, useSiteDetails } from '../hooks/useData';
import {
  buildBriefingFilename,
  buildShiftBriefing,
  formatBriefingMarkdown,
  formatBriefingText,
  formatTimeOnly,
  type ShiftBriefing,
} from '../utils/shiftBriefing';
import { QUEUE_THRESHOLDS } from '../utils/alertEngine';

interface ShiftBriefModalProps {
  alerts: AlertState;
  urgedIds: ReadonlySet<string>;
  onClose: () => void;
  onFocusBusiness: (business: string) => void;
  onOpenDevice: (deviceName?: string) => void;
  onOpenOverdue: (overdueId: string) => void;
  onOpenSite: (siteName: string) => void;
}

type BriefTab = 'summary' | 'text';

interface LockedBriefState {
  briefing: ShiftBriefing;
  capturedNow: Date;
  snapshotAt: number | null;
  degradedSlices: string[];
  signature: string;
}

const ACTION_LABEL = {
  ack: '已知悉',
  restore: '恢复待确认',
  urge: '模拟督办',
} as const;

const KPI_TONE = {
  normal: 'text-[var(--gov-text-primary)]',
  warning: 'text-[var(--gov-warning)]',
  danger: 'text-[var(--gov-danger)]',
} as const;

export function ShiftBriefModal({
  alerts,
  urgedIds,
  onClose,
  onFocusBusiness,
  onOpenDevice,
  onOpenOverdue,
  onOpenSite,
}: ShiftBriefModalProps) {
  const source = useSnapshot();
  const efficiencyQuery = useEfficiencyStats();
  const satisfactionQuery = useSatisfactionStats();
  const sitesQuery = useSiteData();
  const siteDetailsQuery = useSiteDetails();

  const [tab, setTab] = useState<BriefTab>('summary');
  const [includeSites, setIncludeSites] = useState(true);
  const [includeHistory, setIncludeHistory] = useState(true);
  const [locked, setLocked] = useState<LockedBriefState | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<'idle' | 'copied' | 'fallback'>('idle');
  const [exportMessage, setExportMessage] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (copyFeedback !== 'copied') return;
    const timer = window.setTimeout(() => setCopyFeedback('idle'), 2500);
    return () => clearTimeout(timer);
  }, [copyFeedback]);

  useEffect(() => {
    if (!exportMessage) return;
    const timer = window.setTimeout(() => setExportMessage(''), 2500);
    return () => clearTimeout(timer);
  }, [exportMessage]);

  const anyExtraLoading =
    alerts.windowDetailsQuery.loading ||
    efficiencyQuery.loading ||
    satisfactionQuery.loading ||
    sitesQuery.loading ||
    siteDetailsQuery.loading;
  const ready = !alerts.loading && !anyExtraLoading && !alerts.error;

  const degradedSlices = useMemo(
    () =>
      [
        alerts.windowDetailsQuery.error ? '窗口授权' : null,
        efficiencyQuery.error ? '办件时效' : null,
        satisfactionQuery.error ? '好差评' : null,
        sitesQuery.error || siteDetailsQuery.error ? '全市网点' : null,
      ].filter((item): item is string => item !== null),
    [
      alerts.windowDetailsQuery.error,
      efficiencyQuery.error,
      satisfactionQuery.error,
      sitesQuery.error,
      siteDetailsQuery.error,
    ],
  );

  const liveSignature = useMemo(
    () =>
      JSON.stringify([
        source?.generatedAt ?? null,
        degradedSlices,
        alerts.queues.length,
        alerts.windowQuery.data.length,
        alerts.deviceQuery.data.devices.length,
        alerts.pending.map(a => a.key),
        alerts.reviewed.map(a => a.key),
        [...urgedIds].sort(),
        alerts.disposalLog[0]?.id ?? null,
        alerts.disposalLog.length,
      ]),
    [
      source?.generatedAt,
      degradedSlices,
      alerts.queues.length,
      alerts.windowQuery.data.length,
      alerts.deviceQuery.data.devices.length,
      alerts.pending,
      alerts.reviewed,
      urgedIds,
      alerts.disposalLog,
    ],
  );

  const captureCurrentBriefing = useCallback((): LockedBriefState => {
    const snapshotAt = source?.generatedAt ?? null;
    const capturedNow = new Date(Math.max(Date.now(), snapshotAt ?? 0));
    const briefing = buildShiftBriefing({
      generatedAt: snapshotAt,
      now: capturedNow,
      queues: alerts.queues,
      windows: alerts.windowQuery.data,
      windowDetails: alerts.access,
      pendingAlerts: alerts.pending,
      reviewedAlerts: alerts.reviewed,
      overdueItems: alerts.overdueQuery.data,
      urgedIds,
      devices: alerts.deviceQuery.data.devices,
      workOrders: alerts.deviceQuery.data.workOrders,
      efficiency: efficiencyQuery.error ? undefined : efficiencyQuery.data,
      satisfaction: satisfactionQuery.error ? undefined : satisfactionQuery.data,
      sites: sitesQuery.error ? undefined : sitesQuery.data,
      siteDetails: siteDetailsQuery.error ? undefined : siteDetailsQuery.data,
      disposalLog: alerts.disposalLog,
    });
    return {
      briefing,
      capturedNow,
      snapshotAt,
      degradedSlices: [...degradedSlices],
      signature: liveSignature,
    };
  }, [
    source?.generatedAt,
    alerts.queues,
    alerts.windowQuery.data,
    alerts.access,
    alerts.pending,
    alerts.reviewed,
    alerts.overdueQuery.data,
    urgedIds,
    alerts.deviceQuery.data,
    alerts.disposalLog,
    efficiencyQuery.error,
    efficiencyQuery.data,
    satisfactionQuery.error,
    satisfactionQuery.data,
    sitesQuery.error,
    sitesQuery.data,
    siteDetailsQuery.error,
    siteDetailsQuery.data,
    degradedSlices,
    liveSignature,
  ]);

  // 首次就绪后锁定审阅视图，防止 15s 后台轮询打断文本选择或造成时间倒挂。
  useEffect(() => {
    if (ready && !locked) {
      setLocked(captureCurrentBriefing());
    }
  }, [ready, locked, captureCurrentBriefing]);

  const hasNewerData = Boolean(ready && locked && locked.signature !== liveSignature);

  const retryAll = useCallback(() => {
    setLocked(null);
    setCopyFeedback('idle');
    setExportMessage('');
    alerts.retry();
    alerts.windowDetailsQuery.retry();
    efficiencyQuery.retry();
    satisfactionQuery.retry();
    sitesQuery.retry();
    siteDetailsQuery.retry();
  }, [alerts, efficiencyQuery, satisfactionQuery, sitesQuery, siteDetailsQuery]);

  const retryDegradedSlices = useCallback(() => {
    let retried = false;
    if (alerts.windowDetailsQuery.error) {
      alerts.windowDetailsQuery.retry();
      retried = true;
    }
    if (efficiencyQuery.error) {
      efficiencyQuery.retry();
      retried = true;
    }
    if (satisfactionQuery.error) {
      satisfactionQuery.retry();
      retried = true;
    }
    if (sitesQuery.error) {
      sitesQuery.retry();
      retried = true;
    }
    if (siteDetailsQuery.error) {
      siteDetailsQuery.retry();
      retried = true;
    }
    if (retried) {
      setLocked(null);
      setCopyFeedback('idle');
      setExportMessage('');
    } else if (ready) {
      setLocked(captureCurrentBriefing());
      setCopyFeedback('idle');
      setExportMessage('');
    }
  }, [
    alerts.windowDetailsQuery,
    efficiencyQuery,
    satisfactionQuery,
    sitesQuery,
    siteDetailsQuery,
    ready,
    captureCurrentBriefing,
  ]);

  const readyQuery = {
    loading: !locked && (alerts.loading || anyExtraLoading),
    error: !locked ? alerts.error : null,
    empty: false,
    retry: retryAll,
  };

  const options = useMemo(() => ({ includeSites, includeHistory }), [includeSites, includeHistory]);
  const briefing = locked?.briefing ?? null;
  const plainText = useMemo(
    () => (briefing ? formatBriefingText(briefing, options) : ''),
    [briefing, options],
  );

  function handleRefreshBrief() {
    if (!ready) return;
    setLocked(captureCurrentBriefing());
    setCopyFeedback('idle');
    setExportMessage('');
  }

  function handleSwitchTab(nextTab: BriefTab) {
    setTab(nextTab);
    if (nextTab === 'summary' && copyFeedback === 'fallback') {
      setCopyFeedback('idle');
    }
  }

  async function handleCopy() {
    if (!briefing) return;
    setExportMessage('');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(plainText);
      setCopyFeedback('copied');
    } catch {
      setCopyFeedback('fallback');
      setTab('text');
      window.setTimeout(() => {
        textareaRef.current?.focus();
        textareaRef.current?.select();
      }, 0);
    }
  }

  function handleDownload() {
    if (!briefing || !locked) return;
    setCopyFeedback('idle');
    const markdown = formatBriefingMarkdown(briefing, options);
    const filename = buildBriefingFilename(locked.capturedNow);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportMessage(`已导出 ${filename}`);
  }

  const subtitle = briefing
    ? `${briefing.meta.sourceLabel} · ${briefing.meta.generatedAtText.slice(-8)}`
    : undefined;

  return (
    <Modal
      title="值班态势简报"
      subtitle={subtitle}
      onClose={onClose}
      width={720}
    >
      <QueryState query={readyQuery} variant="brief" ignoreEmpty>
        {briefing && locked && (() => {
          const { overview } = briefing;
          const load = overview.hallLoad;
          const hasRedQueue = briefing.congestedQueues.some(q => q.level === 'red');
          const statusAnnouncement =
            exportMessage || (copyFeedback === 'copied' ? '已复制到剪贴板' : '');
          const alertTone: keyof typeof KPI_TONE =
            overview.redAlertCount > 0 ? 'danger' : overview.pendingAlertCount > 0 ? 'warning' : 'normal';
          const windowTone: keyof typeof KPI_TONE =
            load.open === 0 && overview.totalWaiting > 0 ? 'danger' : 'normal';

          const maxFiniteWait = Math.max(
            ...briefing.congestedQueues.map(q => q.currentWait).filter(Number.isFinite),
            QUEUE_THRESHOLDS.redMinutes * 2,
          );
          const redlinePercent = Math.min(92, Math.max(12, Math.round((QUEUE_THRESHOLDS.redMinutes / maxFiniteWait) * 100)));
          const maxSiteWait = Math.max(...briefing.abnormalSites.map(s => s.waiting), 1);

          const totalDevices = overview.totalDeviceCount;

          return (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--gov-border)] pb-2.5">
                <div className="flex items-center gap-4 text-[13px]">
                  {([
                    { id: 'summary', label: '态势摘要' },
                    { id: 'text', label: '交接文本' },
                  ] as const).map(item => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={tab === item.id}
                      onClick={() => handleSwitchTab(item.id)}
                      className="gov-btn min-h-8 border-b-2 border-transparent text-[var(--gov-text-muted)] aria-pressed:border-[var(--gov-link)] aria-pressed:text-[var(--gov-text-primary)]"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRefreshBrief}
                    disabled={!ready}
                    className={`gov-btn inline-flex min-h-8 items-center gap-1 rounded-md border px-2 text-xs ${
                      hasNewerData
                        ? 'border-[var(--gov-warning)] bg-[rgba(240,185,90,0.12)] text-[var(--gov-warning)] hover:bg-[rgba(240,185,90,0.2)]'
                        : 'border-[color:var(--gov-border)] text-[var(--gov-text-secondary)] hover:bg-[rgba(120,175,235,0.12)]'
                    }`}
                  >
                    <RefreshCw size={13} strokeWidth={1.75} />
                    <span>刷新简报</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="gov-btn inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[#2563a8] bg-[rgba(12,35,68,0.85)] px-2.5 text-xs text-[#81d4fa] hover:border-[#4fc3f7] hover:text-white"
                  >
                    {copyFeedback === 'copied' ? <Check size={14} strokeWidth={2} /> : <Copy size={14} strokeWidth={1.75} />}
                    <span>{copyFeedback === 'copied' ? '已复制文本' : '复制交接文本'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="gov-btn inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[color:var(--gov-border-strong)] px-2.5 text-xs text-[var(--gov-text-primary)] hover:bg-[rgba(120,175,235,0.14)]"
                  >
                    <Download size={14} strokeWidth={1.75} />
                    <span>导出 Markdown</span>
                  </button>
                </div>
              </div>

              {hasNewerData && (
                <div
                  role="status"
                  className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[rgba(129,212,250,0.45)] bg-[rgba(46,123,209,0.16)] px-3 py-1.5 text-xs text-[var(--gov-text-primary)]"
                >
                  <span>
                    {source?.generatedAt && source.generatedAt !== locked.snapshotAt
                      ? `大厅数据已更新（${formatTimeOnly(new Date(source.generatedAt))}），当前内容已锁定方便复制。`
                      : '大厅状态已变化，当前内容已锁定方便复制。'}
                  </span>
                  <button
                    type="button"
                    onClick={handleRefreshBrief}
                    className="gov-btn shrink-0 font-medium text-[var(--gov-text-primary)] hover:underline"
                  >
                    刷新简报
                  </button>
                </div>
              )}

              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--gov-text-secondary)]">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={includeSites}
                      onChange={e => setIncludeSites(e.target.checked)}
                      className="accent-[#55a6e8]"
                    />
                    <span>包含全市异常网点（{briefing.meta.sitesAvailable ? briefing.abnormalSites.length : '暂不可用'}）</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={includeHistory}
                      onChange={e => setIncludeHistory(e.target.checked)}
                      className="accent-[#55a6e8]"
                    />
                    <span>包含预警与值班记录（{briefing.disposalLog.length}）</span>
                  </label>
                </div>

                <div role="status" aria-live="polite" className="text-xs text-[var(--gov-text-secondary)]">
                  {statusAnnouncement}
                </div>
              </div>

              {locked.degradedSlices.length > 0 && (
                <div
                  role="status"
                  className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[rgba(240,185,90,0.4)] bg-[rgba(240,185,90,0.08)] px-3 py-1.5 text-xs text-[var(--gov-warning)]"
                >
                  <span>部分辅助数据加载失败（{locked.degradedSlices.join('、')}），简报仅汇总已成功读取的实时口径。</span>
                  <button
                    type="button"
                    onClick={retryDegradedSlices}
                    className="gov-btn shrink-0 font-medium text-[var(--gov-text-primary)] hover:underline"
                  >
                    重新加载
                  </button>
                </div>
              )}

              {tab === 'text' ? (
                <div>
                  {copyFeedback === 'fallback' && (
                    <p role="status" className="mb-2 text-xs text-[var(--gov-warning)]">
                      当前环境限制剪贴板写入，请在下方文本区全选后手动复制。
                    </p>
                  )}
                  <textarea
                    ref={textareaRef}
                    readOnly
                    aria-label="值班简报文本"
                    value={plainText}
                    rows={18}
                    className="custom-scrollbar w-full resize-y rounded-md border border-[color:var(--gov-border)] bg-[#081b35] p-3 font-mono text-xs leading-relaxed text-[var(--gov-text-primary)] focus:border-[var(--gov-focus)] focus:outline-none"
                  />
                </div>
              ) : (
                <div className="space-y-4 text-[13px]">
                  <div className="stat-grid-4 grid grid-cols-4 gap-px overflow-hidden rounded-md bg-[color:var(--gov-border)]">
                    <div className="flex flex-col items-center justify-center bg-[var(--gov-bg-panel)] px-2.5 py-2.5 text-center">
                      <span className={`font-mono text-base font-semibold tabular-nums ${KPI_TONE[hasRedQueue ? 'danger' : 'normal']}`}>
                        {overview.totalWaiting}
                        <span className="ml-0.5 font-sans text-xs font-normal text-[var(--gov-text-muted)]">人</span>
                      </span>
                      <span className="mt-0.5 text-xs text-[var(--gov-text-secondary)]">正在排队</span>
                      <span className="mt-1 max-w-full truncate text-[11px] tabular-nums text-[var(--gov-text-muted)]">
                        {overview.longestQueue
                          ? overview.longestQueue.openWindows <= 0
                            ? `${overview.longestQueue.business} 未开窗`
                            : Number.isFinite(overview.longestQueue.wait)
                              ? `${overview.longestQueue.business} ${overview.longestQueue.wait}分`
                              : `${overview.longestQueue.business} 超限`
                          : '无排队'}
                      </span>
                    </div>

                    <div className="flex flex-col items-center justify-center bg-[var(--gov-bg-panel)] px-2.5 py-2.5 text-center">
                      <span className={`font-mono text-base font-semibold tabular-nums ${KPI_TONE[windowTone]}`}>
                        {load.open}/{load.total}
                        <span className="ml-0.5 font-sans text-xs font-normal text-[var(--gov-text-muted)]">个</span>
                      </span>
                      <span className="mt-0.5 text-xs text-[var(--gov-text-secondary)]">窗口开放</span>
                      <span className="mt-1 max-w-full truncate text-[11px] tabular-nums text-[var(--gov-text-muted)]">
                        空闲 {load.idle} · 停办 {load.closed}
                        {load.overtime > 0 && <span className="text-[var(--gov-warning)]"> · 超时 {load.overtime}</span>}
                      </span>
                    </div>

                    <div className="flex flex-col items-center justify-center bg-[var(--gov-bg-panel)] px-2.5 py-2.5 text-center">
                      <span className={`font-mono text-base font-semibold tabular-nums ${KPI_TONE[alertTone]}`}>
                        {overview.pendingAlertCount}
                        <span className="ml-0.5 font-sans text-xs font-normal text-[var(--gov-text-muted)]">条</span>
                      </span>
                      <span className="mt-0.5 text-xs text-[var(--gov-text-secondary)]">待确认预警</span>
                      <span className="mt-1 max-w-full truncate text-[11px] tabular-nums text-[var(--gov-text-muted)]">
                        紧急 {overview.redAlertCount} · 已知悉 {overview.reviewedAlertCount}
                      </span>
                    </div>

                    <div className="flex flex-col items-center justify-center bg-[var(--gov-bg-panel)] px-2.5 py-2.5 text-center">
                      <span
                        className={`font-mono text-base font-semibold tabular-nums ${
                          KPI_TONE[overview.deviceOnlineRate !== null && overview.deviceOnlineRate < 95 ? 'danger' : 'normal']
                        }`}
                      >
                        {overview.deviceOnlineRate !== null ? `${overview.deviceOnlineRate}` : '—'}
                        {overview.deviceOnlineRate !== null && (
                          <span className="ml-0.5 font-sans text-xs font-normal text-[var(--gov-text-muted)]">%</span>
                        )}
                      </span>
                      <span className="mt-0.5 text-xs text-[var(--gov-text-secondary)]">设备在线率</span>
                      <span className="mt-1 max-w-full truncate text-[11px] tabular-nums text-[var(--gov-text-muted)]">
                        {totalDevices > 0 ? `${overview.onlineDeviceCount}/${totalDevices} 台在线` : '暂无设备监测数据'}
                      </span>
                    </div>
                  </div>

                  <section>
                    <div className="mb-2 flex items-baseline justify-between">
                      <h4 className="font-semibold text-[var(--gov-text-primary)]">重点队列与增窗测算</h4>
                      <span className="text-xs tabular-nums text-[var(--gov-text-muted)]">
                        {briefing.congestedQueues.length > 0 ? `${briefing.congestedQueues.length} 项预警 · 竖线 45分红线` : '队列平稳'}
                      </span>
                    </div>
                    {briefing.congestedQueues.length === 0 ? (
                      <p className="rounded-md border border-[color:var(--gov-border)] px-3 py-2 text-xs text-[var(--gov-text-muted)]">
                        当前各业务队列运行平稳，无积压预警。
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {briefing.congestedQueues.map(plan => {
                          const isRed = plan.level === 'red';
                          const waitChip =
                            plan.openWindows <= 0
                              ? '未开窗'
                              : Number.isFinite(plan.currentWait)
                                ? `${plan.currentWait}分`
                                : '超限';
                          const barColor = isRed ? 'var(--gov-danger)' : 'var(--gov-warning)';
                          const barWidth =
                            plan.openWindows <= 0 || !Number.isFinite(plan.currentWait)
                              ? 100
                              : Math.min(100, Math.max(8, Math.round((plan.currentWait / maxFiniteWait) * 100)));
                          const extraNeeded = isRed ? plan.extraWindowsForYellowWait : plan.extraWindowsForNormalWait;
                          const targetThreshold = isRed ? QUEUE_THRESHOLDS.redMinutes : QUEUE_THRESHOLDS.yellowMinutes;
                          const hasActionChips =
                            plan.idleCandidates.length > 0 ||
                            plan.recallCandidates.length > 0 ||
                            plan.overtimeWindows.length > 0 ||
                            plan.accessIncomplete;

                          return (
                            <button
                              key={plan.business}
                              type="button"
                              onClick={() => onFocusBusiness(plan.business)}
                              aria-label={`定位 ${plan.business} 窗口，${plan.waiting} 人排队，${plan.openWindows} 窗，${waitChip}`}
                              className="group gov-btn block w-full rounded-md border border-[color:var(--gov-border)] bg-[var(--gov-bg-panel)] px-3 py-2.5 text-left hover:border-[var(--gov-focus)] hover:bg-[#183452]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span
                                    className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium leading-none"
                                    style={{
                                      color: barColor,
                                      backgroundColor: isRed ? 'rgba(255,145,134,0.14)' : 'rgba(240,185,90,0.14)',
                                    }}
                                  >
                                    {isRed ? '红' : '黄'}
                                  </span>
                                  <span className="truncate font-medium text-[var(--gov-text-primary)]">{plan.business}</span>
                                </div>
                                <div className="flex shrink-0 items-center gap-2 font-mono text-xs tabular-nums">
                                  <span className="text-[var(--gov-text-secondary)]">
                                    {plan.waiting}人 · {plan.openWindows}窗
                                  </span>
                                  <span className="font-semibold" style={{ color: barColor }}>
                                    {waitChip}
                                  </span>
                                  <ChevronRight
                                    size={14}
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                    className="text-[var(--gov-text-muted)] group-hover:text-[var(--gov-text-primary)]"
                                  />
                                </div>
                              </div>

                              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                                <div
                                  aria-hidden="true"
                                  className="relative h-1.5 min-w-[96px] flex-1 overflow-hidden rounded-sm bg-[rgba(120,175,235,0.14)]"
                                >
                                  <div
                                    className="h-full rounded-sm"
                                    style={{ width: `${barWidth}%`, backgroundColor: barColor }}
                                  />
                                  <span
                                    className="absolute inset-y-0 w-px bg-[rgba(242,247,253,0.45)]"
                                    style={{ left: `${redlinePercent}%` }}
                                  />
                                </div>

                                <div className="flex shrink-0 flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums">
                                  <span className="rounded bg-[rgba(120,175,235,0.12)] px-1.5 py-0.5 text-[var(--gov-text-secondary)]">
                                    {plan.waitWithOneMore !== null && Number.isFinite(plan.waitWithOneMore)
                                      ? `+1窗 → ${plan.waitWithOneMore}分`
                                      : '+1窗 超限'}
                                  </span>
                                  {extraNeeded !== null && extraNeeded > 0 ? (
                                    <span
                                      className="rounded border border-[color:var(--gov-border)] px-1.5 py-0.5 text-[var(--gov-text-muted)]"
                                      title={`压至 ${targetThreshold} 分钟内需增开 ${extraNeeded} 窗`}
                                    >
                                      达标 +{extraNeeded}窗
                                    </span>
                                  ) : extraNeeded === null && plan.waiting > 0 ? (
                                    <span className="rounded border border-[color:var(--gov-border)] px-1.5 py-0.5 text-[var(--gov-text-muted)]">
                                      增窗超限
                                    </span>
                                  ) : null}
                                </div>
                              </div>

                              {hasActionChips && (
                                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                                  {plan.idleCandidates.map(w => (
                                    <span
                                      key={`brief-idle-${w.id}`}
                                      className="rounded border border-[color:var(--gov-border-strong)] px-1.5 py-0.5 text-[var(--gov-text-primary)]"
                                    >
                                      分流 {w.id}号
                                    </span>
                                  ))}
                                  {plan.recallCandidates.map(w => (
                                    <span
                                      key={`brief-recall-${w.id}`}
                                      className="rounded border border-[color:var(--gov-border)] px-1.5 py-0.5 text-[var(--gov-text-secondary)]"
                                    >
                                      复开 {w.id}号 · {w.status === 'paused' ? '暂停' : '离席'}
                                    </span>
                                  ))}
                                  {plan.overtimeWindows.map(w => (
                                    <span
                                      key={`brief-ot-${w.id}`}
                                      className="rounded bg-[rgba(240,185,90,0.12)] px-1.5 py-0.5 font-mono tabular-nums text-[var(--gov-warning)]"
                                    >
                                      超时 {w.id}号({w.elapsed}分)
                                    </span>
                                  ))}
                                  {plan.idleCandidates.length === 0 &&
                                    plan.recallCandidates.length === 0 &&
                                    plan.accessIncomplete && (
                                      <span className="text-[var(--gov-warning)]">授权待核实</span>
                                    )}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  <section className="grid grid-cols-1 gap-3 min-[640px]:grid-cols-2">
                    <div className="rounded-md border border-[color:var(--gov-border)] bg-[var(--gov-bg-panel)] p-3">
                      <div className="mb-2 flex items-baseline justify-between">
                        <h4 className="font-semibold text-[var(--gov-text-primary)]">异常设备</h4>
                        <button
                          type="button"
                          onClick={() => onOpenDevice()}
                          className="gov-btn text-xs text-[var(--gov-text-muted)] hover:text-[var(--gov-text-primary)] hover:underline"
                        >
                          查看全部设备
                        </button>
                      </div>
                      {totalDevices === 0 ? (
                        <p className="text-xs text-[var(--gov-text-muted)]">暂无设备监测数据</p>
                      ) : briefing.abnormalDevices.length === 0 ? (
                        <p className="text-xs text-[var(--gov-text-muted)]">全部设备在线</p>
                      ) : (
                        <ul className="space-y-1 text-xs">
                          {briefing.abnormalDevices.map(dev => (
                            <li key={dev.name}>
                              <button
                                type="button"
                                onClick={() => onOpenDevice(dev.name)}
                                className="group gov-btn flex min-h-8 w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left hover:bg-[#183452]"
                              >
                                <span className="min-w-0 truncate text-[var(--gov-text-primary)]">
                                  {dev.name}
                                  <span className={`ml-2 font-mono tabular-nums ${dev.status === 'fault' ? 'text-[var(--gov-danger)]' : 'text-[var(--gov-warning)]'}`}>
                                    {dev.status === 'fault' ? '故障' : '离线'}
                                    {dev.offlineMinutes != null ? ` ${dev.offlineMinutes}分` : ''}
                                  </span>
                                </span>
                                <span className="flex shrink-0 items-center gap-1">
                                  <span className={dev.order ? 'text-[var(--gov-text-muted)]' : 'text-[var(--gov-danger)]'}>
                                    {dev.order?.status ?? '待派单'}
                                  </span>
                                  <ChevronRight
                                    size={13}
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                    className="text-[var(--gov-text-muted)] group-hover:text-[var(--gov-text-primary)]"
                                  />
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-md border border-[color:var(--gov-border)] bg-[var(--gov-bg-panel)] p-3">
                      <div className="mb-2 flex items-baseline justify-between">
                        <h4 className="font-semibold text-[var(--gov-text-primary)]">超期 / 临期承诺件</h4>
                        <span className="text-xs tabular-nums text-[var(--gov-text-muted)]">{briefing.overdueItems.length} 件</span>
                      </div>
                      {briefing.overdueItems.length === 0 ? (
                        <p className="text-xs text-[var(--gov-text-muted)]">无超期与临期办件</p>
                      ) : (
                        <ul className="space-y-1 text-xs">
                          {briefing.overdueItems.map(item => (
                            <li key={item.id}>
                              <button
                                type="button"
                                onClick={() => onOpenOverdue(item.id)}
                                className="group gov-btn flex min-h-8 w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left hover:bg-[#183452]"
                              >
                                <span className="min-w-0 truncate text-[var(--gov-text-primary)]">
                                  {item.item}
                                  {item.urged ? '（已督办）' : ''}
                                </span>
                                <span className="flex shrink-0 items-center gap-1">
                                  <span className={`tabular-nums ${item.level === 'overdue' ? 'text-[var(--gov-danger)]' : 'text-[var(--gov-text-secondary)]'}`}>
                                    {item.deadlineText}
                                  </span>
                                  <ChevronRight
                                    size={13}
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                    className="text-[var(--gov-text-muted)] group-hover:text-[var(--gov-text-primary)]"
                                  />
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </section>

                  {includeSites && (
                    <section>
                      <div className="mb-1.5 flex items-baseline justify-between">
                        <h4 className="font-semibold text-[var(--gov-text-primary)]">全市积压 / 繁忙网点</h4>
                        <span className="text-xs tabular-nums text-[var(--gov-text-muted)]">
                          {briefing.meta.sitesAvailable ? `${briefing.abnormalSites.length} 个网点` : '暂不可用'}
                        </span>
                      </div>
                      {!briefing.meta.sitesAvailable ? (
                        <p className="text-xs text-[var(--gov-warning)]">全市网点数据暂不可用</p>
                      ) : briefing.abnormalSites.length === 0 ? (
                        <p className="text-xs text-[var(--gov-text-muted)]">全市各网点运行正常</p>
                      ) : (
                        <div className="divide-y divide-[color:var(--gov-border)] rounded-md border border-[color:var(--gov-border)] bg-[var(--gov-bg-panel)] text-xs">
                          {briefing.abnormalSites.map(site => {
                            const isAlert = site.status === 'alert';
                            const barPct = Math.min(100, Math.max(8, Math.round((site.waiting / maxSiteWait) * 100)));
                            return (
                              <button
                                key={site.name}
                                type="button"
                                onClick={() => onOpenSite(site.name)}
                                className="group gov-btn flex min-h-9 w-full flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-[#183452]"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className={isAlert ? 'font-medium text-[var(--gov-danger)]' : 'text-[var(--gov-text-muted)]'}>
                                    {isAlert ? '积压' : '繁忙'}
                                  </span>
                                  <span className="truncate text-[var(--gov-text-primary)]">{site.name}</span>
                                </div>
                                <div className="flex shrink-0 items-center gap-3 font-mono tabular-nums text-[var(--gov-text-secondary)]">
                                  <div
                                    aria-hidden="true"
                                    className="hidden h-1 w-14 overflow-hidden rounded-sm bg-[rgba(120,175,235,0.14)] min-[560px]:block"
                                  >
                                    <div
                                      className="h-full rounded-sm"
                                      style={{
                                        width: `${barPct}%`,
                                        backgroundColor: isAlert ? 'var(--gov-danger)' : '#55a6e8',
                                      }}
                                    />
                                  </div>
                                  <span className={isAlert ? 'font-medium text-[var(--gov-danger)]' : 'text-[var(--gov-text-primary)]'}>
                                    {site.waiting}人
                                  </span>
                                  {site.openWindows != null && site.totalWindows != null && (
                                    <span className="text-[var(--gov-text-muted)]">{site.openWindows}/{site.totalWindows}窗</span>
                                  )}
                                  {site.dutyPhone && <span className="hidden text-[var(--gov-text-muted)] min-[480px]:inline">{site.dutyPhone}</span>}
                                  <ChevronRight
                                    size={13}
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                    className="text-[var(--gov-text-muted)] group-hover:text-[var(--gov-text-primary)]"
                                  />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  )}

                  {includeHistory && (
                    <section>
                      <div className="mb-1.5 flex items-baseline justify-between">
                        <h4 className="font-semibold text-[var(--gov-text-primary)]">本次值班处置记录</h4>
                        <span className="text-xs text-[var(--gov-text-muted)]">
                          {briefing.meta.isSnapshot ? '仅本页内存保留' : '仅当前标签页会话保留'}
                        </span>
                      </div>
                      {briefing.disposalLog.length === 0 ? (
                        <p className="rounded-md border border-[color:var(--gov-border)] px-3 py-2 text-xs text-[var(--gov-text-muted)]">
                          本次值班尚未记录预警知悉、恢复或督办操作。
                        </p>
                      ) : (
                        <div className="divide-y divide-[color:var(--gov-border)] rounded-md border border-[color:var(--gov-border)] bg-[var(--gov-bg-panel)] text-xs">
                          {briefing.disposalLog.slice(0, 10).map(log => (
                            <div key={log.id} className="flex items-baseline justify-between gap-2 px-3 py-1.5">
                              <span className="min-w-0 truncate text-[var(--gov-text-secondary)]">
                                <span className="mr-1.5 text-[var(--gov-text-muted)]">[{ACTION_LABEL[log.action]}]</span>
                                <span className="mr-1 text-[var(--gov-text-muted)]">{log.source}</span>
                                {log.message}
                              </span>
                              <span className="shrink-0 font-mono tabular-nums text-[var(--gov-text-muted)]">{log.time}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  )}
                </div>
              )}
            </>
          );
        })()}
      </QueryState>
    </Modal>
  );
}
