import type { LocalIPInfo, IPLocation, PingResult, TracertHop, DNSRecord, WhoisResult, QueryHistory } from '../../shared/types'

export interface ElectronAPI {
  getLocalIPInfo: () => Promise<LocalIPInfo>
  getPublicIP: () => Promise<string | null>
  queryIPLocation: (ip: string) => Promise<IPLocation | null>
  ping: (host: string, count?: number) => Promise<PingResult>
  tracert: (host: string) => Promise<TracertHop[]>
  dnsLookup: (domain: string, type?: string) => Promise<DNSRecord[]>
  whois: (domain: string) => Promise<WhoisResult | null>
  getHistory: () => Promise<QueryHistory[]>
  clearHistory: () => Promise<void>
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}

export {}
