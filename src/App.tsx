import { useState } from 'react';
import IPInfo from './components/IPInfo';
import IPLookup from './components/IPLookup';
import PingTest from './components/PingTest';
import NetworkDiagnostics from './components/NetworkDiagnostics';
import './App.css';

type TabType = 'ip-info' | 'ip-lookup' | 'ping' | 'diagnostics';

function App() {
  const [activeTab, setActiveTab] = useState<TabType>('ip-info');

  const tabs: { id: TabType; label: string; icon: string }[] = [
    { id: 'ip-info', label: 'IP信息', icon: '📊' },
    { id: 'ip-lookup', label: 'IP归属地', icon: '🌍' },
    { id: 'ping', label: 'Ping测试', icon: '📡' },
    { id: 'diagnostics', label: '网络诊断', icon: '🔧' }
  ];

  const renderTabContent = () => {
    switch (activeTab) {
      case 'ip-info':
        return <IPInfo />;
      case 'ip-lookup':
        return <IPLookup />;
      case 'ping':
        return <PingTest />;
      case 'diagnostics':
        return <NetworkDiagnostics />;
      default:
        return <IPInfo />;
    }
  };

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-content">
          <div className="app-logo">
            <span className="logo-icon">🛜</span>
            <h1>网络工具</h1>
          </div>
          <p className="app-subtitle">快速查看IP信息、查询归属地、进行网络诊断</p>
        </div>
        <nav className="nav-tabs">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={`nav-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <span className="tab-icon">{tab.icon}</span>
              <span className="tab-label">{tab.label}</span>
            </button>
          ))}
        </nav>
      </header>
      <main className="app-content">
        {renderTabContent()}
      </main>
      <footer className="app-footer">
        <p>IP Tools v1.0.0 | 基于 Electron + React 构建</p>
      </footer>
    </div>
  );
}

export default App;
