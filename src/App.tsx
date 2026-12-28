import { useCallback, useEffect, useState } from 'react';
import autofit from 'autofit.js';
import { Header } from './components/Header';
import { LeftPanel } from './components/LeftPanel';
import { CenterPanel } from './components/CenterPanel';
import { RightPanel } from './components/RightPanel';
import { DispatchPanel } from './components/DispatchPanel';
import { EfficiencyPanel } from './components/EfficiencyPanel';
import { DeviceModal } from './components/DeviceModal';
import { ShiftBriefModal } from './components/ShiftBriefModal';
import { useUnscaledLayout } from './hooks/usePhoneLayout';
import { useAcknowledgements, useAlerts } from './hooks/useAlerts';
import { SnapshotProvider } from './hooks/SnapshotProvider';

// 调度模式：值班长日常运营指挥；汇报模式：领导视察 / 上级检查展示
export type DashboardMode = 'dispatch' | 'report';

// 单槽位弹窗状态，编译期杜绝弹窗嵌套或堆叠。
type ActiveModal =
  | null
  | { kind: 'window'; id: string }
  | { kind: 'site'; name: string }
  | { kind: 'device'; focusDevice: string | null }
  | { kind: 'overdue'; id: string }
  | { kind: 'brief' };

export function App() {
  const [mode, setMode] = useState<DashboardMode>('dispatch');
  const acknowledgements = useAcknowledgements();
  return (
    <SnapshotProvider>
      <Dashboard mode={mode} onToggleMode={() => setMode(m => m === 'dispatch' ? 'report' : 'dispatch')}
        acknowledgements={acknowledgements} />
    </SnapshotProvider>
  );
}

function Dashboard({ mode, onToggleMode, acknowledgements }: {
  mode: DashboardMode;
  onToggleMode: () => void;
  acknowledgements: ReturnType<typeof useAcknowledgements>;
}) {
  const alerts = useAlerts(acknowledgements);
  const [focusBusiness, setFocusBusiness] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const unscaled = useUnscaledLayout();

  // 笔记本、平板和手机使用流式布局，保留文字与按钮的尺寸。
  useEffect(() => {
    if (unscaled) return;
    autofit.init({
      el: 'body',
      dw: 1920,
      dh: 1080,
      resize: true,
    });

    return () => {
      autofit.off();
    };
  }, [unscaled]);

  const openWindow = useCallback((id: string | null) => {
    setActiveModal(id ? { kind: 'window', id } : null);
  }, []);

  const openSite = useCallback((name: string | null) => {
    setActiveModal(name ? { kind: 'site', name } : null);
  }, []);

  const openOverdue = useCallback((id: string | null) => {
    setActiveModal(id ? { kind: 'overdue', id } : null);
  }, []);

  const openDevice = useCallback((deviceName?: string) => {
    setActiveModal({ kind: 'device', focusDevice: deviceName ?? null });
  }, []);

  const openBrief = useCallback(() => {
    setActiveModal({ kind: 'brief' });
  }, []);

  const closeModal = useCallback(() => {
    setActiveModal(null);
  }, []);

  const selectedWindow = activeModal?.kind === 'window' ? activeModal.id : null;
  const selectedSite = activeModal?.kind === 'site' ? activeModal.name : null;
  const selectedOverdue = activeModal?.kind === 'overdue' ? activeModal.id : null;

  return (
    <div
      className="dashboard relative overflow-hidden bg-[#07182f] font-sans text-[#c9daee] antialiased"
      style={{ width: '100%', height: '100%' }}
    >
      <div className="dash-shell relative z-10 flex flex-col" style={{ width: '100%', height: '100%' }}>
        <Header
          mode={mode}
          alerts={alerts}
          onOpenBrief={openBrief}
          onToggleMode={() => {
            setFocusBusiness(null);
            setActiveModal(null);
            onToggleMode();
          }}
        />

        <main
          className="dash-main flex overflow-hidden"
          style={{
            flex: 1,
            padding: '12px 16px 16px 16px',
            gap: '12px',
          }}
        >
          {mode === 'dispatch' ? (
            <DispatchPanel
              alerts={alerts}
              focusBusiness={focusBusiness}
              setFocusBusiness={setFocusBusiness}
              selectedWindow={selectedWindow}
              setSelectedWindow={openWindow}
              onOpenOverdue={openOverdue}
              onOpenDevice={name => openDevice(name)}
            />
          ) : (
            <LeftPanel />
          )}

          <div className="center-slot" style={{ flex: 1, height: '100%', minWidth: 0 }}>
            <CenterPanel
              mode={mode}
              deviceQuery={alerts.deviceQuery}
              selectedSite={selectedSite}
              setSelectedSite={openSite}
              onOpenDevice={openDevice}
            />
          </div>

          {mode === 'dispatch' ? (
            <EfficiencyPanel
              overdueQuery={alerts.overdueQuery}
              selectedOverdue={selectedOverdue}
              setSelectedOverdue={openOverdue}
              urged={alerts.urged}
              onUrgeOverdue={alerts.markUrged}
            />
          ) : (
            <RightPanel />
          )}
        </main>
      </div>

      {mode === 'dispatch' && activeModal?.kind === 'device' && (
        <DeviceModal
          deviceQuery={alerts.deviceQuery}
          focusDevice={activeModal.focusDevice}
          onClose={closeModal}
        />
      )}

      {mode === 'dispatch' && activeModal?.kind === 'brief' && (
        <ShiftBriefModal
          alerts={alerts}
          urgedIds={alerts.urged}
          onClose={closeModal}
          onFocusBusiness={business => {
            closeModal();
            setFocusBusiness(business);
          }}
          onOpenDevice={openDevice}
          onOpenOverdue={id => openOverdue(id)}
          onOpenSite={name => openSite(name)}
        />
      )}
    </div>
  );
}
