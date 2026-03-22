import type { 
  LocalIPInfo, IPLocation, PingResult, TracertHop, DNSRecord, WhoisResult, QueryHistory,
  MonitorConfig, MonitorDataPoint, MonitorStats, NetworkEvent, MonitorReport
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
  
  monitorStart: () => Promise<{ success: boolean }>
  monitorStop: () => Promise<{ success: boolean }>
  monitorGetConfig: () => Promise<MonitorConfig>
  monitorUpdateConfig: (config: Partial<MonitorConfig>) => Promise<MonitorConfig>
  monitorGetStatus: () => Promise<{ running: boolean }>
  monitorGetStats: (timeRange?: number) => Promise<MonitorStats>
  monitorGetData: (timeRange?: number) => Promise<MonitorDataPoint[]>
  monitorGetEvents: (limit?: number) => Promise<NetworkEvent[]>
  monitorGetReport: (startTime: number, endTime: number) => Promise<MonitorReport>
  monitorClearData: () => Promise<{ success: boolean }>
  
  onMonitorData: (callback: (data: { dataPoint: MonitorDataPoint; stats: MonitorStats }) => void) => () => void
  onMonitorStatus: (callback: (data: { running: boolean }) => void) => () => void
  onMonitorEvent: (callback: (data: { event: NetworkEvent }) => void) => () => void
  
  toggleFloatingWindow: () => Promise<{ visible: boolean }>
  closeFloatingWindow: () => Promise<{ success: boolean }>
  getFloatingStatus: () => Promise<{ visible: boolean }>
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}

export {}
