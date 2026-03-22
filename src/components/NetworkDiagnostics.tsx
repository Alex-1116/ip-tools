import { useState, useCallback } from 'react'
import './NetworkDiagnostics.css'

type DiagnosticType = 'tracert' | 'dns' | 'whois'

function NetworkDiagnostics() {
  const [diagnosticType, setDiagnosticType] = useState<DiagnosticType>('tracert')
  const [target, setTarget] = useState('www.baidu.com')
  const [results, setResults] = useState<string[]>([])
  const [isRunning, setIsRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDiagnostic = useCallback(async () => {
    if (!target || isRunning) return
    
    if (!window.electronAPI) {
      setError('electronAPI 不可用，请重启应用')
      return
    }
    
    setIsRunning(true)
    setError(null)
    setResults([])
    
    try {
      let diagnosticResults: string[]
      
      switch (diagnosticType) {
        case 'tracert':
          diagnosticResults = await window.electronAPI.tracert(target)
          break
        case 'dns':
          diagnosticResults = await window.electronAPI.dnsLookup(target)
          break
        case 'whois':
          diagnosticResults = await window.electronAPI.whois(target)
          break
        default:
          diagnosticResults = []
      }
      
      setResults(diagnosticResults)
      
      if (diagnosticResults.length === 0) {
        setError('未获取到结果')
      }
    } catch (err) {
      console.error('Error running diagnostic:', err)
      setError('执行诊断时发生错误')
    } finally {
      setIsRunning(false)
    }
  }, [target, diagnosticType, isRunning])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    handleDiagnostic()
  }

  const getDiagnosticInfo = () => {
    switch (diagnosticType) {
      case 'tracert':
        return { title: '路由追踪', desc: '追踪数据包到达目标所经过的路由' }
      case 'dns':
        return { title: 'DNS 查询', desc: '查询域名的DNS解析记录' }
      case 'whois':
        return { title: 'Whois 查询', desc: '查询域名的注册信息' }
    }
  }

  const info = getDiagnosticInfo()

  return (
    <div className="diagnostics-container">
      <h2>网络诊断</h2>
      
      <div className="diagnostic-types">
        <button 
          className={`type-btn ${diagnosticType === 'tracert' ? 'active' : ''}`}
          onClick={() => setDiagnosticType('tracert')}
        >
          <span className="icon">🔄</span>
          <span className="label">路由追踪</span>
        </button>
        <button 
          className={`type-btn ${diagnosticType === 'dns' ? 'active' : ''}`}
          onClick={() => setDiagnosticType('dns')}
        >
          <span className="icon">🔍</span>
          <span className="label">DNS查询</span>
        </button>
        <button 
          className={`type-btn ${diagnosticType === 'whois' ? 'active' : ''}`}
          onClick={() => setDiagnosticType('whois')}
        >
          <span className="icon">📋</span>
          <span className="label">Whois查询</span>
        </button>
      </div>
      
      <div className="diagnostic-info">
        <strong>{info.title}</strong> - {info.desc}
      </div>
      
      <form className="diagnostic-form" onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder="请输入域名或IP地址"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          disabled={isRunning}
        />
        <button type="submit" disabled={isRunning || !target}>
          {isRunning ? '执行中...' : '开始诊断'}
        </button>
      </form>
      
      {error && <div className="error-message">{error}</div>}
      
      {results.length > 0 && (
        <div className="diagnostic-results">
          <div className="results-header">
            <h3>诊断结果</h3>
            <button 
              className="copy-btn"
              onClick={() => navigator.clipboard.writeText(results.join('\n'))}
            >
              复制结果
            </button>
          </div>
          <pre>{results.join('\n')}</pre>
        </div>
      )}
    </div>
  )
}

export default NetworkDiagnostics
