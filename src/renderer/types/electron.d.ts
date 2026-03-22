import type { 
  LocalIPInfo, 
  IPLocation, 
  PingResult, 
  TracertHop, 
  DNSRecord, 
  WhoisResult, 
  QueryHistory,
  NetworkMonitorData,
  NetworkEvent,
  MonitorSettings,
  MonitorStats
} from '../../shared/types'

export interface ElectronAPI {
  getLocalIPInfo: () => Promise<LocalIPInfo>
  getPublicIP: () => Promise<string | null>
  queryIPLocation: (ip: string) => Promise<IPLocation | null>
  ping: (host: string, count?: number) => Promise<PingResult>
  tracert: (host: string) => Promise<TracertHop[]>
  dnsLookup: (domain: string, type?: string) => Promise<DNSRecord[]>
  whois: (domain: string) => Promise<WhoisResult | null>
  getHistory: () => Promise<QueryHistory[]>
  clearHistory: () => Promise<void>
  networkMonitorStart: () => Promise<{ success: boolean }>
  networkMonitorStop: () => Promise<{ success: boolean }>
  getNetworkMonitorData: (timeRange?: number) => Promise<NetworkMonitorData[]>
  getNetworkMonitorEvents: () => Promise<NetworkEvent[]>
  getNetworkMonitorStats: () => Promise<MonitorStats>
  getNetworkMonitorSettings: () => Promise<MonitorSettings>
  updateNetworkMonitorSettings: (settings: Partial<MonitorSettings>) => Promise<{ success: boolean }>
  getNetworkMonitorStatus: () => Promise<{ running: boolean }>
  onNetworkMonitorData: (callback: (data: NetworkMonitorData) => void) => void
  onNetworkMonitorEvent: (callback: (event: NetworkEvent) => void) => void
  onNetworkChanged: (callback: (data: any) => void) => void
  removeNetworkMonitorListeners: () => void
  openFloatingWindow: () => Promise<{ success: boolean }>
  closeFloatingWindow: () => Promise<{ success: boolean }>
  toggleFloatingWindow: () => Promise<{ success: boolean }>
  getFloatingWindowConfig: () => Promise<FloatingWindowConfig>
  updateFloatingWindowConfig: (config: Partial<FloatingWindowConfig>) => Promise<{ success: boolean }>
  openMainWindow: () => Promise<{ success: boolean }>
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}

export {}
