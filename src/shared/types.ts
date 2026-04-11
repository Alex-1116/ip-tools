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

export interface MonitorTarget {
  id: string
  name: string
  address: string
  enabled: boolean
}

export interface MonitorConfig {
  targets: MonitorTarget[]
  interval: number
  latencyThreshold: number
  packetLossThreshold: number
  alertEnabled: boolean
  soundEnabled: boolean
}

export interface MonitorDataPoint {
  targetId: string
  timestamp: number
  latency: number | null
  success: boolean
  packetLoss: number
}

export interface NetworkEvent {
  id: string
  targetId: string
  type: 'disconnect' | 'reconnect' | 'high_latency' | 'packet_loss' | 'network_change' | 'ip_change'
  timestamp: number
  details: string
  severity: 'info' | 'warning' | 'error'
}

export interface TargetStats {
  targetId: string
  targetName: string
  targetAddress: string
  uptime: number
  avgLatency: number
  minLatency: number
  maxLatency: number
  packetLossRate: number
  totalPings: number
  successfulPings: number
  availability: number
  currentStatus: 'normal' | 'warning' | 'error'
  currentLatency: number | null
}

export interface MonitorStats {
  targets: TargetStats[]
  overallUptime: number
  overallAvailability: number
}

export interface MonitorReport {
  startTime: number
  endTime: number
  targetReports: TargetReport[]
}

export interface TargetReport {
  targetId: string
  targetName: string
  targetAddress: string
  stats: TargetStats
  events: NetworkEvent[]
  dataPoints: MonitorDataPoint[]
}

export interface NetworkChangeInfo {
  previousIP?: string
  currentIP?: string
  previousInterface?: string
  currentInterface?: string
  changeType: 'wifi_switch' | 'interface_change' | 'ip_change'
}

export const DEFAULT_TARGETS: MonitorTarget[] = [
  { id: 'gateway', name: '本地网关', address: '192.168.1.1', enabled: true },
  { id: 'google-dns', name: 'Google DNS', address: '8.8.8.8', enabled: true },
  { id: 'china-dns', name: '阿里DNS', address: '114.114.114.114', enabled: true }
]
