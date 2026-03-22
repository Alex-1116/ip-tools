import { useState } from 'react';
import { PingResult, PingStatistics } from '../types';

function PingTest() {
  const [target, setTarget] = useState('www.baidu.com');
  const [pingResults, setPingResults] = useState<PingResult[]>([]);
  const [isPinging, setIsPinging] = useState(false);
  const [statistics, setStatistics] = useState<PingStatistics>({
    min: 0,
    max: 0,
    avg: 0,
    packetLoss: 0
  });
  const [error, setError] = useState<string | null>(null);

  const handlePing = async () => {
    const trimmedTarget = target.trim();
    if (!trimmedTarget || isPinging) return;

    setIsPinging(true);
    setPingResults([]);
    setError(null);

    try {
      const results = await window.electronAPI.ping(trimmedTarget, 10);
      setPingResults(results);

      // Calculate statistics
      const successfulResults = results.filter(r => r.success && r.time > 0);
      const times = successfulResults.map(r => r.time);

      if (times.length > 0) {
        setStatistics({
          min: Math.min(...times),
          max: Math.max(...times),
          avg: times.reduce((a, b) => a + b, 0) / times.length,
          packetLoss: ((results.length - successfulResults.length) / results.length) * 100
        });
      } else {
        setStatistics({
          min: 0,
          max: 0,
          avg: 0,
          packetLoss: 100
        });
        setError('所有请求均超时，请检查目标地址是否正确');
      }
    } catch (err) {
      setError('Ping测试失败，请检查网络连接');
      console.error('Error pinging:', err);
    } finally {
      setIsPinging(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handlePing();
    }
  };

  const getStatusColor = (success: boolean) => {
    return success ? '#4caf50' : '#f44336';
  };

  const getStatusText = (result: PingResult) => {
    if (result.success) {
      return `来自 ${target} 的回复: 时间=${result.time}ms TTL=${result.ttl}`;
    }
    return '请求超时';
  };

  return (
    <div className="tab-content">
      <h2>Ping测试</h2>

      <div className="ping-form">
        <input
          type="text"
          placeholder="请输入域名或IP地址 (例如: www.baidu.com)"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          onKeyPress={handleKeyPress}
        />
        <button onClick={handlePing} disabled={isPinging} className="primary-btn">
          {isPinging ? 'Ping中...' : '开始Ping'}
        </button>
      </div>

      {error && (
        <div className="error-message">
          {error}
        </div>
      )}

      {pingResults.length > 0 && (
        <div className="ping-results">
          <h3>测试结果</h3>
          <div className="ping-statistics">
            <div className="stat-item">
              <span className="stat-label">最小:</span>
              <span className="stat-value">{statistics.min.toFixed(2)}ms</span>
            </div>
            <div className="stat-item">
              <span className="stat-label">最大:</span>
              <span className="stat-value">{statistics.max.toFixed(2)}ms</span>
            </div>
            <div className="stat-item">
              <span className="stat-label">平均:</span>
              <span className="stat-value">{statistics.avg.toFixed(2)}ms</span>
            </div>
            <div className="stat-item">
              <span className="stat-label">丢包率:</span>
              <span className={`stat-value ${statistics.packetLoss > 0 ? 'warning' : ''}`}>
                {statistics.packetLoss.toFixed(1)}%
              </span>
            </div>
          </div>
          <div className="ping-list">
            {pingResults.map((result, index) => (
              <div
                key={index}
                className="ping-item"
                style={{ borderLeftColor: getStatusColor(result.success) }}
              >
                <span className="ping-seq">#{index + 1}</span>
                <span className="ping-text">{getStatusText(result)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default PingTest;
