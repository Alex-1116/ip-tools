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
  host: string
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
  type: 'disconnect' | 'reconnect' | 'high_latency' | 'packet_loss' | 'network_change' | 'ip_change'
  targetId?: string
  targetName?: string
  timestamp: number
  details: string
  severity: 'info' | 'warning' | 'error'
}

export interface TargetMonitorStats {
  targetId: string
  targetName: string
  uptime: number
  avgLatency: number
  minLatency: number
  maxLatency: number
  packetLossRate: number
  totalPings: number
  successfulPings: number
  availability: number
  status: 'normal' | 'warning' | 'error'
  currentLatency: number | null
}

export interface MonitorStats {
  targets: TargetMonitorStats[]
  overall: {
    totalPings: number
    successfulPings: number
    avgAvailability: number
  }
}

export interface MonitorReport {
  startTime: number
  endTime: number
  stats: MonitorStats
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
