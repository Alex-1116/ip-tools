import { useState, useEffect } from 'react'
import './App.css'

function App() {
  const [activeTab, setActiveTab] = useState('ip-info')

  return (
    <div className="app-container">
      <header className="app-header">
        <h1>网络工具</h1>
        <nav className="nav-tabs">
          <button 
            className={`nav-tab ${activeTab === 'ip-info' ? 'active' : ''}`}
            onClick={() => setActiveTab('ip-info')}
          >
            IP信息
          </button>
          <button 
            className={`nav-tab ${activeTab === 'ip-lookup' ? 'active' : ''}`}
            onClick={() => setActiveTab('ip-lookup')}
          >
            IP归属地
          </button>
          <button 
            className={`nav-tab ${activeTab === 'ping' ? 'active' : ''}`}
            onClick={() => setActiveTab('ping')}
          >
            Ping测试
          </button>
          <button 
            className={`nav-tab ${activeTab === 'diagnostics' ? 'active' : ''}`}
            onClick={() => setActiveTab('diagnostics')}
          >
            网络诊断
          </button>
        </nav>
      </header>
      <main className="app-content">
        {activeTab === 'ip-info' && <IPInfo />}
        {activeTab === 'ip-lookup' && <IPLookup />}
        {activeTab === 'ping' && <PingTest />}
        {activeTab === 'diagnostics' && <NetworkDiagnostics />}
      </main>
    </div>
  )
}

function IPInfo() {
  const [ipInfo, setIpInfo] = useState({
    ipv4: '',
    ipv6: '',
    publicIp: '',
    macAddress: '',
    networkInterfaces: [] as { name: string; address: string; mac: string; status: string }[]
  })

  useEffect(() => {
    // Fetch IP information
    const fetchIPInfo = async () => {
      try {
        // Get public IP
        const publicIpResponse = await fetch('https://api.ipify.org?format=json')
        const publicIpData = await publicIpResponse.json()
        
        // Get local network interfaces
        const networkInterfaces = await window.electronAPI.getNetworkInterfaces()
        
        // Extract IPv4, IPv6 and MAC from interfaces
        let ipv4 = ''
        let ipv6 = ''
        let macAddress = ''
        
        for (const iface of networkInterfaces) {
          if (!ipv4 && iface.address && !iface.address.startsWith('127.') && !iface.address.startsWith('::1')) {
            ipv4 = iface.address
          }
          if (iface.mac && iface.mac !== '00:00:00:00:00:00') {
            macAddress = iface.mac
          }
        }
        
        setIpInfo(prev => ({
          ...prev,
          publicIp: publicIpData.ip,
          ipv4,
          ipv6,
          macAddress,
          networkInterfaces
        }))
      } catch (error) {
        console.error('Error fetching IP info:', error)
      }
    }

    fetchIPInfo()
  }, [])

  return (
    <div className="tab-content">
      <h2>IP信息</h2>
      <div className="info-grid">
        <div className="info-card">
          <h3>公网IP</h3>
          <p>{ipInfo.publicIp || '加载中...'}</p>
        </div>
        <div className="info-card">
          <h3>IPv4地址</h3>
          <p>{ipInfo.ipv4 || '加载中...'}</p>
        </div>
        <div className="info-card">
          <h3>IPv6地址</h3>
          <p>{ipInfo.ipv6 || '加载中...'}</p>
        </div>
        <div className="info-card">
          <h3>MAC地址</h3>
          <p>{ipInfo.macAddress || '加载中...'}</p>
        </div>
      </div>
      <div className="network-interfaces">
        <h3>网卡信息</h3>
        <ul>
          {ipInfo.networkInterfaces.map((iface, index) => (
            <li key={index}>
              <strong>{iface.name}</strong>: {iface.address} (MAC: {iface.mac || 'N/A'}, 状态: {iface.status})
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function IPLookup() {
  const [ipAddress, setIpAddress] = useState('')
  const [lookupResult, setLookupResult] = useState<null | {
    country: string
    city: string
    isp: string
  }>(null)
  const [history, setHistory] = useState<string[]>([])
  const [isLoading, setIsLoading] = useState(false)

  // Auto lookup current IP on component mount
  useEffect(() => {
    const lookupCurrentIP = async () => {
      try {
        const response = await fetch('https://api.ipify.org?format=json')
        const data = await response.json()
        setIpAddress(data.ip)
        handleLookupWithIP(data.ip)
      } catch (error) {
        console.error('Error getting current IP:', error)
      }
    }
    lookupCurrentIP()
  }, [])

  const handleLookupWithIP = async (ip: string) => {
    if (!ip) return
    
    setIsLoading(true)
    setLookupResult(null)
    
    try {
      const response = await fetch(`https://ipapi.co/${ip}/json/`)
      const data = await response.json()
      
      if (data.error) {
        console.error('IP lookup error:', data.reason)
        return
      }
      
      setLookupResult({
        country: data.country_name || '未知',
        city: data.city || '未知',
        isp: data.org || '未知'
      })
      
      // Add to history
      if (!history.includes(ip)) {
        setHistory(prev => [ip, ...prev].slice(0, 10))
      }
    } catch (error) {
      console.error('Error looking up IP:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleLookup = () => {
    handleLookupWithIP(ipAddress)
  }

  return (
    <div className="tab-content">
      <h2>IP归属地查询</h2>
      <div className="lookup-form">
        <input
          type="text"
          placeholder="请输入IP地址"
          value={ipAddress}
          onChange={(e) => setIpAddress(e.target.value)}
        />
        <button onClick={handleLookup} disabled={isLoading}>
          {isLoading ? '查询中...' : '查询'}
        </button>
      </div>
      
      {lookupResult && (
        <div className="lookup-result">
          <h3>查询结果</h3>
          <p><strong>国家/地区:</strong> {lookupResult.country}</p>
          <p><strong>城市:</strong> {lookupResult.city}</p>
          <p><strong>运营商:</strong> {lookupResult.isp}</p>
        </div>
      )}
      
      {history.length > 0 && (
        <div className="lookup-history">
          <h3>查询历史</h3>
          <ul>
            {history.map((ip, index) => (
              <li key={index} onClick={() => {
                setIpAddress(ip)
                handleLookupWithIP(ip)
              }}>
                {ip}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function PingTest() {
  const [target, setTarget] = useState('www.baidu.com')
  const [pingResults, setPingResults] = useState<{ time: number; ttl: number; success: boolean }[]>([])
  const [isPinging, setIsPinging] = useState(false)
  const [statistics, setStatistics] = useState({
    min: 0,
    max: 0,
    avg: 0,
    packetLoss: 0
  })

  const handlePing = async () => {
    if (!target || isPinging) return
    
    setIsPinging(true)
    setPingResults([])
    
    try {
      const results = await window.electronAPI.ping(target, 10)
      setPingResults(results)
      
      // Calculate statistics
      const successfulResults = results.filter(r => r.success && r.time > 0)
      const times = successfulResults.map(r => r.time)
      
      if (times.length > 0) {
        setStatistics({
          min: Math.min(...times),
          max: Math.max(...times),
          avg: times.reduce((a, b) => a + b, 0) / times.length,
          packetLoss: ((results.length - successfulResults.length) / results.length) * 100
        })
      } else {
        setStatistics({
          min: 0,
          max: 0,
          avg: 0,
          packetLoss: 100
        })
      }
    } catch (error) {
      console.error('Error pinging:', error)
    } finally {
      setIsPinging(false)
    }
  }

  return (
    <div className="tab-content">
      <h2>Ping测试</h2>
      <div className="ping-form">
        <input
          type="text"
          placeholder="请输入域名或IP地址"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        />
        <button onClick={handlePing} disabled={isPinging}>
          {isPinging ? 'Ping中...' : '开始Ping'}
        </button>
      </div>
      
      {pingResults.length > 0 && (
        <div className="ping-results">
          <h3>测试结果</h3>
          <div className="ping-statistics">
            <p>最小: {statistics.min.toFixed(2)}ms</p>
            <p>最大: {statistics.max.toFixed(2)}ms</p>
            <p>平均: {statistics.avg.toFixed(2)}ms</p>
            <p>丢包率: {statistics.packetLoss.toFixed(1)}%</p>
          </div>
          <ul>
            {pingResults.map((result, index) => (
              <li key={index} style={{ color: result.success ? '#333' : '#f44336' }}>
                {result.success 
                  ? `来自 ${target} 的回复: 时间=${result.time}ms TTL=${result.ttl}`
                  : `请求超时`
                }
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function NetworkDiagnostics() {
  const [diagnosticType, setDiagnosticType] = useState('tracert')
  const [target, setTarget] = useState('www.baidu.com')
  const [results, setResults] = useState<string[]>([])
  const [isRunning, setIsRunning] = useState(false)

  const handleDiagnostic = async () => {
    if (!target || isRunning) return
    
    setIsRunning(true)
    setResults([])
    
    try {
      let diagnosticResults: string[]
      switch (diagnosticType) {
        case 'tracert':
          diagnosticResults = await window.electronAPI.tracert(target)
          break
        case 'dns':
          diagnosticResults = await window.electronAPI.dnsLookup(target)
          break
        case 'whois':
          diagnosticResults = await window.electronAPI.whois(target)
          break
        default:
          diagnosticResults = []
      }
      
      setResults(diagnosticResults)
    } catch (error) {
      console.error('Error running diagnostic:', error)
      setResults(['执行诊断时发生错误'])
    } finally {
      setIsRunning(false)
    }
  }

  return (
    <div className="tab-content">
      <h2>网络诊断</h2>
      <div className="diagnostic-form">
        <select
          value={diagnosticType}
          onChange={(e) => setDiagnosticType(e.target.value)}
        >
          <option value="tracert">路由追踪</option>
          <option value="dns">DNS查询</option>
          <option value="whois">Whois查询</option>
        </select>
        <input
          type="text"
          placeholder="请输入域名或IP地址"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        />
        <button onClick={handleDiagnostic} disabled={isRunning}>
          {isRunning ? '执行中...' : '开始'}
        </button>
      </div>
      
      {results.length > 0 && (
        <div className="diagnostic-results">
          <h3>诊断结果</h3>
          <pre>{results.join('\n')}</pre>
        </div>
      )}
    </div>
  )
}

export default App