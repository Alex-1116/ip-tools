import { useState } from 'react'
import './App.css'
import LocalIPInfo from './components/LocalIPInfo'
import IPLocation from './components/IPLocation'
import PingTest from './components/PingTest'
import NetworkDiagnostics from './components/NetworkDiagnostics'

type TabType = 'local' | 'location' | 'ping' | 'diagnostics'

function App() {
  const [activeTab, setActiveTab] = useState<TabType>('local')

  const tabs = [
    { id: 'local' as TabType, label: '本机IP信息', icon: '📱' },
    { id: 'location' as TabType, label: 'IP归属地查询', icon: '🌍' },
    { id: 'ping' as TabType, label: 'Ping测试', icon: '📡' },
    { id: 'diagnostics' as TabType, label: '网络诊断', icon: '🔧' },
  ]

  return (
    <div className="app">
      <header className="app-header">
        <h1>🌐 IP Tools 网络工具箱</h1>
        <p>轻量级桌面网络诊断工具</p>
      </header>

      <nav className="app-nav">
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

      <main className="app-main">
        {activeTab === 'local' && <LocalIPInfo />}
        {activeTab === 'location' && <IPLocation />}
        {activeTab === 'ping' && <PingTest />}
        {activeTab === 'diagnostics' && <NetworkDiagnostics />}
      </main>

      <footer className="app-footer">
        <p>IP Tools © 2024 | 基于 Electron + React 构建</p>
      </footer>
    </div>
  )
}

export default App
