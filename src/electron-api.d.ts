export interface NetworkInterface {
  name: string
  address: string
  mac: string
  status: string
  family: string
}

export interface ElectronAPI {
  getNetworkInterfaces: () => Promise<NetworkInterface[]>
  ping: (target: string, count: number) => Promise<{ time: number; ttl: number; success: boolean }[]>
  tracert: (target: string) => Promise<string[]>
  dnsLookup: (target: string) => Promise<string[]>
  whois: (target: string) => Promise<string[]>
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}

export {}
