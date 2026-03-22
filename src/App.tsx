import { useState } from 'react'
import { IPInfo, IPLookup, PingTest, NetworkDiagnostics } from './components'
import './App.css'

function App() {
  const [activeTab, setActiveTab] = useState('ip-info')

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-content">
          <h1>🌐 网络工具箱</h1>
          <p className="subtitle">快速查看本机IP、查询IP归属地、进行网络诊断</p>
        </div>
        <nav className="nav-tabs">
          <button 
            className={`nav-tab ${activeTab === 'ip-info' ? 'active' : ''}`}
            onClick={() => setActiveTab('ip-info')}
          >
            <span className="tab-icon">📡</span>
            <span className="tab-label">IP信息</span>
          </button>
          <button 
            className={`nav-tab ${activeTab === 'ip-lookup' ? 'active' : ''}`}
            onClick={() => setActiveTab('ip-lookup')}
          >
            <span className="tab-icon">🔍</span>
            <span className="tab-label">IP归属地</span>
          </button>
          <button 
            className={`nav-tab ${activeTab === 'ping' ? 'active' : ''}`}
            onClick={() => setActiveTab('ping')}
          >
            <span className="tab-icon">⚡</span>
            <span className="tab-label">Ping测试</span>
          </button>
          <button 
            className={`nav-tab ${activeTab === 'diagnostics' ? 'active' : ''}`}
            onClick={() => setActiveTab('diagnostics')}
          >
            <span className="tab-icon">🔧</span>
            <span className="tab-label">网络诊断</span>
          </button>
        </nav>
      </header>
      <main className="app-content">
        {activeTab === 'ip-info' && <IPInfo />}
        {activeTab === 'ip-lookup' && <IPLookup />}
        {activeTab === 'ping' && <PingTest />}
        {activeTab === 'diagnostics' && <NetworkDiagnostics />}
      </main>
      <footer className="app-footer">
        <p>IP Tools v0.1.0 | 基于 Electron + React + TypeScript</p>
      </footer>
    </div>
  )
}

export default App
