import { useState } from 'react';

type DiagnosticType = 'tracert' | 'dns' | 'whois';

function NetworkDiagnostics() {
  const [diagnosticType, setDiagnosticType] = useState<DiagnosticType>('tracert');
  const [target, setTarget] = useState('www.baidu.com');
  const [results, setResults] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDiagnostic = async () => {
    const trimmedTarget = target.trim();
    if (!trimmedTarget || isRunning) return;

    setIsRunning(true);
    setResults([]);
    setError(null);

    try {
      let diagnosticResults: string[];
      switch (diagnosticType) {
        case 'tracert':
          diagnosticResults = await window.electronAPI.tracert(trimmedTarget);
          break;
        case 'dns':
          diagnosticResults = await window.electronAPI.dnsLookup(trimmedTarget);
          break;
        case 'whois':
          diagnosticResults = await window.electronAPI.whois(trimmedTarget);
          break;
        default:
          diagnosticResults = [];
      }

      if (diagnosticResults.length === 0 ||
        (diagnosticResults.length === 1 && diagnosticResults[0].includes('Error'))) {
        setError('诊断执行失败，请检查目标地址');
      } else {
        setResults(diagnosticResults);
      }
    } catch (err) {
      setError('执行诊断时发生错误，请检查网络连接');
      console.error('Error running diagnostic:', err);
    } finally {
      setIsRunning(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleDiagnostic();
    }
  };

  const getDiagnosticName = (type: DiagnosticType) => {
    const names: Record<DiagnosticType, string> = {
      tracert: '路由追踪',
      dns: 'DNS查询',
      whois: 'Whois查询'
    };
    return names[type];
  };

  const copyResults = () => {
    const text = results.join('\n');
    navigator.clipboard.writeText(text).then(() => {
      alert('结果已复制到剪贴板');
    }).catch(() => {
      console.error('Failed to copy');
    });
  };

  return (
    <div className="tab-content">
      <h2>网络诊断</h2>

      <div className="diagnostic-form">
        <select
          value={diagnosticType}
          onChange={(e) => setDiagnosticType(e.target.value as DiagnosticType)}
        >
          <option value="tracert">路由追踪</option>
          <option value="dns">DNS查询</option>
          <option value="whois">Whois查询</option>
        </select>
        <input
          type="text"
          placeholder="请输入域名或IP地址"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          onKeyPress={handleKeyPress}
        />
        <button onClick={handleDiagnostic} disabled={isRunning} className="primary-btn">
          {isRunning ? '执行中...' : '开始'}
        </button>
      </div>

      {error && (
        <div className="error-message">
          {error}
        </div>
      )}

      {results.length > 0 && (
        <div className="diagnostic-results">
          <div className="results-header">
            <h3>{getDiagnosticName(diagnosticType)}结果</h3>
            <button onClick={copyResults} className="secondary-btn small">
              复制结果
            </button>
          </div>
          <div className="results-content">
            {results.map((line, index) => (
              <div key={index} className="result-line">
                <span className="line-number">{index + 1}</span>
                <span className="line-content">{line}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default NetworkDiagnostics;
