const config = require('config');
const falsey = require('falsey');
const Problem = require('api-problem');
const uuid = require('uuid');

const { FeatureFlag, FeatureFlagForm, FeatureFlagTenant, FormTenant } = require('../common/models');

const TURNSTILE = 'turnstile';
const DENYLIST = 'denylist';

const findFormTenantFlag = (featureId, formId) =>
  FeatureFlagTenant.query().modify('filterFeatureFlagId', featureId).whereIn('tenantId', FormTenant.query().select('tenantId').modify('filterFormId', formId)).first();

const findFormTenantFlags = (formId) => FeatureFlagTenant.query().whereIn('tenantId', FormTenant.query().select('tenantId').modify('filterFormId', formId));

const toValidUuid = (value) => (value && uuid.validate(value) ? value : null);

const hasFormEntry = (featureId, formId) => FeatureFlagForm.query().modify('filterFeatureFlagId', featureId).modify('filterFormId', formId).first();

const hasTenantEntry = (featureId, tenantId) => FeatureFlagTenant.query().modify('filterFeatureFlagId', featureId).modify('filterTenantId', tenantId).first();

const isDenylistAllowed = async (feature, validForm, validTenant) => {
  if (!feature.allowAll) return false;
  if (validForm && (await hasFormEntry(feature.id, validForm))) return false;
  if (validTenant && (await hasTenantEntry(feature.id, validTenant))) return false;
  if (validForm && (await findFormTenantFlag(feature.id, validForm))) return false;
  return true;
};

const isAllowlistAllowed = async (feature, validForm, validTenant) => {
  if (feature.allowAll) return true;
  if (validForm && (await hasFormEntry(feature.id, validForm))) return true;
  if (validTenant && (await hasTenantEntry(feature.id, validTenant))) return true;
  return false;
};

const evaluateFeatureForContext = (feature, { formSet, tenantSet, formTenantSet }) => {
  const enabled = service.isEnabled(feature.code);
  if (feature.mode === DENYLIST) {
    const exempted = formSet.has(feature.id) || tenantSet.has(feature.id) || formTenantSet.has(feature.id);
    return enabled && feature.allowAll && !exempted;
  }
  const allowed = feature.allowAll || formSet.has(feature.id) || tenantSet.has(feature.id);
  return enabled && allowed;
};

const service = {
  /**
   * Global master switch for a feature, sourced from config/env at
   * `features.<code>.enabled`. A code with no config entry reads as disabled.
   * Env-sourced values arrive as strings; `falsey` coerces them the same way the
   * rest of the codebase reads boolean configs (e.g. eventStreamService.websockets).
   */
  isEnabled: (code) => {
    const path = `features.${code}.enabled`;
    if (!config.has(path)) return false;
    return !falsey(config.get(path));
  },

  _getByCodeOrThrow: async (code) => {
    const feature = await FeatureFlag.query().modify('findByCode', code).first();
    if (!feature) {
      throw new Problem(404, { detail: `Feature flag '${code}' not found.` });
    }
    return feature;
  },

  /**
   * Policy gate (independent of the master switch).
   * Allowlist flags apply when universal (allowAll) OR form OR tenant is listed.
   * Denylist flags apply when allowAll is true AND neither the form, the tenant,
   * nor the form's stored tenant is listed.
   */
  isAllowed: async (code, { formId, tenantId } = {}) => {
    const feature = await FeatureFlag.query().modify('findByCode', code).first();
    if (!feature) return code === TURNSTILE;

    const validForm = toValidUuid(formId);
    const validTenant = toValidUuid(tenantId);
    return feature.mode === DENYLIST ? isDenylistAllowed(feature, validForm, validTenant) : isAllowlistAllowed(feature, validForm, validTenant);
  },

  /**
   * Full resolution for a single feature in a context.
   * active = enabled (config) AND allowed.
   */
  resolve: async (code, ctx = {}) => {
    const feature = await FeatureFlag.query().modify('findByCode', code).first();
    const enabled = service.isEnabled(code);
    if (!feature) {
      const allowed = code === TURNSTILE;
      return { code, enabled, allowAll: allowed, allowed, active: enabled && allowed };
    }
    const allowed = await service.isAllowed(code, ctx);
    return { code, enabled, allowAll: feature.allowAll, allowed, active: enabled && allowed };
  },

  /**
   * Resolve every registered feature for a context in one pass.
   * Returns a flat map { <code>: active(boolean) } for the frontend.
   * Optionally narrow to a single `code`.
   */
  check: async ({ formId, tenantId, code } = {}) => {
    const query = FeatureFlag.query();
    if (code) query.modify('findByCode', code);
    const features = await query;

    const validForm = toValidUuid(formId);
    const validTenant = toValidUuid(tenantId);
    const hasDenylist = features.some((f) => f.mode === DENYLIST);
    const [formMatches, tenantMatches, formTenantMatches] = await Promise.all([
      validForm ? FeatureFlagForm.query().modify('filterFormId', validForm) : [],
      validTenant ? FeatureFlagTenant.query().modify('filterTenantId', validTenant) : [],
      validForm && hasDenylist ? findFormTenantFlags(validForm) : [],
    ]);
    const sets = {
      formSet: new Set(formMatches.map((r) => r.featureFlagId)),
      tenantSet: new Set(tenantMatches.map((r) => r.featureFlagId)),
      formTenantSet: new Set(formTenantMatches.map((r) => r.featureFlagId)),
    };

    const result = {};
    for (const f of features) {
      result[f.code] = evaluateFeatureForContext(f, sets);
    }
    return result;
  },

  /**
   * Public catalog: definitions + global enabled only. No allowlist membership and
   * no allowAll/rollout posture is exposed on this read path.
   */
  listFeatures: async () => {
    const features = await FeatureFlag.query().orderBy('code');
    return features.map((f) => ({
      code: f.code,
      name: f.name,
      description: f.description,
      enabled: service.isEnabled(f.code),
    }));
  },

  // ---- Admin management (called from the admin module; admin-protected) ----

  /** Admin list: full definitions + global enabled (no allowlist membership). */
  listAdmin: async () => {
    const features = await FeatureFlag.query().orderBy('code');
    return features.map((f) => ({ ...f, enabled: service.isEnabled(f.code) }));
  },

  /** Admin detail: full definition incl. allowlist membership. */
  readFeature: async (code) => {
    const feature = await service._getByCodeOrThrow(code);
    const forms = await FeatureFlagForm.query().modify('filterFeatureFlagId', feature.id);
    const tenants = await FeatureFlagTenant.query().modify('filterFeatureFlagId', feature.id);
    return {
      ...feature,
      enabled: service.isEnabled(feature.code),
      forms: forms.map((f) => f.formId),
      tenants: tenants.map((t) => t.tenantId),
    };
  },

  setAllowAll: async (code, allowAll, currentUser) => {
    const feature = await service._getByCodeOrThrow(code);
    await FeatureFlag.query().findById(feature.id).patch({ allowAll: !!allowAll, updatedBy: currentUser.usernameIdp });
    return service.readFeature(code);
  },

  addForm: async (code, formId, currentUser) => {
    const feature = await service._getByCodeOrThrow(code);
    const existing = await FeatureFlagForm.query().modify('filterFeatureFlagId', feature.id).modify('filterFormId', formId).first();
    if (existing) return existing;
    return FeatureFlagForm.query().insert({
      id: uuid.v4(),
      featureFlagId: feature.id,
      formId,
      createdBy: currentUser.usernameIdp,
    });
  },

  removeForm: async (code, formId) => {
    const feature = await service._getByCodeOrThrow(code);
    return FeatureFlagForm.query().delete().modify('filterFeatureFlagId', feature.id).modify('filterFormId', formId);
  },

  addTenant: async (code, tenantId, currentUser) => {
    const feature = await service._getByCodeOrThrow(code);
    const existing = await FeatureFlagTenant.query().modify('filterFeatureFlagId', feature.id).modify('filterTenantId', tenantId).first();
    if (existing) return existing;
    return FeatureFlagTenant.query().insert({
      id: uuid.v4(),
      featureFlagId: feature.id,
      tenantId,
      createdBy: currentUser.usernameIdp,
    });
  },

  removeTenant: async (code, tenantId) => {
    const feature = await service._getByCodeOrThrow(code);
    return FeatureFlagTenant.query().delete().modify('filterFeatureFlagId', feature.id).modify('filterTenantId', tenantId);
  },
};

module.exports = service;
