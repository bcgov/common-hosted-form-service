import { defineStore } from 'pinia';
import { i18n } from '~/internationalization';

import { adminService } from '~/services';
import { useNotificationStore } from '~/store/notification';
import { NotificationTypes } from '~/utils/constants';

export const useAdminStore = defineStore('admin', {
  state: () => ({
    apiKey: undefined,
    form: {},
    formList: [],
    formTotal: undefined,
    roles: [],
    user: {},
    userList: [],
    userTotal: undefined,
    duplicateUserList: [],
    externalAPIList: [],
    apiTotal: undefined,
    externalAPIStatusCodes: [],
    fcProactiveHelp: {}, // Form Component Proactive Help
    fcProactiveHelpImageUrl: '',
    fcProactiveHelpGroupList: [],
    featureFlags: [], // Feature flag list
    featureFlag: null, // Currently-managed feature flag (incl. allowlists)
  }),
  getters: {},
  actions: {
    //
    // Forms
    //
    async addFormUser(formUser) {
      const notificationStore = useNotificationStore();
      try {
        const response = await adminService.addFormUser(
          formUser.userId,
          formUser.formId,
          formUser.roles
        );
        // Re-get the form users
        this.readRoles(formUser.formId);
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.addFormOwnerRole', {
            fullName: response.data[0].fullName,
          }),
          ...NotificationTypes.SUCCESS,
        });
      } catch (error) {
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.addRowError'),
          consoleError: i18n.t('trans.store.admin.addRowError', {
            userId: formUser.userId,
            formId: formUser.formId,
            error: error,
          }),
        });
      }
    },
    async deleteApiKey(formId) {
      try {
        await adminService.deleteApiKey(formId);
        this.apiKey = undefined;
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.apiKeyDelMsg'),
          ...NotificationTypes.SUCCESS,
        });
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.errDeletingApiKey'),
          consoleError: i18n.t('trans.store.admin.apiKeyDelMsg', {
            formId: formId,
            error: error,
          }),
        });
      }
    },
    async getForms(params) {
      try {
        this.formList = [];
        // Get all forms
        const response = await adminService.listForms(params);
        if (response.data.results) {
          this.formList = response.data.results;
          this.formTotal = response.data.total;
        } else {
          this.formList = response.data;
          this.formTotal = response.data.length;
        }
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.fecthingFormsErrMsg'),
          consoleError: i18n.t('trans.store.admin.fecthingFormsErrMsg', {
            error: error,
          }),
        });
      }
    },
    async readForm(formId) {
      try {
        this.form = {};
        // Get specific form
        const response = await adminService.readForm(formId);
        this.form = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.fecthingFormErrMsg'),
          consoleError: i18n.t('trans.store.admin.fecthingFormsErrMsg', {
            formId: formId,
            error: error,
          }),
        });
      }
    },
    async readRoles(formId) {
      try {
        // Get specific roles
        const response = await adminService.readRoles(formId);
        this.roles = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.fecthFormUserRolesErrMsg'),
          consoleError: i18n.t(
            'trans.store.admin.fecthFormUserRolesConsErrMsg',
            {
              error: error,
            }
          ),
        });
      }
    },
    async readApiDetails(formId) {
      try {
        // Get form's api details
        const response = await adminService.readApiDetails(formId);
        this.apiKey = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.fecthApiDetailsErrMsg'),
          consoleError: i18n.t('trans.store.admin.fecthApiDetailsConsErrMsg', {
            formId: formId,
            error: error,
          }),
        });
      }
    },
    async restoreForm(formId) {
      try {
        // Get specific form
        const response = await adminService.restoreForm(formId);
        this.form = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.restoreFormErrMsg'),
          consoleError: i18n.t('trans.store.admin.restoreFormConsErrMsg', {
            formId: formId,
            error: error,
          }),
        });
      }
    },

    //
    // Users
    //
    async getUsers(params) {
      try {
        // Get all users
        this.userList = [];
        const response = await adminService.listUsers(params);
        if (response.data.results) {
          this.userList = response.data.results;
          this.userTotal = response.data.total;
        } else {
          this.userList = response.data;
          this.userTotal = response.data.length;
        }
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.getUsersErrMsg'),
          consoleError: i18n.t('trans.store.admin.getUsersConsErrMsg', {
            error: error,
          }),
        });
      }
    },
    async getDuplicateUsers() {
      try {
        this.duplicateUserList = [];
        const response = await adminService.listDuplicateUsers();
        this.duplicateUserList = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.getUsersErrMsg'),
          consoleError: i18n.t('trans.store.admin.getUsersConsErrMsg', {
            error: error,
          }),
        });
      }
    },
    async readUser(userId) {
      try {
        // Get a users
        this.user = {};
        const response = await adminService.readUser(userId);
        this.user = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.getUserErrMsg'),
          consoleError: i18n.t('trans.store.admin.getUserConsErrMsg', {
            userId: userId,
            error: error,
          }),
        });
      }
    },
    async updateUser(userId, data) {
      try {
        const response = await adminService.updateUser(userId, data);
        this.user = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.getUserErrMsg'),
          consoleError: i18n.t('trans.store.admin.getUserConsErrMsg', {
            userId: userId,
            error: error,
          }),
        });
      }
    },

    //
    // External APIs
    //
    async getExternalAPIs(params) {
      try {
        // Get all external apis
        this.externalAPIList = [];
        const response = await adminService.listExternalAPIs(params);
        if (response.data.results) {
          this.externalAPIList = response.data.results;
          this.apiTotal = response.data.total;
        } else {
          this.externalAPIList = response.data;
          this.apiTotal = response.data.length;
        }
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.getAPIsErrMsg'),
          consoleError: i18n.t('trans.store.admin.getAPIsConsErrMsg', {
            error: error,
          }),
        });
      }
    },
    async updateExternalAPI(id, data) {
      try {
        await adminService.updateExternalAPI(id, data);
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.updateAPIsErrMsg'),
          consoleError: i18n.t('trans.store.admin.updateAPIsConsErrMsg', {
            error: error,
          }),
        });
      }
    },
    async getExternalAPIStatusCodes() {
      try {
        this.externalAPIStatusCodes = [];
        const response = await adminService.listExternalAPIStatusCodes();
        this.externalAPIStatusCodes = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.getAPICodesErrMsg'),
          consoleError: i18n.t('trans.store.admin.getAPICodesConsErrMsg', {
            error: error,
          }),
        });
      }
    },
    //addFormComponentsProactiveHelp
    async addFCProactiveHelp(data) {
      try {
        // Get Common Components Help Information
        this.fcProactiveHelp = {};
        const response = await adminService.addFCProactiveHelp(data);
        this.fcProactiveHelp = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.storingFCHelpInfoErrMsg'),
          consoleError: i18n.t(
            'trans.store.admin.storingFCHelpInfoConsErrMsg',
            {
              error: error,
            }
          ),
        });
      }
    },

    async getFCProactiveHelpImageUrl(componentId) {
      try {
        // Get Common Components Help Information
        this.fcProactiveHelpImageUrl = '';
        const response = await adminService.getFCProactiveHelpImageUrl(
          componentId
        );
        this.fcProactiveHelpImageUrl = response.data.url;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.gettingFCImgUrlErrMsg'),
          consoleError: i18n.t('trans.store.admin.gettingFCImgUrlConsErrMsg', {
            error: error,
          }),
        });
      }
    },

    //updateFormComponentsProactiveHelpStatus
    async updateFCProactiveHelpStatus({ componentId, publishStatus }) {
      try {
        // Get Common Components Help Information
        const response = await adminService.updateFCProactiveHelpStatus(
          componentId,
          publishStatus
        );
        this.fcProactiveHelp = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.updatingFCStatusErrMsg'),
          consoleError: i18n.t('trans.store.admin.updatingFCStatusConsErrMsg', {
            error: error,
          }),
        });
      }
    },

    //listFormComponentsProactiveHelp
    async listFCProactiveHelp() {
      try {
        // Get Form Components Proactive Help Group Object
        this.fcProactiveHelpGroupList = [];
        const response = await adminService.listFCProactiveHelp();
        this.fcProactiveHelpGroupList = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.fecthingFormBuilderCompsErrMsg'),
          consoleError: i18n.t(
            'trans.store.admin.fecthingFormBuilderCompsConsErrMsg',
            { error: error }
          ),
        });
      }
    },

    //
    // Feature Flags
    //
    async getFeatureFlags() {
      try {
        this.featureFlags = [];
        const response = await adminService.listFeatureFlags();
        this.featureFlags = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.getFeatureFlagsErrMsg'),
          consoleError: i18n.t('trans.store.admin.getFeatureFlagsConsErrMsg', {
            error: error,
          }),
        });
      }
    },
    async getFeatureFlag(code) {
      try {
        this.featureFlag = null;
        const response = await adminService.readFeatureFlag(code);
        this.featureFlag = response.data;
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.getFeatureFlagErrMsg'),
          consoleError: i18n.t('trans.store.admin.getFeatureFlagConsErrMsg', {
            code: code,
            error: error,
          }),
        });
      }
    },
    async setFeatureFlagAllowAll(code, allowAll) {
      try {
        const response = await adminService.updateFeatureFlag(code, allowAll);
        this.featureFlag = response.data;
        await this.getFeatureFlags();
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.updateFeatureFlagErrMsg'),
          consoleError: i18n.t(
            'trans.store.admin.updateFeatureFlagConsErrMsg',
            {
              code: code,
              error: error,
            }
          ),
        });
      }
    },
    async setTurnstileHostnames(hostnames) {
      const { data } = await adminService.updateTurnstileHostnames(hostnames);
      if (this.featureFlag?.code === 'turnstile') this.featureFlag = data;
      return data;
    },
    async addFeatureFlagForm(code, formId) {
      try {
        await adminService.addFeatureFlagForm(code, formId);
        await this.getFeatureFlag(code);
        await this.getFeatureFlags();
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.featureFlagAllowlistErrMsg'),
          consoleError: i18n.t(
            'trans.store.admin.featureFlagAllowlistConsErrMsg',
            { error: error }
          ),
        });
      }
    },
    async removeFeatureFlagForm(code, formId) {
      try {
        await adminService.removeFeatureFlagForm(code, formId);
        await this.getFeatureFlag(code);
        await this.getFeatureFlags();
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.featureFlagAllowlistErrMsg'),
          consoleError: i18n.t(
            'trans.store.admin.featureFlagAllowlistConsErrMsg',
            { error: error }
          ),
        });
      }
    },
    async addFeatureFlagTenant(code, tenantId) {
      try {
        await adminService.addFeatureFlagTenant(code, tenantId);
        await this.getFeatureFlag(code);
        await this.getFeatureFlags();
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.featureFlagAllowlistErrMsg'),
          consoleError: i18n.t(
            'trans.store.admin.featureFlagAllowlistConsErrMsg',
            { error: error }
          ),
        });
      }
    },
    async removeFeatureFlagTenant(code, tenantId) {
      try {
        await adminService.removeFeatureFlagTenant(code, tenantId);
        await this.getFeatureFlag(code);
        await this.getFeatureFlags();
      } catch (error) {
        const notificationStore = useNotificationStore();
        notificationStore.addNotification({
          text: i18n.t('trans.store.admin.featureFlagAllowlistErrMsg'),
          consoleError: i18n.t(
            'trans.store.admin.featureFlagAllowlistConsErrMsg',
            { error: error }
          ),
        });
      }
    },
  },
});
