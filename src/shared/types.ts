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

// 网络监控相关类型
export interface NetworkMonitorConfig {
  target: string
  interval: number
  enabled: boolean
  alertEnabled: boolean
  latencyThreshold: number
  packetLossThreshold: number
}

export interface NetworkMonitorData {
  timestamp: number
  latency: number
  packetLoss: number
  alive: boolean
  target: string
}

export interface NetworkEvent {
  id: string
  type: 'disconnected' | 'reconnected' | 'wifi_switch' | 'interface_change' | 'ip_change' | 'latency_spike' | 'packet_loss_high'
  message: string
  timestamp: number
  details?: Record<string, unknown>
}

export interface NetworkStats {
  target: string
  startTime: number
  endTime: number
  totalPings: number
  successfulPings: number
  failedPings: number
  availability: number
  avgLatency: number
  minLatency: number
  maxLatency: number
  avgPacketLoss: number
}

export interface MonitorAlert {
  type: 'latency' | 'packet_loss' | 'disconnected'
  message: string
  timestamp: number
  value: number
  threshold: number
}

export interface FloatingWindowState {
  enabled: boolean
  x: number
  y: number
  opacity: number
}
