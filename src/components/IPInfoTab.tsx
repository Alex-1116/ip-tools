import { useState, useEffect } from 'react'
import { Card } from './Card'
import { LoadingSpinner } from './LoadingSpinner'
import type { IPInfo } from '../types'
import './IPInfoTab.css'

export function IPInfoTab() {
  const [ipInfo, setIpInfo] = useState<IPInfo>({
    ipv4: '',
    ipv6: '',
    publicIp: '',
    macAddress: '',
    networkInterfaces: []
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchIPInfo = async () => {
      try {
        setLoading(true)
        setError(null)

        // 通过主进程获取公网IP，避免CORS问题
        const [publicIp, networkInterfaces] = await Promise.all([
          window.electronAPI.getPublicIP(),
          window.electronAPI.getNetworkInterfaces()
        ])

        let ipv4 = ''
        let ipv6 = ''
        let macAddress = ''

        for (const iface of networkInterfaces) {
          if (!iface.internal) {
            if (iface.family === 'IPv4' && !iface.address.startsWith('127.')) {
              if (!ipv4) ipv4 = iface.address
            }
            if (iface.family === 'IPv6' && !iface.address.startsWith('::1') && !iface.address.startsWith('fe80')) {
              if (!ipv6) ipv6 = iface.address
            }
            if (iface.mac && iface.mac !== '00:00:00:00:00:00') {
              if (!macAddress) macAddress = iface.mac
            }
          }
        }

        setIpInfo({
          publicIp,
          ipv4,
          ipv6,
          macAddress,
          networkInterfaces
        })
      } catch (err) {
        setError('获取IP信息失败: ' + String(err))
      } finally {
        setLoading(false)
      }
    }

    fetchIPInfo()
  }, [])

  const handleRefresh = () => {
    window.location.reload()
  }

  if (loading) {
    return (
      <div className="ip-info-tab">
        <div className="tab-header">
          <h2>本机IP信息</h2>
        </div>
        <div className="loading-container">
          <LoadingSpinner text="正在获取IP信息..." />
        </div>
      </div>
    )
  }

  return (
    <div className="ip-info-tab">
      <div className="tab-header">
        <h2>本机IP信息</h2>
        <button className="refresh-btn" onClick={handleRefresh}>
          刷新
        </button>
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="info-grid">
        <Card title="公网IP" icon="">
          {ipInfo.publicIp || <span className="loading">未获取到</span>}
        </Card>
        <Card title="IPv4地址" icon="">
          {ipInfo.ipv4 || <span className="loading">未获取到</span>}
        </Card>
        <Card title="IPv6地址" icon="">
          {ipInfo.ipv6 || <span className="loading">未获取到</span>}
        </Card>
        <Card title="MAC地址" icon="">
          {ipInfo.macAddress || <span className="loading">未获取到</span>}
        </Card>
      </div>

      <div className="network-interfaces-section">
        <h3>网卡详细信息</h3>
        <div className="interfaces-table-container">
          <table className="interfaces-table">
            <thead>
              <tr>
                <th>网卡名称</th>
                <th>IP地址</th>
                <th>MAC地址</th>
                <th>类型</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {ipInfo.networkInterfaces.map((iface, index) => (
                <tr key={index}>
                  <td>{iface.name}</td>
                  <td className="mono">{iface.address}</td>
                  <td className="mono">{iface.mac || 'N/A'}</td>
                  <td>{iface.family}</td>
                  <td>
                    <span className={`status-badge ${iface.status.toLowerCase()}`}>
                      {iface.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
