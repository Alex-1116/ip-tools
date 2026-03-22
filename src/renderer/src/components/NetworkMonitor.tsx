import { useState, useEffect, useRef } from 'react'
import type { 
  NetworkMonitorConfig, 
  NetworkMonitorData, 
  NetworkEvent, 
  NetworkStats,
  MonitorAlert 
} from '../../../shared/types'
import './NetworkMonitor.css'

type TimeRange = 60000 | 300000 | 900000 // 1分钟, 5分钟, 15分钟

const NetworkMonitor = () => {
  // 配置状态
  const [config, setConfig] = useState<NetworkMonitorConfig>({
    target: '8.8.8.8',
    interval: 2000,
    enabled: false,
    alertEnabled: true,
    latencyThreshold: 100,
    packetLossThreshold: 10
  })

  // 数据状态
  const [monitorData, setMonitorData] = useState<NetworkMonitorData[]>([])
  const [events, setEvents] = useState<NetworkEvent[]>([])
  const [alerts, setAlerts] = useState<MonitorAlert[]>([])
  const [isMonitoring, setIsMonitoring] = useState(false)
  const [timeRange, setTimeRange] = useState<TimeRange>(300000)
  const [report, setReport] = useState<NetworkStats | null>(null)
  const [showReport, setShowReport] = useState(false)
  const [floatingWindowEnabled, setFloatingWindowEnabled] = useState(false)

  // Refs
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dataBufferRef = useRef<NetworkMonitorData[]>([])

  // 初始化
  useEffect(() => {
    loadConfig()
    loadEvents()
    loadAlerts()
    setupListeners()
    return () => {
      cleanupListeners()
    }
  }, [])

  // 加载配置
  const loadConfig = async () => {
    try {
      const savedConfig = await window.electronAPI.getMonitorConfig()
      if (savedConfig) {
        setConfig(savedConfig)
        setIsMonitoring(savedConfig.enabled)
      }
    } catch (error) {
      console.error('加载配置失败:', error)
    }
  }

  // 加载事件
  const loadEvents = async () => {
    try {
      const savedEvents = await window.electronAPI.getNetworkEvents(100)
      if (savedEvents) {
        setEvents(savedEvents)
      }
    } catch (error) {
      console.error('加载事件失败:', error)
    }
  }

  // 加载告警
  const loadAlerts = async () => {
    try {
      const savedAlerts = await window.electronAPI.getAlerts(50)
      if (savedAlerts) {
        setAlerts(savedAlerts)
      }
    } catch (error) {
      console.error('加载告警失败:', error)
    }
  }

  // 设置监听器
  const setupListeners = () => {
    if (window.electronAPI.onMonitorDataUpdate) {
      window.electronAPI.onMonitorDataUpdate((data: NetworkMonitorData) => {
        dataBufferRef.current.push(data)
        // 限制缓冲区大小
        if (dataBufferRef.current.length > 1000) {
          dataBufferRef.current = dataBufferRef.current.slice(-1000)
        }
      })
    }

    if (window.electronAPI.onMonitorStatusChange) {
      window.electronAPI.onMonitorStatusChange((status: { isMonitoring: boolean }) => {
        setIsMonitoring(status.isMonitoring)
      })
    }

    if (window.electronAPI.onNetworkEvent) {
      window.electronAPI.onNetworkEvent((event: NetworkEvent) => {
        setEvents(prev => [event, ...prev].slice(0, 100))
      })
    }

    if (window.electronAPI.onAlertReceived) {
      window.electronAPI.onAlertReceived((alert: MonitorAlert) => {
        setAlerts(prev => [alert, ...prev].slice(0, 50))
      })
    }
  }

  // 清理监听器
  const cleanupListeners = () => {
    // 清理逻辑
  }

  // 定时刷新数据
  useEffect(() => {
    const interval = setInterval(() => {
      if (dataBufferRef.current.length > 0) {
        setMonitorData([...dataBufferRef.current])
      }
    }, 1000)
    return () => clearInterval(interval)
  }, [])

  // 绘制图表
  useEffect(() => {
    drawChart()
  }, [monitorData, timeRange])

  // 绘制延迟趋势图
  const drawChart = () => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // 设置画布大小
    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    canvas.width = rect.width * dpr
    canvas.height = rect.height * dpr
    ctx.scale(dpr, dpr)

    const width = rect.width
    const height = rect.height

    // 清空画布
    ctx.clearRect(0, 0, width, height)

    // 过滤数据
    const cutoff = Date.now() - timeRange
    const filteredData = monitorData.filter(d => d.timestamp >= cutoff)

    if (filteredData.length < 2) {
      // 显示无数据提示
      ctx.fillStyle = '#94a3b8'
      ctx.font = '14px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('暂无数据', width / 2, height / 2)
      return
    }

    // 计算统计值
    const validData = filteredData.filter(d => d.alive && d.latency > 0)
    const maxLatency = Math.max(...validData.map(d => d.latency), 100)
    const minTime = filteredData[0].timestamp
    const maxTime = filteredData[filteredData.length - 1].timestamp

    // 绘制网格
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 1
    for (let i = 0; i <= 4; i++) {
      const y = (height - 40) * (i / 4) + 20
      ctx.beginPath()
      ctx.moveTo(50, y)
      ctx.lineTo(width - 20, y)
      ctx.stroke()

      // Y轴标签
      ctx.fillStyle = '#64748b'
      ctx.font = '11px sans-serif'
      ctx.textAlign = 'right'
      const value = Math.round(maxLatency * (1 - i / 4))
      ctx.fillText(`${value}ms`, 45, y + 4)
    }

    // 绘制延迟线
    ctx.strokeStyle = '#3b82f6'
    ctx.lineWidth = 2
    ctx.beginPath()

    filteredData.forEach((data, index) => {
      const x = 50 + (data.timestamp - minTime) / (maxTime - minTime) * (width - 70)
      const y = data.alive 
        ? 20 + (1 - data.latency / maxLatency) * (height - 40)
        : height - 20

      if (index === 0) {
        ctx.moveTo(x, y)
      } else {
        ctx.lineTo(x, y)
      }
    })

    ctx.stroke()

    // 绘制数据点
    filteredData.forEach((data) => {
      const x = 50 + (data.timestamp - minTime) / (maxTime - minTime) * (width - 70)
      const y = data.alive 
        ? 20 + (1 - data.latency / maxLatency) * (height - 40)
        : height - 20

      ctx.beginPath()
      ctx.arc(x, y, 3, 0, Math.PI * 2)
      ctx.fillStyle = data.alive 
        ? (data.latency > config.latencyThreshold ? '#f59e0b' : '#22c55e')
        : '#ef4444'
      ctx.fill()
    })

    // 绘制阈值线
    const thresholdY = 20 + (1 - config.latencyThreshold / maxLatency) * (height - 40)
    if (thresholdY > 20 && thresholdY < height - 20) {
      ctx.strokeStyle = '#f59e0b'
      ctx.lineWidth = 1
      ctx.setLineDash([5, 5])
      ctx.beginPath()
      ctx.moveTo(50, thresholdY)
      ctx.lineTo(width - 20, thresholdY)
      ctx.stroke()
      ctx.setLineDash([])

      ctx.fillStyle = '#f59e0b'
      ctx.font = '10px sans-serif'
      ctx.textAlign = 'left'
      ctx.fillText(`阈值: ${config.latencyThreshold}ms`, width - 100, thresholdY - 5)
    }
  }

  // 启动/停止监控
  const toggleMonitoring = async () => {
    try {
      if (isMonitoring) {
        await window.electronAPI.stopMonitoring()
      } else {
        await window.electronAPI.startMonitoring()
      }
    } catch (error) {
      console.error('切换监控状态失败:', error)
    }
  }

  // 更新配置
  const updateConfig = async (updates: Partial<NetworkMonitorConfig>) => {
    try {
      const newConfig = await window.electronAPI.updateMonitorConfig(updates)
      setConfig(newConfig)
    } catch (error) {
      console.error('更新配置失败:', error)
    }
  }

  // 生成报告
  const generateReport = async () => {
    try {
      const stats = await window.electronAPI.generateReport(timeRange)
      setReport(stats)
      setShowReport(true)
    } catch (error) {
      console.error('生成报告失败:', error)
    }
  }

  // 切换悬浮窗
  const toggleFloatingWindow = async () => {
    try {
      const enabled = await window.electronAPI.toggleFloatingWindow()
      setFloatingWindowEnabled(enabled)
    } catch (error) {
      console.error('切换悬浮窗失败:', error)
    }
  }

  // 清除数据
  const clearData = async () => {
    try {
      await window.electronAPI.clearMonitorData()
      dataBufferRef.current = []
      setMonitorData([])
    } catch (error) {
      console.error('清除数据失败:', error)
    }
  }

  // 格式化时间
  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
  }

  // 获取事件类型标签
  const getEventTypeLabel = (type: NetworkEvent['type']) => {
    const labels: Record<string, string> = {
      disconnected: '断网',
      reconnected: '恢复',
      wifi_switch: 'WiFi切换',
      interface_change: '接口变更',
      ip_change: 'IP变更',
      latency_spike: '延迟飙升',
      packet_loss_high: '丢包过高'
    }
    return labels[type] || type
  }

  // 获取事件类型颜色
  const getEventTypeColor = (type: NetworkEvent['type']) => {
    const colors: Record<string, string> = {
      disconnected: '#ef4444',
      reconnected: '#22c55e',
      wifi_switch: '#3b82f6',
      interface_change: '#f59e0b',
      ip_change: '#8b5cf6',
      latency_spike: '#f59e0b',
      packet_loss_high: '#ef4444'
    }
    return colors[type] || '#64748b'
  }

  // 计算当前状态
  const currentData = monitorData[monitorData.length - 1]
  const avgLatency = monitorData.length > 0
    ? monitorData.filter(d => d.alive).reduce((a, b) => a + b.latency, 0) / monitorData.filter(d => d.alive).length || 0
    : 0
  const packetLossRate = monitorData.length > 0
    ? monitorData.reduce((a, b) => a + b.packetLoss, 0) / monitorData.length
    : 0

  return (
    <div className="network-monitor">
      {/* 控制面板 */}
      <div className="monitor-card">
        <div className="card-header">
          <h3 className="card-title">监控控制</h3>
          <div className={`status-badge ${isMonitoring ? 'active' : 'inactive'}`}>
            {isMonitoring ? '监控中' : '已停止'}
          </div>
        </div>

        <div className="control-grid">
          <div className="control-item">
            <label className="control-label">监控目标</label>
            <div className="input-with-btn">
              <input
                type="text"
                className="control-input"
                value={config.target}
                onChange={(e) => updateConfig({ target: e.target.value })}
                disabled={isMonitoring}
                placeholder="如: 8.8.8.8"
              />
            </div>
          </div>

          <div className="control-item">
            <label className="control-label">Ping间隔 (秒)</label>
            <select
              className="control-select"
              value={config.interval / 1000}
              onChange={(e) => updateConfig({ interval: parseInt(e.target.value) * 1000 })}
              disabled={isMonitoring}
            >
              <option value={1}>1秒</option>
              <option value={2}>2秒</option>
              <option value={5}>5秒</option>
              <option value={10}>10秒</option>
            </select>
          </div>

          <div className="control-item">
            <label className="control-label">延迟阈值 (ms)</label>
            <input
              type="number"
              className="control-input"
              value={config.latencyThreshold}
              onChange={(e) => updateConfig({ latencyThreshold: parseInt(e.target.value) || 100 })}
              min={10}
              max={1000}
            />
          </div>

          <div className="control-item">
            <label className="control-label">丢包阈值 (%)</label>
            <input
              type="number"
              className="control-input"
              value={config.packetLossThreshold}
              onChange={(e) => updateConfig({ packetLossThreshold: parseInt(e.target.value) || 10 })}
              min={1}
              max={100}
            />
          </div>
        </div>

        <div className="control-actions">
          <button
            className={`btn ${isMonitoring ? 'btn-danger' : 'btn-primary'}`}
            onClick={toggleMonitoring}
          >
            {isMonitoring ? '停止监控' : '启动监控'}
          </button>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={config.alertEnabled}
              onChange={(e) => updateConfig({ alertEnabled: e.target.checked })}
            />
            启用告警通知
          </label>

          <button
            className="btn btn-secondary"
            onClick={toggleFloatingWindow}
          >
            {floatingWindowEnabled ? '关闭悬浮窗' : '打开悬浮窗'}
          </button>

          <button
            className="btn btn-secondary"
            onClick={clearData}
          >
            清除数据
          </button>
        </div>
      </div>

      {/* 实时状态 */}
      <div className="monitor-card">
        <div className="card-header">
          <h3 className="card-title">实时状态</h3>
          <div className="time-range-selector">
            {([60000, 300000, 900000] as TimeRange[]).map((range) => (
              <button
                key={range}
                className={`time-range-btn ${timeRange === range ? 'active' : ''}`}
                onClick={() => setTimeRange(range)}
              >
                {range === 60000 ? '1分钟' : range === 300000 ? '5分钟' : '15分钟'}
              </button>
            ))}
          </div>
        </div>

        <div className="stats-grid">
          <div className="stat-item">
            <div className="stat-label">当前延迟</div>
            <div className={`stat-value ${currentData?.alive ? (currentData.latency > config.latencyThreshold ? 'warning' : 'good') : 'error'}`}>
              {currentData?.alive ? `${currentData.latency.toFixed(0)}ms` : '--'}
            </div>
          </div>
          <div className="stat-item">
            <div className="stat-label">平均延迟</div>
            <div className="stat-value">{avgLatency > 0 ? `${avgLatency.toFixed(1)}ms` : '--'}</div>
          </div>
          <div className="stat-item">
            <div className="stat-label">丢包率</div>
            <div className={`stat-value ${packetLossRate > config.packetLossThreshold ? 'error' : ''}`}>
              {packetLossRate.toFixed(1)}%
            </div>
          </div>
          <div className="stat-item">
            <div className="stat-label">数据点</div>
            <div className="stat-value">{monitorData.length}</div>
          </div>
        </div>

        <div className="chart-container">
          <canvas ref={canvasRef} className="latency-chart" />
        </div>

        <div className="chart-actions">
          <button className="btn btn-primary" onClick={generateReport}>
            生成报告
          </button>
        </div>
      </div>

      {/* 报告弹窗 */}
      {showReport && report && (
        <div className="modal-overlay" onClick={() => setShowReport(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>网络监控报告</h3>
              <button className="modal-close" onClick={() => setShowReport(false)}>×</button>
            </div>
            <div className="modal-body">
              <div className="report-grid">
                <div className="report-item">
                  <span className="report-label">监控目标</span>
                  <span className="report-value">{report.target}</span>
                </div>
                <div className="report-item">
                  <span className="report-label">可用性</span>
                  <span className={`report-value ${report.availability >= 99 ? 'good' : report.availability >= 95 ? 'warning' : 'error'}`}>
                    {report.availability.toFixed(2)}%
                  </span>
                </div>
                <div className="report-item">
                  <span className="report-label">总Ping次数</span>
                  <span className="report-value">{report.totalPings}</span>
                </div>
                <div className="report-item">
                  <span className="report-label">成功次数</span>
                  <span className="report-value good">{report.successfulPings}</span>
                </div>
                <div className="report-item">
                  <span className="report-label">失败次数</span>
                  <span className="report-value error">{report.failedPings}</span>
                </div>
                <div className="report-item">
                  <span className="report-label">平均延迟</span>
                  <span className="report-value">{report.avgLatency.toFixed(1)}ms</span>
                </div>
                <div className="report-item">
                  <span className="report-label">最小延迟</span>
                  <span className="report-value good">{report.minLatency.toFixed(1)}ms</span>
                </div>
                <div className="report-item">
                  <span className="report-label">最大延迟</span>
                  <span className="report-value">{report.maxLatency.toFixed(1)}ms</span>
                </div>
                <div className="report-item">
                  <span className="report-label">平均丢包率</span>
                  <span className={`report-value ${report.avgPacketLoss > 10 ? 'error' : report.avgPacketLoss > 5 ? 'warning' : 'good'}`}>
                    {report.avgPacketLoss.toFixed(2)}%
                  </span>
                </div>
              </div>
              <div className="report-time">
                统计时间: {new Date(report.startTime).toLocaleString('zh-CN')} - {new Date(report.endTime).toLocaleString('zh-CN')}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 网络事件 */}
      <div className="monitor-card">
        <div className="card-header">
          <h3 className="card-title">网络事件</h3>
          <span className="event-count">{events.length} 条记录</span>
        </div>
        <div className="events-list">
          {events.length === 0 ? (
            <div className="empty-state">暂无网络事件</div>
          ) : (
            events.slice(0, 20).map((event) => (
              <div key={event.id} className="event-item">
                <span 
                  className="event-type"
                  style={{ backgroundColor: getEventTypeColor(event.type) }}
                >
                  {getEventTypeLabel(event.type)}
                </span>
                <span className="event-message">{event.message}</span>
                <span className="event-time">{formatTime(event.timestamp)}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 告警记录 */}
      <div className="monitor-card">
        <div className="card-header">
          <h3 className="card-title">告警记录</h3>
          <span className="alert-count">{alerts.length} 条记录</span>
        </div>
        <div className="alerts-list">
          {alerts.length === 0 ? (
            <div className="empty-state">暂无告警</div>
          ) : (
            alerts.slice(0, 10).map((alert, index) => (
              <div key={index} className={`alert-item ${alert.type}`}>
                <div className="alert-header">
                  <span className="alert-type">
                    {alert.type === 'latency' ? '延迟告警' : alert.type === 'packet_loss' ? '丢包告警' : '断网告警'}
                  </span>
                  <span className="alert-time">{formatTime(alert.timestamp)}</span>
                </div>
                <div className="alert-message">{alert.message}</div>
                <div className="alert-details">
                  当前值: {alert.value.toFixed(1)} | 阈值: {alert.threshold}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

export default NetworkMonitor
