import { useState, useEffect } from 'react'
import LocalIP from './components/LocalIP'
import IPQuery from './components/IPQuery'
import PingTest from './components/PingTest'
import NetworkDiag from './components/NetworkDiag'
import NetworkMonitor from './components/NetworkMonitor'
import FloatingMonitor from './components/FloatingMonitor'
import './App.css'

type TabType = 'local' | 'query' | 'ping' | 'diag' | 'monitor'

const App = () => {
  const [activeTab, setActiveTab] = useState<TabType>('local')
  const [isFloating, setIsFloating] = useState(false)

  useEffect(() => {
    const checkFloating = () => {
      setIsFloating(window.location.hash === '#floating')
    }
    checkFloating()
    window.addEventListener('hashchange', checkFloating)
    return () => window.removeEventListener('hashchange', checkFloating)
  }, [])

  if (isFloating) {
    return <FloatingMonitor />
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>IP Tools</h1>
        <p>轻量级网络工具</p>
      </header>
      
      <nav className="tab-nav">
        <button 
          className={`tab-btn ${activeTab === 'local' ? 'active' : ''}`}
          onClick={() => setActiveTab('local')}
        >
          本机IP
        </button>
        <button 
          className={`tab-btn ${activeTab === 'query' ? 'active' : ''}`}
          onClick={() => setActiveTab('query')}
        >
          IP查询
        </button>
        <button 
          className={`tab-btn ${activeTab === 'ping' ? 'active' : ''}`}
          onClick={() => setActiveTab('ping')}
        >
          Ping测试
        </button>
        <button 
          className={`tab-btn ${activeTab === 'diag' ? 'active' : ''}`}
          onClick={() => setActiveTab('diag')}
        >
          网络诊断
        </button>
        <button 
          className={`tab-btn ${activeTab === 'monitor' ? 'active' : ''}`}
          onClick={() => setActiveTab('monitor')}
        >
          网络监控
        </button>
      </nav>

      <main className="tab-content">
        {activeTab === 'local' && <LocalIP />}
        {activeTab === 'query' && <IPQuery />}
        {activeTab === 'ping' && <PingTest />}
        {activeTab === 'diag' && <NetworkDiag />}
        {activeTab === 'monitor' && <NetworkMonitor />}
      </main>
    </div>
  )
}

export default App
