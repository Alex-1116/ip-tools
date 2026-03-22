import { useState } from 'react'
import { IPInfoTab } from './components/IPInfoTab'
import { IPLookupTab } from './components/IPLookupTab'
import { PingTab } from './components/PingTab'
import { DiagnosticsTab } from './components/DiagnosticsTab'
import './App.css'

type TabType = 'ip-info' | 'ip-lookup' | 'ping' | 'diagnostics'

interface TabConfig {
  id: TabType
  label: string
  icon: string
  component: React.ComponentType
}

const TABS: TabConfig[] = [
  { id: 'ip-info', label: 'IP信息', icon: '', component: IPInfoTab },
  { id: 'ip-lookup', label: 'IP归属地', icon: '', component: IPLookupTab },
  { id: 'ping', label: 'Ping测试', icon: '', component: PingTab },
  { id: 'diagnostics', label: '网络诊断', icon: '', component: DiagnosticsTab },
]

function App() {
  const [activeTab, setActiveTab] = useState<TabType>('ip-info')

  const ActiveComponent = TABS.find(tab => tab.id === activeTab)?.component || IPInfoTab

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-content">
          <div className="logo">
            <span className="logo-icon"></span>
            <h1>IP工具箱</h1>
          </div>
          <p className="subtitle">专业的网络诊断与IP查询工具</p>
        </div>
      </header>

      <nav className="nav-tabs">
        {TABS.map((tab) => (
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

      <main className="app-content">
        <ActiveComponent />
      </main>

      <footer className="app-footer">
        <p>IP工具箱 v1.0.0 | 基于 Electron + React 构建</p>
      </footer>
    </div>
  )
}

export default App
