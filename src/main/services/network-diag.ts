import { ipcMain } from 'electron'
import { spawn } from 'child_process'
import dns from 'dns'
import { promisify } from 'util'
import type { TracertHop, DNSRecord, WhoisResult } from '../../shared/types'

const dnsLookup = promisify(dns.lookup)
const dnsResolve = promisify(dns.resolve)

ipcMain.handle('tracert', async (_event, host: string): Promise<TracertHop[]> => {
  return new Promise((resolve) => {
    const isWindows = process.platform === 'win32'
    const args = isWindows ? ['-d', host] : ['-n', '30', host]
    const command = isWindows ? 'tracert' : 'traceroute'
    
    const tracertProcess = spawn(command, args)
    const hops: TracertHop[] = []
    let output = ''
    
    tracertProcess.stdout.on('data', (data: Buffer) => {
      output += data.toString()
    })
    
    tracertProcess.on('close', () => {
      const lines = output.split('\n')
      
      if (isWindows) {
        lines.forEach(line => {
          const match = line.match(/^\s*(\d+)\s+(?:\*|\d+\s*ms)\s+(?:\*|\d+\s*ms)\s+(?:\*|\d+\s*ms)\s+([\d.]+|[\da-f:]+|\*)/i)
          if (match) {
            const hop = parseInt(match[1])
            const ip = match[2]
            if (ip !== '*' && ip) {
              const timeMatch = line.match(/(\d+)\s*ms/)
              hops.push({
                hop,
                ip,
                time: timeMatch ? parseInt(timeMatch[1]) : 0
              })
            }
          }
        })
      } else {
        lines.forEach(line => {
          const match = line.match(/^\s*(\d+)\s+(?:\*|[\d.]+\s*ms)\s+(?:\*|[\d.]+\s*ms)\s+(?:\*|[\d.]+\s*ms)\s+([\d.]+|[\da-f:]+|\*)/i)
          if (match) {
            const hop = parseInt(match[1])
            const ip = match[2]
            if (ip !== '*' && ip) {
              const timeMatch = line.match(/([\d.]+)\s*ms/)
              hops.push({
                hop,
                ip,
                time: timeMatch ? parseFloat(timeMatch[1]) : 0
              })
            }
          }
        })
      }
      
      resolve(hops)
    })
    
    tracertProcess.on('error', () => {
      resolve([])
    })
  })
})

ipcMain.handle('dns-lookup', async (_event, domain: string, type: string = 'A'): Promise<DNSRecord[]> => {
  const records: DNSRecord[] = []
  
  try {
    if (type === 'A') {
      const result = await dnsLookup(domain, { family: 4 })
      records.push({ type: 'A', name: domain, value: result.address })
    } else if (type === 'AAAA') {
      const result = await dnsLookup(domain, { family: 6 })
      records.push({ type: 'AAAA', name: domain, value: result.address })
    } else if (type === 'MX') {
      const mxRecords = await dnsResolve(domain, 'MX') as dns.MxRecord[]
      mxRecords.forEach(mx => {
        records.push({ type: 'MX', name: domain, value: mx.exchange, ttl: mx.priority })
      })
    } else if (type === 'NS') {
      const nsRecords = await dnsResolve(domain, 'NS') as string[]
      nsRecords.forEach(ns => {
        records.push({ type: 'NS', name: domain, value: ns })
      })
    } else if (type === 'TXT') {
      const txtRecords = await dnsResolve(domain, 'TXT') as string[][]
      txtRecords.forEach(txt => {
        records.push({ type: 'TXT', name: domain, value: txt.join('') })
      })
    } else if (type === 'CNAME') {
      const cnameRecords = await dnsResolve(domain, 'CNAME') as string[]
      cnameRecords.forEach(cname => {
        records.push({ type: 'CNAME', name: domain, value: cname })
      })
    }
  } catch (error) {
    console.error('DNS lookup error:', error)
  }
  
  return records
})

ipcMain.handle('whois', async (_event, domain: string): Promise<WhoisResult | null> => {
  return new Promise((resolve) => {
    const whoisProcess = spawn('whois', [domain])
    let output = ''
    
    whoisProcess.stdout.on('data', (data: Buffer) => {
      output += data.toString()
    })
    
    whoisProcess.on('close', () => {
      const result: WhoisResult = {
        domain,
        registrar: '',
        createdDate: '',
        updatedDate: '',
        expiryDate: '',
        nameservers: [],
        status: ''
      }
      
      const registrarMatch = output.match(/Registrar:\s*(.+)/i) || output.match(/Registrar Name:\s*(.+)/i)
      if (registrarMatch) {
        result.registrar = registrarMatch[1].trim()
      }
      
      const createdMatch = output.match(/Creation Date:\s*(.+)/i) || output.match(/Created:\s*(.+)/i)
      if (createdMatch) {
        result.createdDate = createdMatch[1].trim()
      }
      
      const updatedMatch = output.match(/Updated Date:\s*(.+)/i) || output.match(/Last Modified:\s*(.+)/i)
      if (updatedMatch) {
        result.updatedDate = updatedMatch[1].trim()
      }
      
      const expiryMatch = output.match(/Registry Expiry Date:\s*(.+)/i) || output.match(/Expiry Date:\s*(.+)/i)
      if (expiryMatch) {
        result.expiryDate = expiryMatch[1].trim()
      }
      
      const nsMatches = output.matchAll(/Name Server:\s*(.+)/gi)
      for (const match of nsMatches) {
        result.nameservers.push(match[1].trim())
      }
      
      const statusMatch = output.match(/Status:\s*(.+)/i)
      if (statusMatch) {
        result.status = statusMatch[1].trim()
      }
      
      resolve(result)
    })
    
    whoisProcess.on('error', () => {
      resolve(null)
    })
  })
})
