export interface NetworkInterface {
  name: string;
  address: string;
  mac: string;
  status: string;
  family: number;
}

export interface IPInfo {
  ipv4: string;
  ipv6: string;
  publicIp: string;
  macAddress: string;
  networkInterfaces: NetworkInterface[];
}

export interface IPLookupResult {
  country: string;
  city: string;
  isp: string;
}

export interface PingResult {
  time: number;
  ttl: number;
  success: boolean;
}

export interface PingStatistics {
  min: number;
  max: number;
  avg: number;
  packetLoss: number;
}
