/** 统一 API 客户端：封套解析、错误码、If-Match、Idempotency-Key。 */

export class ApiError extends Error {
  code: string
  status: number
  details?: Record<string, unknown>

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export interface Envelope<T> {
  data: T
  status: 'ok'
  traceId: string
}

export function idemKey(): string {
  return crypto.randomUUID()
}

async function request<T>(method: string, path: string, opts: {
  body?: unknown
  ifMatch?: number | string
  idem?: string
} = {}): Promise<Envelope<T>> {
  const headers: Record<string, string> = {}
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  if (opts.ifMatch !== undefined) headers['If-Match'] = String(opts.ifMatch)
  if (opts.idem) headers['Idempotency-Key'] = opts.idem

  const resp = await fetch(path, {
    method,
    headers,
    credentials: 'include',
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  })
  const payload = await resp.json().catch(() => null)
  if (resp.status === 401 && !path.startsWith('/api/v1/auth/')) {
    window.location.href = '/login'
    throw new ApiError(401, 'AUTH_REQUIRED', '请先登录')
  }
  if (!resp.ok) {
    const err = payload?.error ?? {}
    throw new ApiError(resp.status, err.code ?? 'UNKNOWN', err.message ?? '请求失败', err.details)
  }
  return payload as Envelope<T>
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown, idem?: string, ifMatch?: number | string) =>
    request<T>('POST', path, { body, idem, ifMatch }),
  patch: <T>(path: string, body?: unknown, ifMatch?: number | string) =>
    request<T>('PATCH', path, { body, ifMatch }),
}
