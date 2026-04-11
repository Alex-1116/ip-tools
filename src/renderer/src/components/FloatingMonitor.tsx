import { useState, useEffect } from 'react'
import type { MonitorStats, TargetStats } from '../../../shared/types'

const FloatingMonitor: React.FC = () => {
  const [targetStats, setTargetStats] = useState<TargetStats[]>([])
  const [overallAvailability, setOverallAvailability] = useState(100)
  const [isRunning, setIsRunning] = useState(false)

  useEffect(() => {
    const init = async () => {
      const status = await window.electronAPI.monitorGetStatus()
      setIsRunning(status.running)
      if (status.running) {
        const savedStats = await window.electronAPI.monitorGetStats()
        if (savedStats) {
          setTargetStats(savedStats.targets)
          setOverallAvailability(savedStats.overallAvailability)
        }
      }
    }
    init()

    const unsubscribeData = window.electronAPI.onMonitorData((data) => {
      setTargetStats(data.stats.targets)
      setOverallAvailability(data.stats.overallAvailability)
      setIsRunning(true)
    })

    const unsubscribeStatus = window.electronAPI.onMonitorStatus((data) => {
      setIsRunning(data.running)
    })

    return () => {
      unsubscribeData()
      unsubscribeStatus()
    }
  }, [])

  const handleClose = async () => {
    await window.electronAPI.closeFloatingWindow()
  }

  const getStatusColor = (status: TargetStats['currentStatus']) => {
    switch (status) {
      case 'normal': return '#22c55e'
      case 'warning': return '#f59e0b'
      case 'error': return '#ef4444'
      default: return '#64748b'
    }
  }

  const getOverallStatus = (): TargetStats['currentStatus'] => {
    if (targetStats.length === 0) return 'normal'
    if (targetStats.some(t => t.currentStatus === 'error')) return 'error'
    if (targetStats.some(t => t.currentStatus === 'warning')) return 'warning'
    return 'normal'
  }

  const getAverageLatency = () => {
    if (targetStats.length === 0) return null
    const validLatencies = targetStats
      .map(t => t.currentLatency)
      .filter((l): l is number => l !== null)
    if (validLatencies.length === 0) return null
    return Math.round(validLatencies.reduce((a, b) => a + b, 0) / validLatencies.length)
  }

  const overallStatus = getOverallStatus()
  const avgLatency = getAverageLatency()

  return (
    <div className="floating-window">
      <div className="floating-header">
        <span 
          className="floating-status" 
          style={{ 
            backgroundColor: getStatusColor(overallStatus),
            animation: isRunning && overallStatus === 'normal' ? 'pulse 2s infinite' : 'none'
          }}
        ></span>
        <span className="floating-title">网络监控</span>
        <button className="floating-close" onClick={handleClose}>×</button>
      </div>
      <div className="floating-content">
        <div className="floating-latency" style={{ color: getStatusColor(overallStatus) }}>
          {avgLatency !== null ? `${avgLatency}ms` : '--'}
        </div>
        <div className="floating-stats">
          <span>可用性: {overallAvailability.toFixed(0)}%</span>
          <span className="floating-targets-count">({targetStats.filter(t => t.currentStatus !== 'error').length}/{targetStats.length})</span>
        </div>
      </div>
    </div>
  )
}

export default FloatingMonitor
