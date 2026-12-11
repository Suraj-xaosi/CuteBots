import 'server-only'

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { prisma } from '@workspace/db'
import { parseJsonRecord } from '@workspace/shared'

type Db = Pick<typeof prisma, 'setting'>

const credentialsKey = (projectId: string) => `project:${projectId}:credentials`

const SECRET_FIELDS = ['apiKey', 'tavilyApiKey', 'repositoryToken'] as const
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'host.docker.internal'])

class CredentialService {
  encryptionKey() {
    const key = process.env.CREDENTIALS_ENCRYPTION_KEY
    const decoded = key ? Buffer.from(key, 'base64') : Buffer.alloc(0)

    if (!key || decoded.length !== 32) {
      throw new Error('Configure CREDENTIALS_ENCRYPTION_KEY as a 32-byte base key')
    }

    return decoded
  }




  assertCredentialsConfigured() {
    this.encryptionKey()
  }


  encrypt(text: string) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv)
    const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])

    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64')
  }




  decrypt(text: string) {
    const data = Buffer.from(text, 'base64')
    if (data.length < 28) throw new Error('Stored credentials are invalid')

    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(), data.subarray(0, 12))
    decipher.setAuthTag(data.subarray(12, 28))

    return Buffer.concat([
      decipher.update(data.subarray(28)),
      decipher.final(),
    ]).toString('utf-8')
  }




  async readProjectCredentials(projectId: string, db: Db = prisma) {
    const setting = await db.setting.findUnique({ where: { key: credentialsKey(projectId) } })
    if (!setting) return null

    try {
      const clean = parseJsonRecord(this.decrypt(setting.value))
      if (!clean) throw new Error('Stored project credentials are invalid')

      return Object.fromEntries(
        Object.entries(clean).flatMap(([entryKey, value]) => {
          if (typeof value !== 'string') return []
          const cleaned = value.trim()
          return cleaned ? [[entryKey, cleaned]] : []
        })
      ) as Record<string, string>
    } catch (error) {
      console.error('Failed to load project credentials', { projectId, error })
      return null
    }
  }




  async writeProjectCredentials(projectId: string, credentials: Record<string, string>, db: Db = prisma ) {
    const cleaned: Record<string, string> = {}
    for (const [name, value] of Object.entries(credentials)) {
      const trimmed = value?.trim()
      if (trimmed) cleaned[name] = trimmed
    }

    const key = credentialsKey(projectId)
    if (Object.keys(cleaned).length === 0) {
      await db.setting.deleteMany({ where: { key } })
      return cleaned
    }

    const value = this.encrypt(JSON.stringify(cleaned))
    await db.setting.upsert({
      where: { key },
      create: { key, value, is_secret: true },
      update: { value, is_secret: true },
    })

    return cleaned
  }




  async deleteProjectCredentials(projectId: string, db: Db = prisma) {
    await db.setting.deleteMany({ where: { key: credentialsKey(projectId) } })
  }


  hasUsableCredentials(credentials: Record<string, string> | null) {
    return Boolean(credentials?.provider && (credentials.apiKey || credentials.provider === 'ollama'))
  }


  normalizeCredentials(credentials: Record<string, string>) {
    const next = { ...credentials }
    if (next.provider === 'anthropic') delete next.baseUrl
    return next
  }




  credentialsProblem(credentials: Record<string, string>): string | null {
    for (const field of SECRET_FIELDS) {
      const value = credentials[field]
      if (value && /\s/.test(value)) return 'Keys and tokens cannot contain spaces or line breaks'
    }

    const baseUrl = credentials.baseUrl
    if (baseUrl) {
      let url: URL
      try {
        url = new URL(baseUrl)
      } catch {
        return 'Base URL is not a valid URL'
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return 'Base URL must start with http:// or https://'
      }
      if (url.username || url.password) return 'Base URL cannot contain a username or password'
      if (url.protocol === 'http:' && !LOCAL_HOSTS.has(url.hostname)) {
        return 'Use https:// for remote base URLs (http:// is only allowed for localhost)'
      }
    }

    return null
  }




}

const credentialService = new CredentialService()

export function assertCredentialsConfigured() {
  return credentialService.assertCredentialsConfigured()
}


export function encrypt(text: string) {
  return credentialService.encrypt(text)
}


export function decrypt(text: string) {
  return credentialService.decrypt(text)
}


export async function readProjectCredentials(projectId: string, db: Db = prisma) {
  return credentialService.readProjectCredentials(projectId, db)
}


export async function writeProjectCredentials(projectId: string, credentials: Record<string, string>, db: Db = prisma) {
  return credentialService.writeProjectCredentials(projectId, credentials, db)
}


export async function deleteProjectCredentials(projectId: string, db: Db = prisma) {
  return credentialService.deleteProjectCredentials(projectId, db)
}


export function hasUsableCredentials(credentials: Record<string, string> | null) {
  return credentialService.hasUsableCredentials(credentials)
}


export function normalizeCredentials(credentials: Record<string, string>) {
  return credentialService.normalizeCredentials(credentials)
}


export function credentialsProblem(credentials: Record<string, string>): string | null {
  return credentialService.credentialsProblem(credentials)
}
