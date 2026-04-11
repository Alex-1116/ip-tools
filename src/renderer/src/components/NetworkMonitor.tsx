import { useState, useEffect, useRef, useCallback } from 'react'
import type { 
  MonitorConfig, 
  MonitorDataPoint, 
  MonitorStats, 
  NetworkEvent,
  MonitorReport,
  MonitorTarget,
  TargetStats
} from '../../../shared/types'

type TimeRange = 60000 | 300000 | 900000

const TIME_RANGES: { value: TimeRange; label: string }[] = [
  { value: 60000, label: '1分钟' },
  { value: 300000, label: '5分钟' },
  { value: 900000, label: '15分钟' }
]

const MAX_TARGETS = 5

const NetworkMonitor: React.FC = () => {
  const [isRunning, setIsRunning] = useState(false)
  const [config, setConfig] = useState<MonitorConfig>({
    targets: [
      { id: 'gateway', name: '本地网关', address: '192.168.1.1', enabled: true },
      { id: 'google-dns', name: 'Google DNS', address: '8.8.8.8', enabled: true },
      { id: 'china-dns', name: '阿里DNS', address: '114.114.114.114', enabled: true }
    ],
    interval: 2000,
    latencyThreshold: 100,
    packetLossThreshold: 10,
    alertEnabled: true,
    soundEnabled: false
  })
  const [targets, setTargets] = useState<MonitorTarget[]>(config.targets)
  const [dataPoints, setDataPoints] = useState<MonitorDataPoint[]>([])
  const [stats, setStats] = useState<MonitorStats | null>(null)
  const [events, setEvents] = useState<NetworkEvent[]>([])
  const [timeRange, setTimeRange] = useState<TimeRange>(60000)
  const [selectedTargetId, setSelectedTargetId] = useState<string | 'all'>('all')
  const [showSettings, setShowSettings] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [showTargetModal, setShowTargetModal] = useState(false)
  const [editingTarget, setEditingTarget] = useState<MonitorTarget | null>(null)
  const [report, setReport] = useState<MonitorReport | null>(null)
  const [floatingVisible, setFloatingVisible] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const initMonitor = async () => {
      try {
        const status = await window.electronAPI.monitorGetStatus()
        setIsRunning(status.running)
        const savedConfig = await window.electronAPI.monitorGetConfig()
        setConfig(savedConfig)
        setTargets(savedConfig.targets)
        const savedStats = await window.electronAPI.monitorGetStats()
        setStats(savedStats)
        const savedEvents = await window.electronAPI.monitorGetEvents(50)
        setEvents(savedEvents)
        const savedData = await window.electronAPI.monitorGetData(timeRange)
        setDataPoints(savedData)
        const floatingStatus = await window.electronAPI.getFloatingStatus()
        setFloatingVisible(floatingStatus.visible)
      } catch (error) {
        console.error('Failed to initialize monitor:', error)
      }
    }
    initMonitor()
  }, [timeRange])

  useEffect(() => {
    const unsubscribeData = window.electronAPI.onMonitorData((data) => {
      setDataPoints(prev => {
        const newPoints = [...prev, ...data.dataPoints]
        const cutoff = Date.now() - timeRange
        return newPoints.filter(p => p.timestamp > cutoff)
      })
      setStats(data.stats)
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
  }, [timeRange])

  const getFilteredDataPoints = useCallback(() => {
    if (selectedTargetId === 'all') {
      return dataPoints
    }
    return dataPoints.filter(p => p.targetId === selectedTargetId)
  }, [dataPoints, selectedTargetId])

  const getSelectedTargetStats = useCallback((): TargetStats | null => {
    if (!stats) return null
    if (selectedTargetId === 'all') {
      return stats.targets[0] || null
    }
    return stats.targets.find(t => t.targetId === selectedTargetId) || null
  }, [stats, selectedTargetId])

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

    const relevantPoints = getFilteredDataPoints().filter(p => p.timestamp > Date.now() - timeRange)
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

    if (selectedTargetId === 'all' && stats && stats.targets.length > 1) {
      const colors = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6']
      stats.targets.forEach((target, index) => {
        const targetPoints = relevantPoints.filter(p => p.targetId === target.targetId)
        if (targetPoints.length < 2) return

        const points: { x: number; y: number; success: boolean }[] = []
        targetPoints.forEach((point, idx) => {
          const x = padding.left + (idx / Math.max(targetPoints.length - 1, 1)) * chartWidth
          const y = point.latency !== null
            ? padding.top + chartHeight * (1 - point.latency / maxLatency)
            : padding.top + chartHeight
          points.push({ x, y, success: point.success })
        })

        const color = colors[index % colors.length]
        ctx.beginPath()
        ctx.strokeStyle = color
        ctx.lineWidth = 2
        points.forEach((p, i) => {
          if (i === 0) ctx.moveTo(p.x, p.y)
          else ctx.lineTo(p.x, p.y)
        })
        ctx.stroke()
      })

      ctx.font = '11px -apple-system, sans-serif'
      stats.targets.forEach((target, index) => {
        const color = colors[index % colors.length]
        ctx.fillStyle = color
        ctx.fillRect(width - 100, padding.top + index * 16, 10, 10)
        ctx.fillStyle = '#64748b'
        ctx.textAlign = 'left'
        ctx.fillText(target.targetName, width - 85, padding.top + index * 16 + 9)
      })
    } else {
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
    }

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
  }, [getFilteredDataPoints, timeRange, config.latencyThreshold, selectedTargetId, stats])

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
    setTargets(updated.targets)
  }

  const handleAddTarget = async (target: { name: string; address: string; enabled: boolean }) => {
    if (targets.length >= MAX_TARGETS) {
      alert(`最多只能添加 ${MAX_TARGETS} 个监控目标`)
      return
    }
    const newTarget = await window.electronAPI.monitorAddTarget(target)
    setTargets(prev => [...prev, newTarget])
    setConfig(prev => ({ ...prev, targets: [...prev.targets, newTarget] }))
    setShowTargetModal(false)
  }

  const handleUpdateTarget = async (targetId: string, updates: Partial<MonitorTarget>) => {
    const updated = await window.electronAPI.monitorUpdateTarget(targetId, updates)
    if (updated) {
      setTargets(prev => prev.map(t => t.id === targetId ? updated : t))
      setConfig(prev => ({
        ...prev,
        targets: prev.targets.map(t => t.id === targetId ? updated : t)
      }))
    }
    setShowTargetModal(false)
    setEditingTarget(null)
  }

  const handleRemoveTarget = async (targetId: string) => {
    if (targets.length <= 1) {
      alert('至少保留一个监控目标')
      return
    }
    if (confirm('确定要删除这个监控目标吗？')) {
      await window.electronAPI.monitorRemoveTarget(targetId)
      setTargets(prev => prev.filter(t => t.id !== targetId))
      setConfig(prev => ({
        ...prev,
        targets: prev.targets.filter(t => t.id !== targetId)
      }))
    }
  }

  const handleGenerateReport = async () => {
    const endTime = Date.now()
    const startTime = endTime - 24 * 60 * 60 * 1000
    const reportData = await window.electronAPI.monitorGetReport(startTime, endTime)
    setReport(reportData)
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

  const getStatusColor = (status: TargetStats['currentStatus']) => {
    switch (status) {
      case 'normal': return '#22c55e'
      case 'warning': return '#f59e0b'
      case 'error': return '#ef4444'
      default: return '#64748b'
    }
  }

  const getStatusText = (status: TargetStats['currentStatus']) => {
    switch (status) {
      case 'normal': return '正常'
      case 'warning': return '警告'
      case 'error': return '异常'
      default: return '未知'
    }
  }

  const selectedTargetStats = getSelectedTargetStats()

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
          {stats && (
            <span className="status-target">
              整体可用性: {stats.overallAvailability.toFixed(1)}% | 
              运行时长: {formatDuration(stats.overallUptime)}
            </span>
          )}
        </div>

        <div className="targets-section">
          <div className="targets-header">
            <h3>监控目标 ({targets.filter(t => t.enabled).length}/{MAX_TARGETS})</h3>
            <button 
              className="btn btn-primary btn-sm"
              onClick={() => {
                setEditingTarget(null)
                setShowTargetModal(true)
              }}
              disabled={targets.length >= MAX_TARGETS}
            >
              + 添加目标
            </button>
          </div>
          <div className="targets-grid">
            {stats?.targets.map(targetStat => {
              const target = targets.find(t => t.id === targetStat.targetId)
              if (!target || !target.enabled) return null
              return (
                <div 
                  key={targetStat.targetId}
                  className={`target-card ${targetStat.currentStatus} ${selectedTargetId === targetStat.targetId ? 'selected' : ''}`}
                  onClick={() => setSelectedTargetId(targetStat.targetId)}
                >
                  <div className="target-card-header">
                    <span className="target-status-dot" style={{ backgroundColor: getStatusColor(targetStat.currentStatus) }}></span>
                    <span className="target-name">{targetStat.targetName}</span>
                    <div className="target-actions">
                      <button 
                        className="target-action-btn"
                        onClick={(e) => {
                          e.stopPropagation()
                          setEditingTarget(target)
                          setShowTargetModal(true)
                        }}
                      >
                        ✏️
                      </button>
                      <button 
                        className="target-action-btn"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleRemoveTarget(target.id)
                        }}
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                  <div className="target-address">{targetStat.targetAddress}</div>
                  <div className="target-stats">
                    <div className="target-stat">
                      <span className="target-stat-value" style={{ color: getStatusColor(targetStat.currentStatus) }}>
                        {targetStat.currentLatency !== null ? `${targetStat.currentLatency.toFixed(0)}ms` : '--'}
                      </span>
                      <span className="target-stat-label">延迟</span>
                    </div>
                    <div className="target-stat">
                      <span className="target-stat-value">{targetStat.availability.toFixed(1)}%</span>
                      <span className="target-stat-label">可用性</span>
                    </div>
                    <div className="target-stat">
                      <span className="target-stat-value">{getStatusText(targetStat.currentStatus)}</span>
                      <span className="target-stat-label">状态</span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {selectedTargetStats && (
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-value">{selectedTargetStats.availability.toFixed(1)}%</div>
              <div className="stat-label">可用性</div>
            </div>
            <div className="stat-card">
              <div className="stat-value" style={{ color: selectedTargetStats.avgLatency < config.latencyThreshold ? '#22c55e' : '#f59e0b' }}>
                {selectedTargetStats.avgLatency.toFixed(1)}
              </div>
              <div className="stat-label">平均延迟 (ms)</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{selectedTargetStats.minLatency.toFixed(1)}</div>
              <div className="stat-label">最小延迟 (ms)</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{selectedTargetStats.maxLatency.toFixed(1)}</div>
              <div className="stat-label">最大延迟 (ms)</div>
            </div>
            <div className="stat-card">
              <div className="stat-value" style={{ color: selectedTargetStats.packetLossRate < config.packetLossThreshold ? '#22c55e' : '#ef4444' }}>
                {selectedTargetStats.packetLossRate.toFixed(1)}%
              </div>
              <div className="stat-label">丢包率</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{formatDuration(selectedTargetStats.uptime)}</div>
              <div className="stat-label">运行时长</div>
            </div>
          </div>
        )}

        <div className="chart-section">
          <div className="chart-header">
            <h3>延迟趋势</h3>
            <div className="chart-controls">
              <select 
                className="select target-select"
                value={selectedTargetId}
                onChange={(e) => setSelectedTargetId(e.target.value)}
              >
                <option value="all">所有目标</option>
                {targets.filter(t => t.enabled).map(target => (
                  <option key={target.id} value={target.id}>{target.name}</option>
                ))}
              </select>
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
            {events.map(event => {
              const target = targets.find(t => t.id === event.targetId)
              return (
                <div key={event.id} className={`event-item ${getEventSeverityClass(event.severity)}`}>
                  <span className="event-icon">{getEventIcon(event.type)}</span>
                  <div className="event-content">
                    <div className="event-details">{event.details}</div>
                    <div className="event-meta">
                      <span className="event-target">{target?.name || '系统'}</span>
                      <span className="event-time">{formatTime(event.timestamp)}</span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {showTargetModal && (
        <TargetModal
          target={editingTarget}
          onSave={editingTarget 
            ? (updates) => handleUpdateTarget(editingTarget.id, updates)
            : handleAddTarget
          }
          onClose={() => {
            setShowTargetModal(false)
            setEditingTarget(null)
          }}
        />
      )}

      {showReport && report && (
        <div className="modal-overlay" onClick={() => setShowReport(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>网络监控报告</h2>
              <button className="modal-close" onClick={() => setShowReport(false)}>×</button>
            </div>
            <div className="modal-body">
              <div className="report-period">
                报告周期: {formatTime(report.startTime)} - {formatTime(report.endTime)}
              </div>
              {report.targetReports.map(targetReport => (
                <div key={targetReport.targetId} className="target-report">
                  <h3>{targetReport.targetName} ({targetReport.targetAddress})</h3>
                  <div className="report-stats">
                    <div className="report-stat-item">
                      <span className="report-stat-label">可用性</span>
                      <span className="report-stat-value">{targetReport.stats.availability.toFixed(2)}%</span>
                    </div>
                    <div className="report-stat-item">
                      <span className="report-stat-label">平均延迟</span>
                      <span className="report-stat-value">{targetReport.stats.avgLatency.toFixed(2)} ms</span>
                    </div>
                    <div className="report-stat-item">
                      <span className="report-stat-label">最小延迟</span>
                      <span className="report-stat-value">{targetReport.stats.minLatency.toFixed(2)} ms</span>
                    </div>
                    <div className="report-stat-item">
                      <span className="report-stat-label">最大延迟</span>
                      <span className="report-stat-value">{targetReport.stats.maxLatency.toFixed(2)} ms</span>
                    </div>
                    <div className="report-stat-item">
                      <span className="report-stat-label">丢包率</span>
                      <span className="report-stat-value">{targetReport.stats.packetLossRate.toFixed(2)}%</span>
                    </div>
                    <div className="report-stat-item">
                      <span className="report-stat-label">总测试次数</span>
                      <span className="report-stat-value">{targetReport.stats.totalPings}</span>
                    </div>
                  </div>
                  {targetReport.events.length > 0 && (
                    <div className="report-events">
                      <h4>事件记录 ({targetReport.events.length})</h4>
                      <div className="report-events-list">
                        {targetReport.events.slice(0, 10).map(event => (
                          <div key={event.id} className="report-event-item">
                            <span>{getEventIcon(event.type)}</span>
                            <span>{event.details}</span>
                            <span>{formatTime(event.timestamp)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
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

interface TargetModalProps {
  target: MonitorTarget | null
  onSave: (target: { name: string; address: string; enabled: boolean }) => void
  onClose: () => void
}

const TargetModal: React.FC<TargetModalProps> = ({ target, onSave, onClose }) => {
  const [name, setName] = useState(target?.name || '')
  const [address, setAddress] = useState(target?.address || '')
  const [enabled, setEnabled] = useState(target?.enabled ?? true)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !address.trim()) return
    onSave({ name: name.trim(), address: address.trim(), enabled })
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{target ? '编辑监控目标' : '添加监控目标'}</h2>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          <form onSubmit={handleSubmit} className="target-form">
            <div className="form-group">
              <label>目标名称</label>
              <input
                type="text"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：公司网关"
                required
              />
            </div>
            <div className="form-group">
              <label>目标地址</label>
              <input
                type="text"
                className="input"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="IP地址或域名，例如：8.8.8.8"
                required
              />
            </div>
            <div className="form-group checkbox-group">
              <label>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                启用监控
              </label>
            </div>
            <div className="form-actions">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                取消
              </button>
              <button type="submit" className="btn btn-primary">
                {target ? '保存' : '添加'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

export default NetworkMonitor
