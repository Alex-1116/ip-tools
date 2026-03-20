import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  getNetworkInterfaces: () => ipcRenderer.invoke('get-network-interfaces'),
  ping: (target: string, count: number) => ipcRenderer.invoke('ping', target, count),
  tracert: (target: string) => ipcRenderer.invoke('tracert', target),
  dnsLookup: (target: string) => ipcRenderer.invoke('dns-lookup', target),
  whois: (target: string) => ipcRenderer.invoke('whois', target)
})