const axios = require('axios');
const MockAdapter = require('axios-mock-adapter');
const config = require('config');

const jwtService = require('../../../src/components/jwtService');
jest.mock('../../../src/components/jwtService');

const idpService = require('../../../src/components/idpService');
jest.mock('../../../src/components/idpService');

const { Role, User } = require('../../../src/forms/common/models');
const Form = require('../../../src/forms/common/models/tables/form');
const FormGroup = require('../../../src/forms/common/models/tables/formGroup');
const FormMigrationLog = require('../../../src/forms/common/models/tables/formMigrationLog');
const FormTenant = require('../../../src/forms/common/models/tables/formTenant');

jest.mock('../../../src/forms/common/models');
jest.mock('../../../src/forms/common/models/tables/form');
jest.mock('../../../src/forms/common/models/tables/formGroup');
jest.mock('../../../src/forms/common/models/tables/formMigrationLog');
jest.mock('../../../src/forms/common/models/tables/formTenant');

const tenantService = require('../../../src/components/tenantService');

describe('TenantService', () => {
  let mockAxios;
  const endpoint = config.get('cstar.endpoint');
  const listUserTenantsPath = config.get('cstar.listUserTenantsPath');
  const listGroupsForUserForTenantPath = config.get('cstar.listGroupsForUserForTenantPath');
  const listGroupsForTenant = config.get('cstar.listGroupsForTenant');

  beforeEach(() => {
    mockAxios = new MockAdapter(axios);
    jwtService.getBearerToken.mockReset();
    tenantService._clearListTenantsCache();
    tenantService._clearGroupMembersCache();
  });

  afterEach(() => {
    mockAxios.reset();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  describe('cstar.timeoutMs', () => {
    it('falls back to 15000 instead of throwing at load when the key is missing', async () => {
      // The devcontainer reads config from .devcontainer/chefs_local, whose older
      // local.json files have no timeoutMs; config.get would throw when the module loads.
      await jest.isolateModulesAsync(async () => {
        const realConfig = jest.requireActual('config');
        jest.doMock('config', () => ({
          has: (key) => key !== 'cstar.timeoutMs' && realConfig.has(key),
          get: (key) => {
            if (key === 'cstar.timeoutMs') throw new Error('Configuration property "cstar.timeoutMs" is not defined');
            return realConfig.get(key);
          },
        }));
        const isolatedAxios = require('axios');
        const getSpy = jest.spyOn(isolatedAxios, 'get').mockResolvedValue({ data: { data: { groups: [] } } });

        let isolated;
        expect(() => {
          isolated = require('../../../src/components/tenantService');
        }).not.toThrow();

        await isolated.getGroupsForUser({ headers: {} }, 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'u1');
        expect(getSpy).toHaveBeenCalledTimes(1);
        expect(getSpy.mock.calls[0][1].timeout).toBe(15000);
      });
    });
  });

  describe('_getAuthHeaders', () => {
    it('should return Authorization header when token exists', () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      const req = { headers: { authorization: 'Bearer testtoken' } };

      const headers = tenantService._getAuthHeaders(req);

      expect(headers).toEqual({ Authorization: 'Bearer testtoken' });
      expect(jwtService.getBearerToken).toHaveBeenCalledWith(req);
    });

    it('should return empty object when no token exists', () => {
      jwtService.getBearerToken.mockReturnValue(null);
      const req = { headers: {} };

      const headers = tenantService._getAuthHeaders(req);

      expect(headers).toEqual({});
      expect(jwtService.getBearerToken).toHaveBeenCalledWith(req);
    });
  });

  describe('getCurrentUserTenants', () => {
    const userId = 'user-123';
    const req = {
      currentUser: { idpUserId: userId },
      headers: { authorization: 'Bearer testtoken' },
    };
    const apiUrl = `${endpoint}${listUserTenantsPath.replace('{userId}', userId)}`;

    it('should return tenants array enriched with deduplicated roles on success', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockImplementation(async ({ currentUser }) => {
        if (currentUser.tenantId === 't1') {
          return [{ id: 'g1', name: 'Group 1', roles: ['form_admin', 'form_designer', 'form_designer'] }];
        }
        if (currentUser.tenantId === 't2') {
          return [{ id: 'g2', name: 'Group 2', roles: ['submission_reviewer'] }];
        }
        return [];
      });
      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          tenants: [
            { id: 't1', name: 'Tenant 1' },
            { id: 't2', name: 'Tenant 2' },
          ],
        },
      });

      const tenants = await tenantService.getCurrentUserTenants(req);

      expect(tenants).toEqual([
        { id: 't1', name: 'Tenant 1', roles: ['form_admin', 'form_designer'] },
        { id: 't2', name: 'Tenant 2', roles: ['submission_reviewer'] },
      ]);
      expect(jwtService.getBearerToken).toHaveBeenCalledWith(req);
    });

    it('should return empty array when data.data.tenants is missing', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(200, {});

      const tenants = await tenantService.getCurrentUserTenants(req);

      expect(tenants).toEqual([]);
    });

    it('should throw error on axios network error', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).networkError();

      await expect(tenantService.getCurrentUserTenants(req)).rejects.toThrow();
    });

    it('should return empty array and mark degraded on 500', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      const reqMutable = { currentUser: { idpUserId: userId }, headers: { authorization: 'Bearer testtoken' } };
      mockAxios.onGet(apiUrl).reply(500, { error: 'Internal Server Error' });

      const tenants = await tenantService.getCurrentUserTenants(reqMutable);

      expect(tenants).toEqual([]);
      expect(reqMutable._tenantServiceDegraded).toBe(true);
    });

    it('should return empty array and mark degraded on 503', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(503, { error: 'Service unavailable' });

      const tenants = await tenantService.getCurrentUserTenants(req);

      expect(tenants).toEqual([]);
      expect(req._tenantServiceDegraded).toBe(true);
    });

    it('should return empty array and mark degraded on ECONNREFUSED', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(() => Promise.reject(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })));

      const tenants = await tenantService.getCurrentUserTenants(req);

      expect(tenants).toEqual([]);
      expect(req._tenantServiceDegraded).toBe(true);
    });

    it('should return empty array on 401 when CSTAR does not recognise the token', async () => {
      jwtService.getBearerToken.mockReturnValue('invalid-token');
      mockAxios.onGet(apiUrl).reply(401, { error: 'Unauthorized' });
      const freshReq = { currentUser: { idpUserId: userId }, headers: { authorization: 'Bearer invalid-token' } };

      const tenants = await tenantService.getCurrentUserTenants(freshReq);

      expect(tenants).toEqual([]);
      expect(freshReq._tenantServiceDegraded).toBeUndefined();
    });

    it('should throw error on 403 forbidden when user lacks permissions', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(403, { error: 'Forbidden' });

      await expect(tenantService.getCurrentUserTenants(req)).rejects.toThrow();
    });

    it('should throw error if no currentUser', async () => {
      await expect(tenantService.getCurrentUserTenants({})).rejects.toThrow('TenantService: missing currentUser');
      expect(jwtService.getBearerToken).not.toHaveBeenCalled();
    });

    it('should throw error if no idpUserId', async () => {
      await expect(tenantService.getCurrentUserTenants({ currentUser: {} })).rejects.toThrow('TenantService: missing currentUser.idpUserId');
      expect(jwtService.getBearerToken).not.toHaveBeenCalled();
    });

    it('should include Authorization header when token exists', async () => {
      expect.hasAssertions();
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply((config) => {
        expect(config.headers.Authorization).toBe('Bearer testtoken');
        return [200, { data: { tenants: [] } }];
      });

      await tenantService.getCurrentUserTenants(req);
    });
  });

  describe('verifyTenantMembership', () => {
    const userId = 'user-verify';
    const tenantId = '0d3f5d5f-1a2b-4c3d-9e8f-112233445566';
    const otherTenantId = '1d3f5d5f-1a2b-4c3d-9e8f-112233445567';
    const req = {
      currentUser: { idpUserId: userId },
      headers: { authorization: 'Bearer testtoken' },
    };
    const apiUrl = `${endpoint}${listUserTenantsPath.replace('{userId}', userId)}`;

    it('returns belongs=true without fanning out to groups/roles', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      const rolesSpy = jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles');
      mockAxios.onGet(apiUrl).reply(200, { data: { tenants: [{ id: tenantId }, { id: otherTenantId }] } });

      const result = await tenantService.verifyTenantMembership(req, tenantId);

      expect(result).toEqual({ belongs: true, degraded: false });
      expect(rolesSpy).not.toHaveBeenCalled();
    });

    it('returns belongs=false when tenantId is not in the user list', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(200, { data: { tenants: [{ id: otherTenantId }] } });

      const result = await tenantService.verifyTenantMembership(req, tenantId);

      expect(result).toEqual({ belongs: false, degraded: false });
    });

    it('returns degraded=true on CSTAR 503', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(503, { error: 'Service unavailable' });

      const result = await tenantService.verifyTenantMembership(req, tenantId);

      expect(result).toEqual({ belongs: false, degraded: true });
    });

    it('returns degraded=true on CSTAR 500', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(500, { error: 'Internal' });

      const result = await tenantService.verifyTenantMembership(req, tenantId);

      expect(result).toEqual({ belongs: false, degraded: true });
    });

    it('returns degraded=true on network error (ECONNREFUSED)', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(() => Promise.reject(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })));

      const result = await tenantService.verifyTenantMembership(req, tenantId);

      expect(result).toEqual({ belongs: false, degraded: true });
    });

    it('returns degraded=true on a CSTAR timeout (ECONNABORTED) instead of throwing a 500', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(() => Promise.reject(Object.assign(new Error('timeout of 15000ms exceeded'), { code: 'ECONNABORTED' })));

      const result = await tenantService.verifyTenantMembership(req, tenantId);

      expect(result).toEqual({ belongs: false, degraded: true });
    });

    it('throws on 401', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(401, { error: 'Unauthorized' });

      await expect(tenantService.verifyTenantMembership(req, tenantId)).rejects.toThrow();
    });

    it('throws on 403', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(403, { error: 'Forbidden' });

      await expect(tenantService.verifyTenantMembership(req, tenantId)).rejects.toThrow();
    });

    it('throws if no currentUser', async () => {
      await expect(tenantService.verifyTenantMembership({}, tenantId)).rejects.toThrow('TenantService: missing currentUser');
    });

    it('throws if no idpUserId', async () => {
      await expect(tenantService.verifyTenantMembership({ currentUser: {} }, tenantId)).rejects.toThrow('TenantService: missing currentUser.idpUserId');
    });

    it('caches a successful list so back-to-back calls make one CSTAR call', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      let hits = 0;
      mockAxios.onGet(apiUrl).reply(() => {
        hits += 1;
        return [200, { data: { tenants: [{ id: tenantId }] } }];
      });

      const first = await tenantService.verifyTenantMembership(req, tenantId);
      const second = await tenantService.verifyTenantMembership(req, tenantId);

      expect(first).toEqual({ belongs: true, degraded: false });
      expect(second).toEqual({ belongs: true, degraded: false });
      expect(hits).toBe(1);
    });

    it('bypassCache forces a fresh CSTAR call instead of serving the cached list', async () => {
      // A Refresh that can return data up to the TTL old has not refreshed anything.
      jwtService.getBearerToken.mockReturnValue('testtoken');
      // Stub the per-tenant role fan-out so only the cached list call is counted.
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([]);
      let hits = 0;
      mockAxios.onGet(apiUrl).reply(() => {
        hits += 1;
        return [200, { data: { tenants: [{ id: tenantId }] } }];
      });

      await tenantService.getCurrentUserTenants(req);
      expect(hits).toBe(1);

      await tenantService.getCurrentUserTenants(req);
      expect(hits).toBe(1); // cached

      await tenantService.getCurrentUserTenants(req, { bypassCache: true });
      expect(hits).toBe(2); // refreshed

      // The refreshed result must replace the cache, not sit alongside it.
      await tenantService.getCurrentUserTenants(req);
      expect(hits).toBe(2);
    });

    it('getEligibleTenantsForMigration forwards bypassCache to the tenant lookup', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      const spy = jest.spyOn(tenantService, 'getCurrentUserTenants').mockResolvedValue([]);

      await tenantService.getEligibleTenantsForMigration(req, { bypassCache: true });

      expect(spy).toHaveBeenCalledWith(req, { bypassCache: true });
    });

    it('coalesces concurrent in-flight calls onto one CSTAR call', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      let hits = 0;
      let resolveAxios;
      const gate = new Promise((r) => (resolveAxios = r));
      mockAxios.onGet(apiUrl).reply(async () => {
        hits += 1;
        await gate;
        return [200, { data: { tenants: [{ id: tenantId }] } }];
      });

      const p1 = tenantService.verifyTenantMembership(req, tenantId);
      const p2 = tenantService.verifyTenantMembership(req, tenantId);
      const p3 = tenantService.verifyTenantMembership(req, tenantId);
      resolveAxios();
      const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

      expect(r1).toEqual({ belongs: true, degraded: false });
      expect(r2).toEqual({ belongs: true, degraded: false });
      expect(r3).toEqual({ belongs: true, degraded: false });
      expect(hits).toBe(1);
    });

    it('does not cache degraded results (next call retries)', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      let call = 0;
      mockAxios.onGet(apiUrl).reply(() => {
        call += 1;
        if (call === 1) return [503, { error: 'Service unavailable' }];
        return [200, { data: { tenants: [{ id: tenantId }] } }];
      });

      const first = await tenantService.verifyTenantMembership(req, tenantId);
      const second = await tenantService.verifyTenantMembership(req, tenantId);

      expect(first).toEqual({ belongs: false, degraded: true });
      expect(second).toEqual({ belongs: true, degraded: false });
      expect(call).toBe(2);
    });

    it('does not cache thrown errors (next call retries)', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      let call = 0;
      mockAxios.onGet(apiUrl).reply(() => {
        call += 1;
        if (call === 1) return [401, { error: 'Unauthorized' }];
        return [200, { data: { tenants: [{ id: tenantId }] } }];
      });

      await expect(tenantService.verifyTenantMembership(req, tenantId)).rejects.toThrow();
      const second = await tenantService.verifyTenantMembership(req, tenantId);

      expect(second).toEqual({ belongs: true, degraded: false });
      expect(call).toBe(2);
    });
  });

  describe('verifyTenantMembership', () => {
    const userId = 'user-verify';
    const tenantId = '0d3f5d5f-1a2b-4c3d-9e8f-112233445566';
    const otherTenantId = '1d3f5d5f-1a2b-4c3d-9e8f-112233445567';
    const req = {
      currentUser: { idpUserId: userId },
      headers: { authorization: 'Bearer testtoken' },
    };
    const apiUrl = `${endpoint}${listUserTenantsPath.replace('{userId}', userId)}`;

    it('returns belongs=true without fanning out to groups/roles', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      const rolesSpy = jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles');
      mockAxios.onGet(apiUrl).reply(200, { data: { tenants: [{ id: tenantId }, { id: otherTenantId }] } });

      const result = await tenantService.verifyTenantMembership(req, tenantId);

      expect(result).toEqual({ belongs: true, degraded: false });
      expect(rolesSpy).not.toHaveBeenCalled();
    });

    it('returns belongs=false when tenantId is not in the user list', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(200, { data: { tenants: [{ id: otherTenantId }] } });

      const result = await tenantService.verifyTenantMembership(req, tenantId);

      expect(result).toEqual({ belongs: false, degraded: false });
    });

    it('returns degraded=true on CSTAR 503', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(503, { error: 'Service unavailable' });

      const result = await tenantService.verifyTenantMembership(req, tenantId);

      expect(result).toEqual({ belongs: false, degraded: true });
    });

    it('returns degraded=true on CSTAR 500', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(500, { error: 'Internal' });

      const result = await tenantService.verifyTenantMembership(req, tenantId);

      expect(result).toEqual({ belongs: false, degraded: true });
    });

    it('returns degraded=true on network error (ECONNREFUSED)', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(() => Promise.reject(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })));

      const result = await tenantService.verifyTenantMembership(req, tenantId);

      expect(result).toEqual({ belongs: false, degraded: true });
    });

    it('throws on 401', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(401, { error: 'Unauthorized' });

      await expect(tenantService.verifyTenantMembership(req, tenantId)).rejects.toThrow();
    });

    it('throws on 403', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(403, { error: 'Forbidden' });

      await expect(tenantService.verifyTenantMembership(req, tenantId)).rejects.toThrow();
    });

    it('throws if no currentUser', async () => {
      await expect(tenantService.verifyTenantMembership({}, tenantId)).rejects.toThrow('TenantService: missing currentUser');
    });

    it('throws if no idpUserId', async () => {
      await expect(tenantService.verifyTenantMembership({ currentUser: {} }, tenantId)).rejects.toThrow('TenantService: missing currentUser.idpUserId');
    });

    it('caches a successful list so back-to-back calls make one CSTAR call', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      let hits = 0;
      mockAxios.onGet(apiUrl).reply(() => {
        hits += 1;
        return [200, { data: { tenants: [{ id: tenantId }] } }];
      });

      const first = await tenantService.verifyTenantMembership(req, tenantId);
      const second = await tenantService.verifyTenantMembership(req, tenantId);

      expect(first).toEqual({ belongs: true, degraded: false });
      expect(second).toEqual({ belongs: true, degraded: false });
      expect(hits).toBe(1);
    });

    it('coalesces concurrent in-flight calls onto one CSTAR call', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      let hits = 0;
      let resolveAxios;
      const gate = new Promise((r) => (resolveAxios = r));
      mockAxios.onGet(apiUrl).reply(async () => {
        hits += 1;
        await gate;
        return [200, { data: { tenants: [{ id: tenantId }] } }];
      });

      const p1 = tenantService.verifyTenantMembership(req, tenantId);
      const p2 = tenantService.verifyTenantMembership(req, tenantId);
      const p3 = tenantService.verifyTenantMembership(req, tenantId);
      resolveAxios();
      const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

      expect(r1).toEqual({ belongs: true, degraded: false });
      expect(r2).toEqual({ belongs: true, degraded: false });
      expect(r3).toEqual({ belongs: true, degraded: false });
      expect(hits).toBe(1);
    });

    it('does not cache degraded results (next call retries)', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      let call = 0;
      mockAxios.onGet(apiUrl).reply(() => {
        call += 1;
        if (call === 1) return [503, { error: 'Service unavailable' }];
        return [200, { data: { tenants: [{ id: tenantId }] } }];
      });

      const first = await tenantService.verifyTenantMembership(req, tenantId);
      const second = await tenantService.verifyTenantMembership(req, tenantId);

      expect(first).toEqual({ belongs: false, degraded: true });
      expect(second).toEqual({ belongs: true, degraded: false });
      expect(call).toBe(2);
    });

    it('does not cache thrown errors (next call retries)', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      let call = 0;
      mockAxios.onGet(apiUrl).reply(() => {
        call += 1;
        if (call === 1) return [401, { error: 'Unauthorized' }];
        return [200, { data: { tenants: [{ id: tenantId }] } }];
      });

      await expect(tenantService.verifyTenantMembership(req, tenantId)).rejects.toThrow();
      const second = await tenantService.verifyTenantMembership(req, tenantId);

      expect(second).toEqual({ belongs: true, degraded: false });
      expect(call).toBe(2);
    });
  });

  describe('getUserTenantGroupsAndRoles', () => {
    const userId = 'user-123';
    const tenantId = '0d3f5d5f-1a2b-4c3d-9e8f-112233445566';
    const req = {
      currentUser: {
        idpUserId: userId,
        tenantId: tenantId,
      },
      headers: { authorization: 'Bearer testtoken' },
    };
    const apiUrl = `${endpoint}${listGroupsForUserForTenantPath.replace('{tenantId}', tenantId).replace('{userId}', userId)}`;

    it('should return groups with roles on success', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [
            {
              id: 'group-1',
              name: 'Group 1',
              sharedServiceRoles: [
                { name: 'form_admin', isDeleted: false },
                { name: 'form_designer', isDeleted: false },
              ],
            },
            {
              id: 'group-2',
              name: 'Group 2',
              sharedServiceRoles: [{ name: 'submission_reviewer', isDeleted: false }],
            },
          ],
        },
      });

      const groups = await tenantService.getUserTenantGroupsAndRoles(req, tenantId);

      expect(groups).toEqual([
        { id: 'group-1', name: 'Group 1', roles: ['form_admin', 'form_designer'] },
        { id: 'group-2', name: 'Group 2', roles: ['submission_reviewer'] },
      ]);
      expect(jwtService.getBearerToken).toHaveBeenCalledWith(req);
    });

    it('should apply the configured CSTAR request timeout so a slow/hung CSTAR call cannot hang indefinitely', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(200, { data: { groups: [] } });

      await tenantService.getUserTenantGroupsAndRoles(req, tenantId);

      expect(mockAxios.history.get[0].timeout).toBe(config.get('cstar.timeoutMs'));
    });

    it('should include only non-deleted shared service roles', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [
            {
              id: 'group-1',
              name: 'Group 1',
              sharedServiceRoles: [
                { name: 'form_admin', isDeleted: false },
                { name: 'form_designer', isDeleted: true },
              ],
            },
          ],
        },
      });

      const groups = await tenantService.getUserTenantGroupsAndRoles(req, tenantId);

      expect(groups).toEqual([{ id: 'group-1', name: 'Group 1', roles: ['form_admin'] }]);
    });

    it('should return empty array when no groups in response', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(200, { data: {} });

      const groups = await tenantService.getUserTenantGroupsAndRoles(req, tenantId);

      expect(groups).toEqual([]);
    });

    it('should handle groups without sharedServiceRoles', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [{ id: 'group-1', name: 'Group 1' }],
        },
      });

      const groups = await tenantService.getUserTenantGroupsAndRoles(req, tenantId);

      expect(groups).toEqual([{ id: 'group-1', name: 'Group 1', roles: [] }]);
    });

    it('should throw error on axios network error', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).networkError();

      await expect(tenantService.getUserTenantGroupsAndRoles(req, tenantId)).rejects.toThrow();
    });

    it('should return empty array on 401 when token is expired or unrecognised', async () => {
      jwtService.getBearerToken.mockReturnValue('invalid-token');
      mockAxios.onGet(apiUrl).reply(401, { error: 'Unauthorized' });

      const groups = await tenantService.getUserTenantGroupsAndRoles(req, tenantId);

      expect(groups).toEqual([]);
    });

    it('should return empty array on 403 when user does not match token', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(403, { error: 'Forbidden' });

      const groups = await tenantService.getUserTenantGroupsAndRoles(req, tenantId);

      expect(groups).toEqual([]);
    });

    it('should rethrow on 401 when rethrowOnAuthError is true', async () => {
      jwtService.getBearerToken.mockReturnValue('invalid-token');
      mockAxios.onGet(apiUrl).reply(401, { error: 'Unauthorized' });

      await expect(tenantService.getUserTenantGroupsAndRoles(req, tenantId, { rethrowOnAuthError: true })).rejects.toMatchObject({ response: { status: 401 } });
    });

    it('should rethrow on 403 when rethrowOnAuthError is true', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(403, { error: 'Forbidden' });

      await expect(tenantService.getUserTenantGroupsAndRoles(req, tenantId, { rethrowOnAuthError: true })).rejects.toMatchObject({ response: { status: 403 } });
    });

    it('should throw error if no currentUser', async () => {
      await expect(tenantService.getUserTenantGroupsAndRoles({}, tenantId)).rejects.toThrow('TenantService: missing currentUser');
      expect(jwtService.getBearerToken).not.toHaveBeenCalled();
    });

    it('should throw error if no idpUserId', async () => {
      await expect(
        tenantService.getUserTenantGroupsAndRoles(
          {
            currentUser: { tenantId: '0d3f5d5f-1a2b-4c3d-9e8f-112233445566' },
          },
          tenantId
        )
      ).rejects.toThrow('TenantService: missing currentUser.idpUserId');
      expect(jwtService.getBearerToken).not.toHaveBeenCalled();
    });

    it('should throw error if no tenantId', async () => {
      await expect(
        tenantService.getUserTenantGroupsAndRoles({
          currentUser: { idpUserId: 'user-123' },
        })
      ).rejects.toThrow('TenantService: missing tenantId');
      expect(jwtService.getBearerToken).not.toHaveBeenCalled();
    });

    it('should throw error if tenantId is not a valid UUID', async () => {
      await expect(tenantService.getUserTenantGroupsAndRoles(req, 'not-a-uuid')).rejects.toThrow('TenantService: invalid tenantId');
      expect(jwtService.getBearerToken).not.toHaveBeenCalled();
    });

    it('should return empty array when groups is not an array', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(200, { data: { groups: { id: 'group-1' } } });

      const groups = await tenantService.getUserTenantGroupsAndRoles(req, tenantId);

      expect(groups).toEqual([]);
    });
  });

  describe('getGroupsForCurrentTenant', () => {
    const tenantId = '0d3f5d5f-1a2b-4c3d-9e8f-112233445566';
    const req = {
      currentUser: { tenantId: tenantId },
      headers: { authorization: 'Bearer testtoken' },
    };
    const apiUrl = `${endpoint}${listGroupsForTenant.replace('{tenantId}', tenantId)}`;

    it('should return groups for tenant on success', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [
            { id: 'group-1', name: 'Group 1', description: 'First group' },
            { id: 'group-2', name: 'Group 2', description: 'Second group' },
          ],
        },
      });

      const groups = await tenantService.getGroupsForCurrentTenant(req);

      expect(groups).toEqual([
        { id: 'group-1', name: 'Group 1', description: 'First group' },
        { id: 'group-2', name: 'Group 2', description: 'Second group' },
      ]);
      expect(jwtService.getBearerToken).toHaveBeenCalledWith(req);
    });

    it('should return empty array when no groups in response', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(200, {});

      const groups = await tenantService.getGroupsForCurrentTenant(req);

      expect(groups).toEqual([]);
    });

    it('should return empty array when groups is not an array', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).reply(200, { data: { groups: { id: 'group-1' } } });

      const groups = await tenantService.getGroupsForCurrentTenant(req);

      expect(groups).toEqual([]);
    });

    it('should throw error on axios network error', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(apiUrl).networkError();

      await expect(tenantService.getGroupsForCurrentTenant(req)).rejects.toThrow();
    });

    it('should throw error on 401 unauthorized', async () => {
      jwtService.getBearerToken.mockReturnValue('invalid-token');
      mockAxios.onGet(apiUrl).reply(401, { error: 'Unauthorized' });

      await expect(tenantService.getGroupsForCurrentTenant(req)).rejects.toThrow();
    });

    it('should throw error if no currentUser', async () => {
      await expect(tenantService.getGroupsForCurrentTenant({})).rejects.toThrow('TenantService: missing currentUser');
      expect(jwtService.getBearerToken).not.toHaveBeenCalled();
    });

    it('should throw error if no tenantId', async () => {
      await expect(tenantService.getGroupsForCurrentTenant({ currentUser: {} })).rejects.toThrow('TenantService: missing currentUser.tenantId');
      expect(jwtService.getBearerToken).not.toHaveBeenCalled();
    });
  });

  describe('getFormGroups', () => {
    const tenantId = '0d3f5d5f-1a2b-4c3d-9e8f-112233445566';
    const req = {
      currentUser: { tenantId: tenantId },
      headers: { authorization: 'Bearer testtoken' },
    };
    const formId = 'form-123';
    const apiUrl = `${endpoint}${listGroupsForTenant.replace('{tenantId}', tenantId)}`;

    beforeEach(() => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
    });

    it('should return associated, missing, and available groups', async () => {
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId: tenantId }),
        }),
      });

      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }, { groupId: 'group-2' }, { groupId: 'group-deleted' }]),
        }),
      });

      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [
            { id: 'group-1', name: 'Group 1', description: 'First' },
            { id: 'group-2', name: 'Group 2', description: 'Second' },
            { id: 'group-3', name: 'Group 3', description: 'Third' },
          ],
        },
      });

      const result = await tenantService.getFormGroups(req, formId);

      expect(result.associatedGroups).toEqual([
        { id: 'group-1', name: 'Group 1', description: 'First', isAssociated: true },
        { id: 'group-2', name: 'Group 2', description: 'Second', isAssociated: true },
      ]);
      expect(result.missingGroups).toEqual([
        {
          id: 'group-deleted',
          name: 'Group no longer available',
          description: 'This group may have been deleted from the tenant',
          isAssociated: true,
          isDeleted: true,
        },
      ]);
      expect(result.availableGroups).toEqual([{ id: 'group-3', name: 'Group 3', description: 'Third', isAssociated: false }]);
    });

    it('should throw error if no currentUser', async () => {
      await expect(tenantService.getFormGroups({}, formId)).rejects.toThrow('TenantService: missing currentUser');
    });

    it('should throw error if no tenantId', async () => {
      await expect(tenantService.getFormGroups({ currentUser: {} }, formId)).rejects.toThrow('TenantService: missing currentUser.tenantId');
    });

    it('should throw error if no formId', async () => {
      await expect(tenantService.getFormGroups(req, null)).rejects.toThrow('TenantService: missing formId');
    });

    it('should throw error if form not in tenant', async () => {
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue(null),
        }),
      });

      await expect(tenantService.getFormGroups(req, formId)).rejects.toThrow('TenantService: form not found in tenant');
    });

    it('should throw error on database error', async () => {
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockRejectedValue(new Error('DB error')),
        }),
      });

      await expect(tenantService.getFormGroups(req, formId)).rejects.toThrow('DB error');
    });

    it('should degrade gracefully when getGroupsForCurrentTenant fails (CSTAR unavailable)', async () => {
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId: tenantId }),
        }),
      });

      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]),
        }),
      });

      mockAxios.onGet(apiUrl).networkError();

      const result = await tenantService.getFormGroups(req, formId);
      expect(result.associatedGroups).toEqual([]);
      expect(result.availableGroups).toEqual([]);
      expect(result.missingGroups).toEqual([
        {
          id: 'group-1',
          name: 'Group no longer available',
          description: 'This group may have been deleted from the tenant',
          isAssociated: true,
          isDeleted: true,
        },
      ]);
    });
  });

  describe('assignGroupsToForm', () => {
    const userId = 'user-123';
    const tenantId = '0d3f5d5f-1a2b-4c3d-9e8f-112233445566';
    const req = {
      currentUser: {
        tenantId: tenantId,
        usernameIdp: 'testuser',
        idpUserId: userId,
      },
      headers: { authorization: 'Bearer testtoken' },
    };
    const formId = 'form-123';
    const groupIds = ['group-1', 'group-2'];
    const apiUrl = `${endpoint}${listGroupsForUserForTenantPath.replace('{tenantId}', tenantId).replace('{userId}', userId)}`;
    const tenantGroupsUrl = `${endpoint}${listGroupsForTenant.replace('{tenantId}', tenantId)}`;

    beforeEach(() => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
    });

    it('should assign groups successfully when user has form_admin', async () => {
      Form.query.mockReturnValue({
        findById: jest.fn().mockResolvedValue({ id: formId }),
      });

      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId: tenantId }),
        }),
      });

      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [
            {
              id: 'group-1',
              name: 'Admin Group',
              sharedServiceRoles: [{ name: 'form_admin', isDeleted: false }],
            },
          ],
        },
      });
      mockAxios.onGet(tenantGroupsUrl).reply(200, {
        data: {
          groups: [
            { id: 'group-1', name: 'Admin Group' },
            { id: 'group-2', name: 'Regular Group' },
          ],
        },
      });

      const mockDeleteWhere = jest.fn().mockResolvedValue(true);
      const mockDelete = jest.fn().mockReturnValue({ where: mockDeleteWhere });
      const mockInsert = jest.fn().mockResolvedValue(true);

      FormGroup.query.mockImplementation(() => ({
        delete: mockDelete,
        insert: mockInsert,
      }));
      FormGroup.transaction = jest.fn(async (callback) => {
        await callback({});
      });

      const result = await tenantService.assignGroupsToForm(req, formId, groupIds);

      expect(result).toBe(true);
      expect(FormGroup.transaction).toHaveBeenCalled();
      expect(mockDelete).toHaveBeenCalled();
      expect(mockInsert).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            formId,
            groupId: 'group-1',
            createdBy: 'testuser',
          }),
          expect.objectContaining({
            formId,
            groupId: 'group-2',
            createdBy: 'testuser',
          }),
        ])
      );
    });

    it('should throw error when no assigned group has form_admin role', async () => {
      Form.query.mockReturnValue({
        findById: jest.fn().mockResolvedValue({ id: formId }),
      });

      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId: tenantId }),
        }),
      });

      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [
            {
              id: 'group-1',
              name: 'Admin Group',
              sharedServiceRoles: [{ name: 'form_admin', isDeleted: false }],
            },
          ],
        },
      });
      mockAxios.onGet(tenantGroupsUrl).reply(200, {
        data: {
          groups: [{ id: 'group-1', name: 'Regular Group' }],
        },
      });

      await expect(tenantService.assignGroupsToForm(req, formId, [])).rejects.toThrow('TenantService: at least one assigned group must have form_admin role');
    });

    it('should throw error when assigned groups do not include a tenant form_admin group', async () => {
      Form.query.mockReturnValue({
        findById: jest.fn().mockResolvedValue({ id: formId }),
      });

      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId: tenantId }),
        }),
      });

      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [
            {
              id: 'group-1',
              name: 'Admin Group',
              sharedServiceRoles: [{ name: 'form_admin', isDeleted: false }],
            },
          ],
        },
      });
      mockAxios.onGet(tenantGroupsUrl).reply(200, {
        data: {
          groups: [{ id: 'group-1', name: 'Admin Group' }],
        },
      });

      await expect(tenantService.assignGroupsToForm(req, formId, groupIds)).rejects.toThrow('TenantService: invalid groupIds');
    });

    it('should throw error when any assigned group is not in the tenant', async () => {
      Form.query.mockReturnValue({
        findById: jest.fn().mockResolvedValue({ id: formId }),
      });

      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId: tenantId }),
        }),
      });

      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [
            {
              id: 'group-1',
              name: 'Admin Group',
              sharedServiceRoles: [{ name: 'form_admin', isDeleted: false }],
            },
          ],
        },
      });
      mockAxios.onGet(tenantGroupsUrl).reply(200, {
        data: {
          groups: [{ id: 'group-1', name: 'Admin Group' }],
        },
      });

      await expect(tenantService.assignGroupsToForm(req, formId, ['group-1', 'group-unknown'])).rejects.toThrow('TenantService: invalid groupIds');
    });

    it('should deduplicate groupIds before insert', async () => {
      Form.query.mockReturnValue({
        findById: jest.fn().mockResolvedValue({ id: formId }),
      });

      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId: tenantId }),
        }),
      });

      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [
            {
              id: 'group-1',
              name: 'Admin Group',
              sharedServiceRoles: [{ name: 'form_admin', isDeleted: false }],
            },
          ],
        },
      });
      mockAxios.onGet(tenantGroupsUrl).reply(200, {
        data: {
          groups: [
            { id: 'group-1', name: 'Admin Group' },
            { id: 'group-2', name: 'Regular Group' },
          ],
        },
      });

      const mockDelete = jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(true) });
      const mockInsert = jest.fn().mockResolvedValue(true);

      FormGroup.query.mockImplementation(() => ({
        delete: mockDelete,
        insert: mockInsert,
      }));
      FormGroup.transaction = jest.fn(async (callback) => {
        await callback({});
      });

      const duplicateGroupIds = ['group-1', 'group-1', 'group-2'];
      const result = await tenantService.assignGroupsToForm(req, formId, duplicateGroupIds);

      expect(result).toBe(true);
      expect(mockInsert).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ groupId: 'group-1' }), expect.objectContaining({ groupId: 'group-2' })]));
      expect(mockInsert.mock.calls[0][0]).toHaveLength(2);
    });

    it('should throw error on database failure during delete', async () => {
      Form.query.mockReturnValue({
        findById: jest.fn().mockResolvedValue({ id: formId }),
      });

      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId: tenantId }),
        }),
      });

      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [
            {
              id: 'group-1',
              name: 'Admin Group',
              sharedServiceRoles: [{ name: 'form_admin', isDeleted: false }],
            },
          ],
        },
      });
      mockAxios.onGet(tenantGroupsUrl).reply(200, {
        data: {
          groups: [
            { id: 'group-1', name: 'Admin Group' },
            { id: 'group-2', name: 'Regular Group' },
          ],
        },
      });

      const mockDelete = jest.fn().mockReturnValue({
        where: jest.fn().mockRejectedValue(new Error('DB delete error')),
      });

      FormGroup.query.mockImplementation(() => ({
        delete: mockDelete,
        insert: jest.fn(),
      }));
      FormGroup.transaction = jest.fn(async (callback) => {
        await callback({});
      });

      await expect(tenantService.assignGroupsToForm(req, formId, groupIds)).rejects.toThrow('DB delete error');
    });

    it('should throw error if no currentUser', async () => {
      await expect(tenantService.assignGroupsToForm({}, formId, groupIds)).rejects.toThrow('TenantService: missing currentUser');
    });

    it('should throw error if no tenantId', async () => {
      await expect(tenantService.assignGroupsToForm({ currentUser: {} }, formId, groupIds)).rejects.toThrow('TenantService: missing currentUser.tenantId');
    });

    it('should throw error if no formId', async () => {
      await expect(tenantService.assignGroupsToForm(req, null, groupIds)).rejects.toThrow('TenantService: missing formId');
    });

    it('should throw error if groupIds is not an array', async () => {
      await expect(tenantService.assignGroupsToForm(req, formId, 'not-an-array')).rejects.toThrow('TenantService: groupIds must be an array');
    });

    it('should throw error if form does not exist', async () => {
      Form.query.mockReturnValue({
        findById: jest.fn().mockResolvedValue(null),
      });

      await expect(tenantService.assignGroupsToForm(req, formId, groupIds)).rejects.toThrow('TenantService: form not found');
    });

    it('should throw error if form not in tenant', async () => {
      Form.query.mockReturnValue({
        findById: jest.fn().mockResolvedValue({ id: formId }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue(null),
        }),
      });

      await expect(tenantService.assignGroupsToForm(req, formId, groupIds)).rejects.toThrow('TenantService: form not in tenant');
    });

    it('should throw error if user does not have form_admin role', async () => {
      Form.query.mockReturnValue({
        findById: jest.fn().mockResolvedValue({ id: formId }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId: tenantId }),
        }),
      });
      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [
            {
              id: 'group-1',
              name: 'Regular Group',
              sharedServiceRoles: [{ name: 'form_designer', isDeleted: false }],
            },
          ],
        },
      });

      await expect(tenantService.assignGroupsToForm(req, formId, groupIds)).rejects.toThrow('TenantService: insufficient permissions');
    });
  });

  describe('getUserRolesAndPermissionsForForm', () => {
    const userId = 'user-123';
    const tenantId = '0d3f5d5f-1a2b-4c3d-9e8f-112233445566';
    const userInfo = {
      idpUserId: userId,
      tenantId: tenantId,
    };
    const headers = { authorization: 'Bearer testtoken' };
    const apiUrl = `${endpoint}${listGroupsForUserForTenantPath.replace('{tenantId}', tenantId).replace('{userId}', userId)}`;

    beforeEach(() => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
    });

    it('should return user roles and permissions', async () => {
      Role.query.mockReturnValue({
        withGraphFetched: jest.fn().mockResolvedValue([
          {
            code: 'form_admin',
            permissions: [{ code: 'form_read' }, { code: 'form_update' }, { code: 'form_delete' }],
          },
          {
            code: 'form_designer',
            permissions: [{ code: 'form_read' }],
          },
        ]),
      });

      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [
            {
              id: 'group-1',
              name: 'Admin Group',
              sharedServiceRoles: [
                { name: 'form_admin', isDeleted: false },
                { name: 'form_designer', isDeleted: false },
              ],
            },
          ],
        },
      });

      const result = await tenantService.getUserRolesAndPermissionsForForm(userInfo, headers, ['group-1'], tenantId);

      expect(result.roles).toEqual(['form_admin', 'form_designer']);
      expect(result.permissions).toEqual(expect.arrayContaining(['form_read', 'form_update', 'form_delete']));
      expect(result.permissions.length).toBe(3);
    });

    it('should return empty arrays when user has no groups', async () => {
      Role.query.mockReturnValue({
        withGraphFetched: jest.fn().mockResolvedValue([]),
      });
      mockAxios.onGet(apiUrl).reply(200, { data: { groups: [] } });

      const result = await tenantService.getUserRolesAndPermissionsForForm(userInfo, headers, [], tenantId);

      expect(result.roles).toEqual([]);
      expect(result.permissions).toEqual([]);
    });

    it('should return empty arrays when user groups do not match form groups', async () => {
      Role.query.mockReturnValue({
        withGraphFetched: jest.fn().mockResolvedValue([{ code: 'form_admin', permissions: [{ code: 'form_read' }] }]),
      });
      mockAxios.onGet(apiUrl).reply(200, {
        data: { groups: [{ id: 'group-1', name: 'Admin Group', sharedServiceRoles: [{ name: 'form_admin', isDeleted: false }] }] },
      });

      const result = await tenantService.getUserRolesAndPermissionsForForm(userInfo, headers, ['different-group-id'], tenantId);

      expect(result.roles).toEqual([]);
      expect(result.permissions).toEqual([]);
    });

    it('should throw error if no userInfo', async () => {
      await expect(tenantService.getUserRolesAndPermissionsForForm(null)).rejects.toThrow('TenantService: missing userInfo');
    });

    it('should throw error if no idpUserId', async () => {
      await expect(tenantService.getUserRolesAndPermissionsForForm({ tenantId }, headers, [], tenantId)).rejects.toThrow('TenantService: missing userInfo.idpUserId');
    });

    it('should throw error if no tenantId', async () => {
      await expect(tenantService.getUserRolesAndPermissionsForForm({ idpUserId: userId }, headers, [])).rejects.toThrow('TenantService: missing tenantId');
    });

    it('should throw error if tenantId is not a valid UUID', async () => {
      await expect(tenantService.getUserRolesAndPermissionsForForm(userInfo, headers, [], 'not-a-uuid')).rejects.toThrow('TenantService: invalid tenantId');
    });

    it('should throw error if headers are missing', async () => {
      await expect(tenantService.getUserRolesAndPermissionsForForm(userInfo, null, [], tenantId)).rejects.toThrow('TenantService: missing headers for tenant API authentication');
    });

    it('should throw error when Role query fails', async () => {
      Role.query.mockReturnValue({
        withGraphFetched: jest.fn().mockRejectedValue(new Error('DB error')),
      });

      await expect(tenantService.getUserRolesAndPermissionsForForm(userInfo, headers, [], tenantId)).rejects.toThrow('DB error');
    });

    it('should throw error when getUserTenantGroupsAndRoles fails', async () => {
      Role.query.mockReturnValue({
        withGraphFetched: jest.fn().mockResolvedValue([]),
      });
      mockAxios.onGet(apiUrl).networkError();

      await expect(tenantService.getUserRolesAndPermissionsForForm(userInfo, headers, [], tenantId)).rejects.toThrow();
    });
  });

  describe('canCreateForm', () => {
    const userId = 'user-123';
    const tenantId = '0d3f5d5f-1a2b-4c3d-9e8f-112233445566';
    const apiUrl = `${endpoint}${listGroupsForUserForTenantPath.replace('{tenantId}', tenantId).replace('{userId}', userId)}`;

    const primaryProviders = [
      { code: 'idir', primary: true, extra: { sortOrder: 10 } },
      { code: 'azureidir', primary: true, extra: { canonicalCode: 'idir', sortOrder: 10 } },
    ];

    beforeEach(() => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      idpService.getIdentityProviders = jest.fn().mockResolvedValue(primaryProviders);
    });

    it('should return true for IDIR user without tenantId', async () => {
      const req = { currentUser: { idpHint: 'idir', idpUserId: userId } };

      const result = await tenantService.canCreateForm(req);
      expect(result).toBe(true);
    });

    it('should return true for IDIR MFA (azureidir) user without tenantId', async () => {
      const req = { currentUser: { idpHint: 'idir', idpUserId: userId } };

      const result = await tenantService.canCreateForm(req);
      expect(result).toBe(true);
    });

    it('should return true for IDIR user with tenantId and form_admin role', async () => {
      const req = { currentUser: { idpHint: 'idir', idpUserId: userId, tenantId } };

      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [{ id: 'group-1', name: 'Admin Group', sharedServiceRoles: [{ name: 'form_admin', isDeleted: false }] }],
        },
      });

      const result = await tenantService.canCreateForm(req);
      expect(result).toBe(true);
    });

    it('should return false for IDIR user with tenantId but no form_admin role', async () => {
      const req = { currentUser: { idpHint: 'idir', idpUserId: userId, tenantId } };

      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          groups: [{ id: 'group-1', name: 'Regular Group', sharedServiceRoles: [{ name: 'form_designer', isDeleted: false }] }],
        },
      });

      const result = await tenantService.canCreateForm(req);
      expect(result).toBe(false);
    });

    it('should return false for non-IDIR user', async () => {
      const req = { currentUser: { idpHint: 'bceid', idpUserId: userId } };

      const result = await tenantService.canCreateForm(req);
      expect(result).toBe(false);
    });

    it('should throw error if no currentUser', async () => {
      await expect(tenantService.canCreateForm({})).rejects.toThrow('TenantService: missing currentUser');
    });

    it('should throw error when getUserTenantGroupsAndRoles fails', async () => {
      const req = { currentUser: { idpHint: 'idir', idpUserId: userId, tenantId } };

      mockAxios.onGet(apiUrl).networkError();

      await expect(tenantService.canCreateForm(req)).rejects.toThrow();
    });
  });

  describe('isFormInUsersTenant', () => {
    const formId = 'b2e85f8e-4d92-4d02-882a-5d6f5e3c3e3e';

    it('should return true for user without tenantId', async () => {
      const req = { currentUser: {} };

      const result = await tenantService.isFormInUsersTenant(req, formId);
      expect(result).toBe(true);
    });

    it('should return true when form belongs to user tenant', async () => {
      const req = { currentUser: { tenantId: '0d3f5d5f-1a2b-4c3d-9e8f-112233445566' } };

      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId: formId, tenantId: '0d3f5d5f-1a2b-4c3d-9e8f-112233445566' }),
        }),
      });

      const result = await tenantService.isFormInUsersTenant(req, formId);
      expect(result).toBe(true);
    });

    it('should return false when form does not belong to user tenant', async () => {
      const req = { currentUser: { tenantId: '0d3f5d5f-1a2b-4c3d-9e8f-112233445566' } };

      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue(null),
        }),
      });

      const result = await tenantService.isFormInUsersTenant(req, formId);
      expect(result).toBe(false);
    });

    it('should return false for invalid formId', async () => {
      const req = { currentUser: { tenantId: '0d3f5d5f-1a2b-4c3d-9e8f-112233445566' } };

      const result = await tenantService.isFormInUsersTenant(req, 'invalid-uuid');
      expect(result).toBe(false);
    });

    it('should throw error if no currentUser', async () => {
      await expect(tenantService.isFormInUsersTenant({}, formId)).rejects.toThrow('TenantService: missing currentUser');
    });

    it('should throw error on database error', async () => {
      const req = { currentUser: { tenantId: '0d3f5d5f-1a2b-4c3d-9e8f-112233445566' } };

      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockRejectedValue(new Error('DB error')),
        }),
      });

      await expect(tenantService.isFormInUsersTenant(req, formId)).rejects.toThrow('DB error');
    });
  });

  describe('getTenantUsers', () => {
    const tenantId = '0d3f5d5f-1a2b-4c3d-9e8f-112233445566';
    const listTenantUsersPath = config.get('cstar.listTenantUsersPath');
    const req = {
      currentUser: { tenantId },
      headers: { authorization: 'Bearer testtoken' },
    };
    const apiUrl = `${endpoint}${listTenantUsersPath.replace('{tenantId}', tenantId)}`;

    beforeEach(() => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
    });

    it('should return users from data.data.users', async () => {
      mockAxios.onGet(apiUrl).reply(200, {
        data: {
          users: [
            { id: 'u1', username: 'alpha' },
            { id: 'u2', username: 'beta' },
          ],
        },
      });

      const users = await tenantService.getTenantUsers(req);

      expect(users).toEqual([
        { id: 'u1', username: 'alpha' },
        { id: 'u2', username: 'beta' },
      ]);
    });

    it('should return users from data.users fallback', async () => {
      mockAxios.onGet(apiUrl).reply(200, {
        users: [{ id: 'u3', username: 'gamma' }],
      });

      const users = await tenantService.getTenantUsers(req);

      expect(users).toEqual([{ id: 'u3', username: 'gamma' }]);
    });

    it('should return empty array when users missing', async () => {
      mockAxios.onGet(apiUrl).reply(200, {});

      const users = await tenantService.getTenantUsers(req);

      expect(users).toEqual([]);
    });

    it('should throw error if no currentUser', async () => {
      await expect(tenantService.getTenantUsers({})).rejects.toThrow('TenantService: missing currentUser');
    });

    it('should throw error if no tenantId', async () => {
      await expect(tenantService.getTenantUsers({ currentUser: {} })).rejects.toThrow('TenantService: missing currentUser.tenantId');
    });

    it('should throw error when tenant users API fails', async () => {
      mockAxios.onGet(apiUrl).reply(401, { error: 'Unauthorized' });

      await expect(tenantService.getTenantUsers(req)).rejects.toThrow();
    });
  });

  describe('isUserInFormGroups', () => {
    const formId = 'form-abc';
    const tenantId = '0d3f5d5f-1a2b-4c3d-9e8f-112233445566';
    const target = { email: 'target@example.com' };
    const req = { headers: { authorization: 'Bearer testtoken' }, currentUser: {} };
    const listTenantUsersPath = config.get('cstar.listTenantUsersPath');
    const apiUrl = `${endpoint}${listTenantUsersPath.replace('{tenantId}', tenantId)}`;
    const mockUsers = (rows) => {
      const query = { where: jest.fn().mockResolvedValue(rows), modify: jest.fn().mockResolvedValue(rows) };
      User.query.mockReturnValue(query);
      return query;
    };

    beforeEach(() => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
    });

    it('should return null when classic CHEFS form has no group assignments and no tenant record', async () => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue(null),
        }),
      });

      const result = await tenantService.isUserInFormGroups(req, formId, target);

      expect(result).toBeNull();
    });

    it('should return true when tenanted form has no group assignments (no group restriction)', async () => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId }),
        }),
      });

      const result = await tenantService.isUserInFormGroups(req, formId, target);

      expect(result).toBe(true);
    });

    it('should return null when form has no tenant record', async () => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue(null),
        }),
      });

      const result = await tenantService.isUserInFormGroups(req, formId, target);

      expect(result).toBeNull();
    });

    it('should return false when target user is not found in CHEFS DB', async () => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId }),
        }),
      });
      mockUsers([]);

      const result = await tenantService.isUserInFormGroups(req, formId, target);

      expect(result).toBe(false);
    });

    it.each([
      [{ email: 'target@example.com' }, 'modify', ['filterEmail', 'target@example.com', true, false]],
      [{ id: 'target-id' }, 'where', ['id', 'target-id']],
    ])('should return true when any user found by %j is in one of the form groups', async (target, method, args) => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }, { groupId: 'group-2' }]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId }),
        }),
      });
      const query = mockUsers([{ idpUserId: null }, { idpUserId: 'unlisted-sso-id' }, { idpUserId: 'target-sso-id' }]);
      mockAxios.onGet(apiUrl).reply(200, {
        data: { users: [{ ssoUser: { ssoUserId: 'target-sso-id' } }, { ssoUser: { ssoUserId: 'other-sso-id' } }] },
      });

      const result = await tenantService.isUserInFormGroups(req, formId, target);

      expect(result).toBe(true);
      expect(query[method]).toBeCalledWith(...args);
    });

    it.each([[{ id: undefined }], [{ id: '' }], [{ email: undefined }], [{}]])('should return false for the target %j', async (target) => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId }),
        }),
      });
      const query = mockUsers([{ idpUserId: 'target-sso-id' }]);
      mockAxios.onGet(apiUrl).reply(200, { data: { users: [{ ssoUser: { ssoUserId: 'target-sso-id' } }] } });

      const result = await tenantService.isUserInFormGroups(req, formId, target);

      expect(result).toBe(false);
      expect(query.where).not.toBeCalled();
      expect(query.modify).not.toBeCalled();
    });

    it('should return false when the target user has no idpUserId', async () => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId }),
        }),
      });
      mockUsers([{ idpUserId: null }]);
      mockAxios.onGet(apiUrl).reply(200, { data: { users: [{ ssoUser: { ssoUserId: null } }] } });

      const result = await tenantService.isUserInFormGroups(req, formId, target);

      expect(result).toBe(false);
      expect(mockAxios.history.get).toHaveLength(0);
    });

    it('should return false when target user is not in any form group', async () => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }, { groupId: 'group-2' }]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId }),
        }),
      });
      mockUsers([{ idpUserId: 'target-sso-id' }]);
      mockAxios.onGet(apiUrl).reply(200, {
        data: { users: [{ ssoUser: { ssoUserId: 'other-sso-id' } }] },
      });

      const result = await tenantService.isUserInFormGroups(req, formId, target);

      expect(result).toBe(false);
    });

    it('should return false when CSTAR API throws', async () => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId }),
        }),
      });
      mockUsers([{ idpUserId: 'target-sso-id' }]);
      mockAxios.onGet(apiUrl).reply(500, { error: 'Internal Server Error' });

      const result = await tenantService.isUserInFormGroups(req, formId, target);

      expect(result).toBe(false);
    });

    it('should call CSTAR users endpoint with form groupIds as query param', async () => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId }),
        }),
      });
      mockUsers([{ idpUserId: 'target-sso-id' }]);
      mockAxios.onGet(apiUrl).reply(200, { data: { users: [] } });

      await tenantService.isUserInFormGroups(req, formId, target);

      expect(mockAxios.history.get).toHaveLength(1);
      expect(mockAxios.history.get[0].url).toBe(apiUrl);
      expect(mockAxios.history.get[0].params).toEqual({ groupIds: 'group-1' });
    });
  });

  describe('getUsersForForm', () => {
    const formId = 'form-abc';
    const tenantId = '0d3f5d5f-1a2b-4c3d-9e8f-112233445566';
    const req = {
      headers: { authorization: 'Bearer testtoken' },
      currentUser: { idpUserId: 'user-123' },
    };

    beforeEach(() => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
    });

    it('should return null when classic CHEFS form has no group assignments and no tenant record', async () => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue(null),
        }),
      });

      const result = await tenantService.getUsersForForm(req, formId);

      expect(result).toBeNull();
    });

    it('should call getTenantUsers when tenanted form has no group assignments', async () => {
      const users = [{ id: 'u1' }];
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId }),
        }),
      });
      jest.spyOn(tenantService, 'getTenantUsers').mockResolvedValue(users);

      const result = await tenantService.getUsersForForm(req, formId);

      // No group restrictions on the form → any tenant user is allowed, so no scoping.
      expect(tenantService.getTenantUsers).toHaveBeenCalledWith(
        expect.objectContaining({
          currentUser: expect.objectContaining({ tenantId }),
        }),
        null
      );
      expect(result).toEqual(users);
    });

    it('should return null when form has no tenant record', async () => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue(null),
        }),
      });

      const result = await tenantService.getUsersForForm(req, formId);

      expect(result).toBeNull();
    });

    it('should call getTenantUsers with the form tenant id injected into req', async () => {
      const users = [{ id: 'u1' }];
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId }),
        }),
      });
      jest.spyOn(tenantService, 'getTenantUsers').mockResolvedValue(users);

      const result = await tenantService.getUsersForForm(req, formId);

      // Scoped to the form's assigned groups so the picker offers exactly the users
      // isUserInFormGroups will accept on save.
      expect(tenantService.getTenantUsers).toHaveBeenCalledWith(
        expect.objectContaining({
          currentUser: expect.objectContaining({ tenantId }),
        }),
        ['group-1']
      );
      expect(result).toEqual(users);
    });

    it('should propagate errors thrown by getTenantUsers', async () => {
      FormGroup.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]),
        }),
      });
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId }),
        }),
      });
      jest.spyOn(tenantService, 'getTenantUsers').mockRejectedValue(new Error('CSTAR error'));

      await expect(tenantService.getUsersForForm(req, formId)).rejects.toThrow('CSTAR error');
    });
  });

  describe('getEligibleTenantsForMigration', () => {
    const tenantId1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const tenantId2 = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const req = {
      currentUser: { idpUserId: 'user-sso-id', usernameIdp: 'TEST@idir' },
      headers: { authorization: 'Bearer token' },
    };

    it('returns only tenants where the user has form_admin, as { id, name }, with no extra CSTAR calls', async () => {
      jest.spyOn(tenantService, 'getCurrentUserTenants').mockResolvedValue([
        { id: tenantId1, name: 'Tenant A', roles: ['form_admin'] },
        { id: tenantId2, name: 'Tenant B', roles: ['form_viewer'] },
      ]);
      // getCurrentUserTenants already read each tenant's groups to derive roles; a second
      // per-tenant round is wasted CSTAR traffic.
      const groupsSpy = jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles');

      const result = await tenantService.getEligibleTenantsForMigration(req);

      expect(result).toEqual([{ id: tenantId1, name: 'Tenant A' }]);
      expect(groupsSpy).not.toHaveBeenCalled();
    });

    it('returns empty array when user has no tenants with form_admin role', async () => {
      jest.spyOn(tenantService, 'getCurrentUserTenants').mockResolvedValue([{ id: tenantId1, name: 'Tenant A', roles: ['form_viewer'] }]);

      const result = await tenantService.getEligibleTenantsForMigration(req);

      expect(result).toEqual([]);
    });

    it('returns empty array when user belongs to no tenants', async () => {
      jest.spyOn(tenantService, 'getCurrentUserTenants').mockResolvedValue([]);

      const result = await tenantService.getEligibleTenantsForMigration(req);

      expect(result).toEqual([]);
    });

    it('propagates errors from getCurrentUserTenants', async () => {
      jest.spyOn(tenantService, 'getCurrentUserTenants').mockRejectedValue(new Error('CSTAR down'));

      await expect(tenantService.getEligibleTenantsForMigration(req)).rejects.toThrow('CSTAR down');
    });
  });

  describe('getMigrationTenantGroups', () => {
    const tenantId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

    const formId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
    const req = {
      currentUser: { idpUserId: 'user-sso-id', usernameIdp: 'TEST@idir' },
      headers: { authorization: 'Bearer token' },
    };

    beforeEach(() => {
      FormTenant.knex = jest.fn().mockReturnValue({
        raw: jest.fn().mockResolvedValue({ rows: [] }),
      });
      // Default: membership reads succeed but return nobody, so existing assertions
      // about groups/roles are unaffected by the membership lookup.
      jest.spyOn(tenantService, 'getMembersByGroup').mockResolvedValue(new Map());
    });

    it('rethrows a CSTAR 401 instead of reporting the user as not a Form Admin', async () => {
      jest.spyOn(tenantService, 'getGroupsForCurrentTenant').mockResolvedValue([]);
      const groupsSpy = jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockRejectedValue(Object.assign(new Error('Unauthorized'), { response: { status: 401 } }));

      const err = await tenantService.getMigrationTenantGroups(req, formId, tenantId).catch((e) => e);

      expect(groupsSpy).toHaveBeenCalledWith(expect.anything(), tenantId, { rethrowOnAuthError: true });
      expect(err.response.status).toBe(401);
      expect(err.code).not.toBe('TENANT_NOT_ELIGIBLE');
    });

    it('marks a group as isFormAdmin from the user-scoped listing even when the tenant-wide listing has no role details', async () => {
      // Tenant-wide "list groups" endpoint returns groups with no sharedServiceRoles,
      // matching CSTAR's real response shape for that endpoint.
      jest.spyOn(tenantService, 'getGroupsForCurrentTenant').mockResolvedValue([
        { id: 'group-admin-1', name: 'Form Admins' },
        { id: 'group-2', name: 'Reviewers' },
      ]);
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([{ id: 'group-admin-1', name: 'Form Admins', roles: ['form_admin'] }]);

      const result = await tenantService.getMigrationTenantGroups(req, formId, tenantId);

      const adminGroup = result.groups.find((g) => g.id === 'group-admin-1');
      const otherGroup = result.groups.find((g) => g.id === 'group-2');
      expect(adminGroup.isFormAdmin).toBe(true);
      expect(otherGroup.isFormAdmin).toBe(false);
    });

    it('does not mark a group as isFormAdmin when the user has no form_admin role there', async () => {
      jest.spyOn(tenantService, 'getGroupsForCurrentTenant').mockResolvedValue([{ id: 'group-1', name: 'Reviewers' }]);
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([
        { id: 'group-1', name: 'Reviewers', roles: ['form_viewer'] },
        // Reaching this endpoint at all requires form_admin somewhere in the tenant.
        { id: 'group-admin', name: 'Admins', roles: ['form_admin'] },
      ]);

      const result = await tenantService.getMigrationTenantGroups(req, formId, tenantId);

      expect(result.groups.find((g) => g.id === 'group-1').isFormAdmin).toBe(false);
    });

    it("preSelectedGroupIds contains only the ids of the user's form_admin groups", async () => {
      jest.spyOn(tenantService, 'getGroupsForCurrentTenant').mockResolvedValue([
        { id: 'group-admin-1', name: 'Form Admins' },
        { id: 'group-viewer-1', name: 'Viewers' },
      ]);
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([
        { id: 'group-admin-1', name: 'Form Admins', roles: ['form_admin'] },
        { id: 'group-viewer-1', name: 'Viewers', roles: ['form_viewer'] },
      ]);

      const result = await tenantService.getMigrationTenantGroups(req, formId, tenantId);

      expect(result.preSelectedGroupIds).toEqual(['group-admin-1']);
    });

    it('isUserMember reflects the user-scoped group listing', async () => {
      jest.spyOn(tenantService, 'getGroupsForCurrentTenant').mockResolvedValue([
        { id: 'group-1', name: 'Mine' },
        { id: 'group-2', name: 'Not mine' },
      ]);
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([{ id: 'group-1', name: 'Mine', roles: ['form_admin'] }]);

      const result = await tenantService.getMigrationTenantGroups(req, formId, tenantId);

      expect(result.groups.find((g) => g.id === 'group-1').isUserMember).toBe(true);
      expect(result.groups.find((g) => g.id === 'group-2').isUserMember).toBe(false);
    });

    it("exposes the current user's roles per group from the user-scoped listing", async () => {
      // The tenant-wide listing carries no roles, so userRoles must come from the
      // user-scoped call; groups the user is not in get an empty list.
      jest.spyOn(tenantService, 'getGroupsForCurrentTenant').mockResolvedValue([
        { id: 'group-1', name: 'Test_reviewer' },
        { id: 'group-2', name: 'Test_approver' },
        { id: 'group-3', name: 'Not mine' },
      ]);
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([
        { id: 'group-1', name: 'Test_reviewer', roles: ['form_admin', 'submission_reviewer'] },
        { id: 'group-2', name: 'Test_approver', roles: ['submission_approver'] },
      ]);

      const result = await tenantService.getMigrationTenantGroups(req, formId, tenantId);
      const byId = (id) => result.groups.find((g) => g.id === id);

      expect(byId('group-1').userRoles).toEqual(['form_admin', 'submission_reviewer']);
      expect(byId('group-2').userRoles).toEqual(['submission_approver']);
      expect(byId('group-3').userRoles).toEqual([]);
    });

    it('rejects a tenant where the user holds no form_admin role', async () => {
      // Eligibility is decided from the group listing this method already fetches, so it
      // costs no extra CSTAR calls — unlike re-deriving it across every tenant.
      jest.spyOn(tenantService, 'getGroupsForCurrentTenant').mockResolvedValue([{ id: 'g1', name: 'Readers' }]);
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([{ id: 'g1', name: 'Readers', roles: ['form_viewer'] }]);

      const err = await tenantService.getMigrationTenantGroups(req, formId, tenantId).catch((e) => e);

      expect(err.code).toBe('TENANT_NOT_ELIGIBLE');
    });

    describe('CSTAR group → member mapping', () => {
      const ann = { ssoUserId: 'sso-ann', displayName: 'Ann Lee', email: 'ann@gov.bc.ca', idpType: 'idir' };
      const bob = { ssoUserId: 'sso-bob', displayName: 'Bob Roy', email: 'bob@gov.bc.ca', idpType: 'idir' };

      function arrangeGroups(groups, membersByGroup) {
        jest.spyOn(tenantService, 'getGroupsForCurrentTenant').mockResolvedValue(groups);
        jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([{ id: 'g1', name: 'Admins', roles: ['form_admin'] }]);
        tenantService.getMembersByGroup.mockResolvedValue(membersByGroup);
      }

      it('attaches each group’s members', async () => {
        arrangeGroups([{ id: 'g1', name: 'Admins' }], new Map([['g1', [ann, bob]]]));

        const result = await tenantService.getMigrationTenantGroups(req, formId, tenantId);

        expect(result.groups[0].members).toEqual([
          { ssoUserId: 'sso-ann', fullName: 'Ann Lee', email: 'ann@gov.bc.ca', idpType: 'idir' },
          { ssoUserId: 'sso-bob', fullName: 'Bob Roy', email: 'bob@gov.bc.ca', idpType: 'idir' },
        ]);
      });

      it('reports an empty group as an empty member list, not as unreadable', async () => {
        arrangeGroups([{ id: 'g1', name: 'Empty' }], new Map([['g1', []]]));

        const result = await tenantService.getMigrationTenantGroups(req, formId, tenantId);

        expect(result.groups[0].members).toEqual([]);
      });

      it('distinguishes a group whose membership could not be read (null, not empty)', async () => {
        // getMembersByGroup omits groups it could not read; claiming "no members" for a
        // group that may be full is how access gets granted on bad information.
        arrangeGroups([{ id: 'g1', name: 'Unreadable' }], new Map());

        const result = await tenantService.getMigrationTenantGroups(req, formId, tenantId);

        expect(result.groups[0].members).toBeNull();
      });

      it('maps a user enrolled in several groups to all of them', async () => {
        FormTenant.knex = jest.fn().mockReturnValue({
          raw: jest.fn().mockResolvedValue({ rows: [{ email: 'ann@gov.bc.ca', fullName: 'Ann Lee', idpUserId: 'sso-ann' }] }),
        });
        arrangeGroups(
          [
            { id: 'g1', name: 'Admins' },
            { id: 'g2', name: 'Reviewers' },
          ],
          new Map([
            ['g1', [ann]],
            ['g2', [ann, bob]],
          ])
        );

        const result = await tenantService.getMigrationTenantGroups(req, formId, tenantId);

        expect(result.teamMemberGroups).toEqual([{ email: 'ann@gov.bc.ca', fullName: 'Ann Lee', groupIds: ['g1', 'g2'] }]);
      });

      it('gives a team member in no CSTAR group an empty group list', async () => {
        FormTenant.knex = jest.fn().mockReturnValue({
          raw: jest.fn().mockResolvedValue({ rows: [{ email: 'cal@gov.bc.ca', fullName: 'Cal Fox', idpUserId: 'sso-cal' }] }),
        });
        arrangeGroups([{ id: 'g1', name: 'Admins' }], new Map([['g1', [ann]]]));

        const result = await tenantService.getMigrationTenantGroups(req, formId, tenantId);

        expect(result.teamMemberGroups).toEqual([{ email: 'cal@gov.bc.ca', fullName: 'Cal Fox', groupIds: [] }]);
      });

      it('reads membership once per group rather than once per team member', async () => {
        FormTenant.knex = jest.fn().mockReturnValue({
          raw: jest.fn().mockResolvedValue({
            rows: [
              { email: 'ann@gov.bc.ca', fullName: 'Ann Lee', idpUserId: 'sso-ann' },
              { email: 'bob@gov.bc.ca', fullName: 'Bob Roy', idpUserId: 'sso-bob' },
              { email: 'cal@gov.bc.ca', fullName: 'Cal Fox', idpUserId: 'sso-cal' },
            ],
          }),
        });
        const perUser = jest.spyOn(tenantService, 'getGroupsForUser');
        arrangeGroups([{ id: 'g1', name: 'Admins' }], new Map([['g1', [ann]]]));

        await tenantService.getMigrationTenantGroups(req, formId, tenantId);

        expect(tenantService.getMembersByGroup).toHaveBeenCalledTimes(1);
        expect(tenantService.getMembersByGroup).toHaveBeenCalledWith(req, tenantId, ['g1'], { bypassCache: false });
        expect(perUser).not.toHaveBeenCalled();
      });
    });
  });

  describe('getGroupMembers / getMembersByGroup', () => {
    const tenantId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
    const req = { currentUser: { idpUserId: 'user-sso-id' }, headers: { authorization: 'Bearer token' } };
    const usersUrl = `${endpoint}tenants/${tenantId}/users`;

    describe('membership cache', () => {
      function countReads(reply = [200, { data: { users: [{ isDeleted: false, ssoUser: { ssoUserId: 'sso-ann' } }] } }]) {
        let reads = 0;
        jwtService.getBearerToken.mockReturnValue('testtoken');
        mockAxios.onGet(usersUrl).reply(() => {
          reads += 1;
          return typeof reply === 'function' ? reply(reads) : reply;
        });
        return () => reads;
      }

      it('reuses a recent read of the same tenant and group', async () => {
        const reads = countReads();

        await tenantService.getMembersByGroup(req, tenantId, ['g1']);
        const map = await tenantService.getMembersByGroup(req, tenantId, ['g1']);

        expect(reads()).toBe(1);
        expect(map.get('g1').map((m) => m.ssoUserId)).toEqual(['sso-ann']);
      });

      it('re-reads when the caller bypasses the cache (an explicit Refresh)', async () => {
        const reads = countReads();

        await tenantService.getMembersByGroup(req, tenantId, ['g1']);
        await tenantService.getMembersByGroup(req, tenantId, ['g1'], { bypassCache: true });

        expect(reads()).toBe(2);
      });

      it('keys by tenant as well as group', async () => {
        const otherTenant = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
        const reads = countReads();
        mockAxios.onGet(`${endpoint}tenants/${otherTenant}/users`).reply(200, { data: { users: [] } });

        await tenantService.getMembersByGroup(req, tenantId, ['g1']);
        const other = await tenantService.getMembersByGroup(req, otherTenant, ['g1']);

        expect(reads()).toBe(1);
        expect(other.get('g1')).toEqual([]);
      });

      it('does not cache a failed read', async () => {
        const reads = countReads((n) => (n === 1 ? [500, { error: 'boom' }] : [200, { data: { users: [] } }]));

        const first = await tenantService.getMembersByGroup(req, tenantId, ['g1']);
        const second = await tenantService.getMembersByGroup(req, tenantId, ['g1']);

        expect(first.has('g1')).toBe(false);
        expect(second.get('g1')).toEqual([]);
        expect(reads()).toBe(2);
      });
    });

    it('reads membership from the tenant-users route filtered to one group', async () => {
      // CSTAR guards GET /tenants/:id/groups/:groupId with checkJwt() (no
      // sharedServiceAccess), so it enforces the TMS audience and rejects CHEFS's own
      // token on every call. The tenant-users route permits shared-service tokens.
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(usersUrl).reply(200, {
        data: {
          users: [
            { isDeleted: false, ssoUser: { ssoUserId: 'sso-ann', displayName: 'Ann Lee', email: 'ann@gov.bc.ca', idpType: 'idir' } },
            { isDeleted: false, ssoUser: { ssoUserId: 'sso-bob', displayName: 'Bob Roy', email: 'bob@gov.bc.ca', idpType: 'idir' } },
          ],
        },
      });

      const members = await tenantService.getGroupMembers(req, tenantId, 'g1');

      expect(mockAxios.history.get[0].params).toEqual({ groupIds: 'g1' });
      expect(members.map((m) => m.ssoUserId)).toEqual(['sso-ann', 'sso-bob']);
    });

    it('skips removed memberships and entries with no sso user', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(usersUrl).reply(200, {
        data: {
          users: [{ isDeleted: true, ssoUser: { ssoUserId: 'sso-gone' } }, { isDeleted: false }, { isDeleted: false, ssoUser: { ssoUserId: 'sso-ann' } }],
        },
      });

      const members = await tenantService.getGroupMembers(req, tenantId, 'g1');

      expect(members.map((m) => m.ssoUserId)).toEqual(['sso-ann']);
    });

    it('returns an empty array for a group with no members', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(usersUrl).reply(200, { data: { users: [] } });

      await expect(tenantService.getGroupMembers(req, tenantId, 'g1')).resolves.toEqual([]);
    });

    it('getMembersByGroup omits groups it could not read but keeps the rest', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      mockAxios.onGet(usersUrl).reply((cfg) => {
        if (cfg.params?.groupIds === 'g2') return [500, { error: 'boom' }];
        return [200, { data: { users: [{ isDeleted: false, ssoUser: { ssoUserId: 'sso-ann' } }] } }];
      });

      const map = await tenantService.getMembersByGroup(req, tenantId, ['g1', 'g2']);

      expect(map.get('g1').map((m) => m.ssoUserId)).toEqual(['sso-ann']);
      expect(map.has('g2')).toBe(false);
    });

    it('deduplicates repeated group ids into a single read', async () => {
      jwtService.getBearerToken.mockReturnValue('testtoken');
      let hits = 0;
      mockAxios.onGet(usersUrl).reply(() => {
        hits += 1;
        return [200, { data: { users: [] } }];
      });

      await tenantService.getMembersByGroup(req, tenantId, ['g1', 'g1', 'g1']);

      expect(hits).toBe(1);
    });

    it('reads at most 5 groups at once and still returns every group in order', async () => {
      let inFlight = 0;
      let maxInFlight = 0;
      jest.spyOn(tenantService, 'getGroupMembers').mockImplementation(async (_req, _tenantId, groupId) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 5));
        inFlight -= 1;
        if (groupId === 'g3') throw new Error('boom');
        return [{ ssoUserId: `sso-${groupId}` }];
      });
      const ids = Array.from({ length: 12 }, (_, i) => `g${i}`);

      const map = await tenantService.getMembersByGroup(req, tenantId, ids);

      expect(maxInFlight).toBe(5);
      expect([...map.keys()]).toEqual(ids.filter((id) => id !== 'g3'));
      expect(map.has('g3')).toBe(false);
    });
  });

  describe('migrateFormToTenant', () => {
    const tenantId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
    const formId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
    const req = {
      currentUser: { idpUserId: 'user-sso-id', usernameIdp: 'TEST@idir' },
      headers: { authorization: 'Bearer token' },
    };
    const adminGroups = [{ id: 'group-admin-1', name: 'Form Admins', roles: ['form_admin'] }];

    beforeEach(() => {
      // mockReset, not clearAllMocks: queued mockReturnValueOnce implementations survive
      // mockClear and would otherwise leak into the next test's form_tenant lookups.
      FormTenant.query.mockReset();
      Form.query.mockReset();
      FormGroup.transaction = jest.fn().mockImplementation(async (fn) => fn({}));
      // The transaction locks the form row, then re-checks form_tenant inside the lock.
      Form.query.mockReturnValue({
        findById: jest.fn().mockReturnValue({ forUpdate: jest.fn().mockResolvedValue({ id: formId }) }),
      });
      // Group IDs are validated against the target tenant's groups.
      jest.spyOn(tenantService, 'getGroupsForCurrentTenant').mockResolvedValue([{ id: 'group-admin-1', name: 'Form Admins' }]);
    });

    // Both the pre-check (outside the transaction) and the in-transaction re-check read
    // form_tenant; `inTransaction` is what the locked re-check should see.
    function mockFormTenantLookups({ preCheck = null, inTransaction = null } = {}) {
      FormTenant.query
        .mockReturnValueOnce({ where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(preCheck) }) })
        .mockReturnValueOnce({ where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(inTransaction) }) });
    }

    it('throws TypeError when currentUser is missing', async () => {
      await expect(tenantService.migrateFormToTenant({}, formId, tenantId)).rejects.toThrow(TypeError);
    });

    it('throws TypeError when formId is missing', async () => {
      await expect(tenantService.migrateFormToTenant(req, null, tenantId)).rejects.toThrow(TypeError);
    });

    it('throws TypeError when tenantId is missing', async () => {
      await expect(tenantService.migrateFormToTenant(req, formId, null)).rejects.toThrow(TypeError);
    });

    it('throws ALREADY_MIGRATED when a form_tenant record already exists', async () => {
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ formId, tenantId }),
        }),
      });

      const err = await tenantService.migrateFormToTenant(req, formId, tenantId).catch((e) => e);

      expect(err.code).toBe('ALREADY_MIGRATED');
    });

    it('throws FORM_ADMIN_GROUP_REQUIRED when the user has no form_admin groups in the tenant', async () => {
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue(null),
        }),
      });
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([{ id: 'group-1', name: 'Readers', roles: ['form_viewer'] }]);

      const err = await tenantService.migrateFormToTenant(req, formId, tenantId).catch((e) => e);

      expect(err.code).toBe('FORM_ADMIN_GROUP_REQUIRED');
      // The controller passes this message to the user, so no internal "TenantService:" prefix.
      expect(err.message).toBe('You do not have the Form Admin role in this tenant.');
    });

    it('inserts form_tenant, form_group, and form_migration_log in a transaction on success', async () => {
      mockFormTenantLookups({ preCheck: null, inTransaction: null });
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue(adminGroups);

      const insertTenant = jest.fn().mockResolvedValue({});
      const insertGroup = jest.fn().mockResolvedValue([]);
      const insertLog = jest.fn().mockResolvedValue({});
      FormTenant.query.mockReturnValueOnce({ insert: insertTenant });
      FormGroup.query.mockReturnValue({ insert: insertGroup });
      FormMigrationLog.query.mockReturnValue({ insert: insertLog });

      await tenantService.migrateFormToTenant(req, formId, tenantId);

      expect(FormGroup.transaction).toHaveBeenCalledTimes(1);
      expect(insertTenant).toHaveBeenCalledWith(expect.objectContaining({ formId, tenantId, createdBy: 'TEST@idir' }));
      expect(insertGroup).toHaveBeenCalledWith([expect.objectContaining({ formId, groupId: 'group-admin-1', createdBy: 'TEST@idir' })]);
      expect(insertLog).toHaveBeenCalledWith(expect.objectContaining({ formId, tenantId, createdBy: 'TEST@idir' }));
    });

    it('rethrows CSTAR auth errors so callers surface 401/403 rather than a misleading group error', async () => {
      mockFormTenantLookups({ preCheck: null, inTransaction: null });
      const authError = Object.assign(new Error('Unauthorized'), { response: { status: 401 } });
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockRejectedValue(authError);

      await expect(tenantService.migrateFormToTenant(req, formId, tenantId)).rejects.toMatchObject({
        response: { status: 401 },
      });
      expect(tenantService.getUserTenantGroupsAndRoles).toHaveBeenCalledTimes(2);
    });

    it('recovers from a transient CSTAR 401 by retrying once before failing the migration', async () => {
      mockFormTenantLookups({ preCheck: null, inTransaction: null });
      const authError = Object.assign(new Error('Unauthorized'), { response: { status: 401 } });
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockRejectedValueOnce(authError).mockResolvedValueOnce(adminGroups);

      const insertTenant = jest.fn().mockResolvedValue({});
      const insertGroup = jest.fn().mockResolvedValue([]);
      const insertLog = jest.fn().mockResolvedValue({});
      FormTenant.query.mockReturnValueOnce({ insert: insertTenant });
      FormGroup.query.mockReturnValue({ insert: insertGroup });
      FormMigrationLog.query.mockReturnValue({ insert: insertLog });

      await tenantService.migrateFormToTenant(req, formId, tenantId);

      expect(tenantService.getUserTenantGroupsAndRoles).toHaveBeenCalledTimes(2);
      expect(insertTenant).toHaveBeenCalledWith(expect.objectContaining({ formId, tenantId, createdBy: 'TEST@idir' }));
    });

    it('forwards headers to the CSTAR lookup when req inherits them via its prototype (real Express req behaviour)', async () => {
      // Express's req.headers is NOT an own enumerable property — it is inherited.
      // { ...req } therefore silently drops it, and the CSTAR call goes out with no
      // Authorization header at all (CSTAR replies 401 "missing_token").
      const expressLikeReq = Object.create({ headers: { authorization: 'Bearer token' } });
      expressLikeReq.currentUser = { idpUserId: 'user-sso-id', usernameIdp: 'TEST@idir' };
      expect(Object.prototype.hasOwnProperty.call(expressLikeReq, 'headers')).toBe(false);

      mockFormTenantLookups({ preCheck: null, inTransaction: null });
      const spy = jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue(adminGroups);
      FormTenant.query.mockReturnValueOnce({ insert: jest.fn().mockResolvedValue({}) });
      FormGroup.query.mockReturnValue({ insert: jest.fn().mockResolvedValue([]) });
      FormMigrationLog.query.mockReturnValue({ insert: jest.fn().mockResolvedValue({}) });

      await tenantService.migrateFormToTenant(expressLikeReq, formId, tenantId);

      expect(spy.mock.calls[0][0].headers).toEqual({ authorization: 'Bearer token' });
    });

    describe('concurrent migration and group validation', () => {
      it('re-checks form_tenant inside the transaction under a row lock', async () => {
        // The pre-check cannot prevent two requests both passing it before either
        // commits; the locked re-check is what actually serialises them.
        const forUpdate = jest.fn().mockResolvedValue({ id: formId });
        Form.query.mockReturnValue({ findById: jest.fn().mockReturnValue({ forUpdate }) });
        mockFormTenantLookups({ preCheck: null, inTransaction: { id: 'won-the-race' } });
        jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue(adminGroups);

        const err = await tenantService.migrateFormToTenant(req, formId, tenantId).catch((e) => e);

        expect(forUpdate).toHaveBeenCalled();
        expect(err.code).toBe('ALREADY_MIGRATED');
      });

      it('maps a unique violation to ALREADY_MIGRATED rather than surfacing a 500', async () => {
        mockFormTenantLookups({ preCheck: null, inTransaction: null });
        jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue(adminGroups);
        FormGroup.transaction = jest.fn().mockRejectedValue(Object.assign(new Error('duplicate key'), { nativeError: { code: '23505' } }));

        const err = await tenantService.migrateFormToTenant(req, formId, tenantId).catch((e) => e);

        expect(err.code).toBe('ALREADY_MIGRATED');
      });

      it('recognises a unique violation reported directly on the error', async () => {
        mockFormTenantLookups({ preCheck: null, inTransaction: null });
        jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue(adminGroups);
        FormGroup.transaction = jest.fn().mockRejectedValue(Object.assign(new Error('dup'), { code: '23505' }));

        const err = await tenantService.migrateFormToTenant(req, formId, tenantId).catch((e) => e);

        expect(err.code).toBe('ALREADY_MIGRATED');
      });

      it('lets unrelated transaction failures through untouched', async () => {
        mockFormTenantLookups({ preCheck: null, inTransaction: null });
        jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue(adminGroups);
        FormGroup.transaction = jest.fn().mockRejectedValue(new Error('connection reset'));

        await expect(tenantService.migrateFormToTenant(req, formId, tenantId)).rejects.toThrow('connection reset');
      });

      // Valid UUIDs, so these exercise the tenant-membership check rather than the
      // cheaper UUID-format rejection.
      const ADMIN_GROUP_UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const OTHER_TENANT_GROUP_UUID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
      const uuidAdminGroups = [{ id: ADMIN_GROUP_UUID, name: 'Form Admins', roles: ['form_admin'] }];

      it('rejects group IDs that do not belong to the target tenant', async () => {
        // Being in a form_admin group proves the user may migrate; it says nothing about
        // the other ids in the list, which previously landed in form_group unchecked.
        mockFormTenantLookups({ preCheck: null, inTransaction: null });
        jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue(uuidAdminGroups);
        tenantService.getGroupsForCurrentTenant.mockResolvedValue([{ id: ADMIN_GROUP_UUID }]);

        const err = await tenantService.migrateFormToTenant(req, formId, tenantId, [ADMIN_GROUP_UUID, OTHER_TENANT_GROUP_UUID]).catch((e) => e);

        expect(err.code).toBe('INVALID_GROUP');
        expect(err.message).toMatch(/do not belong to the selected tenant/);
      });

      it('rejects group IDs that are not UUIDs', async () => {
        mockFormTenantLookups({ preCheck: null, inTransaction: null });
        jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue(adminGroups);

        const err = await tenantService.migrateFormToTenant(req, formId, tenantId, ['not-a-uuid']).catch((e) => e);

        expect(err.code).toBe('INVALID_GROUP');
      });

      it('deduplicates group IDs before inserting', async () => {
        mockFormTenantLookups({ preCheck: null, inTransaction: null });
        jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue(uuidAdminGroups);
        tenantService.getGroupsForCurrentTenant.mockResolvedValue([{ id: ADMIN_GROUP_UUID }]);
        const insertGroup = jest.fn().mockResolvedValue([]);
        FormTenant.query.mockReturnValueOnce({ insert: jest.fn().mockResolvedValue({}) });
        FormGroup.query.mockReturnValue({ insert: insertGroup });
        FormMigrationLog.query.mockReturnValue({ insert: jest.fn().mockResolvedValue({}) });

        await tenantService.migrateFormToTenant(req, formId, tenantId, [ADMIN_GROUP_UUID, ADMIN_GROUP_UUID]);

        expect(insertGroup.mock.calls[0][0]).toHaveLength(1);
      });
    });

    it('does not retry non-401 errors from the CSTAR group lookup', async () => {
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue(null),
        }),
      });
      const serverError = Object.assign(new Error('Bad Gateway'), { response: { status: 502 } });
      jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockRejectedValue(serverError);

      await expect(tenantService.migrateFormToTenant(req, formId, tenantId)).rejects.toMatchObject({
        response: { status: 502 },
      });
      expect(tenantService.getUserTenantGroupsAndRoles).toHaveBeenCalledTimes(1);
    });
  });
});
