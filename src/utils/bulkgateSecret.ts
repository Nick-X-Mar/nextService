import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'
import { retryAfterFreeze } from '@/utils/awsFreezeRetry'
import { log } from '@/utils/logger'
import { BULKGATE_SECRET_NAME, parseBulkGateSecret, type BulkGateSecret } from '@/lib/bulkgate'

// The credentials are read at run time, so a new token works without a
// rebuild; an instance keeps them for a while rather than ask on every SMS.
const SECRET_TTL_MS = 10 * 60_000
const SECRET_RETRY_MS = 60_000

let secretsClient: SecretsManagerClient | null = null
let cachedSecret: { secret: BulkGateSecret | null; until: number } | null = null

export async function loadBulkGateSecret(): Promise<BulkGateSecret | null> {
  if (cachedSecret && Date.now() < cachedSecret.until) return cachedSecret.secret
  let secret: BulkGateSecret | null = null
  let ttl = SECRET_TTL_MS
  try {
    secretsClient ??= retryAfterFreeze(new SecretsManagerClient({
      region: process.env.REGION || process.env.AWS_REGION || 'eu-central-1',
    }))
    const res = await secretsClient.send(new GetSecretValueCommand({ SecretId: BULKGATE_SECRET_NAME }))
    secret = parseBulkGateSecret(res.SecretString)
    if (!secret) log.warn('The BulkGate secret is not filled in yet: no SMS is sent', { secret: BULKGATE_SECRET_NAME })
  } catch (error) {
    ttl = SECRET_RETRY_MS
    const missing = error instanceof Error && error.name === 'ResourceNotFoundException'
    if (missing) log.warn('There is no BulkGate secret in this region: no SMS is sent', { secret: BULKGATE_SECRET_NAME })
    else log.error('Could not read the BulkGate secret', { secret: BULKGATE_SECRET_NAME, error })
  }
  cachedSecret = { secret, until: Date.now() + ttl }
  return secret
}
