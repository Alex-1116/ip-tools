import type { 
  LocalIPInfo, 
  IPLocation, 
  PingResult, 
  TracertHop, 
  DNSRecord, 
  WhoisResult, 
  QueryHistory,
  NetworkMonitorConfig,
  NetworkMonitorData,
  NetworkEvent,
  NetworkStats,
  MonitorAlert,
  FloatingWindowState
} from '../../shared/types'

export interface ElectronAPI {
  // 原有功能
  getLocalIPInfo: () => Promise<LocalIPInfo>
  getPublicIP: () => Promise<string | null>
  queryIPLocation: (ip: string) => Promise<IPLocation | null>
  ping: (host: string, count?: number) => Promise<PingResult>
  tracert: (host: string) => Promise<TracertHop[]>
  dnsLookup: (domain: string, type?: string) => Promise<DNSRecord[]>
  whois: (domain: string) => Promise<WhoisResult | null>
  getHistory: () => Promise<QueryHistory[]>
  clearHistory: () => Promise<void>

  // 网络监控功能
  getMonitorConfig: () => Promise<NetworkMonitorConfig>
  updateMonitorConfig: (config: Partial<NetworkMonitorConfig>) => Promise<NetworkMonitorConfig>
  startMonitoring: () => Promise<boolean>
  stopMonitoring: () => Promise<boolean>
  getMonitorData: (timeRange: number) => Promise<NetworkMonitorData[]>
  getNetworkEvents: (limit?: number) => Promise<NetworkEvent[]>
  getAlerts: (limit?: number) => Promise<MonitorAlert[]>
  clearMonitorData: () => Promise<boolean>
  generateReport: (duration: number) => Promise<NetworkStats>
  toggleFloatingWindow: () => Promise<boolean>
  getFloatingWindowState: () => Promise<FloatingWindowState>

  // 事件监听
  onMonitorDataUpdate: (callback: (data: NetworkMonitorData) => void) => void
  onMonitorStatusChange: (callback: (status: { isMonitoring: boolean }) => void) => void
  onNetworkEvent: (callback: (event: NetworkEvent) => void) => void
  onAlertReceived: (callback: (alert: MonitorAlert) => void) => void
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}

export {}
