import type { 
  MonitorConfig,
  MonitorTarget,
  MonitorDataPoint,
  TargetStats,
  AllTargetsStats,
  NetworkEvent,
  TargetReport
} from '../../shared/types'

export interface ElectronAPI {
  getLocalIPInfo: () => Promise<import('../../shared/types').LocalIPInfo>
  getPublicIP: () => Promise<string>
  queryIPLocation: (ip: string) => Promise<import('../../shared/types').IPLocation>
  ping: (host: string, count?: number) => Promise<import('../../shared/types').PingResult>
  tracert: (host: string) => Promise<import('../../shared/types').TracertHop[]>
  dnsLookup: (domain: string, type?: string) => Promise<import('../../shared/types').DNSRecord[]>
  whois: (domain: string) => Promise<import('../../shared/types').WhoisResult>
  getHistory: () => Promise<import('../../shared/types').QueryHistory[]>
  clearHistory: () => Promise<void>
  
  monitorStart: () => Promise<{ success: boolean }>
  monitorStop: () => Promise<{ success: boolean }>
  monitorGetConfig: () => Promise<MonitorConfig>
  monitorUpdateConfig: (config: Partial<MonitorConfig>) => Promise<MonitorConfig>
  monitorGetStatus: () => Promise<{ running: boolean }>
  
  monitorAddTarget: (target: Omit<MonitorTarget, 'id'>) => Promise<MonitorTarget>
  monitorRemoveTarget: (targetId: string) => Promise<boolean>
  monitorUpdateTarget: (targetId: string, updates: Partial<MonitorTarget>) => Promise<MonitorTarget | null>
  monitorGetTargetStats: (targetId: string, timeRange?: number) => Promise<TargetStats>
  monitorGetAllStats: (timeRange?: number) => Promise<AllTargetsStats>
  monitorGetData: (targetId: string, timeRange?: number) => Promise<MonitorDataPoint[]>
  monitorGetAllData: (timeRange?: number) => Promise<{ [targetId: string]: MonitorDataPoint[] }>
  monitorGetEvents: (targetId?: string, limit?: number) => Promise<NetworkEvent[]>
  monitorGetTargetReport: (targetId: string, startTime: number, endTime: number) => Promise<TargetReport>
  monitorClearData: (targetId?: string) => Promise<{ success: boolean }>
  
  onMonitorData: (callback: (data: { 
    targetId: string
    dataPoint: MonitorDataPoint
    stats: TargetStats 
  }) => void) => () => void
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
