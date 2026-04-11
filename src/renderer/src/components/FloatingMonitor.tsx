import { useState, useEffect } from 'react'
import type { TargetStats, MonitorTarget } from '../../../shared/types'

const FloatingMonitor: React.FC = () => {
  const [targets, setTargets] = useState<MonitorTarget[]>([])
  const [allStats, setAllStats] = useState<{ [targetId: string]: TargetStats }>({})

  useEffect(() => {
    const init = async () => {
      const config = await window.electronAPI.monitorGetConfig()
      setTargets(config.targets.filter(t => t.enabled))
      const stats = await window.electronAPI.monitorGetAllStats()
      setAllStats(stats)
    }
    init()

    const unsubscribeData = window.electronAPI.onMonitorData((data) => {
      setAllStats(prev => ({
        ...prev,
        [data.targetId]: data.stats
      }))
    })

    return () => {
      unsubscribeData()
    }
  }, [])

  const handleClose = async () => {
    await window.electronAPI.closeFloatingWindow()
  }

  const getStatusColor = (stats: TargetStats | undefined) => {
    if (!stats) return '#64748b'
    if (!stats.isOnline) return '#ef4444'
    if (stats.currentLatency && stats.currentLatency > 100) return '#f59e0b'
    return '#22c55e'
  }

  const getStatusText = (stats: TargetStats | undefined) => {
    if (!stats) return '--'
    if (!stats.isOnline) return '离线'
    if (stats.currentLatency !== null) return `${Math.round(stats.currentLatency)}ms`
    return '--'
  }

  const enabledTargets = targets.filter(t => t.enabled)

  return (
    <div className="floating-window floating-multi">
      <div className="floating-header">
        <span className="floating-title">网络监控</span>
        <button className="floating-close" onClick={handleClose}>×</button>
      </div>
      <div className="floating-content">
        {enabledTargets.length === 0 ? (
          <div className="floating-no-targets">无监控目标</div>
        ) : enabledTargets.length <= 3 ? (
          <div className="floating-targets-row">
            {enabledTargets.map(target => {
              const stats = allStats[target.id]
              return (
                <div key={target.id} className="floating-target-item">
                  <div className="floating-target-status" style={{ backgroundColor: getStatusColor(stats) }}></div>
                  <div className="floating-target-info">
                    <div className="floating-target-name">{target.name}</div>
                    <div className="floating-target-latency" style={{ color: getStatusColor(stats) }}>
                      {getStatusText(stats)}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="floating-targets-grid">
            {enabledTargets.slice(0, 4).map(target => {
              const stats = allStats[target.id]
              return (
                <div key={target.id} className="floating-target-mini">
                  <div className="floating-mini-status" style={{ backgroundColor: getStatusColor(stats) }}></div>
                  <div className="floating-mini-latency" style={{ color: getStatusColor(stats) }}>
                    {stats?.currentLatency !== null && stats?.currentLatency !== undefined 
                      ? Math.round(stats.currentLatency) 
                      : '--'}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export default FloatingMonitor
