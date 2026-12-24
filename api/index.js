import { api } from '../worker.mjs'

export const config = {
  api: {
    bodyParser: false,
  },
}

const MAX_BODY_BYTES = 90000

async function readBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined
  if (Buffer.isBuffer(req.body)) return req.body
  if (typeof req.body === 'string') return Buffer.from(req.body)
  if (req.body && typeof req.body === 'object') {
    return Buffer.from(JSON.stringify(req.body))
  }
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > MAX_BODY_BYTES) {
      throw Object.assign(new Error('Request too large.'), { status: 413 })
    }
    chunks.push(buf)
  }
  return chunks.length ? Buffer.concat(chunks) : undefined
}

export default async function handler(req, res) {
  try {
    const proto = String(req.headers['x-forwarded-proto'] || 'https')
      .split(',')[0]
      .trim()
    const host = String(
      req.headers['x-forwarded-host'] || req.headers.host || 'localhost',
    )
      .split(',')[0]
      .trim()
    const rawUrl = req.url || '/api/'
    const url = rawUrl.startsWith('http')
      ? rawUrl
      : `${proto}://${host}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`

    const headers = new Headers()
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue
      if (Array.isArray(value)) {
        for (const item of value) headers.append(key, item)
      } else {
        headers.set(key, String(value))
      }
    }

    const body = await readBody(req)
    const request = new Request(url, {
      method: req.method || 'GET',
      headers,
      body,
    })

    const env = {
      ...process.env,
      STANDALONE_AUTH: '1',
    }
    const response = await api(request, env)
    res.statusCode = response.status
    response.headers.forEach((value, key) => {
      res.setHeader(key, value)
    })
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    const buffer = Buffer.from(await response.arrayBuffer())
    res.end(buffer)
  } catch (err) {
    if (res.headersSent) {
      res.end()
      return
    }
    const status = err?.status || 500
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'private, no-store')
    res.end(
      JSON.stringify({
        message: err?.status ? err.message : 'Server error. Try again.',
      }),
    )
  }
}
