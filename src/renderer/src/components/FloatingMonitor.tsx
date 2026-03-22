import { useState, useEffect } from 'react'
import type { MonitorStats } from '../../../shared/types'

const FloatingMonitor: React.FC = () => {
  const [currentLatency, setCurrentLatency] = useState<number | null>(null)
  const [isOnline, setIsOnline] = useState(true)
  const [stats, setStats] = useState<MonitorStats | null>(null)

  useEffect(() => {
    const init = async () => {
      const status = await window.electronAPI.monitorGetStatus()
      if (status.running) {
        const savedStats = await window.electronAPI.monitorGetStats()
        setStats(savedStats)
      }
    }
    init()

    const unsubscribeData = window.electronAPI.onMonitorData((data) => {
      setCurrentLatency(data.dataPoint.latency)
      setIsOnline(data.dataPoint.success)
      setStats(data.stats)
    })

    return () => {
      unsubscribeData()
    }
  }, [])

  const handleClose = async () => {
    await window.electronAPI.closeFloatingWindow()
  }

  const getLatencyColor = (latency: number | null) => {
    if (latency === null) return '#ef4444'
    if (latency < 50) return '#22c55e'
    if (latency < 100) return '#f59e0b'
    return '#ef4444'
  }

  return (
    <div className="floating-window">
      <div className="floating-header">
        <span className={`floating-status ${isOnline ? 'online' : 'offline'}`}></span>
        <span className="floating-title">网络监控</span>
        <button className="floating-close" onClick={handleClose}>×</button>
      </div>
      <div className="floating-content">
        <div className="floating-latency" style={{ color: getLatencyColor(currentLatency) }}>
          {currentLatency !== null ? `${Math.round(currentLatency)}ms` : '--'}
        </div>
        {stats && (
          <div className="floating-stats">
            <span>可用性: {stats.availability.toFixed(0)}%</span>
          </div>
        )}
      </div>
    </div>
  )
}

export default FloatingMonitor
