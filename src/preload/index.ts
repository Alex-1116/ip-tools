import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  getLocalIPInfo: () => ipcRenderer.invoke('get-local-ip-info'),
  getPublicIP: () => ipcRenderer.invoke('get-public-ip'),
  queryIPLocation: (ip: string) => ipcRenderer.invoke('query-ip-location', ip),
  ping: (host: string, count?: number) => ipcRenderer.invoke('ping', host, count),
  tracert: (host: string) => ipcRenderer.invoke('tracert', host),
  dnsLookup: (domain: string, type?: string) => ipcRenderer.invoke('dns-lookup', domain, type),
  whois: (domain: string) => ipcRenderer.invoke('whois', domain),
  getHistory: () => ipcRenderer.invoke('get-history'),
  clearHistory: () => ipcRenderer.invoke('clear-history'),
  networkMonitorStart: () => ipcRenderer.invoke('network-monitor-start'),
  networkMonitorStop: () => ipcRenderer.invoke('network-monitor-stop'),
  getNetworkMonitorData: (timeRange?: number) => ipcRenderer.invoke('network-monitor-data', timeRange),
  getNetworkMonitorEvents: () => ipcRenderer.invoke('network-monitor-events'),
  getNetworkMonitorStats: () => ipcRenderer.invoke('network-monitor-stats'),
  getNetworkMonitorSettings: () => ipcRenderer.invoke('network-monitor-settings'),
  updateNetworkMonitorSettings: (settings: any) => ipcRenderer.invoke('network-monitor-update-settings', settings),
  getNetworkMonitorStatus: () => ipcRenderer.invoke('network-monitor-status'),
  onNetworkMonitorData: (callback: (data: any) => void) => {
    ipcRenderer.on('network-monitor-data', (_event, data) => callback(data))
  },
  onNetworkMonitorEvent: (callback: (event: any) => void) => {
    ipcRenderer.on('network-monitor-event', (_event, event) => callback(event))
  },
  onNetworkChanged: (callback: (data: any) => void) => {
    ipcRenderer.on('network-changed', (_event, data) => callback(data))
  },
  removeNetworkMonitorListeners: () => {
    ipcRenderer.removeAllListeners('network-monitor-data')
    ipcRenderer.removeAllListeners('network-monitor-event')
    ipcRenderer.removeAllListeners('network-changed')
  },
  openFloatingWindow: () => ipcRenderer.invoke('floating-window-open'),
  closeFloatingWindow: () => ipcRenderer.invoke('floating-window-close'),
  toggleFloatingWindow: () => ipcRenderer.invoke('floating-window-toggle'),
  getFloatingWindowConfig: () => ipcRenderer.invoke('floating-window-config'),
  updateFloatingWindowConfig: (config: any) => ipcRenderer.invoke('floating-window-update-config', config),
  openMainWindow: () => ipcRenderer.invoke('main-window-show')
})
