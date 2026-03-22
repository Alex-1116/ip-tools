import { useState, useEffect, useCallback } from 'react'
import { lookupIP } from '../utils/api'
import { isValidIP } from '../utils/format'
import { LoadingSpinner } from './LoadingSpinner'
import type { IPLookupResult } from '../types'
import './IPLookupTab.css'

export function IPLookupTab() {
  const [ipAddress, setIpAddress] = useState('')
  const [result, setResult] = useState<IPLookupResult | null>(null)
  const [history, setHistory] = useState<IPLookupResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadCurrentIP = async () => {
      try {
        // 通过主进程获取公网IP，避免CORS问题
        const ip = await window.electronAPI.getPublicIP()
        if (ip && ip !== '获取失败') {
          setIpAddress(ip)
          await handleLookup(ip)
        }
      } catch {
        setError('无法获取当前IP')
      }
    }
    loadCurrentIP()
  }, [])

  const handleLookup = useCallback(async (ip: string) => {
    if (!ip.trim()) {
      setError('请输入IP地址')
      return
    }

    setLoading(true)
    setError(null)
    setResult(null)

    try {
      const data = await lookupIP(ip.trim())
      setResult(data)

      setHistory(prev => {
        const filtered = prev.filter(h => h.ip !== data.ip)
        return [data, ...filtered].slice(0, 10)
      })
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    handleLookup(ipAddress)
  }

  return (
    <div className="ip-lookup-tab">
      <div className="tab-header">
        <h2>IP归属地查询</h2>
      </div>

      <form className="lookup-form" onSubmit={handleSubmit}>
        <div className="input-group">
          <input
            type="text"
            placeholder="请输入IP地址 (例如: 8.8.8.8)"
            value={ipAddress}
            onChange={(e) => setIpAddress(e.target.value)}
            disabled={loading}
          />
          {ipAddress && !isValidIP(ipAddress) && (
            <span className="input-hint">请输入有效的IP地址</span>
          )}
        </div>
        <button type="submit" disabled={loading || !ipAddress.trim()}>
          {loading ? <LoadingSpinner size="small" /> : '查询'}
        </button>
      </form>

      {error && (
        <div className="error-message">
          <span className="error-icon">⚠️</span>
          {error}
        </div>
      )}

      {result && (
        <div className="result-card">
          <div className="result-header">
            <h3>查询结果</h3>
            <span className="ip-badge">{result.ip}</span>
          </div>
          <div className="result-grid">
            <div className="result-item">
              <span className="label">国家/地区</span>
              <span className="value">
                {result.country} {result.countryCode && `(${result.countryCode})`}
              </span>
            </div>
            <div className="result-item">
              <span className="label">省份/州</span>
              <span className="value">{result.region}</span>
            </div>
            <div className="result-item">
              <span className="label">城市</span>
              <span className="value">{result.city}</span>
            </div>
            <div className="result-item">
              <span className="label">运营商</span>
              <span className="value">{result.isp}</span>
            </div>
            <div className="result-item">
              <span className="label">组织</span>
              <span className="value">{result.org}</span>
            </div>
            <div className="result-item">
              <span className="label">时区</span>
              <span className="value">{result.timezone}</span>
            </div>
            {(result.lat || result.lon) && (
              <div className="result-item full-width">
                <span className="label">坐标</span>
                <span className="value">{result.lat}, {result.lon}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="history-section">
          <h3>查询历史</h3>
          <div className="history-list">
            {history.map((item, index) => (
              <button
                key={index}
                className="history-item"
                onClick={() => {
                  setIpAddress(item.ip)
                  handleLookup(item.ip)
                }}
              >
                <span className="history-ip">{item.ip}</span>
                <span className="history-location">
                  {item.country} {item.city}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
