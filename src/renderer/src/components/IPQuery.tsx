import { useState, useEffect } from 'react'
import type { IPLocation, QueryHistory } from '../../../shared/types'

const IPQuery: React.FC = () => {
  const [ip, setIP] = useState('')
  const [result, setResult] = useState<IPLocation | null>(null)
  const [loading, setLoading] = useState(false)
  const [history, setHistory] = useState<QueryHistory[]>([])

  useEffect(() => {
    loadHistory()
  }, [])

  const loadHistory = async () => {
    const h = await window.electronAPI.getHistory()
    setHistory(h.filter(item => item.type === 'ip'))
  }

  const handleQuery = async () => {
    if (!ip.trim()) return
    
    setLoading(true)
    try {
      const res = await window.electronAPI.queryIPLocation(ip.trim())
      setResult(res)
      if (res) {
        loadHistory()
      }
    } catch (error) {
      console.error('Query failed:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleClearHistory = async () => {
    await window.electronAPI.clearHistory()
    setHistory([])
  }

  const handleHistoryClick = (query: string) => {
    setIP(query)
    handleQuery()
  }

  return (
    <div>
      <div className="card">
        <div className="card-title">IP归属地查询</div>
        <div className="input-group">
          <input
            type="text"
            className="input"
            placeholder="请输入IP地址，如：8.8.8.8"
            value={ip}
            onChange={(e) => setIP(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleQuery()}
          />
          <button 
            className="btn btn-primary" 
            onClick={handleQuery}
            disabled={loading || !ip.trim()}
          >
            {loading ? '查询中...' : '查询'}
          </button>
        </div>

        {result && (
          <div className="info-grid" style={{ marginTop: '20px' }}>
            <div className="info-item">
              <div className="info-label">IP地址</div>
              <div className="info-value">{result.ip}</div>
            </div>
            <div className="info-item">
              <div className="info-label">国家/地区</div>
              <div className="info-value">{result.country}</div>
            </div>
            <div className="info-item">
              <div className="info-label">省份/州</div>
              <div className="info-value">{result.region}</div>
            </div>
            <div className="info-item">
              <div className="info-label">城市</div>
              <div className="info-value">{result.city}</div>
            </div>
            <div className="info-item">
              <div className="info-label">运营商</div>
              <div className="info-value">{result.isp}</div>
            </div>
            {result.latitude && result.longitude && (
              <div className="info-item">
                <div className="info-label">经纬度</div>
                <div className="info-value">{result.latitude}, {result.longitude}</div>
              </div>
            )}
            {result.timezone && (
              <div className="info-item">
                <div className="info-label">时区</div>
                <div className="info-value">{result.timezone}</div>
              </div>
            )}
          </div>
        )}
      </div>

      {history.length > 0 && (
        <div className="card">
          <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>查询历史</span>
            <button className="btn btn-secondary" onClick={handleClearHistory}>清空</button>
          </div>
          <div className="history-list">
            {history.slice(0, 10).map((item) => (
              <div 
                key={item.id} 
                className="history-item"
                onClick={() => handleHistoryClick(item.query as string)}
              >
                <span className="history-query">{item.query as string}</span>
                <span className="history-time">
                  {new Date(item.timestamp).toLocaleString('zh-CN')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default IPQuery
