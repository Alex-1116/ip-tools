export interface IElectronAPI {
  // 本机网络信息
  getLocalNetworkInfo: () => Promise<{
    ipv4: Array<{ address: string; netmask: string; mac: string; interface: string }>
    ipv6: Array<{ address: string; netmask: string; mac: string; interface: string }>
    macAddresses: Array<{ mac: string; interface: string }>
  }>
  
  // 公网IP
  getPublicIp: () => Promise<{ success: boolean; ip?: string; error?: string }>
  
  // IP归属地查询
  queryIpLocation: (ip: string) => Promise<{
    success: boolean
    data?: {
      ip: string
      country: string
      region: string
      city: string
      isp: string
      lat: number
      lon: number
      timezone: string
    }
    error?: string
  }>
  
  // Ping测试
  pingHost: (host: string, count?: number) => Promise<{
    success: boolean
    host?: string
    ip?: string
    alive?: boolean
    time?: number
    times?: number[]
    min?: string
    max?: string
    avg?: string
    packetLoss?: number
    stddev?: string
    error?: string
  }>
  
  // Traceroute
  traceroute: (host: string) => Promise<{
    success: boolean
    hops?: Array<{ hop: number; host?: string; ip?: string; times: number[] }>
    raw?: string
    error?: string
  }>
  
  // DNS查询
  dnsLookup: (domain: string, type?: string) => Promise<{
    success: boolean
    domain?: string
    type?: string
    records?: string[]
    error?: string
  }>
  
  // Whois查询
  whoisLookup: (domain: string) => Promise<{
    success: boolean
    domain?: string
    info?: Record<string, string>
    raw?: string
    error?: string
  }>
  
  // 网速测试
  speedTest: () => Promise<{
    success: boolean
    downloadSpeed?: number
    details?: Array<{ size: number; duration: number; mbps: number }>
    error?: string
  }>
}

declare global {
  interface Window {
    electronAPI: IElectronAPI
  }
}

export {}
