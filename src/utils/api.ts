import type { IPLookupResult } from '../types'

const IP_API_ENDPOINTS = [
  { 
    url: 'https://ipapi.co/{ip}/json/', 
    transform: (data: any) => ({
      ip: data.ip,
      country: data.country_name || '未知',
      countryCode: data.country_code || '',
      region: data.region || '未知',
      city: data.city || '未知',
      isp: data.org || data.asn || '未知',
      org: data.org || '未知',
      timezone: data.timezone || '未知',
      lat: data.latitude || 0,
      lon: data.longitude || 0
    })
  },
  { 
    url: 'https://ip-api.com/json/{ip}?lang=zh-CN', 
    transform: (data: any) => ({
      ip: data.query,
      country: data.country || '未知',
      countryCode: data.countryCode || '',
      region: data.regionName || '未知',
      city: data.city || '未知',
      isp: data.isp || '未知',
      org: data.org || '未知',
      timezone: data.timezone || '未知',
      lat: data.lat || 0,
      lon: data.lon || 0
    })
  }
]

export async function lookupIP(ip: string): Promise<IPLookupResult> {
  const errors: string[] = []

  for (const endpoint of IP_API_ENDPOINTS) {
    try {
      const url = endpoint.url.replace('{ip}', ip || '')
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 5000)

      const response = await fetch(url, { signal: controller.signal })
      clearTimeout(timeoutId)

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const data = await response.json()

      if (data.error || data.status === 'fail') {
        throw new Error(data.message || 'API返回错误')
      }

      return endpoint.transform(data)
    } catch (error) {
      errors.push(String(error))
    }
  }

  throw new Error(`所有IP查询API都失败了: ${errors.join(', ')}`)
}
