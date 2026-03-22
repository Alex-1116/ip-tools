export interface LocalIPInfo {
  ipv4: string[]
  ipv6: string[]
  mac: string
  interfaces: NetworkInterface[]
}

export interface NetworkInterface {
  name: string
  address: string
  netmask: string
  family: 'IPv4' | 'IPv6'
  mac: string
  internal: boolean
}

export interface IPLocation {
  ip: string
  country: string
  region: string
  city: string
  isp: string
  latitude?: number
  longitude?: number
  timezone?: string
}

export interface PingResult {
  host: string
  alive: boolean
  time: number
  ttl?: number
  packetLoss: number
  min: number
  max: number
  avg: number
  results: PingItem[]
}

export interface PingItem {
  seq: number
  time: number
  ttl?: number
}

export interface TracertHop {
  hop: number
  ip: string
  time: number
}

export interface DNSRecord {
  type: string
  name: string
  value: string
  ttl?: number
}

export interface WhoisResult {
  domain: string
  registrar: string
  createdDate: string
  updatedDate: string
  expiryDate: string
  nameservers: string[]
  status: string
}

export interface QueryHistory {
  id: string
  type: 'ip' | 'ping' | 'tracert' | 'dns' | 'whois'
  query: string
  result: unknown
  timestamp: number
}

export interface NetworkMonitorData {
  host: string
  alive: boolean
  time: number
  timestamp: number
  packetLoss: number
}

export interface NetworkEvent {
  id: string
  type: 'connect' | 'disconnect' | 'switch' | 'ip-change' | 'high-latency' | 'high-loss'
  message: string
  timestamp: number
  details?: Record<string, unknown>
}

export interface MonitorSettings {
  enabled: boolean
  host: string
  interval: number
  alertEnabled: boolean
  latencyThreshold: number
  packetLossThreshold: number
  soundAlert: boolean
}

export interface MonitorStats {
  availability: number
  avgLatency: number
  minLatency: number
  maxLatency: number
  totalPackets: number
  lostPackets: number
  startTime: number
}

export interface FloatingWindowConfig {
  enabled: boolean
  position: { x: number; y: number }
  size: { width: number; height: number }
  alwaysOnTop: boolean
}
