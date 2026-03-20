import { useState } from 'react'
import type { PingResult } from '../../../shared/types'

const PingTest: React.FC = () => {
  const [host, setHost] = useState('')
  const [count, setCount] = useState(4)
  const [result, setResult] = useState<PingResult | null>(null)
  const [loading, setLoading] = useState(false)

  const handlePing = async () => {
    if (!host.trim()) return
    
    setLoading(true)
    setResult(null)
    try {
      const res = await window.electronAPI.ping(host.trim(), count)
      setResult(res)
    } catch (error) {
      console.error('Ping failed:', error)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <div className="card">
        <div className="card-title">Ping测试</div>
        <div className="input-group">
          <input
            type="text"
            className="input"
            placeholder="请输入域名或IP地址，如：google.com"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handlePing()}
          />
          <select 
            className="select" 
            value={count} 
            onChange={(e) => setCount(parseInt(e.target.value))}
          >
            <option value={4}>4次</option>
            <option value={10}>10次</option>
            <option value={20}>20次</option>
            <option value={-1}>连续</option>
          </select>
          <button 
            className="btn btn-primary" 
            onClick={handlePing}
            disabled={loading || !host.trim()}
          >
            {loading ? '测试中...' : '开始'}
          </button>
        </div>

        {result && (
          <>
            <div className="ping-stats">
              <div className="stat-item">
                <div className="stat-value">{result.packetLoss}%</div>
                <div className="stat-label">丢包率</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{result.min.toFixed(1)}</div>
                <div className="stat-label">最小延迟(ms)</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{result.avg.toFixed(1)}</div>
                <div className="stat-label">平均延迟(ms)</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{result.max.toFixed(1)}</div>
                <div className="stat-label">最大延迟(ms)</div>
              </div>
            </div>

            <div style={{ marginTop: '20px' }}>
              <div style={{ marginBottom: '12px', fontWeight: 500 }}>
                目标: {result.host} 
                <span className={`status-badge ${result.alive ? 'status-success' : 'status-error'}`} style={{ marginLeft: '8px' }}>
                  {result.alive ? '可达' : '不可达'}
                </span>
                {result.ttl && <span style={{ marginLeft: '8px', color: 'var(--text-secondary)' }}>TTL: {result.ttl}</span>}
              </div>

              <div className="ping-results">
                <table className="table">
                  <thead>
                    <tr>
                      <th>序号</th>
                      <th>响应时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.results.map((item, index) => (
                      <tr key={index}>
                        <td>{item.seq}</td>
                        <td>
                          <span style={{ 
                            color: item.time < 50 ? 'var(--success-color)' : 
                                   item.time < 150 ? 'var(--warning-color)' : 'var(--error-color)'
                          }}>
                            {item.time.toFixed(1)} ms
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default PingTest
