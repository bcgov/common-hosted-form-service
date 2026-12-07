import NProgress from 'nprogress';
import { watch } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';

import { useAuthStore } from '~/store/auth';
import { useFormStore } from '~/store/form';
import { useIdpStore } from '~/store/identityProviders';
import { useTenantStore } from '~/store/tenant';
import { preFlightAuth } from '~/utils/permissionUtils';
import { formService } from '~/services';
let isFirstTransition = true;
let router = undefined;

/**
 * @function createProps
 * Parses the route query and params to generate vue props
 * @param {object} route The route object
 * @returns {object} a Vue props object
 */
const createProps = (route) => ({ ...route.query, ...route.params });

/**
 * @function getRouter
 * Constructs and returns a Vue Router object
 * @param {string} [basePath='/'] the base server path
 * @returns {object} a Vue Router object
 */
export default function getRouter(basePath = '/') {
  // Return existing router object if already instantiated
  if (router) return router;

  // Create new router definition
  router = createRouter({
    history: createWebHistory(basePath),
    routes: [
      {
        path: '/',
        name: 'Home',
        redirect: { name: 'About' },
      },
      {
        path: '/about',
        name: 'About',
        component: () => import('~/views/About.vue'),
        meta: {
          hasLogin: true,
        },
      },
      {
        path: '/admin',
        component: () => import('~/views/Admin.vue'),
        children: [
          {
            path: '',
            name: 'Admin',
            component: () => import('~/views/admin/Root.vue'),
          },
          {
            path: 'form',
            name: 'AdministerForm',
            component: () => import('~/views/admin/Form.vue'),
            props: createProps,
          },
          {
            path: 'user',
            name: 'AdministerUser',
            component: () => import('~/views/admin/User.vue'),
            props: createProps,
          },
        ],
        meta: {
          requiresAuth: true,
          hasLogin: true,
          hideTenantUI: true,
        },
      },
      {
        path: '/form',
        component: () => import('~/views/Form.vue'),
        children: [
          {
            path: 'create',
            name: 'FormCreate',
            component: () => import('~/views/form/Create.vue'),
            meta: {
              breadcrumbTitle: 'Form Designer',
              requiresAuth: 'primary',
              hasLogin: true,
            },
            props: createProps,
          },
          {
            path: 'publish',
            name: 'PublishForm',
            component: () => import('~/views/form/PublishForm.vue'),
            meta: {
              breadcrumbTitle: 'Publish Form',
              requiresAuth: 'primary',
              hasLogin: true,
            },
            props: (route) => {
              return {
                ...route.query,
                ...route.params,
                fd:
                  String(route.query.fd).toLowerCase() === 'true' ||
                  route.query.fd === true,
              };
            },
          },
          {
            path: 'design',
            name: 'FormDesigner',
            component: () => import('~/views/form/Design.vue'),
            meta: {
              breadcrumbTitle: 'Form Designer',
              requiresAuth: 'primary',
              hasLogin: true,
            },
            props: (route) => {
              return {
                ...route.query,
                ...route.params,
                nv:
                  String(route.query.nv).toLowerCase() === 'true' ||
                  String(route.query.newVersion) === 'true' ||
                  route.query.nv === true,
                sv:
                  String(route.query.sv).toLowerCase() === 'true' ||
                  route.query.sv === true,
              };
            },
          },
          {
            path: 'export',
            name: 'SubmissionsExport',
            component: () => import('~/views/form/Export.vue'),
            meta: {
              breadcrumbTitle: 'Submissions Export',
              requiresAuth: true,
              hasLogin: true,
            },
            props: createProps,
          },
          {
            path: 'manage',
            name: 'FormManage',
            component: () => import('~/views/form/Manage.vue'),
            meta: {
              breadcrumbTitle: 'Manage Form',
              requiresAuth: 'primary',
              hasLogin: true,
            },
            props: (route) => {
              return {
                ...route.query,
                ...route.params,
                fd:
                  String(route.query.fd).toLowerCase() === 'true' ||
                  String(route.query.formDesigner) === 'true' ||
                  route.query.fd === true,
              };
            },
          },
          {
            path: 'preview',
            name: 'FormPreview',
            component: () => import('~/views/form/Preview.vue'),
            meta: {
              breadcrumbTitle: 'Preview Form',
              formSubmitMode: true,
              requiresAuth: 'primary',
              hasLogin: true,
            },
            props: createProps,
          },
          {
            path: 'submissions',
            name: 'FormSubmissions',
            component: () => import('~/views/form/Submissions.vue'),
            meta: {
              breadcrumbTitle: 'Submissions',
              requiresAuth: 'primary',
              hasLogin: true,
            },
            props: createProps,
          },
          {
            path: 'submit',
            name: 'FormSubmit',
            component: () => import('~/views/form/Submit.vue'),
            meta: {
              breadcrumbTitle: 'Submit Form',
              formSubmitMode: true,
            },
            props: createProps,
            beforeEnter(to, _from, next) {
              // Skip preFlightAuth offline; FormViewer rehydrates from cache.
              const isOfflineFlow = to.query.fresh || to.query.editOffline;
              if (
                isOfflineFlow &&
                typeof navigator !== 'undefined' &&
                !navigator.onLine
              ) {
                next();
                return;
              }
              preFlightAuth({ formId: to.query.f }, next);
            },
          },
          {
            path: 'success',
            name: 'FormSuccess',
            component: () => import('~/views/form/Success.vue'),
            meta: {
              breadcrumbTitle: 'Submit Success',
              formSubmitMode: true,
            },
            props: createProps,
            beforeEnter(to, _from, next) {
              preFlightAuth({ submissionId: to.query.s }, next);
            },
          },
          {
            path: 'emails',
            name: 'FormEmails',
            component: () => import('~/views/form/Emails.vue'),
            meta: {
              breadcrumbTitle: 'Email Management',
              requiresAuth: 'primary',
              hasLogin: true,
            },
            props: createProps,
          },
          {
            path: 'teams',
            name: 'FormTeams',
            component: () => import('~/views/form/Teams.vue'),
            meta: {
              breadcrumbTitle: 'Team Management',
              requiresAuth: 'primary',
              hasLogin: true,
            },
            props: createProps,
          },
          {
            path: 'groups',
            name: 'FormGroups',
            component: () => import('~/views/form/Groups.vue'),
            meta: {
              breadcrumbTitle: 'Group Management',
              requiresAuth: 'primary',
              hasLogin: true,
            },
            props: createProps,
          },
          {
            path: 'migrate',
            name: 'FormMigrate',
            component: () => import('~/views/form/Migrate.vue'),
            meta: {
              breadcrumbTitle: 'Migrate Form to Tenant',
              requiresAuth: 'primary',
              hasLogin: true,
            },
            props: createProps,
          },
          {
            path: 'view',
            name: 'FormView',
            component: () => import('~/views/form/View.vue'),
            meta: {
              breadcrumbTitle: 'View Submission',
              requiresAuth: true,
              hasLogin: true,
              formSubmitMode: true,
            },
            props: createProps,
            beforeEnter: async (to, _from, next) => {
              const submissionId = to.query.s;

              if (!submissionId) {
                next({ name: 'NotFound' });
                return;
              }

              try {
                // This API call checks SUBMISSION_REVIEW permission
                await formService.getSubmissionStatuses(submissionId);
                next();
              } catch (err) {
                if (err.response?.status === 401) {
                  // Not authenticated — allow navigation so the app’s auth handling can prompt login (instead of redirecting to NotFound)
                  next();
                } else if (err.response?.status === 404) {
                  next({ name: 'NotFound' });
                } else {
                  throw err;
                }
              }
            },
          },
        ],
      },
      {
        path: '/user',
        component: () => import('~/views/User.vue'),
        children: [
          {
            path: '',
            name: 'User',
            component: () => import('~/views/user/Root.vue'),
            meta: {
              requiresAuth: true,
            },
          },
          {
            path: 'draft',
            name: 'UserFormDraftEdit',
            component: () => import('~/views/user/SubmissionDraftEdit.vue'),
            meta: {
              breadcrumbTitle: 'Edit Draft',
              formSubmitMode: true,
            },
            props: (route) => {
              return {
                ...route.query,
                ...route.params,
                sv:
                  String(route.query.sv).toLowerCase() === 'true' ||
                  route.query.sv === true,
              };
            },
            beforeEnter(to, _from, next) {
              preFlightAuth({ submissionId: to.query.s }, next);
            },
          },
          {
            path: 'duplicate',
            name: 'UserFormDuplicate',
            component: () => import('~/views/user/SubmissionDuplicate.vue'),
            meta: {
              breadcrumbTitle: 'Create from existing',
              formSubmitMode: true,
            },
            props: createProps,
            beforeEnter(to, _from, next) {
              preFlightAuth(
                { submissionId: to.query.s, formId: to.query.f, sv: true },
                next
              );
            },
          },
          {
            path: 'forms',
            name: 'UserForms',
            component: () => import('~/views/user/Forms.vue'),
            meta: {
              breadcrumbTitle: 'My Forms',
              requiresAuth: 'primary',
            },
          },
          {
            path: 'history',
            name: 'UserHistory',
            component: () => import('~/views/user/History.vue'),
            meta: {
              breadcrumbTitle: 'History',
              requiresAuth: true,
            },
          },
          {
            path: 'submissions',
            name: 'UserSubmissions',
            component: () => import('~/views/user/Submissions.vue'),
            meta: {
              breadcrumbTitle: 'Previous Submissions',
              formSubmitMode: true,
            },
            props: createProps,
            beforeEnter(to, _from, next) {
              preFlightAuth({ formId: to.query.f }, next);
            },
          },
          {
            path: 'view',
            name: 'UserFormView',
            component: () => import('~/views/user/SubmissionView.vue'),
            meta: {
              breadcrumbTitle: 'Submission',
              formSubmitMode: true,
            },
            props: createProps,
            beforeEnter(to, _from, next) {
              preFlightAuth({ submissionId: to.query.s }, next);
            },
          },
        ],
      },
      {
        path: '/alert',
        name: 'Alert',
        component: () => import('~/components/bcgov/BCGovAlertBanner.vue'),
        meta: {
          formSubmitMode: true,
          hasLogin: true,
        },
        props: createProps,
      },
      {
        path: '/error',
        name: 'Error',
        component: () => import('~/views/Error.vue'),
        meta: {
          formSubmitMode: true,
          hasLogin: true,
        },
        props: createProps,
      },
      {
        path: '/file',
        component: () => import('~/views/File.vue'),
        children: [
          {
            path: 'download',
            name: 'Download',
            component: () => import('~/views/file/Download.vue'),
            meta: {
              requiresAuth: true,
              hasLogin: true,
              hideTenantUI: true,
            },
            props: createProps,
          },
        ],
      },
      {
        path: '/login',
        name: 'Login',
        component: () => import('~/views/Login.vue'),
        props: createProps,
        meta: {
          hideTenantUI: true,
        },
        beforeEnter(to, from, next) {
          // Block navigation to login page if already authenticated
          NProgress.done();
          const authStore = useAuthStore();
          if (authStore.authenticated) next('/');
          else {
            // If there's only one idpHint then log in using the specified IDP
            if (
              to?.query?.idpHint &&
              (!Array.isArray(to.query.idpHint) ||
                (Array.isArray(to.query.idpHint) &&
                  to.query.idpHint.length === 1))
            ) {
              authStore.login(
                Array.isArray(to.query.idpHint)
                  ? to.query.idpHint[0]
                  : to.query.idpHint
              );
            } else {
              next();
            }
          }
        },
      },
      {
        path: '/:pathMatch(.*)*',
        name: 'NotFound',
        component: () => import('~/views/NotFound.vue'),
        meta: {
          hasLogin: true,
          hideTenantUI: true,
        },
      },
    ],
    scrollBehavior(_to, _from, savedPosition) {
      return savedPosition ? savedPosition : { top: 0 };
    },
  });

  function handleFirstTransition(to, authStore) {
    if (!isFirstTransition) return;

    // Always call rbac/current if authenticated and on first page load
    if (authStore?.ready && authStore?.authenticated) {
      const formStore = useFormStore();
      formStore.getFormsForCurrentUser();
      const tenantStore = useTenantStore();
      if (
        tenantStore.isTenantFeatureEnabled &&
        !to.meta?.formSubmitMode &&
        !tenantStore.isTenantIneligibleUser
      ) {
        tenantStore.fetchTenants();
      }
    }

    // Handle proper redirections on first page load
    if (to.query.r) {
      router.replace({
        path: to.query.r.replace(basePath, ''),
        query: (({ r, ...q }) => q)(to.query), // eslint-disable-line no-unused-vars
      });
    }
  }

  // Wait for an in-flight tenant restore to settle before resolving navigation
  // to a tenant-scoped route. Only applies when:
  //   - the tenant feature is enabled
  //   - the route is NOT a public/submitter route (interceptors.js doesn't send
  //     x-tenant-id for those, so they don't need to wait)
  // Without this, components like ManageLayout/SubmissionsTable/FormDesigner
  // that fetch on mount would race the restore and request data with the wrong
  // (or missing) tenant context.
  async function waitForTenantContext(to, tenantStore) {
    if (!tenantStore.isTenantFeatureEnabled) return;
    if (to.meta?.formSubmitMode) return;
    if (to.meta?.hideTenantUI) return;
    if (!tenantStore.isTenantRestoring) return;

    await new Promise((resolve) => {
      const stop = watch(
        () => tenantStore.isTenantRestoring,
        (restoring) => {
          if (!restoring) {
            stop();
            resolve();
          }
        }
      );
    });
  }

  function handleAuthRedirect(to, authStore) {
    const requiresAuth = to.matched.some((route) => route.meta.requiresAuth);
    if (!requiresAuth || !authStore.ready || authStore.authenticated) return;

    const redirectUri = location.origin + basePath + to.path + location.search;
    authStore.redirectUri = redirectUri;

    // In tenanted (Enterprise CHEFS) mode, let the component render so that
    // BaseSecure can show the "You must be logged in" prompt in-page.
    const tenantStore = useTenantStore();
    if (tenantStore.isTenantFeatureEnabled) return;

    const idpStore = useIdpStore();
    const idpHint =
      to.meta.requiresAuth === 'primary'
        ? idpStore.primaryIdp?.code ?? null
        : undefined;
    authStore.login(idpHint);
  }

  const isMinimalQuery = (query) =>
    String(query?.minimal).toLowerCase() === 'true';

  router.beforeEach(async (to, from, next) => {
    NProgress.start();

    const authStore = useAuthStore();

    handleFirstTransition(to, authStore);
    handleAuthRedirect(to, authStore);

    if (
      from?.meta?.formSubmitMode &&
      isMinimalQuery(from.query) &&
      to.meta?.formSubmitMode &&
      to.query?.minimal === undefined
    ) {
      return next({
        path: to.path,
        query: { ...to.query, minimal: 'true' },
        hash: to.hash,
        replace: true,
      });
    }

    const tenantStore = useTenantStore();
    await waitForTenantContext(to, tenantStore);

    // For Enterprise CHEFS (tenanted): check form_admin role for FormCreate route
    if (
      to.name === 'FormCreate' &&
      authStore.authenticated &&
      tenantStore.isTenantFeatureEnabled &&
      tenantStore.selectedTenant &&
      !tenantStore.isFormAdmin
    ) {
      return next({ name: 'UserForms' });
    }

    // Group Management is only for tenanted forms — redirect non-tenanted users to FormManage
    if (
      to.name === 'FormGroups' &&
      authStore.authenticated &&
      !tenantStore.selectedTenant
    ) {
      return next({ name: 'FormManage', query: { f: to.query.f } });
    }

    // Form migration is only available when tenant feature is enabled
    if (
      to.name === 'FormMigrate' &&
      authStore.authenticated &&
      !tenantStore.isTenantFeatureEnabled
    ) {
      return next({ name: 'UserForms' });
    }

    // Update document title if applicable
    document.title =
      to.meta.title || import.meta.env.VITE_TITLE || 'Common Hosted Forms';
    next();
  });

  router.afterEach(() => {
    isFirstTransition = false;
    NProgress.done();
  });

  return router;
}
