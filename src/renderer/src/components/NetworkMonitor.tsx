import { useState, useEffect, useRef, useCallback } from 'react'
import type { 
  MonitorConfig, 
  MonitorDataPoint, 
  MonitorStats, 
  NetworkEvent, 
  MonitorTarget,
  TargetMonitorStats
} from '../../../shared/types'

type TimeRange = 60000 | 300000 | 900000

const TIME_RANGES: { value: TimeRange; label: string }[] = [
  { value: 60000, label: '1分钟' },
  { value: 300000, label: '5分钟' },
  { value: 900000, label: '15分钟' }
]

const NetworkMonitor: React.FC = () => {
  const [isRunning, setIsRunning] = useState(false)
  const [config, setConfig] = useState<MonitorConfig>({
    targets: [
      { id: 'gateway', name: '本地网关', host: '192.168.1.1', enabled: true },
      { id: 'google-dns', name: 'Google DNS', host: '8.8.8.8', enabled: true },
      { id: '114-dns', name: '114 DNS', host: '114.114.114.114', enabled: true }
    ],
    interval: 2000,
    latencyThreshold: 100,
    packetLossThreshold: 10,
    alertEnabled: true,
    soundEnabled: false
  })
  const [stats, setStats] = useState<MonitorStats | null>(null)
  const [events, setEvents] = useState<NetworkEvent[]>([])
  const [timeRange, setTimeRange] = useState<TimeRange>(60000)
  const [showSettings, setShowSettings] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [reportData, setReportData] = useState<any>(null)
  const [floatingVisible, setFloatingVisible] = useState(false)
  const [selectedTargetId, setSelectedTargetId] = useState<string>('')
  const [showAddTarget, setShowAddTarget] = useState(false)
  const [newTarget, setNewTarget] = useState({ name: '', host: '' })
  const [dataPoints, setDataPoints] = useState<MonitorDataPoint[]>([])
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const initMonitor = async () => {
      try {
        const status = await window.electronAPI.monitorGetStatus()
        setIsRunning(status.running)
        const savedConfig = await window.electronAPI.monitorGetConfig()
        setConfig(savedConfig)
        const savedStats = await window.electronAPI.monitorGetStats()
        setStats(savedStats)
        const savedEvents = await window.electronAPI.monitorGetEvents(50)
        setEvents(savedEvents)
        const floatingStatus = await window.electronAPI.getFloatingStatus()
        setFloatingVisible(floatingStatus.visible)
        
        if (savedConfig.targets.length > 0) {
          setSelectedTargetId(savedConfig.targets[0].id)
          loadTargetData(savedConfig.targets[0].id)
        }
      } catch (error) {
        console.error('Failed to initialize monitor:', error)
      }
    }
    initMonitor()
  }, [])

  const loadTargetData = async (targetId: string) => {
    try {
      const data = await window.electronAPI.monitorGetData(targetId, timeRange)
      setDataPoints(data)
    } catch (error) {
      console.error('Failed to load target data:', error)
    }
  }

  useEffect(() => {
    if (selectedTargetId) {
      loadTargetData(selectedTargetId)
    }
  }, [selectedTargetId, timeRange])

  useEffect(() => {
    const unsubscribeData = window.electronAPI.onMonitorData((data) => {
      setStats(data.stats)
      if (selectedTargetId) {
        loadTargetData(selectedTargetId)
      }
    })

    const unsubscribeStatus = window.electronAPI.onMonitorStatus((data) => {
      setIsRunning(data.running)
    })

    const unsubscribeEvent = window.electronAPI.onMonitorEvent((data) => {
      setEvents(prev => [data.event, ...prev].slice(0, 100))
    })

    return () => {
      unsubscribeData()
      unsubscribeStatus()
      unsubscribeEvent()
    }
  }, [selectedTargetId, timeRange])

  const drawChart = useCallback(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const rect = container.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    canvas.width = rect.width * dpr
    canvas.height = rect.height * dpr
    canvas.style.width = `${rect.width}px`
    canvas.style.height = `${rect.height}px`
    ctx.scale(dpr, dpr)

    const width = rect.width
    const height = rect.height
    const padding = { top: 20, right: 20, bottom: 30, left: 50 }
    const chartWidth = width - padding.left - padding.right
    const chartHeight = height - padding.top - padding.bottom

    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, 0, width, height)

    const relevantPoints = dataPoints.filter(p => p.timestamp > Date.now() - timeRange)
    if (relevantPoints.length < 2) {
      ctx.fillStyle = '#64748b'
      ctx.font = '14px -apple-system, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('等待数据...', width / 2, height / 2)
      return
    }

    const latencies = relevantPoints.filter(p => p.latency !== null).map(p => p.latency as number)
    const maxLatency = Math.max(...latencies, config.latencyThreshold * 1.5, 50)

    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 1
    for (let i = 0; i <= 4; i++) {
      const y = padding.top + (chartHeight / 4) * i
      ctx.beginPath()
      ctx.moveTo(padding.left, y)
      ctx.lineTo(width - padding.right, y)
      ctx.stroke()

      const value = Math.round(maxLatency - (maxLatency / 4) * i)
      ctx.fillStyle = '#64748b'
      ctx.font = '11px -apple-system, sans-serif'
      ctx.textAlign = 'right'
      ctx.fillText(`${value}ms`, padding.left - 8, y + 4)
    }

    const thresholdY = padding.top + chartHeight * (1 - config.latencyThreshold / maxLatency)
    ctx.strokeStyle = '#f59e0b'
    ctx.lineWidth = 1
    ctx.setLineDash([5, 5])
    ctx.beginPath()
    ctx.moveTo(padding.left, thresholdY)
    ctx.lineTo(width - padding.right, thresholdY)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.fillStyle = 'rgba(239, 68, 68, 0.1)'
    ctx.fillRect(padding.left, padding.top, chartWidth, thresholdY - padding.top)

    const points: { x: number; y: number; success: boolean }[] = []
    relevantPoints.forEach((point, index) => {
      const x = padding.left + (index / Math.max(relevantPoints.length - 1, 1)) * chartWidth
      const y = point.latency !== null
        ? padding.top + chartHeight * (1 - point.latency / maxLatency)
        : padding.top + chartHeight
      points.push({ x, y, success: point.success })
    })

    if (points.length === 0) return

    const gradient = ctx.createLinearGradient(0, padding.top, 0, padding.top + chartHeight)
    gradient.addColorStop(0, 'rgba(59, 130, 246, 0.3)')
    gradient.addColorStop(1, 'rgba(59, 130, 246, 0.05)')

    ctx.beginPath()
    ctx.moveTo(points[0].x, padding.top + chartHeight)
    points.forEach(p => ctx.lineTo(p.x, p.y))
    ctx.lineTo(points[points.length - 1].x, padding.top + chartHeight)
    ctx.closePath()
    ctx.fillStyle = gradient
    ctx.fill()

    ctx.beginPath()
    ctx.strokeStyle = '#3b82f6'
    ctx.lineWidth = 2
    points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    })
    ctx.stroke()

    points.forEach(p => {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2)
      ctx.fillStyle = p.success ? '#3b82f6' : '#ef4444'
      ctx.fill()
    })

    const now = Date.now()
    const startTime = now - timeRange
    for (let i = 0; i <= 4; i++) {
      const x = padding.left + (chartWidth / 4) * i
      const time = new Date(startTime + (timeRange / 4) * i)
      ctx.fillStyle = '#64748b'
      ctx.font = '11px -apple-system, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }), x, height - 8)
    }
  }, [dataPoints, timeRange, config.latencyThreshold])

  useEffect(() => {
    drawChart()
    const handleResize = () => drawChart()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [drawChart])

  const handleStart = async () => {
    await window.electronAPI.monitorStart()
  }

  const handleStop = async () => {
    await window.electronAPI.monitorStop()
  }

  const handleConfigChange = async (newConfig: Partial<MonitorConfig>) => {
    const updated = await window.electronAPI.monitorUpdateConfig(newConfig)
    setConfig(updated)
  }

  const handleAddTarget = async () => {
    if (!newTarget.name || !newTarget.host) return
    
    const target = await window.electronAPI.monitorAddTarget({
      name: newTarget.name,
      host: newTarget.host,
      enabled: true
    })
    
    if (target) {
      setConfig(prev => ({
        ...prev,
        targets: [...prev.targets, target]
      }))
      if (!selectedTargetId) {
        setSelectedTargetId(target.id)
      }
      setNewTarget({ name: '', host: '' })
      setShowAddTarget(false)
    }
  }

  const handleRemoveTarget = async (targetId: string) => {
    if (confirm('确定要删除此监控目标吗？')) {
      const success = await window.electronAPI.monitorRemoveTarget(targetId)
      if (success) {
        setConfig(prev => ({
          ...prev,
          targets: prev.targets.filter(t => t.id !== targetId)
        }))
        if (selectedTargetId === targetId && config.targets.length > 1) {
          setSelectedTargetId(config.targets.find(t => t.id !== targetId)?.id || '')
        }
      }
    }
  }

  const handleToggleTarget = async (targetId: string, enabled: boolean) => {
    const target = await window.electronAPI.monitorUpdateTarget(targetId, { enabled })
    if (target) {
      setConfig(prev => ({
        ...prev,
        targets: prev.targets.map(t => t.id === targetId ? target : t)
      }))
    }
  }

  const handleGenerateReport = async () => {
    const endTime = Date.now()
    const startTime = endTime - 24 * 60 * 60 * 1000
    const data = await window.electronAPI.monitorGetReport(startTime, endTime)
    setReportData(data)
    setShowReport(true)
  }

  const handleClearData = async () => {
    if (confirm('确定要清除所有监控数据吗？此操作不可恢复。')) {
      await window.electronAPI.monitorClearData()
      setDataPoints([])
      setEvents([])
      setStats(null)
    }
  }

  const handleToggleFloating = async () => {
    const result = await window.electronAPI.toggleFloatingWindow()
    setFloatingVisible(result.visible)
  }

  const formatDuration = (ms: number) => {
    const seconds = Math.floor(ms / 1000)
    const minutes = Math.floor(seconds / 60)
    const hours = Math.floor(minutes / 60)
    if (hours > 0) return `${hours}小时${minutes % 60}分钟`
    if (minutes > 0) return `${minutes}分钟${seconds % 60}秒`
    return `${seconds}秒`
  }

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
  }

  const getEventIcon = (type: NetworkEvent['type']) => {
    switch (type) {
      case 'disconnect': return '🔴'
      case 'reconnect': return '🟢'
      case 'high_latency': return '🟡'
      case 'packet_loss': return '🟠'
      case 'network_change': return '🔄'
      case 'ip_change': return '🌐'
      default: return 'ℹ️'
    }
  }

  const getEventSeverityClass = (severity: NetworkEvent['severity']) => {
    switch (severity) {
      case 'error': return 'event-error'
      case 'warning': return 'event-warning'
      default: return 'event-info'
    }
  }

  const getTargetStatusClass = (status: TargetMonitorStats['status']) => {
    switch (status) {
      case 'error': return 'status-error'
      case 'warning': return 'status-warning'
      default: return 'status-normal'
    }
  }

  const getTargetStatusText = (status: TargetMonitorStats['status']) => {
    switch (status) {
      case 'error': return '异常'
      case 'warning': return '警告'
      default: return '正常'
    }
  }

  return (
    <div className="network-monitor">
      <div className="card">
        <div className="card-header">
          <div className="card-title">网络监控</div>
          <div className="card-actions">
            <button 
              className="btn btn-secondary"
              onClick={() => setShowSettings(!showSettings)}
            >
              {showSettings ? '隐藏设置' : '设置'}
            </button>
            <button 
              className="btn btn-secondary"
              onClick={handleGenerateReport}
            >
              生成报告
            </button>
            <button 
              className={`btn ${floatingVisible ? 'btn-primary' : 'btn-secondary'}`}
              onClick={handleToggleFloating}
            >
              {floatingVisible ? '关闭悬浮窗' : '悬浮窗'}
            </button>
            {isRunning ? (
              <button className="btn btn-danger" onClick={handleStop}>
                停止监控
              </button>
            ) : (
              <button className="btn btn-primary" onClick={handleStart}>
                开始监控
              </button>
            )}
          </div>
        </div>

        {showSettings && (
          <div className="settings-panel">
            <div className="settings-grid">
              <div className="setting-item">
                <label>Ping间隔 (毫秒)</label>
                <select
                  className="select"
                  value={config.interval}
                  onChange={(e) => handleConfigChange({ interval: parseInt(e.target.value) })}
                >
                  <option value={1000}>1秒</option>
                  <option value={2000}>2秒</option>
                  <option value={5000}>5秒</option>
                  <option value={10000}>10秒</option>
                </select>
              </div>
              <div className="setting-item">
                <label>延迟阈值 (ms)</label>
                <input
                  type="number"
                  className="input"
                  value={config.latencyThreshold}
                  onChange={(e) => handleConfigChange({ latencyThreshold: parseInt(e.target.value) })}
                  min={10}
                  max={1000}
                />
              </div>
              <div className="setting-item">
                <label>丢包率阈值 (%)</label>
                <input
                  type="number"
                  className="input"
                  value={config.packetLossThreshold}
                  onChange={(e) => handleConfigChange({ packetLossThreshold: parseInt(e.target.value) })}
                  min={1}
                  max={100}
                />
              </div>
              <div className="setting-item checkbox-item">
                <label>
                  <input
                    type="checkbox"
                    checked={config.alertEnabled}
                    onChange={(e) => handleConfigChange({ alertEnabled: e.target.checked })}
                  />
                  启用告警通知
                </label>
              </div>
              <div className="setting-item checkbox-item">
                <label>
                  <input
                    type="checkbox"
                    checked={config.soundEnabled}
                    onChange={(e) => handleConfigChange({ soundEnabled: e.target.checked })}
                  />
                  启用声音提示
                </label>
              </div>
            </div>
            
            <div className="targets-section">
              <h4>监控目标管理</h4>
              <div className="targets-list">
                {config.targets.map(target => (
                  <div key={target.id} className="target-item">
                    <div className="target-info">
                      <div className="target-name">{target.name}</div>
                      <div className="target-host">{target.host}</div>
                    </div>
                    <div className="target-actions">
                      <label className="toggle-switch">
                        <input
                          type="checkbox"
                          checked={target.enabled}
                          onChange={(e) => handleToggleTarget(target.id, e.target.checked)}
                        />
                        <span className="toggle-slider"></span>
                      </label>
                      <button 
                        className="btn btn-danger btn-sm"
                        onClick={() => handleRemoveTarget(target.id)}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              
              {config.targets.length < 5 && (
                <div className="add-target-section">
                  {showAddTarget ? (
                    <div className="add-target-form">
                      <input
                        type="text"
                        className="input"
                        placeholder="目标名称"
                        value={newTarget.name}
                        onChange={(e) => setNewTarget({ ...newTarget, name: e.target.value })}
                      />
                      <input
                        type="text"
                        className="input"
                        placeholder="IP地址或域名"
                        value={newTarget.host}
                        onChange={(e) => setNewTarget({ ...newTarget, host: e.target.value })}
                      />
                      <div className="add-target-buttons">
                        <button className="btn btn-primary" onClick={handleAddTarget}>
                          添加
                        </button>
                        <button className="btn btn-secondary" onClick={() => setShowAddTarget(false)}>
                          取消
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button 
                      className="btn btn-secondary btn-block"
                      onClick={() => setShowAddTarget(true)}
                    >
                      添加监控目标
                    </button>
                  )}
                </div>
              )}
            </div>
            
            <div className="settings-footer">
              <button className="btn btn-secondary btn-sm" onClick={handleClearData}>
                清除历史数据
              </button>
            </div>
          </div>
        )}

        <div className="status-bar">
          <div className={`status-indicator ${isRunning ? 'running' : 'stopped'}`}>
            <span className="status-dot"></span>
            {isRunning ? '监控中' : '已停止'}
          </div>
          <span className="status-targets">目标数量: {config.targets.filter(t => t.enabled).length}/{config.targets.length}</span>
        </div>

        {stats && (
          <div className="targets-cards">
            {stats.targets.map(targetStats => (
              <div key={targetStats.targetId} className={`target-card ${getTargetStatusClass(targetStats.status)}`}>
                <div className="target-card-header">
                  <div className="target-card-name">{targetStats.targetName}</div>
                  <div className={`target-card-status ${getTargetStatusClass(targetStats.status)}`}>
                    {getTargetStatusText(targetStats.status)}
                  </div>
                </div>
                <div className="target-card-body">
                  <div className="target-card-latency">
                    {targetStats.currentLatency !== null 
                      ? `${targetStats.currentLatency.toFixed(1)}ms` 
                      : '超时'}
                  </div>
                  <div className="target-card-availability">
                    可用性: {targetStats.availability.toFixed(1)}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="chart-section">
          <div className="chart-header">
            <h3>延迟趋势</h3>
            <div className="chart-controls">
              <div className="target-selector">
                <select
                  value={selectedTargetId}
                  onChange={(e) => setSelectedTargetId(e.target.value)}
                  className="select"
                >
                  {config.targets.map(target => (
                    <option key={target.id} value={target.id}>
                      {target.name} ({target.host})
                    </option>
                  ))}
                </select>
              </div>
              <div className="time-range-selector">
                {TIME_RANGES.map(range => (
                  <button
                    key={range.value}
                    className={`time-range-btn ${timeRange === range.value ? 'active' : ''}`}
                    onClick={() => setTimeRange(range.value)}
                  >
                    {range.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="chart-container" ref={containerRef}>
            <canvas ref={canvasRef}></canvas>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">网络事件</div>
        {events.length === 0 ? (
          <div className="empty-state">暂无网络事件记录</div>
        ) : (
          <div className="events-list">
            {events.map(event => (
              <div key={event.id} className={`event-item ${getEventSeverityClass(event.severity)}`}>
                <span className="event-icon">{getEventIcon(event.type)}</span>
                <div className="event-content">
                  <div className="event-details">
                    {event.targetName && <span className="event-target">[{event.targetName}] </span>}
                    {event.details}
                  </div>
                  <div className="event-time">{formatTime(event.timestamp)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      
      {/* 报告模态框 */}
      {showReport && reportData && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h3>网络监控报告</h3>
              <button className="modal-close" onClick={() => setShowReport(false)}>×</button>
            </div>
            <div className="modal-body">
              <div className="report-info">
                <div className="report-time">
                  <span>报告时间: </span>
                  <span>{new Date(reportData.endTime).toLocaleString('zh-CN')}</span>
                </div>
                <div className="report-duration">
                  <span>监控时长: </span>
                  <span>{formatDuration(reportData.endTime - reportData.startTime)}</span>
                </div>
              </div>
              
              <div className="report-targets">
                <h4>各目标状态</h4>
                {reportData.stats.targets.map((target: any) => (
                  <div key={target.targetId} className="report-target">
                    <div className="report-target-header">
                      <span className="report-target-name">{target.targetName}</span>
                      <span className={`report-target-status ${getTargetStatusClass(target.status)}`}>
                        {getTargetStatusText(target.status)}
                      </span>
                    </div>
                    <div className="report-target-stats">
                      <div className="report-stat-item">
                        <span>平均延迟: </span>
                        <span>{target.avgLatency.toFixed(1)}ms</span>
                      </div>
                      <div className="report-stat-item">
                        <span>最大延迟: </span>
                        <span>{target.maxLatency.toFixed(1)}ms</span>
                      </div>
                      <div className="report-stat-item">
                        <span>最小延迟: </span>
                        <span>{target.minLatency.toFixed(1)}ms</span>
                      </div>
                      <div className="report-stat-item">
                        <span>可用性: </span>
                        <span>{target.availability.toFixed(1)}%</span>
                      </div>
                      <div className="report-stat-item">
                        <span>丢包率: </span>
                        <span>{target.packetLossRate.toFixed(1)}%</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              
              <div className="report-summary">
                <h4>总体统计</h4>
                <div className="report-summary-stats">
                  <div className="report-stat-item">
                    <span>总Ping次数: </span>
                    <span>{reportData.stats.overall.totalPings}</span>
                  </div>
                  <div className="report-stat-item">
                    <span>成功次数: </span>
                    <span>{reportData.stats.overall.successfulPings}</span>
                  </div>
                  <div className="report-stat-item">
                    <span>平均可用性: </span>
                    <span>{reportData.stats.overall.avgAvailability.toFixed(1)}%</span>
                  </div>
                </div>
              </div>
              
              {reportData.events.length > 0 && (
                <div className="report-events">
                  <h4>网络事件</h4>
                  <div className="report-events-list">
                    {reportData.events.slice(0, 10).map((event: NetworkEvent) => (
                      <div key={event.id} className={`report-event ${getEventSeverityClass(event.severity)}`}>
                        <span className="event-icon">{getEventIcon(event.type)}</span>
                        <div className="event-content">
                          <div className="event-details">
                            {event.targetName && <span className="event-target">[{event.targetName}] </span>}
                            {event.details}
                          </div>
                          <div className="event-time">{formatTime(event.timestamp)}</div>
                        </div>
                      </div>
                    ))}
                    {reportData.events.length > 10 && (
                      <div className="report-events-more">
                        ... 还有 {reportData.events.length - 10} 个事件
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowReport(false)}>
                关闭
              </button>
              <button 
                className="btn btn-primary"
                onClick={() => {
                  const text = `网络监控报告\n\n报告时间: ${new Date(reportData.endTime).toLocaleString('zh-CN')}\n监控时长: ${formatDuration(reportData.endTime - reportData.startTime)}\n\n各目标状态:\n${reportData.stats.targets.map((target: any) => `  • ${target.targetName}: ${target.availability.toFixed(1)}% 可用性, ${target.avgLatency.toFixed(1)}ms 平均延迟`).join('\n')}\n\n总体统计:\n  • 总Ping次数: ${reportData.stats.overall.totalPings}\n  • 成功次数: ${reportData.stats.overall.successfulPings}\n  • 平均可用性: ${reportData.stats.overall.avgAvailability.toFixed(1)}%`
                  navigator.clipboard.writeText(text).then(() => {
                    alert('报告已复制到剪贴板')
                  })
                }}
              >
                复制报告
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default NetworkMonitor
