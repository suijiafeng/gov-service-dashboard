import { useEffect, useState } from 'react';
import autofit from 'autofit.js';
import { Header } from './components/Header';
import { LeftPanel } from './components/LeftPanel';
import { CenterPanel } from './components/CenterPanel';
import { RightPanel } from './components/RightPanel';
import { DispatchPanel } from './components/DispatchPanel';
import { EfficiencyPanel } from './components/EfficiencyPanel';
import { useUnscaledLayout } from './hooks/usePhoneLayout';
import { useAcknowledgements, useAlerts } from './hooks/useAlerts';
import { SnapshotProvider } from './hooks/SnapshotProvider';

// 调度模式：值班长日常运营指挥；汇报模式：领导视察 / 上级检查展示
export type DashboardMode = 'dispatch' | 'report';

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
  const [selectedOverdue, setSelectedOverdue] = useState<string | null>(null);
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

  return (
    <div
      className="dashboard relative overflow-hidden bg-[#07182f] font-sans text-[#c9daee] antialiased"
      style={{ width: '100%', height: '100%' }}
    >
      <div className="dash-shell relative z-10 flex flex-col" style={{ width: '100%', height: '100%' }}>
        <Header mode={mode} alerts={alerts} onToggleMode={() => {
          setSelectedOverdue(null);
          onToggleMode();
        }} />

        <main
          className="dash-main flex overflow-hidden"
          style={{
            flex: 1,
            padding: '12px 16px 16px 16px',
            gap: '12px',
          }}
        >
          {mode === 'dispatch' ? <DispatchPanel alerts={alerts} onOpenOverdue={setSelectedOverdue} /> : <LeftPanel />}

          <div className="center-slot" style={{ flex: 1, height: '100%', minWidth: 0 }}>
            <CenterPanel mode={mode} deviceQuery={alerts.deviceQuery} />
          </div>

          {mode === 'dispatch' ? <EfficiencyPanel
            overdueQuery={alerts.overdueQuery}
            selectedOverdue={selectedOverdue}
            setSelectedOverdue={setSelectedOverdue}
          /> : <RightPanel />}
        </main>
      </div>
    </div>
  );
}
