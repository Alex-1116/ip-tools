import { useState, useRef, useCallback } from 'react'
import type { PingResult, PingStatistics } from '../types'
import './PingTab.css'

const PRESET_TARGETS = [
  { name: '百度', host: 'www.baidu.com' },
  { name: '谷歌', host: 'www.google.com' },
  { name: 'Cloudflare', host: '1.1.1.1' },
  { name: '阿里云', host: 'www.aliyun.com' },
  { name: '腾讯云', host: 'cloud.tencent.com' },
]

export function PingTab() {
  const [target, setTarget] = useState('www.baidu.com')
  const [count, setCount] = useState(10)
  const [results, setResults] = useState<PingResult[]>([])
  const [statistics, setStatistics] = useState<PingStatistics | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const abortRef = useRef(false)

  const calculateStats = useCallback((pingResults: PingResult[]): PingStatistics => {
    const successful = pingResults.filter(r => r.success && r.time > 0)
    const times = successful.map(r => r.time)

    if (times.length === 0) {
      return {
        min: 0,
        max: 0,
        avg: 0,
        packetLoss: 100,
        sent: pingResults.length,
        received: 0
      }
    }

    return {
      min: Math.min(...times),
      max: Math.max(...times),
      avg: times.reduce((a, b) => a + b, 0) / times.length,
      packetLoss: ((pingResults.length - successful.length) / pingResults.length) * 100,
      sent: pingResults.length,
      received: successful.length
    }
  }, [])

  const handlePing = useCallback(async () => {
    if (!target.trim() || loading) return

    setLoading(true)
    setError(null)
    setResults([])
    setStatistics(null)
    setProgress(0)
    abortRef.current = false

    try {
      const pingResults = await window.electronAPI.ping(target.trim(), count)

      if (abortRef.current) return

      setResults(pingResults)
      setStatistics(calculateStats(pingResults))
    } catch (err) {
      setError('Ping测试失败: ' + String(err))
    } finally {
      setLoading(false)
      setProgress(0)
    }
  }, [target, count, loading, calculateStats])

  const handleStop = () => {
    abortRef.current = true
    setLoading(false)
  }

  const handlePresetClick = (host: string) => {
    setTarget(host)
    setResults([])
    setStatistics(null)
  }

  const getResultColor = (result: PingResult): string => {
    if (!result.success) return 'failed'
    if (result.time < 50) return 'excellent'
    if (result.time < 100) return 'good'
    if (result.time < 200) return 'fair'
    return 'poor'
  }

  return (
    <div className="ping-tab">
      <div className="tab-header">
        <h2>Ping测试</h2>
      </div>

      <div className="preset-targets">
        <span className="preset-label">快速选择:</span>
        {PRESET_TARGETS.map((preset) => (
          <button
            key={preset.host}
            className="preset-btn"
            onClick={() => handlePresetClick(preset.host)}
          >
            {preset.name}
          </button>
        ))}
      </div>

      <div className="ping-form">
        <div className="input-row">
          <input
            type="text"
            placeholder="请输入域名或IP地址"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            disabled={loading}
          />
          <div className="count-selector">
            <label>次数:</label>
            <select
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              disabled={loading}
            >
              <option value={4}>4</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </div>
        </div>
        <div className="button-row">
          {loading ? (
            <button className="stop-btn" onClick={handleStop}>
              停止测试
            </button>
          ) : (
            <button
              className="start-btn"
              onClick={handlePing}
              disabled={!target.trim()}
            >
              开始测试
            </button>
          )}
        </div>
      </div>

      {loading && (
        <div className="progress-bar">
          <div className="progress-fill" style={{ width: `${progress}%` }} />
        </div>
      )}

      {error && (
        <div className="error-message">
          <span className="error-icon">⚠️</span>
          {error}
        </div>
      )}

      {statistics && (
        <div className="statistics-card">
          <h3>统计信息</h3>
          <div className="stats-grid">
            <div className="stat-item">
              <span className="stat-value">{statistics.sent}</span>
              <span className="stat-label">发送</span>
            </div>
            <div className="stat-item">
              <span className="stat-value">{statistics.received}</span>
              <span className="stat-label">接收</span>
            </div>
            <div className="stat-item">
              <span className="stat-value">{statistics.packetLoss.toFixed(1)}%</span>
              <span className="stat-label">丢包率</span>
            </div>
            <div className="stat-item">
              <span className="stat-value">{statistics.min.toFixed(1)}ms</span>
              <span className="stat-label">最小</span>
            </div>
            <div className="stat-item">
              <span className="stat-value">{statistics.max.toFixed(1)}ms</span>
              <span className="stat-label">最大</span>
            </div>
            <div className="stat-item">
              <span className="stat-value">{statistics.avg.toFixed(1)}ms</span>
              <span className="stat-label">平均</span>
            </div>
          </div>
        </div>
      )}

      {results.length > 0 && (
        <div className="results-section">
          <h3>详细结果</h3>
          <div className="results-list">
            {results.map((result, index) => (
              <div key={index} className={`result-item ${getResultColor(result)}`}>
                <span className="result-seq">#{index + 1}</span>
                {result.success ? (
                  <>
                    <span className="result-status success">✓</span>
                    <span className="result-time">{result.time.toFixed(1)}ms</span>
                    <span className="result-ttl">TTL={result.ttl}</span>
                  </>
                ) : (
                  <>
                    <span className="result-status failed">✗</span>
                    <span className="result-time">超时</span>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
