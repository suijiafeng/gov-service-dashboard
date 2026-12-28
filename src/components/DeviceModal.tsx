import { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal';
import { QueryState } from './QueryState';
import type { useDeviceStats } from '../hooks/useData';
import { currentDeviceOrder } from '../utils/alertEngine';

type DeviceFilter = 'all' | 'abnormal' | 'online';

interface DeviceModalProps {
  deviceQuery: ReturnType<typeof useDeviceStats>;
  focusDevice: string | null;
  onClose: () => void;
}

const DEVICE_STATUS_META = {
  online: { label: '在线', color: 'var(--gov-text-muted)' },
  offline: { label: '离线', color: 'var(--gov-warning)' },
  fault: { label: '故障', color: 'var(--gov-danger)' },
} as const;

const TILE_TONE = {
  normal: 'text-[var(--gov-text-primary)]',
  warning: 'text-[var(--gov-warning)]',
  danger: 'text-[var(--gov-danger)]',
} as const;

const CLOSED_ORDER_STATUS = new Set(['已完成', '已关闭', '已取消', '已结单']);

export function DeviceModal({ deviceQuery, focusDevice, onClose }: DeviceModalProps) {
  const { devices, workOrders } = deviceQuery.data;
  const [filter, setFilter] = useState<DeviceFilter>('all');
  const listRef = useRef<HTMLDivElement>(null);

  const onlineCount = devices.filter(d => d.status === 'online').length;
  const offlineCount = devices.filter(d => d.status === 'offline').length;
  const faultCount = devices.filter(d => d.status === 'fault').length;
  const abnormalCount = offlineCount + faultCount;
  const onlineRate = devices.length > 0 ? Math.round((onlineCount / devices.length) * 1000) / 10 : null;

  const sortedDevices = [...devices].sort((a, b) => {
    const rank = { fault: 0, offline: 1, online: 2 };
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
    return (b.offlineMinutes ?? 0) - (a.offlineMinutes ?? 0) || a.name.localeCompare(b.name, 'zh-CN');
  });

  const visibleDevices = sortedDevices.filter(d => {
    if (filter === 'abnormal') return d.status !== 'online';
    if (filter === 'online') return d.status === 'online';
    return true;
  });

  useEffect(() => {
    if (!focusDevice || deviceQuery.loading || deviceQuery.error) return;
    const target = listRef.current?.querySelector<HTMLElement>(`[data-device-name="${CSS.escape(focusDevice)}"]`);
    target?.scrollIntoView({ block: 'nearest' });
  }, [focusDevice, deviceQuery.loading, deviceQuery.error, filter]);

  return (
    <Modal
      title="设备运行与运维工单"
      subtitle={focusDevice ? `定位：${focusDevice}` : `共 ${devices.length} 台`}
      onClose={onClose}
      width={620}
    >
      <QueryState query={deviceQuery} variant="detail" ignoreEmpty>
        <div className="stat-grid-4 mb-3 grid grid-cols-4 gap-px overflow-hidden rounded-md bg-[color:var(--gov-border)]">
          {([
            {
              label: '设备在线率',
              value: onlineRate !== null ? `${onlineRate}` : '—',
              unit: onlineRate !== null ? '%' : '',
              tone: onlineRate !== null && onlineRate < 95 ? 'danger' : 'normal',
            },
            { label: '在线设备', value: String(onlineCount), unit: '台', tone: 'normal' },
            { label: '离线设备', value: String(offlineCount), unit: '台', tone: offlineCount > 0 ? 'warning' : 'normal' },
            { label: '故障设备', value: String(faultCount), unit: '台', tone: faultCount > 0 ? 'danger' : 'normal' },
          ] as const).map(tile => (
            <div key={tile.label} className="flex flex-col items-center justify-center bg-[var(--gov-bg-panel)] px-2 py-2">
              <span className={`font-mono text-base tabular-nums ${TILE_TONE[tile.tone]}`}>
                {tile.value}
                {tile.unit ? <span className="ml-1 font-sans text-xs text-[var(--gov-text-muted)]">{tile.unit}</span> : null}
              </span>
              <span className="mt-0.5 text-xs text-[var(--gov-text-secondary)]">{tile.label}</span>
            </div>
          ))}
        </div>

        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs tabular-nums">
          {([
            { id: 'all', label: `全部 ${devices.length}` },
            { id: 'abnormal', label: `异常 ${abnormalCount}` },
            { id: 'online', label: `在线 ${onlineCount}` },
          ] as const).map(tab => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className="gov-btn min-h-7 rounded-md border border-[color:var(--gov-border)] px-2.5 text-xs text-[var(--gov-text-muted)] hover:bg-[rgba(120,175,235,0.1)] aria-pressed:border-[var(--gov-link)] aria-pressed:bg-[rgba(120,175,235,0.16)] aria-pressed:text-[var(--gov-text-primary)]"
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div ref={listRef} className="space-y-1.5">
          {visibleDevices.length === 0 ? (
            <div className="rounded-md border border-[color:var(--gov-border)] py-5 text-center text-[13px] text-[var(--gov-text-muted)]">
              {devices.length === 0
                ? '暂无设备监测数据'
                : filter === 'abnormal'
                  ? '当前全部设备在线'
                  : '暂无在线设备'}
            </div>
          ) : (
            visibleDevices.map(dev => {
              const meta = DEVICE_STATUS_META[dev.status];
              const order = currentDeviceOrder(workOrders, dev.name);
              const highlighted = focusDevice === dev.name;
              const showType = Boolean(dev.type) && !dev.name.includes(dev.type);
              return (
                <div
                  key={dev.name}
                  data-device-name={dev.name}
                  className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-[13px] ${
                    highlighted
                      ? 'border-[var(--gov-focus)] bg-[rgba(120,175,235,0.16)]'
                      : 'border-[color:var(--gov-border)] bg-[var(--gov-bg-panel)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[var(--gov-text-primary)]">{dev.name}</span>
                      {showType && <span className="text-xs text-[var(--gov-text-muted)]">{dev.type}</span>}
                      <span className="text-xs tabular-nums" style={{ color: meta.color }}>
                        {meta.label}
                        {dev.status !== 'online' && dev.offlineMinutes != null ? ` ${dev.offlineMinutes} 分钟` : ''}
                      </span>
                    </div>
                  </div>
                  {dev.status !== 'online' && (
                    <div className="text-right text-xs tabular-nums">
                      {order ? (
                        <span className="text-[var(--gov-text-secondary)]">
                          {order.status} · <span className="font-mono text-[var(--gov-text-primary)]">{order.id}</span>
                          {order.time ? <span className="ml-1.5 font-mono text-[var(--gov-text-muted)]">{order.time}</span> : null}
                        </span>
                      ) : (
                        <span className="text-[var(--gov-danger)]">待派运维工单</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="mt-4 border-t border-[color:var(--gov-border)] pt-3">
          <div className="mb-2 flex items-baseline justify-between text-[13px]">
            <span className="font-medium text-[var(--gov-text-primary)]">运维工单记录</span>
            <span className="text-xs tabular-nums text-[var(--gov-text-muted)]">共 {workOrders.length} 条</span>
          </div>
          {workOrders.length === 0 ? (
            <p className="text-xs text-[var(--gov-text-muted)]">当前无运维工单</p>
          ) : (
            <div className="divide-y divide-[color:var(--gov-border)] rounded-md border border-[color:var(--gov-border)] bg-[var(--gov-bg-panel)]">
              {workOrders.map((order, index) => {
                const closed = CLOSED_ORDER_STATUS.has(order.status);
                return (
                  <div key={`${order.id}-${order.device}-${index}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono tabular-nums text-[var(--gov-text-primary)]">{order.id}</span>
                      <span className="truncate text-[var(--gov-text-secondary)]">{order.device}</span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className={closed ? 'text-[var(--gov-text-muted)]' : 'text-[var(--gov-text-secondary)]'}>{order.status}</span>
                      <span className="font-mono text-[var(--gov-text-muted)]">{order.time}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </QueryState>
    </Modal>
  );
}
