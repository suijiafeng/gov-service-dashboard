import { useState, useEffect } from 'react';
import { ClipboardList, MonitorCog, Presentation } from 'lucide-react';
import { useSnapshot } from '../hooks/SnapshotProvider';
import { useAnnouncement } from '../hooks/useData';
import type { AlertState } from '../hooks/useAlerts';
import { estimateWaitMinutes } from '../utils/alertEngine';
import { isWindowOvertime } from '../utils/dispatchPlanner';
import type { DashboardMode } from '../App';

interface HeaderProps {
  mode: DashboardMode;
  alerts: AlertState;
  onToggleMode: () => void;
  onOpenBrief: () => void;
}

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

function formatClock(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function Header({ mode, alerts, onToggleMode, onOpenBrief }: HeaderProps) {
  const [time, setTime] = useState(new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const source = useSnapshot();
  const announcement = useAnnouncement();
  const [fullscreenError, setFullscreenError] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 双击标题切换全屏（挂墙大屏部署时使用）
  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      setFullscreenError(false);
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setFullscreenError(true);
    }
  };

  const dispatch = mode === 'dispatch';
  const switchLabel = dispatch ? '切换到汇报模式' : '切换到调度模式';
  const query = dispatch ? alerts : announcement;
  const first = alerts.queues.find(q => q.waiting > 0);
  const longest = first && estimateWaitMinutes(first);
  const urgent = alerts.pending.filter(a => a.level === 'red').length;
  const overtimeCount = alerts.windowQuery.data.filter(isWindowOvertime).length;

  return (
    <header className="flex flex-col gap-2 border-b border-[color:var(--gov-border)] px-3 py-2.5 min-[1101px]:px-5">
      <div className="flex flex-col gap-2 min-[1101px]:flex-row min-[1101px]:items-start min-[1101px]:justify-between min-[1101px]:gap-3">
        <div
          className="min-w-0 cursor-pointer select-none"
          onDoubleClick={toggleFullscreen}
          title={isFullscreen ? '双击退出全屏' : '双击进入全屏'}
        >
          <h1 className="text-lg font-semibold leading-snug tracking-normal text-[var(--gov-text-primary)] min-[1101px]:truncate min-[1101px]:text-[22px]">
            杭州市政务服务中心 · {dispatch ? '大厅调度' : '运行汇报'}
          </h1>
          <p className="mt-0.5 text-[13px] leading-snug tracking-normal text-[var(--gov-text-muted)] min-[1101px]:truncate">
            市民中心主厅 · {source
              ? <time className="whitespace-nowrap" dateTime={new Date(source.generatedAt).toISOString()}>
                  更新于 {formatClock(new Date(source.generatedAt)).slice(-8)}
                </time>
              : '模拟数据'}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 min-[1101px]:shrink-0 min-[1101px]:gap-3">
          <div className="flex items-center gap-2">
            {dispatch && (
              <button
                type="button"
                onClick={onOpenBrief}
                className="gov-btn inline-flex items-center gap-1.5 rounded-md border border-[color:var(--gov-border-strong)] bg-[rgba(12,35,68,0.65)] px-2.5 py-1 text-[13px] text-[var(--gov-text-primary)] hover:border-[#4fc3f7] hover:bg-[rgba(20,54,96,0.9)]"
              >
                <ClipboardList size={15} strokeWidth={1.75} />
                <span>值班简报</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleMode}
              aria-label={switchLabel}
              className="gov-btn inline-flex items-center gap-1.5 rounded-md border border-[#2563a8] bg-[rgba(12,35,68,0.85)] px-2.5 py-1 text-[13px] text-[#81d4fa] hover:border-[#4fc3f7] hover:text-white"
            >
              {mode === 'dispatch'
                ? <Presentation size={16} strokeWidth={1.75} />
                : <MonitorCog size={16} strokeWidth={1.75} />}
              <span>{switchLabel}</span>
            </button>
          </div>
          <div className="flex items-baseline gap-2 leading-tight min-[1101px]:block min-[1101px]:text-right">
            <div className="font-mono text-[13px] tabular-nums text-[#64b5f6]">{formatClock(time)}</div>
            <div className="text-xs text-[var(--gov-text-muted)]">{WEEKDAYS[time.getDay()]}</div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[13px] tabular-nums">
        {query.loading ? (
          <span role="status">{dispatch ? '正在读取大厅数据' : '正在读取公告'}</span>
        ) : query.error ? (
          <button type="button" className="gov-btn text-[var(--gov-danger)]" onClick={query.retry}>
            {dispatch ? '重新加载大厅数据' : '重新加载公告'}
          </button>
        ) : dispatch ? (
          <div className="hall-shift">
            <span>正在排队 <strong>{alerts.queues.reduce((total, q) => total + q.waiting, 0)}</strong> 人</span>
            <span>空闲窗口 <strong>{alerts.windowQuery.data.filter(w => w.status === 'idle').length}</strong> 个</span>
            {overtimeCount > 0 && (
              <span className="hall-shift-warn">办理超时 <strong>{overtimeCount}</strong> 窗</span>
            )}
            {first && <span>
              {first.openWindows <= 0 ? '尚未开窗' : '预计等候最久'}
              <b>{first.type}</b>
              {first.openWindows > 0 && (Number.isFinite(longest)
                ? <>约 <strong>{longest}</strong> 分钟</>
                : '超出可估算范围')}
            </span>}
            <span role="status">待确认预警 <strong>{alerts.pending.length}</strong> 条
              {urgent > 0 && <span className="ml-2 text-[var(--gov-danger)]">紧急 {urgent} 条</span>}
            </span>
          </div>
        ) : <span>{announcement.data || '暂无公告'}</span>}
        {fullscreenError && <span role="alert">无法切换全屏，请检查浏览器设置</span>}
      </div>
    </header>
  );
}
