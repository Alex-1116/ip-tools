export interface ElectronAPI {
  getPublicIP: () => Promise<string>
  getNetworkInterfaces: () => Promise<{ name: string; address: string; mac: string; status: string; family: string; internal: boolean }[]>
  ping: (target: string, count: number) => Promise<{ time: number; ttl: number; success: boolean }[]>
  tracert: (target: string) => Promise<string[]>
  dnsLookup: (target: string) => Promise<string[]>
  whois: (target: string) => Promise<string[]>
  portScan: (target: string, ports: number[]) => Promise<{ port: number; status: 'open' | 'closed' | 'filtered' }[]>
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}
