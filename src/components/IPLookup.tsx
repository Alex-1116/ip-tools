import { useState, useEffect, useCallback } from 'react'
import { IPLookupResult } from '../types'
import './IPLookup.css'

function IPLookup() {
  const [ipAddress, setIpAddress] = useState('')
  const [lookupResult, setLookupResult] = useState<IPLookupResult | null>(null)
  const [history, setHistory] = useState<string[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const lookupIP = useCallback(async (ip: string) => {
    if (!ip) return
    
    setIsLoading(true)
    setError(null)
    setLookupResult(null)
    
    try {
      const response = await fetch(`https://ipapi.co/${ip}/json/`)
      const data = await response.json()
      
      if (data.error) {
        setError(data.reason || '查询失败，请检查IP地址格式')
        return
      }
      
      setLookupResult({
        country: data.country_name || '未知',
        city: data.city || '未知',
        region: data.region || '未知',
        isp: data.org || '未知',
        timezone: data.timezone || '未知',
        lat: data.latitude || 0,
        lon: data.longitude || 0
      })
      
      if (!history.includes(ip)) {
        setHistory(prev => [ip, ...prev].slice(0, 10))
      }
    } catch (err) {
      console.error('Error looking up IP:', err)
      setError('查询失败，请检查网络连接')
    } finally {
      setIsLoading(false)
    }
  }, [history])

  useEffect(() => {
    const lookupCurrentIP = async () => {
      try {
        const response = await fetch('https://api.ipify.org?format=json')
        const data = await response.json()
        setIpAddress(data.ip)
        lookupIP(data.ip)
      } catch (err) {
        console.error('Error getting current IP:', err)
      }
    }
    lookupCurrentIP()
  }, [])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    lookupIP(ipAddress)
  }

  const handleHistoryClick = (ip: string) => {
    setIpAddress(ip)
    lookupIP(ip)
  }

  return (
    <div className="ip-lookup-container">
      <h2>IP 归属地查询</h2>
      
      <form className="lookup-form" onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder="请输入IP地址，如: 8.8.8.8"
          value={ipAddress}
          onChange={(e) => setIpAddress(e.target.value)}
          disabled={isLoading}
        />
        <button type="submit" disabled={isLoading || !ipAddress}>
          {isLoading ? '查询中...' : '查询'}
        </button>
      </form>
      
      {error && <div className="error-message">{error}</div>}
      
      {lookupResult && (
        <div className="lookup-result">
          <div className="result-header">
            <h3>查询结果</h3>
            <span className="query-ip">{ipAddress}</span>
          </div>
          
          <div className="result-grid">
            <div className="result-item">
              <span className="label">国家/地区</span>
              <span className="value">{lookupResult.country}</span>
            </div>
            <div className="result-item">
              <span className="label">省份/州</span>
              <span className="value">{lookupResult.region}</span>
            </div>
            <div className="result-item">
              <span className="label">城市</span>
              <span className="value">{lookupResult.city}</span>
            </div>
            <div className="result-item">
              <span className="label">运营商</span>
              <span className="value">{lookupResult.isp}</span>
            </div>
            <div className="result-item">
              <span className="label">时区</span>
              <span className="value">{lookupResult.timezone}</span>
            </div>
            <div className="result-item">
              <span className="label">坐标</span>
              <span className="value">{lookupResult.lat}, {lookupResult.lon}</span>
            </div>
          </div>
        </div>
      )}
      
      {history.length > 0 && (
        <div className="lookup-history">
          <h3>查询历史</h3>
          <div className="history-list">
            {history.map((ip, index) => (
              <button 
                key={index} 
                className="history-item"
                onClick={() => handleHistoryClick(ip)}
              >
                {ip}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default IPLookup
