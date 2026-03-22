import { useState, useCallback } from 'react'
import type { PingResult, PingStatistics } from '../types'
import './PingTest.css'

function PingTest() {
  const [target, setTarget] = useState('www.baidu.com')
  const [pingResults, setPingResults] = useState<PingResult[]>([])
  const [isPinging, setIsPinging] = useState(false)
  const [statistics, setStatistics] = useState<PingStatistics>({
    min: 0,
    max: 0,
    avg: 0,
    packetLoss: 0,
    sent: 0,
    received: 0
  })
  const [error, setError] = useState<string | null>(null)

  const handlePing = useCallback(async () => {
    if (!target || isPinging) return
    
    if (!window.electronAPI) {
      setError('electronAPI 不可用，请重启应用')
      return
    }
    
    setIsPinging(true)
    setError(null)
    setPingResults([])
    
    try {
      const results = await window.electronAPI.ping(target, 10)
      setPingResults(results)
      
      const successfulResults = results.filter(r => r.success && r.time > 0)
      const times = successfulResults.map(r => r.time)
      
      if (times.length > 0) {
        setStatistics({
          min: Math.min(...times),
          max: Math.max(...times),
          avg: times.reduce((a, b) => a + b, 0) / times.length,
          packetLoss: ((results.length - successfulResults.length) / results.length) * 100,
          sent: results.length,
          received: successfulResults.length
        })
      } else {
        setStatistics({
          min: 0,
          max: 0,
          avg: 0,
          packetLoss: 100,
          sent: results.length,
          received: 0
        })
        setError('所有请求超时，请检查目标地址是否可达')
      }
    } catch (err) {
      console.error('Error pinging:', err)
      setError('Ping测试失败，请检查目标地址')
    } finally {
      setIsPinging(false)
    }
  }, [target, isPinging])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    handlePing()
  }

  const getLatencyClass = (time: number) => {
    if (time < 50) return 'excellent'
    if (time < 100) return 'good'
    if (time < 200) return 'fair'
    return 'poor'
  }

  return (
    <div className="ping-test-container">
      <h2>Ping 测试</h2>
      
      <form className="ping-form" onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder="请输入域名或IP地址"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          disabled={isPinging}
        />
        <button type="submit" disabled={isPinging || !target}>
          {isPinging ? '测试中...' : '开始测试'}
        </button>
      </form>
      
      {error && <div className="error-message">{error}</div>}
      
      {pingResults.length > 0 && (
        <div className="ping-results">
          <div className="statistics-grid">
            <div className="stat-card">
              <span className="stat-label">已发送</span>
              <span className="stat-value">{statistics.sent}</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">已接收</span>
              <span className="stat-value">{statistics.received}</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">丢包率</span>
              <span className={`stat-value ${statistics.packetLoss > 0 ? 'warning' : ''}`}>
                {statistics.packetLoss.toFixed(1)}%
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">最小延迟</span>
              <span className="stat-value">{statistics.min.toFixed(2)}ms</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">最大延迟</span>
              <span className="stat-value">{statistics.max.toFixed(2)}ms</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">平均延迟</span>
              <span className={`stat-value ${getLatencyClass(statistics.avg)}`}>
                {statistics.avg.toFixed(2)}ms
              </span>
            </div>
          </div>
          
          <div className="results-list">
            <h3>详细结果</h3>
            <div className="results-scroll">
              {pingResults.map((result, index) => (
                <div 
                  key={index} 
                  className={`result-item ${result.success ? 'success' : 'timeout'}`}
                >
                  <span className="seq">#{index + 1}</span>
                  {result.success ? (
                    <>
                      <span className={`latency ${getLatencyClass(result.time)}`}>
                        {result.time.toFixed(2)}ms
                      </span>
                      <span className="ttl">TTL={result.ttl}</span>
                    </>
                  ) : (
                    <span className="timeout-text">请求超时</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default PingTest
