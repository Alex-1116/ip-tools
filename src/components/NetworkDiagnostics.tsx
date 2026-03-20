import { useState } from 'react'
import './NetworkDiagnostics.css'

interface TracerouteHop {
  hop: number
  host?: string
  ip?: string
  times: number[]
}

interface DNSRecord {
  type: string
  records: string[]
}

export default function NetworkDiagnostics() {
  const [activeTool, setActiveTool] = useState<'traceroute' | 'dns' | 'whois' | 'speed'>('traceroute')
  
  // Traceroute state
  const [tracerouteHost, setTracerouteHost] = useState('')
  const [tracerouteLoading, setTracerouteLoading] = useState(false)
  const [tracerouteResults, setTracerouteResults] = useState<TracerouteHop[]>([])
  const [tracerouteError, setTracerouteError] = useState('')
  
  // DNS state
  const [dnsDomain, setDnsDomain] = useState('')
  const [dnsType, setDnsType] = useState('A')
  const [dnsLoading, setDnsLoading] = useState(false)
  const [dnsResults, setDnsResults] = useState<DNSRecord | null>(null)
  const [dnsError, setDnsError] = useState('')
  
  // Whois state
  const [whoisDomain, setWhoisDomain] = useState('')
  const [whoisLoading, setWhoisLoading] = useState(false)
  const [whoisResults, setWhoisResults] = useState<Record<string, string> | null>(null)
  const [whoisError, setWhoisError] = useState('')
  
  // Speed test state
  const [speedLoading, setSpeedLoading] = useState(false)
  const [speedResults, setSpeedResults] = useState<{ downloadSpeed: number; details: Array<{ size: number; duration: number; mbps: number }> } | null>(null)
  const [speedError, setSpeedError] = useState('')

  const runTraceroute = async () => {
    if (!tracerouteHost.trim()) {
      setTracerouteError('请输入目标地址')
      return
    }
    
    setTracerouteLoading(true)
    setTracerouteError('')
    setTracerouteResults([])
    
    try {
      const result = await window.electronAPI.traceroute(tracerouteHost.trim())
      if (result.success && result.hops) {
        setTracerouteResults(result.hops)
      } else {
        setTracerouteError(result.error || 'Traceroute 失败')
      }
    } catch (err) {
      setTracerouteError('执行失败')
    } finally {
      setTracerouteLoading(false)
    }
  }

  const runDNSLookup = async () => {
    if (!dnsDomain.trim()) {
      setDnsError('请输入域名')
      return
    }
    
    setDnsLoading(true)
    setDnsError('')
    setDnsResults(null)
    
    try {
      const result = await window.electronAPI.dnsLookup(dnsDomain.trim(), dnsType)
      if (result.success && result.records) {
        setDnsResults({ type: result.type || dnsType, records: result.records })
      } else {
        setDnsError(result.error || 'DNS 查询失败')
      }
    } catch (err) {
      setDnsError('查询失败')
    } finally {
      setDnsLoading(false)
    }
  }

  const runWhois = async () => {
    if (!whoisDomain.trim()) {
      setWhoisError('请输入域名')
      return
    }
    
    setWhoisLoading(true)
    setWhoisError('')
    setWhoisResults(null)
    
    try {
      const result = await window.electronAPI.whoisLookup(whoisDomain.trim())
      if (result.success && result.info) {
        setWhoisResults(result.info)
      } else {
        setWhoisError(result.error || 'Whois 查询失败')
      }
    } catch (err) {
      setWhoisError('查询失败')
    } finally {
      setWhoisLoading(false)
    }
  }

  const runSpeedTest = async () => {
    setSpeedLoading(true)
    setSpeedError('')
    setSpeedResults(null)
    
    try {
      const result = await window.electronAPI.speedTest()
      if (result.success && result.downloadSpeed !== undefined) {
        setSpeedResults({
          downloadSpeed: result.downloadSpeed,
          details: result.details || []
        })
      } else {
        setSpeedError(result.error || '速度测试失败')
      }
    } catch (err) {
      setSpeedError('测试失败')
    } finally {
      setSpeedLoading(false)
    }
  }

  const tools = [
    { id: 'traceroute', label: '路由追踪', icon: '🛤️' },
    { id: 'dns', label: 'DNS查询', icon: '📋' },
    { id: 'whois', label: 'Whois查询', icon: '🔍' },
    { id: 'speed', label: '网速测试', icon: '⚡' },
  ]

  return (
    <div className="network-diagnostics">
      <div className="diagnostics-header">
        <h2>🔧 网络诊断工具</h2>
        <p>高级网络诊断和测试工具</p>
      </div>

      <div className="tools-tabs">
        {tools.map((tool) => (
          <button
            key={tool.id}
            className={`tool-tab ${activeTool === tool.id ? 'active' : ''}`}
            onClick={() => setActiveTool(tool.id as typeof activeTool)}
          >
            <span className="tool-icon">{tool.icon}</span>
            <span className="tool-label">{tool.label}</span>
          </button>
        ))}
      </div>

      <div className="tool-content">
        {/* Traceroute */}
        {activeTool === 'traceroute' && (
          <div className="tool-panel">
            <h3>🛤️ Traceroute 路由追踪</h3>
            <p className="tool-desc">追踪数据包到达目标地址所经过的路由节点</p>
            
            <div className="input-row">
              <input
                type="text"
                value={tracerouteHost}
                onChange={(e) => setTracerouteHost(e.target.value)}
                placeholder="输入域名或IP地址"
                onKeyDown={(e) => e.key === 'Enter' && runTraceroute()}
              />
              <button onClick={runTraceroute} disabled={tracerouteLoading}>
                {tracerouteLoading ? '追踪中...' : '开始追踪'}
              </button>
            </div>
            
            {tracerouteError && <div className="error-message">{tracerouteError}</div>}
            
            {tracerouteResults.length > 0 && (
              <div className="results-table">
                <table>
                  <thead>
                    <tr>
                      <th>跳数</th>
                      <th>主机</th>
                      <th>IP地址</th>
                      <th>响应时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tracerouteResults.map((hop) => (
                      <tr key={hop.hop}>
                        <td>{hop.hop}</td>
                        <td>{hop.host || '*'}</td>
                        <td>{hop.ip || '-'}</td>
                        <td>
                          {hop.times.length > 0 
                            ? `${hop.times.map(t => `${t}ms`).join(', ')}`
                            : '*'
                          }
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* DNS Lookup */}
        {activeTool === 'dns' && (
          <div className="tool-panel">
            <h3>📋 DNS 查询</h3>
            <p className="tool-desc">查询域名的DNS记录信息</p>
            
            <div className="input-row">
              <input
                type="text"
                value={dnsDomain}
                onChange={(e) => setDnsDomain(e.target.value)}
                placeholder="输入域名 (例如: google.com)"
                onKeyDown={(e) => e.key === 'Enter' && runDNSLookup()}
              />
              <select value={dnsType} onChange={(e) => setDnsType(e.target.value)}>
                <option value="A">A记录</option>
                <option value="AAAA">AAAA记录</option>
                <option value="MX">MX记录</option>
                <option value="TXT">TXT记录</option>
                <option value="NS">NS记录</option>
                <option value="CNAME">CNAME记录</option>
              </select>
              <button onClick={runDNSLookup} disabled={dnsLoading}>
                {dnsLoading ? '查询中...' : '查询'}
              </button>
            </div>
            
            {dnsError && <div className="error-message">{dnsError}</div>}
            
            {dnsResults && (
              <div className="dns-results">
                <h4>{dnsResults.type} 记录</h4>
                <ul>
                  {dnsResults.records.map((record, index) => (
                    <li key={index}>{record}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Whois */}
        {activeTool === 'whois' && (
          <div className="tool-panel">
            <h3>🔍 Whois 查询</h3>
            <p className="tool-desc">查询域名注册信息</p>
            
            <div className="input-row">
              <input
                type="text"
                value={whoisDomain}
                onChange={(e) => setWhoisDomain(e.target.value)}
                placeholder="输入域名 (例如: google.com)"
                onKeyDown={(e) => e.key === 'Enter' && runWhois()}
              />
              <button onClick={runWhois} disabled={whoisLoading}>
                {whoisLoading ? '查询中...' : '查询'}
              </button>
            </div>
            
            {whoisError && <div className="error-message">{whoisError}</div>}
            
            {whoisResults && (
              <div className="whois-results">
                {Object.entries(whoisResults).map(([key, value]) => (
                  <div key={key} className="whois-item">
                    <span className="whois-key">{key}:</span>
                    <span className="whois-value">{value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Speed Test */}
        {activeTool === 'speed' && (
          <div className="tool-panel">
            <h3>⚡ 网速测试</h3>
            <p className="tool-desc">测试网络下载速度</p>
            
            <button 
              className="speed-test-btn"
              onClick={runSpeedTest} 
              disabled={speedLoading}
            >
              {speedLoading ? (
                <>
                  <span className="spinner"></span>
                  测试中...
                </>
              ) : (
                '▶️ 开始测速'
              )}
            </button>
            
            {speedError && <div className="error-message">{speedError}</div>}
            
            {speedResults && (
              <div className="speed-results">
                <div className="speed-main">
                  <div className="speed-value">{speedResults.downloadSpeed}</div>
                  <div className="speed-unit">Mbps</div>
                </div>
                <div className="speed-label">下载速度</div>
                
                {speedResults.details.length > 0 && (
                  <div className="speed-details">
                    <h4>测试详情</h4>
                    {speedResults.details.map((detail, index) => (
                      <div key={index} className="detail-row">
                        <span>文件大小: {(detail.size / 1024 / 1024).toFixed(2)} MB</span>
                        <span>耗时: {detail.duration.toFixed(2)}s</span>
                        <span>速度: {detail.mbps} Mbps</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
