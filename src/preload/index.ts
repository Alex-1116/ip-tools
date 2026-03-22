import { contextBridge, ipcRenderer } from 'electron'
import type { 
  NetworkMonitorConfig, 
  NetworkMonitorData, 
  NetworkEvent, 
  MonitorAlert 
} from '../shared/types'

contextBridge.exposeInMainWorld('electronAPI', {
  // 原有功能
  getLocalIPInfo: () => ipcRenderer.invoke('get-local-ip-info'),
  getPublicIP: () => ipcRenderer.invoke('get-public-ip'),
  queryIPLocation: (ip: string) => ipcRenderer.invoke('query-ip-location', ip),
  ping: (host: string, count?: number) => ipcRenderer.invoke('ping', host, count),
  tracert: (host: string) => ipcRenderer.invoke('tracert', host),
  dnsLookup: (domain: string, type?: string) => ipcRenderer.invoke('dns-lookup', domain, type),
  whois: (domain: string) => ipcRenderer.invoke('whois', domain),
  getHistory: () => ipcRenderer.invoke('get-history'),
  clearHistory: () => ipcRenderer.invoke('clear-history'),

  // 网络监控功能
  getMonitorConfig: () => ipcRenderer.invoke('get-monitor-config'),
  updateMonitorConfig: (config: Partial<NetworkMonitorConfig>) => ipcRenderer.invoke('update-monitor-config', config),
  startMonitoring: () => ipcRenderer.invoke('start-monitoring'),
  stopMonitoring: () => ipcRenderer.invoke('stop-monitoring'),
  getMonitorData: (timeRange: number) => ipcRenderer.invoke('get-monitor-data', timeRange),
  getNetworkEvents: (limit?: number) => ipcRenderer.invoke('get-network-events', limit),
  getAlerts: (limit?: number) => ipcRenderer.invoke('get-alerts', limit),
  clearMonitorData: () => ipcRenderer.invoke('clear-monitor-data'),
  generateReport: (duration: number) => ipcRenderer.invoke('generate-report', duration),
  toggleFloatingWindow: () => ipcRenderer.invoke('toggle-floating-window'),
  getFloatingWindowState: () => ipcRenderer.invoke('get-floating-window-state'),

  // 事件监听
  onMonitorDataUpdate: (callback: (data: NetworkMonitorData) => void) => {
    ipcRenderer.on('monitor-data-update', (_event, data) => callback(data))
  },
  onMonitorStatusChange: (callback: (status: { isMonitoring: boolean }) => void) => {
    ipcRenderer.on('monitor-status-changed', (_event, status) => callback(status))
  },
  onNetworkEvent: (callback: (event: NetworkEvent) => void) => {
    ipcRenderer.on('network-event', (_event, event) => callback(event))
  },
  onAlertReceived: (callback: (alert: MonitorAlert) => void) => {
    ipcRenderer.on('alert-received', (_event, alert) => callback(alert))
  }
})
