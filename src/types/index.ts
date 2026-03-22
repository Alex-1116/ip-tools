export interface NetworkInterface {
  name: string
  address: string
  mac: string
  status: string
  family: string
}

export interface IPInfo {
  ipv4: string
  ipv6: string
  publicIp: string
  macAddress: string
  networkInterfaces: NetworkInterface[]
}

export interface IPLookupResult {
  country: string
  city: string
  region: string
  isp: string
  timezone: string
  lat: number
  lon: number
}

export interface PingResult {
  time: number
  ttl: number
  success: boolean
  seq?: number
}

export interface PingStatistics {
  min: number
  max: number
  avg: number
  packetLoss: number
  sent: number
  received: number
}
