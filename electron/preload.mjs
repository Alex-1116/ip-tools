import { ipcRenderer, contextBridge } from 'electron'

// 暴露 API 到渲染进程
contextBridge.exposeInMainWorld('electronAPI', {
  getLocalNetworkInfo: () => ipcRenderer.invoke('get-local-network-info'),
  getPublicIp: () => ipcRenderer.invoke('get-public-ip'),
  queryIpLocation: (ip) => ipcRenderer.invoke('query-ip-location', ip),
  pingHost: (host, count) => ipcRenderer.invoke('ping-host', host, count),
  traceroute: (host) => ipcRenderer.invoke('traceroute', host),
  dnsLookup: (domain, type) => ipcRenderer.invoke('dns-lookup', domain, type),
  whoisLookup: (domain) => ipcRenderer.invoke('whois-lookup', domain),
  speedTest: () => ipcRenderer.invoke('speed-test'),
})

console.log('[Preload] electronAPI exposed successfully')
