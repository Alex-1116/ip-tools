import { useState, useEffect } from 'react'
import type { LocalIPInfo } from '../../../shared/types'

const LocalIP: React.FC = () => {
  const [localInfo, setLocalInfo] = useState<LocalIPInfo | null>(null)
  const [publicIP, setPublicIP] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadIPInfo()
  }, [])

  const loadIPInfo = async () => {
    setLoading(true)
    try {
      const [local, pub] = await Promise.all([
        window.electronAPI.getLocalIPInfo(),
        window.electronAPI.getPublicIP()
      ])
      setLocalInfo(local)
      setPublicIP(pub)
    } catch (error) {
      console.error('Failed to load IP info:', error)
    } finally {
      setLoading(false)
    }
  }

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
  }

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner"></div>
        <span>正在获取网络信息...</span>
      </div>
    )
  }

  return (
    <div>
      <div className="card">
        <div className="card-title">IP地址信息</div>
        <div className="info-grid">
          <div className="info-item">
            <div className="info-label">公网IP</div>
            <div className="info-value">
              {publicIP || '获取失败'}
              {publicIP && (
                <button className="btn btn-secondary copy-btn" onClick={() => copyToClipboard(publicIP)}>
                  复制
                </button>
              )}
            </div>
          </div>
          <div className="info-item">
            <div className="info-label">IPv4地址（内网）</div>
            <div className="info-value">
              {localInfo?.ipv4.map((ip, index) => (
                <div key={index} style={{ marginBottom: index < localInfo.ipv4.length - 1 ? '8px' : 0 }}>
                  {ip}
                  <button className="btn btn-secondary copy-btn" onClick={() => copyToClipboard(ip)}>
                    复制
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div className="info-item">
            <div className="info-label">IPv6地址（内网）</div>
            <div className="info-value">
              {localInfo?.ipv6.length ? localInfo.ipv6.map((ip, index) => (
                <div key={index} style={{ marginBottom: index < localInfo.ipv6.length - 1 ? '8px' : 0, fontSize: '14px' }}>
                  {ip}
                </div>
              )) : '无'}
            </div>
          </div>
          <div className="info-item">
            <div className="info-label">MAC地址</div>
            <div className="info-value">
              {localInfo?.mac || '无'}
              {localInfo?.mac && (
                <button className="btn btn-secondary copy-btn" onClick={() => copyToClipboard(localInfo.mac)}>
                  复制
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">网卡信息</div>
        <div className="interface-list">
          {localInfo?.interfaces.filter(iface => !iface.internal).map((iface, index) => (
            <div key={index} className="interface-item">
              <div className="interface-name">
                <span className={`status-badge ${iface.family === 'IPv4' ? 'status-success' : 'status-warning'}`}>
                  {iface.family}
                </span>
                {iface.name}
              </div>
              <div className="interface-details">
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>地址: </span>
                  {iface.address}
                </div>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>子网掩码: </span>
                  {iface.netmask}
                </div>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>MAC: </span>
                  {iface.mac}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <button className="btn btn-primary" onClick={loadIPInfo}>
        刷新信息
      </button>
    </div>
  )
}

export default LocalIP
