import { ipcMain } from 'electron'
import os from 'os'
import axios from 'axios'
import type { LocalIPInfo, NetworkInterface } from '../../shared/types'

ipcMain.handle('get-local-ip-info', async (): Promise<LocalIPInfo> => {
  const interfaces = os.networkInterfaces()
  const ipv4: string[] = []
  const ipv6: string[] = []
  let primaryMac = ''
  const interfaceList: NetworkInterface[] = []

  for (const [name, nets] of Object.entries(interfaces)) {
    if (!nets) continue
    
    for (const net of nets) {
      interfaceList.push({
        name,
        address: net.address,
        netmask: net.netmask,
        family: net.family as 'IPv4' | 'IPv6',
        mac: net.mac,
        internal: net.internal
      })

      if (!net.internal) {
        if (net.family === 'IPv4') {
          ipv4.push(net.address)
          if (!primaryMac && net.mac !== '00:00:00:00:00:00') {
            primaryMac = net.mac
          }
        } else if (net.family === 'IPv6') {
          ipv6.push(net.address)
        }
      }
    }
  }

  return {
    ipv4,
    ipv6,
    mac: primaryMac,
    interfaces: interfaceList
  }
})

ipcMain.handle('get-public-ip', async () => {
  try {
    const response = await axios.get('https://api.ipify.org?format=json', {
      timeout: 5000
    })
    return response.data.ip
  } catch {
    try {
      const response = await axios.get('https://api.ip.sb/jsonip', {
        timeout: 5000
      })
      return response.data.ip
    } catch {
      return null
    }
  }
})
