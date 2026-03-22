import { useState, useEffect, useCallback } from 'react'
import type { IPInfo as IPInfoType } from '../types'
import './IPInfo.css'

function IPInfo() {
  const [ipInfo, setIpInfo] = useState<IPInfoType>({
    ipv4: '',
    ipv6: '',
    publicIp: '',
    macAddress: '',
    networkInterfaces: []
  })
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchIPInfo = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    
    try {
      let publicIp = ''
      
      const publicIpApis = [
        'https://api.ipify.org?format=json',
        'https://api.ip.sb/jsonip',
        'https://ipinfo.io/json'
      ]
      
      for (const api of publicIpApis) {
        try {
          const response = await fetch(api, { 
            method: 'GET',
            headers: { 'Accept': 'application/json' }
          })
          if (response.ok) {
            const data = await response.json()
            publicIp = data.ip || ''
            if (publicIp) break
          }
        } catch {
          console.log(`Failed to fetch from ${api}, trying next...`)
        }
      }
      
      if (!window.electronAPI) {
        throw new Error('electronAPI is not available. Please restart the application.')
      }
      
      const networkInterfaces = await window.electronAPI.getNetworkInterfaces()
      
      let ipv4 = ''
      let ipv6 = ''
      let macAddress = ''
      
      for (const iface of networkInterfaces) {
        if (iface.family === 'IPv4' && !iface.address.startsWith('127.')) {
          if (!ipv4) ipv4 = iface.address
        }
        if (iface.family === 'IPv6' && !iface.address.startsWith('::1') && !iface.address.startsWith('fe80::')) {
          if (!ipv6) ipv6 = iface.address
        }
        if (iface.mac && iface.mac !== '00:00:00:00:00:00' && iface.mac.length > 0) {
          if (!macAddress) macAddress = iface.mac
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
      console.error('Error fetching IP info:', err)
      setError(err instanceof Error ? err.message : '获取IP信息失败')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchIPInfo()
  }, [fetchIPInfo])

  const copyToClipboard = (text: string) => {
    if (text) {
      navigator.clipboard.writeText(text)
    }
  }

  return (
    <div className="ip-info-container">
      <div className="section-header">
        <h2>IP 信息</h2>
        <button className="refresh-btn" onClick={fetchIPInfo} disabled={isLoading}>
          {isLoading ? '刷新中...' : '刷新'}
        </button>
      </div>
      
      {error && <div className="error-message">{error}</div>}
      
      <div className="info-grid">
        <div className="info-card public-ip">
          <div className="card-icon">🌐</div>
          <div className="card-content">
            <h3>公网 IP</h3>
            <p className="ip-value" onClick={() => copyToClipboard(ipInfo.publicIp)}>
              {isLoading ? '加载中...' : ipInfo.publicIp || '未获取'}
            </p>
            <span className="copy-hint">点击复制</span>
          </div>
        </div>
        
        <div className="info-card ipv4">
          <div className="card-icon">📡</div>
          <div className="card-content">
            <h3>IPv4 地址</h3>
            <p className="ip-value" onClick={() => copyToClipboard(ipInfo.ipv4)}>
              {isLoading ? '加载中...' : ipInfo.ipv4 || '未获取'}
            </p>
            <span className="copy-hint">点击复制</span>
          </div>
        </div>
        
        <div className="info-card ipv6">
          <div className="card-icon">🔌</div>
          <div className="card-content">
            <h3>IPv6 地址</h3>
            <p className="ip-value" onClick={() => copyToClipboard(ipInfo.ipv6)}>
              {isLoading ? '加载中...' : ipInfo.ipv6 || '未获取'}
            </p>
            <span className="copy-hint">点击复制</span>
          </div>
        </div>
        
        <div className="info-card mac">
          <div className="card-icon">🔗</div>
          <div className="card-content">
            <h3>MAC 地址</h3>
            <p className="ip-value" onClick={() => copyToClipboard(ipInfo.macAddress)}>
              {isLoading ? '加载中...' : ipInfo.macAddress || '未获取'}
            </p>
            <span className="copy-hint">点击复制</span>
          </div>
        </div>
      </div>
      
      <div className="network-interfaces">
        <h3>网卡详情</h3>
        {ipInfo.networkInterfaces.length > 0 ? (
          <div className="interface-list">
            {ipInfo.networkInterfaces.map((iface, index) => (
              <div key={index} className="interface-item">
                <div className="interface-name">
                  <span className="status-dot active"></span>
                  {iface.name}
                </div>
                <div className="interface-details">
                  <span className={`badge ${iface.family.toLowerCase()}`}>{iface.family}</span>
                  <span className="address">{iface.address}</span>
                  {iface.mac && <span className="mac">MAC: {iface.mac}</span>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="no-data">{isLoading ? '加载中...' : '未找到网络接口'}</p>
        )}
      </div>
    </div>
  )
}

export default IPInfo
