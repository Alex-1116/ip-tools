import { useState, useCallback } from 'react'
import { LoadingSpinner } from './LoadingSpinner'
import type { DiagnosticType } from '../types'
import './DiagnosticsTab.css'

const DIAGNOSTIC_TYPES: { value: DiagnosticType; label: string; icon: string; description: string }[] = [
  { value: 'tracert', label: '路由追踪', icon: '🛤️', description: '追踪数据包到达目标的路由路径' },
  { value: 'dns', label: 'DNS查询', icon: '🔍', description: '查询域名的DNS解析记录' },
  { value: 'whois', label: 'Whois查询', icon: '📋', description: '查询域名注册信息' },
  { value: 'port', label: '端口扫描', icon: '🔌', description: '扫描目标主机的开放端口' },
]

const PRESET_TARGETS = [
  { name: '百度', host: 'www.baidu.com' },
  { name: '谷歌', host: 'www.google.com' },
  { name: 'Cloudflare', host: 'cloudflare.com' },
  { name: 'GitHub', host: 'github.com' },
]

const COMMON_PORTS = [21, 22, 23, 25, 53, 80, 110, 143, 443, 993, 995, 3306, 3389, 5432, 8080, 8443]

export function DiagnosticsTab() {
  const [diagnosticType, setDiagnosticType] = useState<DiagnosticType>('tracert')
  const [target, setTarget] = useState('www.baidu.com')
  const [results, setResults] = useState<string[]>([])
  const [portResults, setPortResults] = useState<{ port: number; status: 'open' | 'closed' | 'filtered' }[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDiagnostic = useCallback(async () => {
    if (!target.trim() || loading) return

    setLoading(true)
    setError(null)
    setResults([])
    setPortResults(null)

    try {
      switch (diagnosticType) {
        case 'tracert': {
          const tracertResults = await window.electronAPI.tracert(target.trim())
          setResults(tracertResults)
          break
        }
        case 'dns': {
          const dnsResults = await window.electronAPI.dnsLookup(target.trim())
          setResults(dnsResults)
          break
        }
        case 'whois': {
          const whoisResults = await window.electronAPI.whois(target.trim())
          setResults(whoisResults)
          break
        }
        case 'port': {
          const scanResults = await window.electronAPI.portScan(target.trim(), COMMON_PORTS)
          setPortResults(scanResults)
          break
        }
      }
    } catch (err) {
      setError('诊断失败: ' + String(err))
    } finally {
      setLoading(false)
    }
  }, [diagnosticType, target, loading])

  const handleTypeChange = (type: DiagnosticType) => {
    setDiagnosticType(type)
    setResults([])
    setPortResults(null)
    setError(null)
  }

  const handlePresetClick = (host: string) => {
    setTarget(host)
    setResults([])
    setPortResults(null)
  }

  const getPortStatusClass = (status: string) => {
    switch (status) {
      case 'open': return 'status-open'
      case 'closed': return 'status-closed'
      case 'filtered': return 'status-filtered'
      default: return ''
    }
  }

  const getPortStatusText = (status: string) => {
    switch (status) {
      case 'open': return '开放'
      case 'closed': return '关闭'
      case 'filtered': return '过滤'
      default: return status
    }
  }

  return (
    <div className="diagnostics-tab">
      <div className="tab-header">
        <h2>网络诊断</h2>
      </div>

      <div className="diagnostic-types">
        {DIAGNOSTIC_TYPES.map((type) => (
          <button
            key={type.value}
            className={`type-card ${diagnosticType === type.value ? 'active' : ''}`}
            onClick={() => handleTypeChange(type.value)}
          >
            <span className="type-icon">{type.icon}</span>
            <span className="type-label">{type.label}</span>
            <span className="type-desc">{type.description}</span>
          </button>
        ))}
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

      <div className="diagnostic-form">
        <input
          type="text"
          placeholder={`请输入${diagnosticType === 'port' ? 'IP地址' : '域名或IP地址'}`}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          disabled={loading}
        />
        <button
          onClick={handleDiagnostic}
          disabled={!target.trim() || loading}
        >
          {loading ? <LoadingSpinner size="small" /> : '开始诊断'}
        </button>
      </div>

      {error && (
        <div className="error-message">
          <span className="error-icon">⚠️</span>
          {error}
        </div>
      )}

      {portResults && (
        <div className="port-results">
          <h3>端口扫描结果</h3>
          <div className="port-grid">
            {portResults.map((result) => (
              <div key={result.port} className={`port-item ${getPortStatusClass(result.status)}`}>
                <span className="port-number">{result.port}</span>
                <span className="port-status">{getPortStatusText(result.status)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {results.length > 0 && (
        <div className="results-section">
          <div className="results-header">
            <h3>诊断结果</h3>
            <span className="results-count">{results.length} 行</span>
          </div>
          <div className="results-content">
            {results.map((line, index) => (
              <div key={index} className="result-line">
                <span className="line-number">{index + 1}</span>
                <span className="line-content">{line}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
