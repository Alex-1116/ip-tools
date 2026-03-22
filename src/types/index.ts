export interface NetworkInterface {
  name: string
  address: string
  mac: string
  status: string
  family: string
  internal: boolean
}

export interface IPInfo {
  ipv4: string
  ipv6: string
  publicIp: string
  macAddress: string
  networkInterfaces: NetworkInterface[]
}

export interface IPLookupResult {
  ip: string
  country: string
  countryCode: string
  region: string
  city: string
  isp: string
  org: string
  timezone: string
  lat: number
  lon: number
}

export interface PingResult {
  time: number
  ttl: number
  success: boolean
  bytes?: number
}

export interface PingStatistics {
  min: number
  max: number
  avg: number
  packetLoss: number
  sent: number
  received: number
}

export interface TracertHop {
  hop: number
  host: string
  ip: string
  times: number[]
}

export type DiagnosticType = 'tracert' | 'dns' | 'whois' | 'port'

export interface TabProps {
  className?: string
}
