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
  
  monitorStart: () => ipcRenderer.invoke('monitor-start'),
  monitorStop: () => ipcRenderer.invoke('monitor-stop'),
  monitorGetConfig: () => ipcRenderer.invoke('monitor-get-config'),
  monitorUpdateConfig: (config: Partial<import('../shared/types').MonitorConfig>) => 
    ipcRenderer.invoke('monitor-update-config', config),
  monitorGetStatus: () => ipcRenderer.invoke('monitor-get-status'),
  
  monitorAddTarget: (target: Omit<import('../shared/types').MonitorTarget, 'id'>) => 
    ipcRenderer.invoke('monitor-add-target', target),
  monitorRemoveTarget: (targetId: string) => 
    ipcRenderer.invoke('monitor-remove-target', targetId),
  monitorUpdateTarget: (targetId: string, updates: Partial<import('../shared/types').MonitorTarget>) => 
    ipcRenderer.invoke('monitor-update-target', targetId, updates),
  monitorGetTargetStats: (targetId: string, timeRange?: number) => 
    ipcRenderer.invoke('monitor-get-target-stats', targetId, timeRange),
  monitorGetAllStats: (timeRange?: number) => 
    ipcRenderer.invoke('monitor-get-all-stats', timeRange),
  monitorGetData: (targetId: string, timeRange?: number) => 
    ipcRenderer.invoke('monitor-get-data', targetId, timeRange),
  monitorGetAllData: (timeRange?: number) => 
    ipcRenderer.invoke('monitor-get-all-data', timeRange),
  monitorGetEvents: (targetId?: string, limit?: number) => 
    ipcRenderer.invoke('monitor-get-events', targetId, limit),
  monitorGetTargetReport: (targetId: string, startTime: number, endTime: number) => 
    ipcRenderer.invoke('monitor-get-target-report', targetId, startTime, endTime),
  monitorClearData: (targetId?: string) => 
    ipcRenderer.invoke('monitor-clear-data', targetId),
  
  onMonitorData: (callback: (data: { 
    targetId: string
    dataPoint: import('../shared/types').MonitorDataPoint
    stats: import('../shared/types').TargetStats 
  }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data as typeof callback extends (d: infer T) => void ? T : never)
    ipcRenderer.on('monitor-data', listener)
    return () => ipcRenderer.removeListener('monitor-data', listener)
  },
  onMonitorStatus: (callback: (data: { running: boolean }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data as { running: boolean })
    ipcRenderer.on('monitor-status', listener)
    return () => ipcRenderer.removeListener('monitor-status', listener)
  },
  onMonitorEvent: (callback: (data: { event: import('../shared/types').NetworkEvent }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data as { event: import('../shared/types').NetworkEvent })
    ipcRenderer.on('monitor-event', listener)
    return () => ipcRenderer.removeListener('monitor-event', listener)
  },
  
  toggleFloatingWindow: () => ipcRenderer.invoke('toggle-floating-window'),
  closeFloatingWindow: () => ipcRenderer.invoke('close-floating-window'),
  getFloatingStatus: () => ipcRenderer.invoke('get-floating-status')
})
