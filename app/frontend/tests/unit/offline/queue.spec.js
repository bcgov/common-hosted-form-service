import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';

const store = new Map();

vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key) => store.get(key)),
  set: vi.fn(async (key, value) => {
    store.set(key, value);
  }),
}));

async function freshQueue() {
  vi.resetModules();
  store.clear();
  return await import('~/offline/queue');
}

beforeEach(() => {
  // Web Locks isn't in jsdom; flush() falls back to running drain inline.
  delete globalThis.navigator.locks;
});

describe('offline/queue', () => {
  describe('persist', () => {
    it('JSON-clones Vue reactive Proxies before writing to IDB', async () => {
      const { offlineQueue } = await freshQueue();
      const body = reactive({ data: { foo: 'bar' } });
      await expect(
        offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body })
      ).resolves.toBeDefined();
      const stored = store.get('chefs_offline_queue');
      expect(Array.isArray(stored)).toBe(true);
      expect(stored[0].body).toEqual({ data: { foo: 'bar' } });
    });
  });

  describe('enqueue', () => {
    it('assigns a unique dedupKey to each entry', async () => {
      const { offlineQueue } = await freshQueue();
      const a = await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      const b = await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      expect(a.dedupKey).toBeTruthy();
      expect(b.dedupKey).toBeTruthy();
      expect(a.dedupKey).not.toBe(b.dedupKey);
    });

    it('reuses a caller-supplied dedupKey (from a prior online attempt) instead of minting one', async () => {
      const { offlineQueue } = await freshQueue();
      const dedupKey = 'caller-supplied-key';
      const entry = await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {}, dedupKey });
      expect(entry.dedupKey).toBe(dedupKey);
    });

    it('throws QUEUE_CAP when the per-form soft cap is reached', async () => {
      const { offlineQueue, QUEUE_SOFT_CAP } = await freshQueue();
      for (let i = 0; i < QUEUE_SOFT_CAP; i++) {
        await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      }
      await expect(
        offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} })
      ).rejects.toMatchObject({ code: 'QUEUE_CAP' });
    });

    it('counts cap per-form (a different formId is unaffected)', async () => {
      const { offlineQueue, QUEUE_SOFT_CAP } = await freshQueue();
      for (let i = 0; i < QUEUE_SOFT_CAP; i++) {
        await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      }
      await expect(
        offlineQueue.enqueue({ formId: 'f2', versionId: 'v1', userId: 'u1', body: {} })
      ).resolves.toBeDefined();
    });

    it('clears the reauth-snooze sessionStorage key on enqueue', async () => {
      const { offlineQueue } = await freshQueue();
      sessionStorage.setItem('chefs_offline_reauth_snoozed', '1');
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      expect(sessionStorage.getItem('chefs_offline_reauth_snoozed')).toBeNull();
    });
  });

  describe('flush', () => {
    it('removes entries on 2xx and calls onProgress with sent count', async () => {
      const { offlineQueue } = await freshQueue();
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      const post = vi.fn().mockResolvedValue({ data: { id: 'x' } });
      const onProgress = vi.fn();
      const result = await offlineQueue.flush(post, onProgress);
      expect(result).toEqual({ total: 2, sent: 2, failed: 0 });
      expect(post).toHaveBeenCalledTimes(2);
      expect(offlineQueue.entries.value).toHaveLength(0);
    });

    it('pauses on 401 without firing onEntryFailed (drain stops, entry kept)', async () => {
      const { offlineQueue, QueueStatus } = await freshQueue();
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      const err = Object.assign(new Error('unauth'), { response: { status: 401 } });
      const post = vi.fn().mockRejectedValue(err);
      const onEntryFailed = vi.fn();
      const result = await offlineQueue.flush(post, undefined, onEntryFailed);
      expect(result.paused).toBe(true);
      expect(post).toHaveBeenCalledTimes(1);
      expect(onEntryFailed).not.toHaveBeenCalled();
      expect(offlineQueue.entries.value[0].status).toBe(QueueStatus.FAILED_AUTH);
    });

    it('keeps a submission pending when Turnstile proof is required', async () => {
      const { offlineQueue, QueueStatus } = await freshQueue();
      await offlineQueue.enqueue({
        formId: 'f1', versionId: 'v1', userId: 'u1', body: {},
      });
      const post = vi.fn().mockRejectedValue({
        response: { status: 403, data: { code: 'TURNSTILE_REQUIRED' } },
      });
      const onEntryFailed = vi.fn();

      const result = await offlineQueue.flush(post, undefined, onEntryFailed);

      expect(result).toEqual({ total: 1, sent: 0, failed: 0 });
      expect(offlineQueue.entries.value[0].status).toBe(QueueStatus.PENDING);
      expect(onEntryFailed).not.toHaveBeenCalled();
    });

    it('carries on with the next entry when one still needs Turnstile verification', async () => {
      const { offlineQueue, QueueStatus } = await freshQueue();
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      await offlineQueue.enqueue({ formId: 'f2', versionId: 'v2', userId: 'u1', body: {} });
      const post = vi.fn(async (entry) => {
        if (entry.formId === 'f1') {
          throw { response: { status: 403, data: { code: 'TURNSTILE_REQUIRED' } } };
        }
      });

      const result = await offlineQueue.flush(post);

      expect(result).toEqual({ total: 2, sent: 1, failed: 0 });
      expect(post).toHaveBeenCalledTimes(2);
      expect(offlineQueue.entries.value).toHaveLength(1);
      expect(offlineQueue.entries.value[0]).toMatchObject({ formId: 'f1', status: QueueStatus.PENDING });
    });

    it('leaves deferred entries pending and out of the drain', async () => {
      const { offlineQueue, QueueStatus } = await freshQueue();
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      await offlineQueue.enqueue({ formId: 'f2', versionId: 'v2', userId: 'u1', body: {} });
      const post = vi.fn().mockResolvedValue({});
      const onStart = vi.fn();

      const result = await offlineQueue.flush(post, undefined, undefined, onStart, (e) => e.formId === 'f1');

      expect(result).toEqual({ total: 1, sent: 1, failed: 0 });
      expect(post).toHaveBeenCalledTimes(1);
      expect(post.mock.calls[0][0].formId).toBe('f2');
      expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ total: 1 }));
      expect(offlineQueue.entries.value).toHaveLength(1);
      expect(offlineQueue.entries.value[0]).toMatchObject({ formId: 'f1', status: QueueStatus.PENDING });
    });

    it('does not start a drain when every entry is deferred', async () => {
      const { offlineQueue } = await freshQueue();
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      const post = vi.fn();
      const onStart = vi.fn();

      const result = await offlineQueue.flush(post, undefined, undefined, onStart, () => true);

      expect(result).toEqual({ total: 0, sent: 0, failed: 0 });
      expect(onStart).not.toHaveBeenCalled();
      expect(post).not.toHaveBeenCalled();
    });

    it('skips later entries of a form deferred partway through the drain', async () => {
      const { offlineQueue, QueueStatus } = await freshQueue();
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      await offlineQueue.enqueue({ formId: 'f2', versionId: 'v2', userId: 'u1', body: {} });
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      const deferred = new Set();
      const post = vi.fn(async (entry) => {
        if (entry.formId === 'f1') {
          deferred.add('f1');
          throw { response: { status: 403, data: { code: 'TURNSTILE_REQUIRED' } } };
        }
      });

      const result = await offlineQueue.flush(post, undefined, undefined, undefined, (e) => deferred.has(e.formId));

      expect(result).toEqual({ total: 3, sent: 1, failed: 0 });
      expect(post.mock.calls.map(([e]) => e.formId)).toEqual(['f1', 'f2']);
      expect(offlineQueue.entries.value.map((e) => [e.formId, e.status])).toEqual([
        ['f1', QueueStatus.PENDING],
        ['f1', QueueStatus.PENDING],
      ]);
    });

    it('fires onEntryFailed on permanent 4xx and continues to the next entry', async () => {
      const { offlineQueue, QueueStatus } = await freshQueue();
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      const err409 = Object.assign(new Error('conflict'), { response: { status: 409 } });
      const post = vi.fn().mockRejectedValueOnce(err409).mockResolvedValueOnce({ data: { id: 'x' } });
      const onEntryFailed = vi.fn();
      const result = await offlineQueue.flush(post, undefined, onEntryFailed);
      expect(result).toEqual({ total: 2, sent: 1, failed: 1 });
      expect(onEntryFailed).toHaveBeenCalledTimes(1);
      expect(onEntryFailed.mock.calls[0][0].status).toBe(QueueStatus.FAILED_IDENTITY_MISMATCH);
    });

    it.each([
      ['DRAFTS_DISABLED', 'FAILED_DRAFTS_DISABLED'],
      ['OTHER', 'FAILED_PERMISSION'],
      [undefined, 'FAILED_PERMISSION'],
    ])('marks a 403 with the code %s as %s and continues', async (code, expected) => {
      const { offlineQueue, QueueStatus } = await freshQueue();
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: { draft: true } });
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      const err403 = Object.assign(new Error('refused'), { response: { status: 403, data: { code } } });
      const post = vi.fn().mockRejectedValueOnce(err403).mockResolvedValueOnce({ data: { id: 'x' } });

      const result = await offlineQueue.flush(post);

      expect(result).toEqual({ total: 2, sent: 1, failed: 1 });
      expect(QueueStatus[expected]).toBeDefined();
      expect(offlineQueue.entries.value.map((entry) => entry.status)).toEqual([QueueStatus[expected]]);
    });

    it('pauses without marking failed on a transient (network) error', async () => {
      const { offlineQueue, QueueStatus } = await freshQueue();
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      const post = vi.fn().mockRejectedValue(new Error('network down'));
      const onEntryFailed = vi.fn();
      const result = await offlineQueue.flush(post, undefined, onEntryFailed);
      expect(result.paused).toBe(true);
      expect(onEntryFailed).not.toHaveBeenCalled();
      expect(offlineQueue.entries.value[0].status).toBe(QueueStatus.PENDING);
    });

    it('skips entries that are open for edit and drains the rest', async () => {
      const { offlineQueue, QueueStatus } = await freshQueue();
      const a = await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      const b = await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      // 'a' is open for edit (no Web Locks in the test env, so this falls back
      // to the local editing set — the same ids the drain must skip).
      offlineQueue.beginEdit(a.id);

      const posted = [];
      const post = vi.fn(async (entry) => {
        posted.push(entry.id);
        return { data: { id: 'x' } };
      });
      await offlineQueue.flush(post);

      expect(posted).toEqual([b.id]);
      expect(offlineQueue.entries.value.map((e) => e.id)).toEqual([a.id]);
      expect(offlineQueue.entries.value[0].status).toBe(QueueStatus.PENDING);
    });

    it('skips entries locked for edit in ANOTHER tab via navigator.locks.query', async () => {
      const { offlineQueue } = await freshQueue();
      const a = await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      const b = await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      // Simulate another tab holding the edit lock for `a` (query-only, so flush
      // still drains inline but the cross-tab edit filter excludes `a`).
      globalThis.navigator.locks = {
        query: async () => ({ held: [{ name: `chefs-offline-edit:${a.id}` }] }),
      };
      try {
        const posted = [];
        const post = vi.fn(async (entry) => {
          posted.push(entry.id);
          return { data: { id: 'x' } };
        });
        await offlineQueue.flush(post);
        expect(posted).toEqual([b.id]);
      } finally {
        delete globalThis.navigator.locks;
      }
    });

    it('invokes onStart once with the pending set when a drain begins', async () => {
      const { offlineQueue } = await freshQueue();
      await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: {} });
      const onStart = vi.fn();
      await offlineQueue.flush(async () => ({ data: { id: 'x' } }), undefined, undefined, onStart);
      expect(onStart).toHaveBeenCalledTimes(1);
      expect(onStart.mock.calls[0][0].total).toBe(1);
    });

    it('does not invoke onStart when there is nothing to drain', async () => {
      const { offlineQueue } = await freshQueue();
      const onStart = vi.fn();
      const result = await offlineQueue.flush(async () => {}, undefined, undefined, onStart);
      expect(onStart).not.toHaveBeenCalled();
      expect(result.total).toBe(0);
    });
  });

  describe('update', () => {
    it('refuses to mutate a SYNCING entry (returns null, IDB unchanged)', async () => {
      const { offlineQueue, QueueStatus } = await freshQueue();
      const entry = await offlineQueue.enqueue({ formId: 'f1', versionId: 'v1', userId: 'u1', body: { data: { orig: true } } });
      entry.status = QueueStatus.SYNCING;
      const snapshotBefore = JSON.parse(JSON.stringify(store.get('chefs_offline_queue')));
      // Force IDB to reflect the SYNCING flip so update() sees it too.
      store.set('chefs_offline_queue', JSON.parse(JSON.stringify(offlineQueue.entries.value)));

      const result = await offlineQueue.update(entry.id, { body: { data: { orig: false } }, note: 'new note' });

      expect(result).toBeNull();
      // The in-memory entry body must not have been swapped out under a running drain.
      expect(offlineQueue.entries.value[0].body).toEqual({ data: { orig: true } });
      // And the pre-update snapshot's body still matches (no mutation).
      expect(snapshotBefore[0].body).toEqual({ data: { orig: true } });
    });

    it('preserves id / dedupKey / queuedAt / formId / versionId / userId / formName / showConfirmationId and resets status to PENDING', async () => {
      const { offlineQueue, QueueStatus } = await freshQueue();
      const original = await offlineQueue.enqueue({
        formId: 'f1',
        formName: 'Contact',
        versionId: 'v1',
        userId: 'u1',
        body: { data: { a: 1 } },
        showConfirmationId: true,
        dedupKey: 'dk-abc',
      });
      // Push it to FAILED_VALIDATION to prove update() resets status back to PENDING.
      await offlineQueue.markFailed(original.id, QueueStatus.FAILED_VALIDATION, 'boom');

      const updated = await offlineQueue.update(original.id, { body: { data: { a: 2 } }, note: 'edited' });

      expect(updated.id).toBe(original.id);
      expect(updated.dedupKey).toBe(original.dedupKey);
      expect(updated.queuedAt).toBe(original.queuedAt);
      expect(updated.formId).toBe(original.formId);
      expect(updated.formName).toBe(original.formName);
      expect(updated.versionId).toBe(original.versionId);
      expect(updated.userId).toBe(original.userId);
      expect(updated.showConfirmationId).toBe(true);
      // Only body / note / status / lastError change.
      expect(updated.body).toEqual({ data: { a: 2 } });
      expect(updated.note).toBe('edited');
      expect(updated.status).toBe(QueueStatus.PENDING);
      expect(updated.lastError).toBeNull();
    });

    it('returns null for an unknown id (no throw)', async () => {
      const { offlineQueue } = await freshQueue();
      await expect(offlineQueue.update('does-not-exist', { body: {}, note: null })).resolves.toBeNull();
    });
  });

  describe('ensureLoaded', () => {
    it('reads IDB only once across repeated calls', async () => {
      const { offlineQueue } = await freshQueue();
      const idb = await import('idb-keyval');
      idb.get.mockClear();

      await offlineQueue.ensureLoaded();
      await offlineQueue.ensureLoaded();
      await offlineQueue.ensureLoaded();

      // A second read would re-init cross-tab handlers and race with any in-flight
      // drain. The guard MUST be a one-shot.
      expect(idb.get).toHaveBeenCalledTimes(1);
    });
  });
});
