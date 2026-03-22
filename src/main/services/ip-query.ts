import { ipcMain, app } from 'electron'
import axios from 'axios'
import type { IPLocation, QueryHistory } from '../../shared/types'
import path from 'path'
import fs from 'fs'

const historyFile = path.join(app.getPath('userData'), 'query-history.json')

function loadHistory(): QueryHistory[] {
  try {
    if (fs.existsSync(historyFile)) {
      const data = fs.readFileSync(historyFile, 'utf-8')
      return JSON.parse(data)
    }
  } catch {
    return []
  }
  return []
}

function saveHistory(history: QueryHistory[]): void {
  try {
    fs.writeFileSync(historyFile, JSON.stringify(history, null, 2))
  } catch (error) {
    console.error('Failed to save history:', error)
  }
}

ipcMain.handle('query-ip-location', async (_event, ip: string): Promise<IPLocation | null> => {
  try {
    const response = await axios.get(`http://ip-api.com/json/${ip}`, {
      params: {
        fields: 'status,country,regionName,city,isp,lat,lon,timezone,query'
      },
      timeout: 5000
    })

    if (response.data.status === 'success') {
      const result: IPLocation = {
        ip: response.data.query,
        country: response.data.country,
        region: response.data.regionName,
        city: response.data.city,
        isp: response.data.isp,
        latitude: response.data.lat,
        longitude: response.data.lon,
        timezone: response.data.timezone
      }

      const history = loadHistory()
      history.unshift({
        id: Date.now().toString(),
        type: 'ip',
        query: ip,
        result,
        timestamp: Date.now()
      })
      saveHistory(history.slice(0, 100))

      return result
    }
    return null
  } catch {
    try {
      const response = await axios.get(`https://ip.sb/geoip/${ip}`, {
        timeout: 5000
      })
      const data = response.data
      return {
        ip: data.ip,
        country: data.country || '',
        region: data.region || '',
        city: data.city || '',
        isp: data.organization || '',
        latitude: data.latitude,
        longitude: data.longitude,
        timezone: data.timezone
      }
    } catch {
      return null
    }
  }
})

ipcMain.handle('get-history', async (): Promise<QueryHistory[]> => {
  return loadHistory()
})

ipcMain.handle('clear-history', async (): Promise<void> => {
  saveHistory([])
})
