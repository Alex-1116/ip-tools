import { useState, useEffect, useCallback } from 'react';
import type {
  NetworkMonitorData,
  NetworkEvent,
  MonitorSettings,
  MonitorStats,
  FloatingWindowConfig
} from '../../../shared/types';

type TimeRange = 1 | 5 | 15;
type TabType = 'chart' | 'events' | 'settings';

export default function NetworkMonitor() {
  const [isRunning, setIsRunning] = useState(false);
  const [monitorData, setMonitorData] = useState<NetworkMonitorData[]>([]);
  const [events, setEvents] = useState<NetworkEvent[]>([]);
  const [stats, setStats] = useState<MonitorStats | null>(null);
  const [settings, setSettings] = useState<MonitorSettings | null>(null);
  const [floatingConfig, setFloatingConfig] = useState<FloatingWindowConfig | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>('chart');
  const [timeRange, setTimeRange] = useState<TimeRange>(5);
  const [currentData, setCurrentData] = useState<NetworkMonitorData | null>(null);

  useEffect(() => {
    loadInitialData();
    window.electronAPI.onNetworkMonitorData(handleNewData);
    window.electronAPI.onNetworkMonitorEvent(handleNewEvent);
    window.electronAPI.onNetworkChanged(handleNetworkChanged);

    return () => {
      window.electronAPI.removeNetworkMonitorListeners();
    };
  }, []);

  const loadInitialData = async () => {
    try {
      const [status, data, eventList, currentStats, currentSettings, floatConfig] = await Promise.all([
        window.electronAPI.getNetworkMonitorStatus(),
        window.electronAPI.getNetworkMonitorData(timeRange),
        window.electronAPI.getNetworkMonitorEvents(),
        window.electronAPI.getNetworkMonitorStats(),
        window.electronAPI.getNetworkMonitorSettings(),
        window.electronAPI.getFloatingWindowConfig()
      ]);

      setIsRunning(status.running);
      setMonitorData(data);
      setEvents(eventList);
      setStats(currentStats);
      setSettings(currentSettings);
      setFloatingConfig(floatConfig);
    } catch (error) {
      console.error('Failed to load initial data:', error);
    }
  };

  const handleNewData = useCallback((data: NetworkMonitorData) => {
    setCurrentData(data);
    setMonitorData(prev => [...prev, data]);
  }, []);

  const handleNewEvent = useCallback((event: NetworkEvent) => {
    setEvents(prev => [event, ...prev]);
  }, []);

  const handleNetworkChanged = useCallback((data: any) => {
    console.log('Network changed:', data);
  }, []);

  const toggleMonitor = async () => {
    if (isRunning) {
      await window.electronAPI.networkMonitorStop();
    } else {
      await window.electronAPI.networkMonitorStart();
    }
    setIsRunning(!isRunning);
  };

  const handleTimeRangeChange = async (range: TimeRange) => {
    setTimeRange(range);
    const data = await window.electronAPI.getNetworkMonitorData(range);
    setMonitorData(data);
  };

  const updateSettings = async (newSettings: Partial<MonitorSettings>) => {
    if (!settings) return;
    const updated = { ...settings, ...newSettings };
    setSettings(updated);
    await window.electronAPI.updateNetworkMonitorSettings(updated);
  };

  const toggleFloatingWindow = async () => {
    await window.electronAPI.toggleFloatingWindow();
  };

  const getLatencyColor = (latency: number) => {
    if (latency === 0) return '#64748b';
    if (latency < 50) return '#22c55e';
    if (latency < 100) return '#f59e0b';
    return '#ef4444';
  };

  const getStatusColor = (alive: boolean) => {
    return alive ? '#22c55e' : '#ef4444';
  };

  const getEventIcon = (type: NetworkEvent['type']) => {
    const icons: Record<string, string> = {
      connect: '📡',
      disconnect: '🚫',
      switch: '🔄',
      'ip-change': '📍',
      'high-latency': '⚠️',
      'high-loss': '❌'
    };
    return icons[type] || '📌';
  };

  const renderChart = () => {
    if (monitorData.length === 0) {
      return (
        <div className="empty-state">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
          <p>暂无数据，启动监控后将显示延迟趋势图</p>
        </div>
      );
    }

    const maxLatency = Math.max(...monitorData.map(d => d.time || 100), 100);
    const chartHeight = 200;

    return (
      <div style={{ position: 'relative', height: '250px', background: 'var(--bg-color)', borderRadius: '8px', padding: '16px' }}>
        <div style={{ position: 'absolute', top: '8px', right: '8px', fontSize: '12px', color: 'var(--text-secondary)' }}>
          最高: {Math.max(...monitorData.map(d => d.time)).toFixed(0)}ms | 
          最低: {(monitorData.filter(d => d.time > 0).length > 0 ? Math.min(...monitorData.filter(d => d.time > 0).map(d => d.time)) : 0).toFixed(0)}ms
        </div>
        <svg width="100%" height="100%" viewBox={`0 0 ${monitorData.length} ${chartHeight}`} preserveAspectRatio="none">
          {[0, 1, 2, 3, 4].map(i => (
            <line
              key={i}
              x1={0}
              y1={i * chartHeight / 4}
              x2={monitorData.length}
              y2={i * chartHeight / 4}
              stroke="#e2e8f0"
              strokeWidth="0.5"
            />
          ))}
          <polyline
            points={monitorData.map((d, i) => {
              const y = chartHeight - (d.time / maxLatency * chartHeight * 0.9 + chartHeight * 0.05);
              return `${i},${y}`;
            }).join(' ')}
            fill="none"
            stroke="var(--primary-color)"
            strokeWidth="2"
          />
          {monitorData.map((d, i) => (
            <circle
              key={i}
              cx={i}
              cy={chartHeight - (d.time / maxLatency * chartHeight * 0.9 + chartHeight * 0.05)}
              r="3"
              fill={d.alive ? 'var(--primary-color)' : 'var(--error-color)'}
            />
          ))}
        </svg>
      </div>
    );
  };

  const renderEvents = () => {
    if (events.length === 0) {
      return (
        <div className="empty-state">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <p>暂无网络事件记录</p>
        </div>
      );
    }

    return (
      <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
        {events.map((event) => (
          <div
            key={event.id}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '12px',
              padding: '12px',
              background: 'var(--bg-color)',
              borderRadius: '8px',
              marginBottom: '8px'
            }}
          >
            <span style={{ fontSize: '20px' }}>{getEventIcon(event.type)}</span>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: '14px', color: 'var(--text-color)', margin: 0 }}>{event.message}</p>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: '4px 0 0 0' }}>
                {new Date(event.timestamp).toLocaleString('zh-CN')}
              </p>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderSettings = () => {
    if (!settings || !floatingConfig) return null;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <div>
          <h4 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-color)', marginBottom: '16px' }}>监控设置</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px' }}>监控目标</label>
              <input
                type="text"
                value={settings.host}
                onChange={(e) => updateSettings({ host: e.target.value })}
                className="input"
                placeholder="例如: 8.8.8.8"
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                监控间隔: {settings.interval / 1000}秒
              </label>
              <input
                type="range"
                min="1000"
                max="10000"
                step="1000"
                value={settings.interval}
                onChange={(e) => updateSettings({ interval: parseInt(e.target.value) })}
                style={{ width: '100%' }}
              />
            </div>
          </div>
        </div>

        <div>
          <h4 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-color)', marginBottom: '16px' }}>告警设置</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>启用告警</span>
              <button
                onClick={() => updateSettings({ alertEnabled: !settings.alertEnabled })}
                style={{
                  width: '48px',
                  height: '24px',
                  borderRadius: '12px',
                  background: settings.alertEnabled ? 'var(--primary-color)' : 'var(--border-color)',
                  border: 'none',
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'background 0.2s'
                }}
              >
                <div
                  style={{
                    width: '20px',
                    height: '20px',
                    background: 'white',
                    borderRadius: '50%',
                    position: 'absolute',
                    top: '2px',
                    left: settings.alertEnabled ? '26px' : '2px',
                    transition: 'left 0.2s'
                  }}
                />
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>声音提醒</span>
              <button
                onClick={() => updateSettings({ soundAlert: !settings.soundAlert })}
                style={{
                  width: '48px',
                  height: '24px',
                  borderRadius: '12px',
                  background: settings.soundAlert ? 'var(--primary-color)' : 'var(--border-color)',
                  border: 'none',
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'background 0.2s'
                }}
              >
                <div
                  style={{
                    width: '20px',
                    height: '20px',
                    background: 'white',
                    borderRadius: '50%',
                    position: 'absolute',
                    top: '2px',
                    left: settings.soundAlert ? '26px' : '2px',
                    transition: 'left 0.2s'
                  }}
                />
              </button>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                延迟阈值: {settings.latencyThreshold}ms
              </label>
              <input
                type="range"
                min="50"
                max="500"
                step="10"
                value={settings.latencyThreshold}
                onChange={(e) => updateSettings({ latencyThreshold: parseInt(e.target.value) })}
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                丢包率阈值: {settings.packetLossThreshold}%
              </label>
              <input
                type="range"
                min="0"
                max="50"
                step="5"
                value={settings.packetLossThreshold}
                onChange={(e) => updateSettings({ packetLossThreshold: parseInt(e.target.value) })}
                style={{ width: '100%' }}
              />
            </div>
          </div>
        </div>

        <div>
          <h4 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-color)', marginBottom: '16px' }}>悬浮窗设置</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>悬浮窗控制</span>
              <button
                onClick={toggleFloatingWindow}
                className="btn btn-primary"
              >
                打开悬浮窗
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>悬浮窗置顶</span>
              <button
                onClick={() => window.electronAPI.updateFloatingWindowConfig({ alwaysOnTop: !floatingConfig.alwaysOnTop })}
                style={{
                  width: '48px',
                  height: '24px',
                  borderRadius: '12px',
                  background: floatingConfig.alwaysOnTop ? 'var(--primary-color)' : 'var(--border-color)',
                  border: 'none',
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'background 0.2s'
                }}
              >
                <div
                  style={{
                    width: '20px',
                    height: '20px',
                    background: 'white',
                    borderRadius: '50%',
                    position: 'absolute',
                    top: '2px',
                    left: floatingConfig.alwaysOnTop ? '26px' : '2px',
                    transition: 'left 0.2s'
                  }}
                />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div style={{ padding: '24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: 600, color: 'var(--text-color)', margin: 0 }}>网络环境监控</h2>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: '4px 0 0 0' }}>
            实时监控网络连接质量和延迟变化
          </p>
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button
            onClick={toggleFloatingWindow}
            className="btn btn-secondary"
          >
            🪟 悬浮窗
          </button>
          <button
            onClick={toggleMonitor}
            className="btn"
            style={{
              background: isRunning ? 'var(--error-color)' : 'var(--primary-color)',
              color: 'white'
            }}
          >
            {isRunning ? '停止监控' : '开始监控'}
          </button>
        </div>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '16px',
        marginBottom: '24px'
      }}>
        <div className="card" style={{ padding: '16px', margin: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '12px',
                height: '12px',
                borderRadius: '50%',
                background: getStatusColor(currentData?.alive ?? true),
                animation: isRunning ? 'pulse 2s infinite' : 'none'
              }}
            />
            <div>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>连接状态</p>
              <p style={{ fontSize: '20px', fontWeight: 600, color: 'var(--text-color)', margin: '4px 0 0 0' }}>
                {currentData?.alive ?? true ? '在线' : '离线'}
              </p>
            </div>
          </div>
        </div>
        <div className="card" style={{ padding: '16px', margin: 0 }}>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>当前延迟</p>
          <p style={{
            fontSize: '28px',
            fontWeight: 700,
            color: getLatencyColor(currentData?.time ?? 0),
            margin: '4px 0 0 0'
          }}>
            {(currentData?.time ?? 0).toFixed(0)}ms
          </p>
        </div>
        <div className="card" style={{ padding: '16px', margin: 0 }}>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>网络可用性</p>
          <p style={{ fontSize: '28px', fontWeight: 700, color: 'var(--success-color)', margin: '4px 0 0 0' }}>
            {stats?.availability.toFixed(1) ?? 100}%
          </p>
        </div>
        <div className="card" style={{ padding: '16px', margin: 0 }}>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>平均延迟</p>
          <p style={{ fontSize: '28px', fontWeight: 700, color: 'var(--primary-color)', margin: '4px 0 0 0' }}>
            {(stats?.avgLatency ?? 0).toFixed(0)}ms
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <h3 className="card-title" style={{ margin: 0 }}>延迟趋势图</h3>
          <div style={{ display: 'flex', gap: '8px' }}>
            {([1, 5, 15] as TimeRange[]).map(range => (
              <button
                key={range}
                onClick={() => handleTimeRangeChange(range)}
                className="btn"
                style={{
                  padding: '6px 12px',
                  fontSize: '12px',
                  background: timeRange === range ? 'var(--primary-color)' : 'var(--bg-color)',
                  color: timeRange === range ? 'white' : 'var(--text-color)',
                  border: timeRange === range ? 'none' : '1px solid var(--border-color)'
                }}
              >
                最近{range}分钟
              </button>
            ))}
          </div>
        </div>
        {renderChart()}
      </div>

      <div className="card">
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border-color)' }}>
          {([
            { key: 'chart', label: '趋势图' },
            { key: 'events', label: '事件记录' },
            { key: 'settings', label: '设置' }
          ] as { key: TabType; label: string }[]).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              style={{
                padding: '12px 24px',
                fontSize: '14px',
                fontWeight: 500,
                color: activeTab === tab.key ? 'var(--primary-color)' : 'var(--text-secondary)',
                background: 'transparent',
                border: 'none',
                borderBottom: activeTab === tab.key ? '2px solid var(--primary-color)' : '2px solid transparent',
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div style={{ padding: '16px' }}>
          {activeTab === 'chart' && renderChart()}
          {activeTab === 'events' && renderEvents()}
          {activeTab === 'settings' && renderSettings()}
        </div>
      </div>

      <style>{
        `
          @keyframes pulse {
            0%, 100% {
              opacity: 1;
            }
            50% {
              opacity: 0.5;
            }
          }
        `
      }</style>
    </div>
  );
}
