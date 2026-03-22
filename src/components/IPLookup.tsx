import { useState, useEffect } from 'react';
import { IPLookupResult } from '../types';

function IPLookup() {
  const [ipAddress, setIpAddress] = useState('');
  const [lookupResult, setLookupResult] = useState<IPLookupResult | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load history from localStorage
  useEffect(() => {
    const savedHistory = localStorage.getItem('ipLookupHistory');
    if (savedHistory) {
      try {
        setHistory(JSON.parse(savedHistory));
      } catch {
        console.error('Failed to parse history');
      }
    }

    // Auto lookup current IP on component mount
    lookupCurrentIP();
  }, []);

  const lookupCurrentIP = async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const response = await fetch('https://api.ipify.org?format=json', { signal: controller.signal });
      clearTimeout(timeoutId);
      
      if (response.ok) {
        const data = await response.json();
        setIpAddress(data.ip);
        handleLookupWithIP(data.ip);
      }
    } catch (error) {
      console.error('Error getting current IP:', error);
    }
  };

  const handleLookupWithIP = async (ip: string) => {
    if (!ip) return;

    setIsLoading(true);
    setLookupResult(null);
    setError(null);

    try {
      // Use multiple fallback APIs for IP geolocation
      let result: IPLookupResult | null = null;
      const apis = [
        `https://ipapi.co/${ip}/json/`,
        `https://ip-api.com/json/${ip}`,
        `https://freegeoip.app/json/${ip}`
      ];

      for (const api of apis) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 8000);
          const response = await fetch(api, { signal: controller.signal });
          clearTimeout(timeoutId);
          
          if (response.ok) {
            const data = await response.json();

            if (api.includes('ipapi.co') && !data.error) {
              result = {
                country: data.country_name || '未知',
                city: data.city || '未知',
                isp: data.org || '未知'
              };
              break;
            } else if (api.includes('ip-api.com') && data.status === 'success') {
              result = {
                country: data.country || '未知',
                city: data.city || '未知',
                isp: data.isp || '未知'
              };
              break;
            } else if (api.includes('freegeoip.app')) {
              result = {
                country: data.country_name || '未知',
                city: data.city || '未知',
                isp: '未知'
              };
              break;
            }
          }
        } catch {
          continue;
        }
      }

      if (result) {
        setLookupResult(result);

        // Add to history
        if (!history.includes(ip)) {
          const newHistory = [ip, ...history].slice(0, 10);
          setHistory(newHistory);
          localStorage.setItem('ipLookupHistory', JSON.stringify(newHistory));
        }
      } else {
        setError('查询失败，请检查IP地址是否正确');
      }
    } catch (err) {
      setError('查询失败，请检查网络连接');
      console.error('Error looking up IP:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLookup = () => {
    const trimmedIP = ipAddress.trim();
    if (!trimmedIP) {
      setError('请输入有效的IP地址');
      return;
    }
    handleLookupWithIP(trimmedIP);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleLookup();
    }
  };

  const clearHistory = () => {
    setHistory([]);
    localStorage.removeItem('ipLookupHistory');
  };

  return (
    <div className="tab-content">
      <h2>IP归属地查询</h2>

      <div className="lookup-form">
        <input
          type="text"
          placeholder="请输入IP地址 (例如: 8.8.8.8)"
          value={ipAddress}
          onChange={(e) => setIpAddress(e.target.value)}
          onKeyPress={handleKeyPress}
        />
        <button onClick={handleLookup} disabled={isLoading} className="primary-btn">
          {isLoading ? '查询中...' : '查询'}
        </button>
        <button onClick={lookupCurrentIP} disabled={isLoading} className="secondary-btn">
          本机IP
        </button>
      </div>

      {error && (
        <div className="error-message">
          {error}
        </div>
      )}

      {lookupResult && (
        <div className="lookup-result">
          <h3>查询结果</h3>
          <div className="result-grid">
            <div className="result-item">
              <span className="result-label">国家/地区:</span>
              <span className="result-value">{lookupResult.country}</span>
            </div>
            <div className="result-item">
              <span className="result-label">城市:</span>
              <span className="result-value">{lookupResult.city}</span>
            </div>
            <div className="result-item">
              <span className="result-label">运营商:</span>
              <span className="result-value">{lookupResult.isp}</span>
            </div>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="lookup-history">
          <div className="history-header">
            <h3>查询历史</h3>
            <button onClick={clearHistory} className="text-btn">
              清空
            </button>
          </div>
          <ul>
            {history.map((ip, index) => (
              <li key={index} onClick={() => {
                setIpAddress(ip);
                handleLookupWithIP(ip);
              }}>
                {ip}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default IPLookup;
