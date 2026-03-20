import { useState, useEffect } from 'react'
import './LocalIPInfo.css'

interface NetworkInfo {
  ipv4: Array<{ address: string; netmask: string; mac: string; interface: string }>
  ipv6: Array<{ address: string; netmask: string; mac: string; interface: string }>
  macAddresses: Array<{ mac: string; interface: string }>
}

export default function LocalIPInfo() {
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null)
  const [publicIp, setPublicIp] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    loadNetworkInfo()
  }, [])

  const loadNetworkInfo = async () => {
    try {
      setLoading(true)
      
      // 获取本机网络信息
      const localInfo = await window.electronAPI.getLocalNetworkInfo()
      setNetworkInfo(localInfo)
      
      // 获取公网IP
      const publicIpResult = await window.electronAPI.getPublicIp()
      if (publicIpResult.success && publicIpResult.ip) {
        setPublicIp(publicIpResult.ip)
      }
      
      setError('')
    } catch (err) {
      setError('获取网络信息失败')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
  }

  if (loading) {
    return (
      <div className="local-ip-info loading">
        <div className="spinner"></div>
        <p>正在获取网络信息...</p>
      </div>
    )
  }

  return (
    <div className="local-ip-info">
      <div className="section-header">
        <h2>本机网络信息</h2>
        <button className="refresh-btn" onClick={loadNetworkInfo}>
          🔄 刷新
        </button>
      </div>

      {error && <div className="error-message">{error}</div>}

      {/* 公网IP */}
      <div className="info-card public-ip-card">
        <h3>🌐 公网IP地址</h3>
        <div className="ip-display">
          <span className="ip-address">{publicIp || '获取中...'}</span>
          {publicIp && (
            <button className="copy-btn" onClick={() => copyToClipboard(publicIp)}>
              📋 复制
            </button>
          )}
        </div>
      </div>

      {/* IPv4地址 */}
      <div className="info-card">
        <h3>📡 IPv4 地址 (内网)</h3>
        {networkInfo?.ipv4.length === 0 ? (
          <p className="no-data">未找到IPv4地址</p>
        ) : (
          <div className="ip-list">
            {networkInfo?.ipv4.map((item, index) => (
              <div key={index} className="ip-item">
                <div className="ip-main">
                  <span className="ip-address">{item.address}</span>
                  <button className="copy-btn" onClick={() => copyToClipboard(item.address)}>
                    📋
                  </button>
                </div>
                <div className="ip-details">
                  <span className="detail-item">网卡: {item.interface}</span>
                  <span className="detail-item">子网掩码: {item.netmask}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* IPv6地址 */}
      <div className="info-card">
        <h3>📡 IPv6 地址 (内网)</h3>
        {networkInfo?.ipv6.length === 0 ? (
          <p className="no-data">未找到IPv6地址</p>
        ) : (
          <div className="ip-list">
            {networkInfo?.ipv6.map((item, index) => (
              <div key={index} className="ip-item">
                <div className="ip-main">
                  <span className="ip-address ipv6">{item.address}</span>
                  <button className="copy-btn" onClick={() => copyToClipboard(item.address)}>
                    📋
                  </button>
                </div>
                <div className="ip-details">
                  <span className="detail-item">网卡: {item.interface}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MAC地址 */}
      <div className="info-card">
        <h3>🔌 MAC 地址</h3>
        {networkInfo?.macAddresses.length === 0 ? (
          <p className="no-data">未找到MAC地址</p>
        ) : (
          <div className="mac-list">
            {networkInfo?.macAddresses.map((item, index) => (
              <div key={index} className="mac-item">
                <span className="mac-address">{item.mac}</span>
                <span className="mac-interface">{item.interface}</span>
                <button className="copy-btn" onClick={() => copyToClipboard(item.mac)}>
                  📋
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
