import { useState, useEffect } from 'react';
import { IPInfo as IPInfoType } from '../types';

function IPInfo() {
  const [ipInfo, setIpInfo] = useState<IPInfoType>({
    ipv4: '',
    ipv6: '',
    publicIp: '',
    macAddress: '',
    networkInterfaces: []
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [publicIpLoading, setPublicIpLoading] = useState(true);

  // Fetch local network info first (fast)
  useEffect(() => {
    const fetchLocalInfo = async () => {
      try {
        setLoading(true);
        setError(null);

        if (!window.electronAPI) {
          throw new Error('electronAPI不可用，请确保在Electron环境中运行');
        }

        const networkInterfaces = await window.electronAPI.getNetworkInterfaces();
        
        // Extract IPv4 address
        let ipv4 = '';
        let ipv6 = '';
        let macAddress = '';

        // Priority interface names (common WiFi/Ethernet)
        const priorityNames = ['en0', 'en1', 'eth0', 'eth1', 'wlan0'];
        
        // Sort interfaces by priority
        const sorted = [...networkInterfaces].sort((a, b) => {
          const aIdx = priorityNames.indexOf(a.name);
          const bIdx = priorityNames.indexOf(b.name);
          if (aIdx === -1 && bIdx === -1) return 0;
          if (aIdx === -1) return 1;
          if (bIdx === -1) return -1;
          return aIdx - bIdx;
        });

        for (const iface of sorted) {
          const isLinkLocal = iface.address.startsWith('169.254.') || iface.address.startsWith('fe80::');
          const isLoopback = iface.address.startsWith('127.') || iface.address === '::1';
          
          if (!ipv4 && iface.family === 4 && !isLinkLocal && !isLoopback) {
            ipv4 = iface.address;
            macAddress = iface.mac;
          }
          if (!ipv6 && iface.family === 6 && !isLinkLocal && !isLoopback) {
            ipv6 = iface.address;
          }
        }

        // Fallback: any non-loopback
        if (!ipv4) {
          for (const iface of networkInterfaces) {
            if (iface.family === 4 && !iface.address.startsWith('127.')) {
              ipv4 = iface.address;
              macAddress = iface.mac;
              break;
            }
          }
        }

        setIpInfo(prev => ({
          ...prev,
          ipv4: ipv4 || '检测失败',
          ipv6: ipv6 || '未检测到',
          macAddress: macAddress || '未知',
          networkInterfaces
        }));

      } catch (err) {
        const msg = err instanceof Error ? err.message : '未知错误';
        setError(`获取本地信息失败: ${msg}`);
      } finally {
        setLoading(false);
      }
    };

    fetchLocalInfo();
  }, []);

  // Fetch public IP separately (can be slow)
  useEffect(() => {
    const fetchPublicIp = async () => {
      setPublicIpLoading(true);
      
      const apis = [
        { url: 'https://api.ipify.org?format=json', parser: (r: Response) => r.json().then(d => d.ip) },
        { url: 'https://icanhazip.com', parser: (r: Response) => r.text().then(t => t.trim()) },
        { url: 'https://ifconfig.me/ip', parser: (r: Response) => r.text().then(t => t.trim()) },
      ];

      for (const { url, parser } of apis) {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 3000);
          
          const response = await fetch(url, { 
            signal: controller.signal,
            credentials: 'omit'
          });
          clearTimeout(timeout);
          
          if (response.ok) {
            const ip = await parser(response);
            if (ip && ip.length > 0) {
              setIpInfo(prev => ({ ...prev, publicIp: ip }));
              break;
            }
          }
        } catch {
          continue;
        }
      }
      
      setPublicIpLoading(false);
    };

    fetchPublicIp();
  }, []);

  const handleRefresh = () => {
    window.location.reload();
  };

  return (
    <div className="tab-content">
      <div className="tab-header">
        <h2>IP信息</h2>
        <button className="refresh-btn" onClick={handleRefresh} disabled={loading}>
          {loading ? '刷新中...' : '🔄 刷新'}
        </button>
      </div>

      {error && (
        <div className="error-message">
          ❌ {error}
        </div>
      )}

      {loading ? (
        <div className="loading">
          <div className="spinner"></div>
          <p>正在加载IP信息...</p>
        </div>
      ) : (
        <div className="info-cards">
          <div className="info-card">
            <div className="card-icon">🌐</div>
            <div className="card-content">
              <h3>公网IP</h3>
              <p className="card-value">
                {publicIpLoading ? '加载中...' : (ipInfo.publicIp || '获取失败')}
              </p>
            </div>
          </div>

          <div className="info-card">
            <div className="card-icon">📶</div>
            <div className="card-content">
              <h3>内网IPv4</h3>
              <p className="card-value">{ipInfo.ipv4}</p>
            </div>
          </div>

          <div className="info-card">
            <div className="card-icon">🔢</div>
            <div className="card-content">
              <h3>IPv6</h3>
              <p className="card-value">{ipInfo.ipv6}</p>
            </div>
          </div>

          <div className="info-card">
            <div className="card-icon">📟</div>
            <div className="card-content">
              <h3>MAC地址</h3>
              <p className="card-value">{ipInfo.macAddress}</p>
            </div>
          </div>

          <div className="info-card full-width">
            <div className="card-icon">🔌</div>
            <div className="card-content">
              <h3>网络接口列表</h3>
              <div className="interface-list">
                {ipInfo.networkInterfaces.slice(0, 8).map((iface, i) => (
                  <div key={i} className="interface-item">
                    <span className="iface-name">{iface.name}</span>
                    <span className="iface-ip">{iface.address}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default IPInfo;
