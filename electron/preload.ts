import { contextBridge, ipcRenderer } from 'electron'

console.log('Preload script executing...')

contextBridge.exposeInMainWorld('electronAPI', {
  getNetworkInterfaces: () => {
    console.log('Calling getNetworkInterfaces from renderer')
    return ipcRenderer.invoke('get-network-interfaces')
  },
  ping: (target: string, count: number) => {
    console.log('Calling ping from renderer:', target, count)
    return ipcRenderer.invoke('ping', target, count)
  },
  tracert: (target: string) => {
    console.log('Calling tracert from renderer:', target)
    return ipcRenderer.invoke('tracert', target)
  },
  dnsLookup: (target: string) => {
    console.log('Calling dnsLookup from renderer:', target)
    return ipcRenderer.invoke('dns-lookup', target)
  },
  whois: (target: string) => {
    console.log('Calling whois from renderer:', target)
    return ipcRenderer.invoke('whois', target)
  }
})

console.log('electronAPI exposed successfully')
