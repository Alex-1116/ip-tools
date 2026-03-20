import { ipcMain } from 'electron'
import { spawn } from 'child_process'
import type { PingResult, PingItem } from '../../shared/types'

ipcMain.handle('ping', async (_event, host: string, count: number = 4): Promise<PingResult> => {
  return new Promise((resolve) => {
    const isWindows = process.platform === 'win32'
    const args = isWindows 
      ? ['-n', count.toString(), host]
      : ['-c', count.toString(), host]
    
    const pingProcess = spawn('ping', args)
    let output = ''
    
    pingProcess.stdout.on('data', (data: Buffer) => {
      output += data.toString()
    })
    
    pingProcess.stderr.on('data', (data: Buffer) => {
      output += data.toString()
    })
    
    pingProcess.on('close', (code: number) => {
      const results: PingItem[] = []
      let min = 0, max = 0, avg = 0
      let packetLoss = 0
      let ttl: number | undefined
      
      if (isWindows) {
        const timeMatches = output.match(/时间[=<](\d+)ms/g) || output.match(/time[=<](\d+)ms/gi)
        if (timeMatches) {
          timeMatches.forEach((match, index) => {
            const timeMatch = match.match(/(\d+)/)
            if (timeMatch) {
              results.push({ seq: index + 1, time: parseInt(timeMatch[1]) })
            }
          })
        }
        
        const lossMatch = output.match(/(\d+)%.*丢失/) || output.match(/(\d+)%.*lost/i)
        if (lossMatch) {
          packetLoss = parseInt(lossMatch[1])
        }
        
        const ttlMatch = output.match(/TTL=(\d+)/i)
        if (ttlMatch) {
          ttl = parseInt(ttlMatch[1])
        }
        
        const statsMatch = output.match(/最小 = (\d+)ms.*最大 = (\d+)ms.*平均 = (\d+)ms/i) ||
                          output.match(/Minimum = (\d+)ms.*Maximum = (\d+)ms.*Average = (\d+)ms/i)
        if (statsMatch) {
          min = parseInt(statsMatch[1])
          max = parseInt(statsMatch[2])
          avg = parseInt(statsMatch[3])
        }
      } else {
        const timeMatches = output.match(/time=(\d+\.?\d*)\s*ms/gi)
        if (timeMatches) {
          timeMatches.forEach((match, index) => {
            const timeMatch = match.match(/(\d+\.?\d*)/)
            if (timeMatch) {
              results.push({ seq: index + 1, time: parseFloat(timeMatch[1]) })
            }
          })
        }
        
        const lossMatch = output.match(/(\d+)%\s*packet loss/i)
        if (lossMatch) {
          packetLoss = parseInt(lossMatch[1])
        }
        
        const ttlMatch = output.match(/ttl=(\d+)/i)
        if (ttlMatch) {
          ttl = parseInt(ttlMatch[1])
        }
        
        const statsMatch = output.match(/min\/avg\/max\/mdev = ([\d.]+)\/([\d.]+)\/([\d.]+)/)
        if (statsMatch) {
          min = parseFloat(statsMatch[1])
          avg = parseFloat(statsMatch[2])
          max = parseFloat(statsMatch[3])
        }
      }
      
      if (results.length > 0 && min === 0) {
        const times = results.map(r => r.time)
        min = Math.min(...times)
        max = Math.max(...times)
        avg = times.reduce((a, b) => a + b, 0) / times.length
      }
      
      resolve({
        host,
        alive: code === 0 && results.length > 0,
        time: avg,
        ttl,
        packetLoss,
        min,
        max,
        avg,
        results
      })
    })
  })
})
