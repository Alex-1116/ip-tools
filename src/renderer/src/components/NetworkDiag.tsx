import { useState } from 'react'
import type { TracertHop, DNSRecord, WhoisResult } from '../../../shared/types'

type DiagTab = 'tracert' | 'dns' | 'whois'

const NetworkDiag: React.FC = () => {
  const [activeTab, setActiveTab] = useState<DiagTab>('tracert')
  const [host, setHost] = useState('')
  const [dnsType, setDnsType] = useState('A')
  const [loading, setLoading] = useState(false)
  
  const [tracertResult, setTracertResult] = useState<TracertHop[]>([])
  const [dnsResult, setDnsResult] = useState<DNSRecord[]>([])
  const [whoisResult, setWhoisResult] = useState<WhoisResult | null>(null)

  const handleTracert = async () => {
    if (!host.trim()) return
    setLoading(true)
    setTracertResult([])
    try {
      const result = await window.electronAPI.tracert(host.trim())
      setTracertResult(result)
    } catch (error) {
      console.error('Tracert failed:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleDNSLookup = async () => {
    if (!host.trim()) return
    setLoading(true)
    setDnsResult([])
    try {
      const result = await window.electronAPI.dnsLookup(host.trim(), dnsType)
      setDnsResult(result)
    } catch (error) {
      console.error('DNS lookup failed:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleWhois = async () => {
    if (!host.trim()) return
    setLoading(true)
    setWhoisResult(null)
    try {
      const result = await window.electronAPI.whois(host.trim())
      setWhoisResult(result)
    } catch (error) {
      console.error('Whois failed:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleExecute = () => {
    switch (activeTab) {
      case 'tracert':
        handleTracert()
        break
      case 'dns':
        handleDNSLookup()
        break
      case 'whois':
        handleWhois()
        break
    }
  }

  return (
    <div>
      <div className="card">
        <div className="card-title">网络诊断工具</div>
        
        <div className="tab-nav" style={{ marginBottom: '16px', padding: 0 }}>
          <button 
            className={`tab-btn ${activeTab === 'tracert' ? 'active' : ''}`}
            onClick={() => setActiveTab('tracert')}
          >
            路由追踪
          </button>
          <button 
            className={`tab-btn ${activeTab === 'dns' ? 'active' : ''}`}
            onClick={() => setActiveTab('dns')}
          >
            DNS查询
          </button>
          <button 
            className={`tab-btn ${activeTab === 'whois' ? 'active' : ''}`}
            onClick={() => setActiveTab('whois')}
          >
            Whois查询
          </button>
        </div>

        <div className="input-group">
          <input
            type="text"
            className="input"
            placeholder={activeTab === 'whois' ? '请输入域名，如：google.com' : '请输入域名或IP地址'}
            value={host}
            onChange={(e) => setHost(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleExecute()}
          />
          {activeTab === 'dns' && (
            <select 
              className="select" 
              value={dnsType} 
              onChange={(e) => setDnsType(e.target.value)}
            >
              <option value="A">A记录</option>
              <option value="AAAA">AAAA记录</option>
              <option value="MX">MX记录</option>
              <option value="NS">NS记录</option>
              <option value="TXT">TXT记录</option>
              <option value="CNAME">CNAME记录</option>
            </select>
          )}
          <button 
            className="btn btn-primary" 
            onClick={handleExecute}
            disabled={loading || !host.trim()}
          >
            {loading ? '查询中...' : '查询'}
          </button>
        </div>

        {activeTab === 'tracert' && tracertResult.length > 0 && (
          <div style={{ marginTop: '20px' }}>
            <div className="card-title" style={{ fontSize: '14px' }}>路由追踪结果</div>
            <table className="table">
              <thead>
                <tr>
                  <th>跳数</th>
                  <th>IP地址</th>
                  <th>延迟</th>
                </tr>
              </thead>
              <tbody>
                {tracertResult.map((hop, index) => (
                  <tr key={index}>
                    <td>{hop.hop}</td>
                    <td>{hop.ip}</td>
                    <td>{hop.time.toFixed(1)} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'dns' && dnsResult.length > 0 && (
          <div style={{ marginTop: '20px' }}>
            <div className="card-title" style={{ fontSize: '14px' }}>DNS查询结果</div>
            <table className="table">
              <thead>
                <tr>
                  <th>类型</th>
                  <th>名称</th>
                  <th>值</th>
                  {dnsType === 'MX' && <th>优先级</th>}
                </tr>
              </thead>
              <tbody>
                {dnsResult.map((record, index) => (
                  <tr key={index}>
                    <td>{record.type}</td>
                    <td>{record.name}</td>
                    <td>{record.value}</td>
                    {dnsType === 'MX' && <td>{record.ttl}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'whois' && whoisResult && (
          <div style={{ marginTop: '20px' }}>
            <div className="card-title" style={{ fontSize: '14px' }}>Whois查询结果</div>
            <div className="whois-info">
              <div className="whois-item">
                <div className="whois-label">域名</div>
                <div className="whois-value">{whoisResult.domain}</div>
              </div>
              <div className="whois-item">
                <div className="whois-label">注册商</div>
                <div className="whois-value">{whoisResult.registrar || '未知'}</div>
              </div>
              <div className="whois-item">
                <div className="whois-label">创建时间</div>
                <div className="whois-value">{whoisResult.createdDate || '未知'}</div>
              </div>
              <div className="whois-item">
                <div className="whois-label">更新时间</div>
                <div className="whois-value">{whoisResult.updatedDate || '未知'}</div>
              </div>
              <div className="whois-item">
                <div className="whois-label">过期时间</div>
                <div className="whois-value">{whoisResult.expiryDate || '未知'}</div>
              </div>
              <div className="whois-item">
                <div className="whois-label">状态</div>
                <div className="whois-value">{whoisResult.status || '未知'}</div>
              </div>
              {whoisResult.nameservers.length > 0 && (
                <div className="whois-item" style={{ gridColumn: 'span 2' }}>
                  <div className="whois-label">名称服务器</div>
                  <div className="whois-value">{whoisResult.nameservers.join(', ')}</div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default NetworkDiag
