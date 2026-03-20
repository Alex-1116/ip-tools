import { useState, useRef, useEffect } from 'react'
import './PingTest.css'

interface PingResult {
  host: string
  ip?: string
  alive: boolean
  time?: number
  times?: number[]
  min?: string
  max?: string
  avg?: string
  packetLoss?: number
  stddev?: string
}

interface PingHistory {
  host: string
  timestamp: number
  avg: string
  packetLoss?: number
}

export default function PingTest() {
  const [host, setHost] = useState('')
  const [count, setCount] = useState(4)
  const [results, setResults] = useState<PingResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [isContinuous, setIsContinuous] = useState(false)
  const continuousRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [history, setHistory] = useState<PingHistory[]>([])

  // 加载历史记录
  useEffect(() => {
    const saved = localStorage.getItem('pingHistory')
    if (saved) {
      try {
        setHistory(JSON.parse(saved))
      } catch (e) {
        console.error('Failed to parse ping history:', e)
      }
    }
  }, [])

  // 保存历史记录
  const saveHistory = (newHistory: PingHistory[]) => {
    setHistory(newHistory)
    localStorage.setItem('pingHistory', JSON.stringify(newHistory))
  }

  const performPing = async (targetHost: string, pingCount: number) => {
    if (!targetHost.trim()) {
      setError('请输入目标地址')
      return null
    }

    try {
      setError('')
      const result = await window.electronAPI.pingHost(targetHost.trim(), pingCount)
      
      if (result.success) {
        return result
      } else {
        setError(result.error || 'Ping 失败')
        return null
      }
    } catch (err) {
      setError('Ping 失败，请检查网络连接')
      return null
    }
  }

  const startPing = async () => {
    if (loading && !isContinuous) return

    const result = await performPing(host, count)
    if (result) {
      const pingResult: PingResult = {
        host: result.host || host,
        ip: result.ip,
        alive: result.alive || false,
        time: result.time,
        times: result.times,
        min: result.min,
        max: result.max,
        avg: result.avg,
        packetLoss: result.packetLoss,
        stddev: result.stddev
      }
      setResults(prev => [pingResult, ...prev].slice(0, 50))
      
      // 添加到历史记录
      const newItem: PingHistory = {
        host: pingResult.host,
        timestamp: Date.now(),
        avg: pingResult.avg || 'N/A',
        packetLoss: pingResult.packetLoss
      }
      const newHistory = [newItem, ...history.filter(h => h.host !== pingResult.host)].slice(0, 20)
      saveHistory(newHistory)
    }
  }

  const startContinuousPing = async () => {
    if (isContinuous) {
      // 停止连续ping
      if (continuousRef.current) {
        clearInterval(continuousRef.current)
        continuousRef.current = null
      }
      setIsContinuous(false)
      setLoading(false)
    } else {
      // 开始连续ping
      if (!host.trim()) {
        setError('请输入目标地址')
        return
      }
      
      setIsContinuous(true)
      setLoading(true)
      
      // 立即执行一次
      await startPing()
      
      // 每2秒执行一次
      continuousRef.current = setInterval(async () => {
        await startPing()
      }, 2000)
    }
  }

  const stopContinuousPing = () => {
    if (continuousRef.current) {
      clearInterval(continuousRef.current)
      continuousRef.current = null
    }
    setIsContinuous(false)
    setLoading(false)
  }

  useEffect(() => {
    return () => {
      if (continuousRef.current) {
        clearInterval(continuousRef.current)
      }
    }
  }, [])

  const clearResults = () => {
    setResults([])
  }

  const getStatusColor = (packetLoss?: number) => {
    if (packetLoss === undefined) return '#999'
    if (packetLoss === 0) return '#4caf50'
    if (packetLoss < 10) return '#ff9800'
    return '#f44336'
  }

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleString('zh-CN')
  }

  return (
    <div className="ping-test">
      <div className="ping-header">
        <h2>📡 Ping 测试</h2>
        <p>测试到目标主机的网络连通性和延迟</p>
      </div>

      <div className="ping-controls">
        <div className="input-group">
          <input
            type="text"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            placeholder="输入域名或IP地址 (例如: google.com 或 8.8.8.8)"
            onKeyDown={(e) => e.key === 'Enter' && !isContinuous && startPing()}
            disabled={isContinuous}
          />
        </div>

        <div className="control-row">
          <div className="count-selector">
            <label>次数:</label>
            <select 
              value={count} 
              onChange={(e) => setCount(Number(e.target.value))}
              disabled={isContinuous}
            >
              <option value={4}>4 次</option>
              <option value={10}>10 次</option>
              <option value={20}>20 次</option>
              <option value={50}>50 次</option>
            </select>
          </div>

          <div className="button-group">
            <button 
              className="ping-btn"
              onClick={startPing}
              disabled={loading || isContinuous}
            >
              {loading && !isContinuous ? '测试中...' : '▶️ 开始测试'}
            </button>
            
            <button 
              className={`continuous-btn ${isContinuous ? 'stop' : ''}`}
              onClick={startContinuousPing}
            >
              {isContinuous ? '⏹️ 停止' : '🔁 连续测试'}
            </button>
            
            <button className="clear-btn" onClick={clearResults}>
              🗑️ 清空
            </button>
          </div>
        </div>

        {error && <div className="error-message">{error}</div>}
      </div>

      {/* 快速选择 */}
      <div className="quick-select">
        <span>快速选择:</span>
        {['baidu.com', 'google.com', '8.8.8.8', '114.114.114.114', 'localhost'].map(h => (
          <button 
            key={h} 
            className="quick-btn"
            onClick={() => setHost(h)}
            disabled={isContinuous}
          >
            {h}
          </button>
        ))}
      </div>

      {/* 结果展示 */}
      {results.length > 0 && (
        <div className="results-section">
          <h3>📊 测试结果</h3>
          <div className="results-list">
            {results.map((result, index) => (
              <div 
                key={index} 
                className={`result-card ${result.alive ? 'success' : 'failed'}`}
              >
                <div className="result-header">
                  <span className="host-name">{result.host}</span>
                  <span 
                    className="status-badge"
                    style={{ backgroundColor: getStatusColor(result.packetLoss) }}
                  >
                    {result.alive ? '✓ 连通' : '✗ 不通'}
                  </span>
                </div>
                
                {result.alive && (
                  <div className="result-details">
                    <div className="detail-grid">
                      <div className="detail-item">
                        <span className="label">IP地址:</span>
                        <span className="value">{result.ip}</span>
                      </div>
                      <div className="detail-item">
                        <span className="label">平均延迟:</span>
                        <span className="value highlight">{result.avg} ms</span>
                      </div>
                      <div className="detail-item">
                        <span className="label">最小延迟:</span>
                        <span className="value">{result.min} ms</span>
                      </div>
                      <div className="detail-item">
                        <span className="label">最大延迟:</span>
                        <span className="value">{result.max} ms</span>
                      </div>
                      <div className="detail-item">
                        <span className="label">丢包率:</span>
                        <span 
                          className="value"
                          style={{ color: getStatusColor(result.packetLoss) }}
                        >
                          {result.packetLoss}%
                        </span>
                      </div>
                      <div className="detail-item">
                        <span className="label">标准差:</span>
                        <span className="value">{result.stddev} ms</span>
                      </div>
                    </div>
                    
                    {result.times && result.times.length > 0 && (
                      <div className="times-chart">
                        <span className="label">响应时间:</span>
                        <div className="time-bars">
                          {result.times.map((time, i) => (
                            <div 
                              key={i}
                              className="time-bar"
                              style={{ 
                                height: `${Math.min(time / 2, 100)}%`,
                                backgroundColor: time > 100 ? '#ff9800' : '#4caf50'
                              }}
                              title={`${time}ms`}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 历史记录 */}
      {history.length > 0 && (
        <div className="history-section">
          <h3>📜 历史记录</h3>
          <div className="history-list">
            {history.map((item, index) => (
              <div 
                key={index} 
                className="history-item"
                onClick={() => {
                  setHost(item.host)
                  stopContinuousPing()
                }}
              >
                <span className="history-host">{item.host}</span>
                <span className="history-avg">平均: {item.avg}ms</span>
                <span 
                  className="history-loss"
                  style={{ color: getStatusColor(item.packetLoss) }}
                >
                  丢包: {item.packetLoss}%
                </span>
                <span className="history-time">{formatTime(item.timestamp)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
