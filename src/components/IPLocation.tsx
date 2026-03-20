import { useState, useEffect } from 'react'
import './IPLocation.css'

interface LocationData {
  ip: string
  country: string
  region: string
  city: string
  isp: string
  lat: number
  lon: number
  timezone: string
}

interface HistoryItem {
  ip: string
  location: string
  timestamp: number
}

export default function IPLocation() {
  const [inputIp, setInputIp] = useState('')
  const [locationData, setLocationData] = useState<LocationData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [showHistory, setShowHistory] = useState(false)

  // 加载本地历史记录
  useEffect(() => {
    const saved = localStorage.getItem('ipLocationHistory')
    if (saved) {
      try {
        setHistory(JSON.parse(saved))
      } catch (e) {
        console.error('Failed to parse history:', e)
      }
    }
  }, [])

  // 保存历史记录
  const saveHistory = (newHistory: HistoryItem[]) => {
    setHistory(newHistory)
    localStorage.setItem('ipLocationHistory', JSON.stringify(newHistory))
  }

  const queryLocation = async (ip: string) => {
    if (!ip.trim()) {
      setError('请输入IP地址')
      return
    }

    try {
      setLoading(true)
      setError('')
      
      const result = await window.electronAPI.queryIpLocation(ip.trim())
      
      if (result.success && result.data) {
        setLocationData(result.data)
        
        // 添加到历史记录
        const newItem: HistoryItem = {
          ip: result.data.ip,
          location: `${result.data.country} ${result.data.city}`,
          timestamp: Date.now()
        }
        
        const newHistory = [newItem, ...history.filter(h => h.ip !== newItem.ip)].slice(0, 20)
        saveHistory(newHistory)
      } else {
        setError(result.error || '查询失败')
        setLocationData(null)
      }
    } catch (err) {
      setError('查询失败，请检查网络连接')
      setLocationData(null)
    } finally {
      setLoading(false)
    }
  }

  const queryMyIP = async () => {
    try {
      setLoading(true)
      setError('')
      
      const result = await window.electronAPI.getPublicIp()
      if (result.success && result.ip) {
        setInputIp(result.ip)
        await queryLocation(result.ip)
      } else {
        setError('无法获取本机IP')
      }
    } catch (err) {
      setError('获取本机IP失败')
    } finally {
      setLoading(false)
    }
  }

  const clearHistory = () => {
    setHistory([])
    localStorage.removeItem('ipLocationHistory')
  }

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleString('zh-CN')
  }

  return (
    <div className="ip-location">
      <div className="query-section">
        <h2>🔍 IP归属地查询</h2>
        
        <div className="search-box">
          <input
            type="text"
            value={inputIp}
            onChange={(e) => setInputIp(e.target.value)}
            placeholder="输入IP地址 (例如: 8.8.8.8)"
            onKeyDown={(e) => e.key === 'Enter' && queryLocation(inputIp)}
          />
          <button 
            className="query-btn"
            onClick={() => queryLocation(inputIp)}
            disabled={loading}
          >
            {loading ? '查询中...' : '🔍 查询'}
          </button>
        </div>

        <button className="my-ip-btn" onClick={queryMyIP} disabled={loading}>
          📍 查询我的IP
        </button>

        {error && <div className="error-message">{error}</div>}
      </div>

      {locationData && (
        <div className="result-card">
          <h3>📍 查询结果</h3>
          <div className="location-info">
            <div className="info-row">
              <span className="label">IP地址:</span>
              <span className="value">{locationData.ip}</span>
            </div>
            <div className="info-row">
              <span className="label">国家/地区:</span>
              <span className="value">{locationData.country}</span>
            </div>
            <div className="info-row">
              <span className="label">省份/州:</span>
              <span className="value">{locationData.region}</span>
            </div>
            <div className="info-row">
              <span className="label">城市:</span>
              <span className="value">{locationData.city}</span>
            </div>
            <div className="info-row">
              <span className="label">运营商:</span>
              <span className="value">{locationData.isp}</span>
            </div>
            <div className="info-row">
              <span className="label">时区:</span>
              <span className="value">{locationData.timezone}</span>
            </div>
            <div className="info-row">
              <span className="label">坐标:</span>
              <span className="value">{locationData.lat}, {locationData.lon}</span>
            </div>
          </div>
        </div>
      )}

      {/* 历史记录 */}
      <div className="history-section">
        <div className="history-header">
          <h3 onClick={() => setShowHistory(!showHistory)}>
            📜 查询历史 {showHistory ? '▼' : '▶'}
          </h3>
          {history.length > 0 && (
            <button className="clear-btn" onClick={clearHistory}>
              清空
            </button>
          )}
        </div>
        
        {showHistory && (
          <div className="history-list">
            {history.length === 0 ? (
              <p className="no-history">暂无查询记录</p>
            ) : (
              history.map((item, index) => (
                <div 
                  key={index} 
                  className="history-item"
                  onClick={() => {
                    setInputIp(item.ip)
                    queryLocation(item.ip)
                  }}
                >
                  <span className="history-ip">{item.ip}</span>
                  <span className="history-location">{item.location}</span>
                  <span className="history-time">{formatTime(item.timestamp)}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}
