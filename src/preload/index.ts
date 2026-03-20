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
  clearHistory: () => ipcRenderer.invoke('clear-history')
})
