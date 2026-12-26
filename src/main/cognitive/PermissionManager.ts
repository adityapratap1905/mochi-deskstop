import { randomUUID } from 'node:crypto'
import type { CognitiveStore } from './CognitiveStore'

export type ExternalActionRequest = { kind: 'OPEN_URL' | 'SEND_MESSAGE' | 'RUN_COMMAND' | 'READ_FILE' | 'WRITE_FILE'; target: string; args: Record<string, string> }
export type PermissionStatus = 'PENDING' | 'APPROVED' | 'DENIED'
export type PermissionRecord = { id: string; request: ExternalActionRequest; status: PermissionStatus; createdAt: number; resolvedAt: number | null }

/** Exact-request permissions. No action is executed here; callers must separately use an allowlisted executor. */
export class PermissionManager {
  constructor(private readonly store: CognitiveStore) {}
  async request(request: ExternalActionRequest): Promise<PermissionRecord> {
    const safe = { kind: request.kind, target: request.target.slice(0, 500), args: Object.fromEntries(Object.entries(request.args).slice(0, 20).map(([key, value]) => [key.slice(0, 80), String(value).slice(0, 1000)])) } as ExternalActionRequest
    const record: PermissionRecord = { id: randomUUID(), request: safe, status: 'PENDING', createdAt: Date.now(), resolvedAt: null }
    await this.store.saveRecord('permissions', record.id, record, record.createdAt)
    return record
  }
  async resolve(id: string, approved: boolean): Promise<PermissionRecord> {
    const records = await this.store.listRecords<PermissionRecord>('permissions', 500)
    const record = records.find((item) => item.id === id)
    if (!record || record.status !== 'PENDING') throw new Error('Permission request is missing or already resolved.')
    const resolved = { ...record, status: approved ? 'APPROVED' as const : 'DENIED' as const, resolvedAt: Date.now() }
    await this.store.updateRecord('permissions', id, resolved, resolved.resolvedAt)
    return resolved
  }
  async isApproved(id: string, exactRequest: ExternalActionRequest): Promise<boolean> {
    const record = (await this.store.listRecords<PermissionRecord>('permissions', 500)).find((item) => item.id === id)
    return record?.status === 'APPROVED' && JSON.stringify(record.request) === JSON.stringify(exactRequest)
  }
}
