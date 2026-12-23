// @vitest-environment happy-dom
// happy-dom is required to access window.URL
import { createTestingPinia } from '@pinia/testing';
import { setActivePinia } from 'pinia';
import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { useRoute, useRouter } from 'vue-router';
import { nextTick, ref } from 'vue';

import FormViewer from '~/components/designer/FormViewer.vue';
import FormViewerActions from '~/components/designer/FormViewerActions.vue';
import templateExtensions from '~/plugins/templateExtensions';
import {
  fileService,
  formService,
  rbacService,
  userService,
} from '~/services';
import { PROXY_HEADERS_REFRESH_MS } from '~/services/formService';
import {
  offlineQueue as mockOfflineQueue,
  QueueStatus as MockQueueStatus,
} from '~/offline/queue';
import { useOnlineStatus } from '~/offline/useOnlineStatus';
import { useAppStore } from '~/store/app';
import { useAuthStore } from '~/store/auth';
import { useFormStore } from '~/store/form';
import { useIdpStore } from '~/store/identityProviders';
import { useNotificationStore } from '~/store/notification';
import { FormPermissions, IdentityMode } from '~/utils/constants';
import * as transformUtils from '~/utils/transformUtils';

vi.mock('vue-router', () => ({
  useRouter: vi.fn(() => ({
    push: () => {},
    replace: () => {},
  })),
  useRoute: vi.fn(() => ({ query: {} })),
}));

// Offline queue is a module singleton backed by IndexedDB; stub it so the
// offline-edit path is deterministic and we can assert begin/endEdit.
vi.mock('~/offline/queue', () => ({
  QUEUE_SOFT_CAP: 50,
  QueueStatus: { PENDING: 'pending', SYNCING: 'syncing' },
  offlineQueue: {
    entries: { value: [] },
    ensureLoaded: vi.fn(async () => {}),
    enqueue: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    beginEdit: vi.fn(),
    endEdit: vi.fn(),
    isEditing: vi.fn(() => false),
  },
}));

vi.mock('~/offline/offlineQueueManager', () => ({
  tryDrain: vi.fn(),
}));

// Force a deterministic online state so the online-submit path is exercised
// (happy-dom leaves navigator.onLine falsy, which would take the offline pre-empt).
vi.mock('~/offline/useOnlineStatus', async () => {
  const { ref } = await import('vue');
  const online = ref(true);
  const networkOnline = ref(true);
  const reachable = ref(true);
  return {
    useOnlineStatus: () => ({ online, networkOnline, reachable }),
  };
});

const STUBS = {
  BaseDialog: true,
  FormViewerMultiUpload: true,
  VSkeletonLoader: {
    name: 'VSkeletonLoader',
    template: '<div class="v-skeleton-loader-stub"><slot /></div>',
  },
  VContainer: {
    name: 'VContainer',
    template: '<div class="v-container-stub"><slot /></div>',
  },
  formio: {
    name: 'formio',
    template: '<div class="formio-stub"><slot /></div>',
  },
};

describe('FormViewer.vue', () => {
  const formId = '123-456';

  const pinia = createTestingPinia();

  setActivePinia(pinia);
  const appStore = useAppStore(pinia);
  const authStore = useAuthStore(pinia);
  const formStore = useFormStore(pinia);
  const notificationStore = useNotificationStore(pinia);
  const getProxyHeadersSpy = vi.spyOn(formService, 'getProxyHeaders');
  const readVersionSpy = vi.spyOn(formService, 'readVersion');
  const readDraftSpy = vi.spyOn(formService, 'readDraft');
  const readPublishedSpy = vi.spyOn(formService, 'readPublished');
  const getSubmissionSpy = vi.spyOn(formService, 'getSubmission');
  const getUserSubmissionsSpy = vi.spyOn(rbacService, 'getUserSubmissions');
  const addEventListenerSpy = vi.spyOn(window, 'addEventListener');
  const removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');
  const addNotificationSpy = vi.spyOn(notificationStore, 'addNotification');
  const alertSpy = vi.spyOn(window, 'alert');
  const downloadFileSpy = vi.spyOn(formStore, 'downloadFile');
  const getDispositionSpy = vi.spyOn(transformUtils, 'getDisposition');
  const createSubmissionSpy = vi.spyOn(formService, 'createSubmission');
  const updateSubmissionSpy = vi.spyOn(formService, 'updateSubmission');

  beforeEach(() => {
    appStore.$reset();
    authStore.$reset();
    formStore.$reset();
    authStore.authenticated = true;
    authStore.keycloak = {
      tokenParsed: {
        identity_provider: 'idir',
        preferred_username: 'TEST',
        resource_access: 'chefs',
        realm_access: 'chefs',
        idp_userid: '123',
        idp_username: 'TEST',
        given_name: 'test',
        family_name: 'test',
        name: 'test',
        email: 'test@test.com',
      },
      authenticated: true,
      token: 'TOKEN',
    };

    addNotificationSpy.mockReset();

    getProxyHeadersSpy.mockReset();
    readVersionSpy.mockReset();
    readDraftSpy.mockReset();
    readPublishedSpy.mockReset();
    getSubmissionSpy.mockReset();
    getUserSubmissionsSpy.mockReset();

    addEventListenerSpy.mockReset();
    removeEventListener.mockReset();
    alertSpy.mockReset();
    downloadFileSpy.mockReset();
    getDispositionSpy.mockReset();
    createSubmissionSpy.mockReset();
    updateSubmissionSpy.mockReset();

    getProxyHeadersSpy.mockImplementation(() => {
      return {
        data: {
          'X-CHEFS-PROXY-DATA': '',
        },
      };
    });
    readVersionSpy.mockImplementation(() => {});
    readDraftSpy.mockImplementation(() => {});
    readPublishedSpy.mockImplementationOnce(() => {
      return {
        data: {
          versions: [
            {
              version: 1,
              id: '123',
              schema: {},
            },
          ],
          schedule: {
            expire: true,
            allowLateSubmissions: false,
            message: 'schedule status message',
          },
        },
      };
    });
    getSubmissionSpy.mockImplementation(() => {
      return {
        data: {
          submission: {
            submission: {
              data: {
                submit: true,
                state: 'submitted',
              },
            },
            draft: false,
          },
          form: {
            identityProviders: [
              {
                code: IdentityMode.PUBLIC,
              },
            ],
          },
          version: {
            id: '123',
            schema: {
              components: [],
            },
            version: 1,
          },
        },
      };
    });
    getUserSubmissionsSpy.mockImplementation(() => {
      return {
        data: [
          {
            permissions: [],
          },
        ],
      };
    });
    getDispositionSpy.mockImplementation(() => {});
    createSubmissionSpy.mockImplementation(() => {
      return {
        status: 200,
        data: {
          submission: { testKey: 'testValue' },
        },
      };
    });
    updateSubmissionSpy.mockImplementation(() => {
      return {
        status: 201,
        data: {
          submission: { testKey: 'testValue' },
        },
      };
    });
  });

  it('formScheduleExpireMessage returns the formScheduleExpireMessage translation or custom message', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.form = {};

    expect(wrapper.vm.formScheduleExpireMessage).toEqual(
      'trans.formViewer.formScheduleExpireMessage'
    );

    wrapper.vm.form = {
      schedule: {
        message: 'custom message',
      },
    };

    expect(wrapper.vm.formScheduleExpireMessage).toEqual('custom message');
  });

  describe('shouldDisableFileDownloads', () => {
    const idpStore = useIdpStore(pinia);

    const mountViewer = async (props = {}) => {
      const wrapper = shallowMount(FormViewer, {
        props: { formId: formId, displayTitle: true, ...props },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });
      await flushPromises();
      return wrapper;
    };

    beforeEach(() => {
      idpStore.restrictsFileDownloads.mockReset();
      // These tests mount more than once; keep every mount off the network.
      readPublishedSpy.mockImplementation(() => ({
        data: { versions: [{ version: 1, id: '123', schema: {} }] },
      }));
    });

    it('is true for anonymous users, read-only or not', async () => {
      authStore.authenticated = false;

      expect((await mountViewer()).vm.shouldDisableFileDownloads).toBe(true);
      expect(
        (await mountViewer({ readOnly: true })).vm.shouldDisableFileDownloads
      ).toBe(true);
    });

    it('is false for a signed-in user whose provider is not restricted', async () => {
      idpStore.restrictsFileDownloads.mockReturnValue(false);

      expect((await mountViewer()).vm.shouldDisableFileDownloads).toBe(false);
      expect(idpStore.restrictsFileDownloads).toHaveBeenCalledWith('idir');
    });

    it('is true for a signed-in user of a restricted provider, read-only or not', async () => {
      authStore.keycloak = {
        ...authStore.keycloak,
        tokenParsed: {
          ...authStore.keycloak.tokenParsed,
          identity_provider: 'bceidbasic',
        },
      };
      idpStore.restrictsFileDownloads.mockImplementation(
        (hint) => hint === 'bceidbasic'
      );

      expect((await mountViewer()).vm.shouldDisableFileDownloads).toBe(true);
      expect(
        (await mountViewer({ readOnly: true })).vm.shouldDisableFileDownloads
      ).toBe(true);
    });

    it('getFile does not request a download when downloads are disabled', async () => {
      authStore.authenticated = false;
      const anonymous = await mountViewer();

      await anonymous.vm.getFile('asdf');

      authStore.authenticated = true;
      idpStore.restrictsFileDownloads.mockReturnValue(true);
      const restricted = await mountViewer();

      await restricted.vm.getFile('asdf');

      expect(downloadFileSpy).not.toHaveBeenCalled();
    });
  });

  it('formUnauthorizedMessage returns the formUnauthorizedMessage translation', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    expect(wrapper.vm.formUnauthorizedMessage).toEqual(
      'trans.formViewer.formUnauthorizedMessage'
    );
  });

  it('viewerOptions returns default values', async () => {
    formStore.form = {
      name: 'This is a form title',
    };
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
        isDuplicate: false,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    expect(wrapper.vm.viewerOptions).toEqual({
      sanitizeConfig: {
        addTags: ['iframe'],
        ALLOWED_TAGS: ['iframe'],
      },
      templates: templateExtensions,
      readOnly: false,
      hooks: {
        beforeSubmit: wrapper.vm.onBeforeSubmit,
      },
      // pass in options for custom components to use
      componentOptions: {
        map: {
          allowExistingFeatureChanges: false,
        },
        simplefile: {
          config: appStore.config,
          chefsToken: wrapper.vm.getCurrentAuthHeader,
          deleteFile: wrapper.vm.deleteFile,
          getFile: wrapper.vm.getFile,
          uploadFile: wrapper.vm.uploadFile,
        },
        idirusers: {
          searchUsers: userService.searchIdirUsers,
        },
      },
      evalContext: {
        token: authStore.tokenParsed,
        user: authStore.user,
      },
    });
  });

  it('canSaveDraft will return true if it is not read only and permissions includes SUBMISSION_UPDATE', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.permissions = [FormPermissions.SUBMISSION_UPDATE];

    expect(wrapper.vm.canSaveDraft).toBeTruthy();
  });

  describe('onMounted', () => {
    it('will add event listener beforeunload will show modal and getFormSchema', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      expect(readPublishedSpy).toBeCalledTimes(1);
      expect(getSubmissionSpy).toBeCalledTimes(0);
      expect(wrapper.vm.showModal).toBeTruthy();
      expect(addEventListenerSpy).toHaveBeenCalledWith(
        'beforeunload',
        expect.any(Function)
      );
      expect(addNotificationSpy).toBeCalledTimes(0);
    });
    it('if submission id and it is not a duplicate, it should call getFormData', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
          displayTitle: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      expect(readPublishedSpy).toBeCalledTimes(0);
      expect(getSubmissionSpy).toBeCalledTimes(1);
      expect(wrapper.vm.showModal).toBeFalsy();
      expect(addEventListenerSpy).toHaveBeenCalledWith(
        'beforeunload',
        expect.any(Function)
      );
      expect(addNotificationSpy).toBeCalledTimes(0);
    });
  });
  it('if submission id and it is a duplicate, it should call getFormSchema and getFormData', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
        isDuplicate: true,
        displayTitle: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    addNotificationSpy.mockReset();

    expect(readPublishedSpy).toBeCalledTimes(1);
    expect(getSubmissionSpy).toBeCalledTimes(1);
    expect(wrapper.vm.showModal).toBeFalsy();
    expect(addEventListenerSpy).toHaveBeenCalledWith(
      'beforeunload',
      expect.any(Function)
    );
    expect(addNotificationSpy).toBeCalledTimes(0);
  });

  it('onBeforeUnmount should call window removeEventListener', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.unmount();

    await flushPromises();
    expect(removeEventListenerSpy).toHaveBeenCalledWith(
      'beforeunload',
      expect.any(Function)
    );
    expect(addNotificationSpy).toBeCalledTimes(0);
  });

  it('getCurrentAuthHeader should return the bearer token', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    expect(wrapper.vm.getCurrentAuthHeader()).toEqual(
      `Bearer ${authStore.keycloak.token}`
    );
  });

  describe('setProxyHeaders', () => {
    afterEach(() => {
      sessionStorage.removeItem('X-CHEFS-PROXY-DATA');
    });

    it('sets sessionStorage item X-CHEFS-PROXY-DATA on successful call', async () => {
      const sessionStorageSetItemSpy = vi.spyOn(
        globalThis.sessionStorage,
        'setItem'
      );
      sessionStorageSetItemSpy.mockImplementation(() => {});

      getProxyHeadersSpy.mockReset();
      getProxyHeadersSpy.mockImplementationOnce(() => {
        return {
          data: {
            'X-CHEFS-PROXY-DATA': 'proxy-data-value',
          },
        };
      });

      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      // Reset spy to ignore the call from onMounted
      getProxyHeadersSpy.mockReset();
      getProxyHeadersSpy.mockImplementationOnce(() => {
        return {
          data: {
            'X-CHEFS-PROXY-DATA': 'proxy-data-value',
          },
        };
      });

      await wrapper.vm.setProxyHeaders();

      expect(getProxyHeadersSpy).toBeCalledTimes(1);
      expect(sessionStorageSetItemSpy).toBeCalledWith(
        'X-CHEFS-PROXY-DATA',
        'proxy-data-value'
      );

      sessionStorageSetItemSpy.mockRestore();
    });

    it('gracefully handles errors without breaking', async () => {
      getProxyHeadersSpy.mockReset();
      getProxyHeadersSpy.mockImplementationOnce(() => {
        throw new Error('Proxy headers error');
      });

      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      // Reset spy to ignore the call from onMounted
      getProxyHeadersSpy.mockReset();
      getProxyHeadersSpy.mockImplementationOnce(() => {
        throw new Error('Proxy headers error');
      });

      await expect(wrapper.vm.setProxyHeaders()).resolves.not.toThrow();

      expect(getProxyHeadersSpy).toBeCalledTimes(1);
    });

    it('removes the stored X-CHEFS-PROXY-DATA when mounted', async () => {
      sessionStorage.setItem('X-CHEFS-PROXY-DATA', 'old-proxy-data');
      getProxyHeadersSpy.mockReset();
      getProxyHeadersSpy.mockReturnValueOnce(new Promise(() => {}));

      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      expect(sessionStorage.getItem('X-CHEFS-PROXY-DATA')).toBeNull();
      wrapper.unmount();
    });

    it('keeps the stored X-CHEFS-PROXY-DATA when a later call fails', async () => {
      getProxyHeadersSpy.mockReset();
      getProxyHeadersSpy.mockResolvedValueOnce({
        data: { 'X-CHEFS-PROXY-DATA': 'proxy-data-value' },
      });

      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();
      getProxyHeadersSpy.mockRejectedValueOnce(new Error('Proxy headers error'));

      await wrapper.vm.setProxyHeaders();

      expect(sessionStorage.getItem('X-CHEFS-PROXY-DATA')).toBe(
        'proxy-data-value'
      );
      wrapper.unmount();
    });

    it('ignores a getProxyHeaders response that arrives after unmount', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();
      let resolveLate;
      getProxyHeadersSpy.mockReset();
      getProxyHeadersSpy.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveLate = resolve;
        })
      );

      const late = wrapper.vm.setProxyHeaders();
      wrapper.unmount();
      sessionStorage.setItem('X-CHEFS-PROXY-DATA', 'next-form-data');
      resolveLate({ data: { 'X-CHEFS-PROXY-DATA': 'old-form-data' } });
      await late;

      expect(sessionStorage.getItem('X-CHEFS-PROXY-DATA')).toBe(
        'next-form-data'
      );
    });

    it('calls getProxyHeaders again on an interval until unmounted', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      try {
        const wrapper = shallowMount(FormViewer, {
          props: {
            formId: formId,
            displayTitle: true,
          },
          global: {
            provide: {
              setWideLayout: vi.fn(),
            },
            plugins: [pinia],
            stubs: STUBS,
          },
        });

        await flushPromises();
        getProxyHeadersSpy.mockClear();

        vi.advanceTimersByTime(PROXY_HEADERS_REFRESH_MS);
        await flushPromises();
        expect(getProxyHeadersSpy).toBeCalledTimes(1);

        wrapper.unmount();
        vi.advanceTimersByTime(PROXY_HEADERS_REFRESH_MS);
        await flushPromises();
        expect(getProxyHeadersSpy).toBeCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('calls getProxyHeaders again when the connection returns', async () => {
      const { online } = useOnlineStatus();
      const ownFormId = 'online-test-form';
      const ownCalls = () =>
        getProxyHeadersSpy.mock.calls.filter(([data]) => data?.formId === ownFormId);
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: ownFormId,
          displayTitle: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();
      getProxyHeadersSpy.mockClear();

      try {
        online.value = false;
        await nextTick();
        expect(ownCalls()).toHaveLength(0);

        online.value = true;
        await flushPromises();
        expect(ownCalls()).toHaveLength(1);
      } finally {
        online.value = true;
        wrapper.unmount();
      }
    });
  });

  it('getFormData calls getSubmission and getUserSubmissions', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    addNotificationSpy.mockReset();

    await wrapper.vm.getFormData();

    expect(getSubmissionSpy).toBeCalledTimes(1);
    expect(getUserSubmissionsSpy).toBeCalledTimes(0);
    expect(addNotificationSpy).toBeCalledTimes(0);
  });

  it('getFormData calls getSubmission and getUserSubmissions', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
        readOnly: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();
    getSubmissionSpy.mockImplementationOnce(() => {
      return {
        data: {
          submission: {
            submission: {
              data: {
                submit: false,
                state: 'draft',
              },
            },
            draft: true,
          },
          form: {
            identityProviders: [
              {
                code: IdentityMode.PUBLIC,
              },
            ],
          },
          version: {
            id: '123',
            schema: {
              components: [],
            },
            version: 1,
          },
        },
      };
    });

    await wrapper.vm.getFormData();

    expect(getSubmissionSpy).toBeCalledTimes(1);
    expect(getUserSubmissionsSpy).toBeCalledTimes(0);
    expect(addNotificationSpy).toBeCalledTimes(0);
  });

  it('getFormData redirects when the draft form is unpublished', async () => {
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({ push }));
    getSubmissionSpy.mockImplementation(() => ({
      data: {
        submission: { submission: { data: {} }, draft: true },
        form: { identityProviders: [{ code: IdentityMode.PUBLIC }] },
        version: { id: '123', schema: { components: [] }, version: 1 },
        unpublishedDraft: true,
      },
    }));

    const wrapper = shallowMount(FormViewer, {
      props: { submissionId: '123', displayTitle: true },
      global: {
        provide: { setWideLayout: vi.fn() },
        plugins: [pinia],
        stubs: STUBS,
      },
    });
    await flushPromises();

    expect(push).toBeCalledTimes(1);
    expect(push).toBeCalledWith(expect.objectContaining({ name: 'Alert' }));
    expect(wrapper.vm.formSchema).toEqual({});
  });

  it('getFormData addsNotification if an error is thrown', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    addNotificationSpy.mockReset();

    getSubmissionSpy.mockImplementationOnce(() => {
      throw new Error();
    });

    await wrapper.vm.getFormData();

    expect(getSubmissionSpy).toBeCalledTimes(1);
    expect(getUserSubmissionsSpy).toBeCalledTimes(0);
    expect(addNotificationSpy).toBeCalledTimes(1);
  });

  it('getFormData will call deleteFieldData if the submission is a duplicate and the response version schema has components', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
        isDuplicate: true,
        staffEditMode: false,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    getSubmissionSpy.mockImplementationOnce(() => {
      return {
        data: {
          submission: {
            submission: {
              data: {
                submit: false,
                state: 'draft',
              },
            },
            draft: true,
          },
          form: {
            identityProviders: [
              {
                code: IdentityMode.TEAM,
              },
            ],
          },
          version: {
            id: '123',
            schema: {
              components: [
                {
                  type: 'textfield',
                },
              ],
            },
            version: 1,
          },
        },
      };
    });

    await wrapper.vm.getFormData();
  });

  describe('getFormData schedule status handling', () => {
    it('sets isFormScheduleExpired to true when form.schedule.expire is true', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
          submissionId: '123',
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      getSubmissionSpy.mockImplementationOnce(() => {
        return {
          data: {
            submission: {
              submission: {
                data: {
                  submit: false,
                  state: 'draft',
                },
              },
              draft: true,
            },
            form: {
              schedule: {
                expire: true,
                allowLateSubmissions: false,
              },
              identityProviders: [
                {
                  code: IdentityMode.TEAM,
                },
              ],
            },
            version: {
              id: '123',
              schema: {
                components: [],
              },
              version: 1,
            },
          },
        };
      });

      await wrapper.vm.getFormData();

      expect(wrapper.vm.isFormScheduleExpired).toBe(true);
    });

    it('sets isLateSubmissionAllowed to true when form.schedule.allowLateSubmissions is true', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
          submissionId: '123',
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      getSubmissionSpy.mockImplementationOnce(() => {
        return {
          data: {
            submission: {
              submission: {
                data: {
                  submit: false,
                  state: 'draft',
                },
              },
              draft: true,
            },
            form: {
              schedule: {
                expire: true,
                allowLateSubmissions: true,
              },
              identityProviders: [
                {
                  code: IdentityMode.TEAM,
                },
              ],
            },
            version: {
              id: '123',
              schema: {
                components: [],
              },
              version: 1,
            },
          },
        };
      });

      await wrapper.vm.getFormData();

      expect(wrapper.vm.isLateSubmissionAllowed).toBe(true);
    });

    it('resets both flags to false when form.schedule exists but expire is false', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
          submissionId: '123',
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.isFormScheduleExpired = true;
      wrapper.vm.isLateSubmissionAllowed = true;

      getSubmissionSpy.mockImplementationOnce(() => {
        return {
          data: {
            submission: {
              submission: {
                data: {
                  submit: false,
                  state: 'draft',
                },
              },
              draft: true,
            },
            form: {
              schedule: {
                expire: false,
                allowLateSubmissions: false,
              },
              identityProviders: [
                {
                  code: IdentityMode.TEAM,
                },
              ],
            },
            version: {
              id: '123',
              schema: {
                components: [],
              },
              version: 1,
            },
          },
        };
      });

      await wrapper.vm.getFormData();

      expect(wrapper.vm.isFormScheduleExpired).toBe(false);
      expect(wrapper.vm.isLateSubmissionAllowed).toBe(false);
    });

    it('resets both flags to false when form.schedule is undefined', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
          submissionId: '123',
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.isFormScheduleExpired = true;
      wrapper.vm.isLateSubmissionAllowed = true;

      getSubmissionSpy.mockImplementationOnce(() => {
        return {
          data: {
            submission: {
              submission: {
                data: {
                  submit: false,
                  state: 'draft',
                },
              },
              draft: true,
            },
            form: {
              identityProviders: [
                {
                  code: IdentityMode.TEAM,
                },
              ],
            },
            version: {
              id: '123',
              schema: {
                components: [],
              },
              version: 1,
            },
          },
        };
      });

      await wrapper.vm.getFormData();

      expect(wrapper.vm.isFormScheduleExpired).toBe(false);
      expect(wrapper.vm.isLateSubmissionAllowed).toBe(false);
    });
  });

  it('calls readPublished by default', async () => {
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({
      push,
    }));
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    readPublishedSpy.mockReset();
    addNotificationSpy.mockReset();

    readPublishedSpy.mockImplementationOnce(() => {
      return {};
    });

    await wrapper.vm.getFormSchema();

    expect(readPublishedSpy).toBeCalledTimes(1);
    expect(readVersionSpy).toBeCalledTimes(0);
    expect(readDraftSpy).toBeCalledTimes(0);
    expect(getUserSubmissionsSpy).toBeCalledTimes(0);
  });

  it('calls readPublished by default, and pushes to router if there are no versions', async () => {
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({
      push,
    }));
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    readPublishedSpy.mockReset();
    addNotificationSpy.mockReset();

    readPublishedSpy.mockImplementationOnce(() => {
      return {};
    });

    await wrapper.vm.getFormSchema();

    expect(push).toBeCalledTimes(1);
    expect(readPublishedSpy).toBeCalledTimes(1);
    expect(readVersionSpy).toBeCalledTimes(0);
    expect(readDraftSpy).toBeCalledTimes(0);
    expect(getUserSubmissionsSpy).toBeCalledTimes(0);
    expect(addNotificationSpy).toBeCalledTimes(0);
  });
  it('calls readVersion if there is a versionId', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
        versionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    readVersionSpy.mockReset();
    addNotificationSpy.mockReset();

    readVersionSpy.mockImplementationOnce(() => {
      return {
        data: {
          schema: {},
        },
      };
    });

    await wrapper.vm.getFormSchema();

    expect(readPublishedSpy).toBeCalledTimes(0);
    expect(readVersionSpy).toBeCalledTimes(1);
    expect(readDraftSpy).toBeCalledTimes(0);
    expect(getUserSubmissionsSpy).toBeCalledTimes(0);
    expect(addNotificationSpy).toBeCalledTimes(0);
  });
  it('readVersion will throw an error if the response does not contain a schema', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
        versionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    readVersionSpy.mockReset();
    addNotificationSpy.mockReset();

    readVersionSpy.mockImplementationOnce(() => {
      return {};
    });

    await wrapper.vm.getFormSchema();

    expect(readPublishedSpy).toBeCalledTimes(0);
    expect(readVersionSpy).toBeCalledTimes(1);
    expect(readDraftSpy).toBeCalledTimes(0);
    expect(getUserSubmissionsSpy).toBeCalledTimes(0);
    expect(addNotificationSpy).toBeCalledTimes(1);
  });
  it('calls readDraft if there is a draftId', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
        draftId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    readDraftSpy.mockReset();
    addNotificationSpy.mockReset();

    readDraftSpy.mockImplementationOnce(() => {
      return {
        data: {
          schema: {},
        },
      };
    });

    await wrapper.vm.getFormSchema();

    expect(readPublishedSpy).toBeCalledTimes(0);
    expect(readVersionSpy).toBeCalledTimes(0);
    expect(readDraftSpy).toBeCalledTimes(1);
    expect(getUserSubmissionsSpy).toBeCalledTimes(0);
    expect(addNotificationSpy).toBeCalledTimes(0);
  });
  it('readDraft will throw an error if the response does not contain a schema', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
        draftId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    readDraftSpy.mockReset();
    addNotificationSpy.mockReset();

    readDraftSpy.mockImplementationOnce(() => {
      return {};
    });

    await wrapper.vm.getFormSchema();

    expect(readPublishedSpy).toBeCalledTimes(0);
    expect(readVersionSpy).toBeCalledTimes(0);
    expect(readDraftSpy).toBeCalledTimes(1);
    expect(getUserSubmissionsSpy).toBeCalledTimes(0);
    expect(addNotificationSpy).toBeCalledTimes(1);
  });
  it('if the error response is a 401 then it will set isAuthorized to false', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
        draftId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    readDraftSpy.mockReset();
    addNotificationSpy.mockReset();

    readDraftSpy.mockImplementationOnce(() => {
      const error = new Error('Unauthorized');
      error.response = { status: 401 };
      throw error;
    });

    await wrapper.vm.getFormSchema();

    expect(wrapper.vm.isAuthorized).toBeFalsy();
    expect(readPublishedSpy).toBeCalledTimes(0);
    expect(readVersionSpy).toBeCalledTimes(0);
    expect(readDraftSpy).toBeCalledTimes(1);
    expect(getUserSubmissionsSpy).toBeCalledTimes(0);
    expect(addNotificationSpy).toBeCalledTimes(0);
  });

  it('isProcessingMultiUpload will set the block variable to true or false', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.isProcessingMultiUpload(true);
    expect(wrapper.vm.block).toBeTruthy();
    wrapper.vm.isProcessingMultiUpload(false);
    expect(wrapper.vm.block).toBeFalsy();
  });

  it('formChange will call jsonManager', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        displayTitle: true,
        draftId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    const checkValidity = vi.fn();

    wrapper.vm.submissionRecord = {
      draft: true,
    };

    wrapper.vm.chefForm = {
      formio: {
        checkValidity,
        _data: {
          components: [],
        },
      },
    };

    wrapper.vm.formChange({
      changed: {
        flags: {
          fromSubmission: false,
        },
      },
    });
    expect(checkValidity).toBeCalledTimes(1);
    expect(wrapper.vm.formDataEntered).toBeTruthy();
    expect(wrapper.vm.formElement).toEqual({
      checkValidity,
      _data: { components: [] },
    });
  });

  describe('jsonManager', () => {
    it('sets json_csv.value.file_name with form name and timestamp', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.form = {
        name: 'Test Form',
      };

      wrapper.vm.chefForm = {
        formio: {
          _data: {
            field1: 'value1',
            field2: 'value2',
          },
        },
      };

      wrapper.vm.jsonManager();

      expect(wrapper.vm.json_csv.file_name).toMatch(/^template_Test Form_\d+$/);
    });

    it('sets formElement.value to chefForm.formio', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      const formioData = {
        _data: {
          field1: 'value1',
          field2: 'value2',
        },
      };

      wrapper.vm.form = {
        name: 'Test Form',
      };

      wrapper.vm.chefForm = {
        formio: formioData,
      };

      wrapper.vm.jsonManager();

      expect(wrapper.vm.formElement).toEqual(formioData);
    });

    it('sets json_csv.value.data with two copies of form data', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      const formData = {
        field1: 'value1',
        field2: 'value2',
      };

      wrapper.vm.form = {
        name: 'Test Form',
      };

      wrapper.vm.chefForm = {
        formio: {
          _data: formData,
        },
      };

      wrapper.vm.jsonManager();

      expect(wrapper.vm.json_csv.data).toHaveLength(2);
      expect(wrapper.vm.json_csv.data[0]).toEqual(formData);
      expect(wrapper.vm.json_csv.data[1]).toEqual(formData);
    });

    it('handles gracefully when chefForm.formio is undefined', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          displayTitle: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.form = {
        name: 'Test Form',
      };

      wrapper.vm.chefForm = {
        formio: undefined,
      };

      expect(() => wrapper.vm.jsonManager()).not.toThrow();
    });
  });

  it('saveDraft will call updateSubmission and replace the route if there is a submission id and it is not a duplicate', async () => {
    const updateSubmissionSpy = vi.spyOn(formService, 'updateSubmission');
    updateSubmissionSpy.mockImplementationOnce(() => {});
    const replace = vi.fn();

    useRouter.mockImplementationOnce(() => ({
      currentRoute: ref({
        query: '',
      }),
      replace,
    }));

    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
        isDuplicate: false,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.confirmSaveDraft();
    expect(updateSubmissionSpy).toBeCalledTimes(1);
    expect(replace).toBeCalledTimes(1);
  });

  it('saveDraft will call createSubmission and push the route if there is a submission id and it is a duplicate', async () => {
    // override default implementation
    createSubmissionSpy.mockImplementationOnce(() => {
      return {
        data: {
          id: '123',
        },
      };
    });
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({
      push,
    }));

    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        isDuplicate: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.confirmSaveDraft();
    expect(createSubmissionSpy).toBeCalledTimes(1);
    expect(push).toBeCalledTimes(1);
  });

  it('saveDraft will addNotification if an error occurs', async () => {
    // override default implementations
    createSubmissionSpy.mockImplementationOnce(() => {
      return {
        data: {
          id: '123',
        },
      };
    });
    updateSubmissionSpy.mockImplementationOnce(() => {
      throw new Error();
    });
    const replace = vi.fn();

    useRouter.mockImplementationOnce(() => ({
      currentRoute: ref({
        query: '',
      }),
      replace,
    }));

    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
        isDuplicate: false,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    addNotificationSpy.mockReset();

    await wrapper.vm.confirmSaveDraft();
    expect(createSubmissionSpy).toBeCalledTimes(0);
    expect(updateSubmissionSpy).toBeCalledTimes(1);
    expect(replace).toBeCalledTimes(0);
    expect(addNotificationSpy).toBeCalledTimes(1);
  });

  it('onFormRender will set loading to false if it is loading', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
        isDuplicate: false,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.isLoading = true;
    wrapper.vm.onFormRender();
    expect(wrapper.vm.isLoading).toBeFalsy();
  });

  it('onSubmitButton will alert if it the form is a preview', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
        isDuplicate: false,
        preview: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    alertSpy.mockImplementationOnce(() => {});

    wrapper.vm.onSubmitButton({ instance: { parent: { root: '' } } });

    expect(alertSpy).toBeCalledTimes(1);
  });

  it.each([
    [true, true, true],
    [true, false, false],
    [false, true, false],
  ])(
    'bulk upload on %s and drafts on %s offers bulk upload: %s',
    async (bulkUpload, drafts, offered) => {
      const wrapper = shallowMount(FormViewer, {
        props: { formId: formId, displayTitle: true },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.isFormScheduleExpired = false;
      wrapper.vm.form.allowSubmitterToUploadFile = bulkUpload;
      wrapper.vm.form.enableSubmitterDraft = drafts;
      await nextTick();

      expect(
        wrapper
          .findComponent(FormViewerActions)
          .props('allowSubmitterToUploadFile')
      ).toBe(offered);
    }
  );

  it('onSubmitButton will show the submitConfirmDialog if enableSubmitterDraft is enabled', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
        isDuplicate: false,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    alertSpy.mockImplementationOnce(() => {});

    wrapper.vm.form.enableSubmitterDraft = true;

    wrapper.vm.onSubmitButton({
      instance: {
        parent: {
          root: {
            form: {
              action: 'something',
            },
          },
        },
      },
    });

    expect(wrapper.vm.showSubmitConfirmDialog).toBeTruthy();
  });

  it('continueSubmit will set confirmSubmit to true and showSubmitConfirmDialog to false', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
        isDuplicate: false,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.continueSubmit();

    expect(wrapper.vm.confirmSubmit).toBeTruthy();
    expect(wrapper.vm.showSubmitConfirmDialog).toBeFalsy();
  });

  describe('onBeforeSubmit', async () => {
    it('if preview, it will just increment reRenderFormIo', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
          preview: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.reRenderFormIo = 0;

      const next = vi.fn();

      await wrapper.vm.onBeforeSubmit({}, next);

      expect(wrapper.vm.reRenderFormIo).toEqual(1);
    });
    it('if enableSubmitterDraft is disabled, it will just call next', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.form.enableSubmitterDraft = false;

      const next = vi.fn();

      await wrapper.vm.onBeforeSubmit({}, next);

      expect(next).toBeCalledTimes(1);
    });
    it('if enableSubmitterDraft is enabled, it will reRenderFormIo if confirmSubmit is false', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.form.enableSubmitterDraft = true;
      wrapper.vm.reRenderFormIo = 0;

      const next = vi.fn();

      vi.useFakeTimers();
      await wrapper.vm.onBeforeSubmit({}, next);
      expect(next).toBeCalledTimes(0);
      expect(wrapper.vm.reRenderFormIo).toEqual(1);
      vi.useRealTimers();
    });
    it('if enableSubmitterDraft is enabled, it will call next if confirmSubmit is true', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.form.enableSubmitterDraft = true;
      wrapper.vm.reRenderFormIo = 0;
      wrapper.vm.confirmSubmit = true;
      wrapper.vm.showSubmitConfirmDialog = true;

      const next = vi.fn();

      vi.useFakeTimers();
      wrapper.vm.onBeforeSubmit({}, next);
      vi.advanceTimersByTime(500);
      wrapper.vm.showSubmitConfirmDialog = false;
      await nextTick();
      expect(next).toBeCalledTimes(1);
      expect(wrapper.vm.reRenderFormIo).toEqual(0);
      expect(wrapper.vm.confirmSubmit).toBeFalsy();
      vi.useRealTimers();
    });
  });

  describe('doSubmit', () => {
    it('if it is not a duplicate it will set the submissionRecord to the responses data submission', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
          isDuplicate: false,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      await wrapper.vm.doSubmit({
        data: {
          lateEntry: false,
        },
      });

      expect(wrapper.vm.submissionRecord).toEqual({ testKey: 'testValue' });
    });
    it('if status code 200 or 201 is not in the response, it will throw an error', async () => {
      // override default implementation
      updateSubmissionSpy.mockImplementationOnce(() => {
        return {
          status: 500,
          data: {
            submission: {},
          },
        };
      });
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
          isDuplicate: false,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      const errMsg = await wrapper.vm.doSubmit({
        data: {
          lateEntry: false,
        },
      });

      expect(errMsg).toEqual('trans.formViewer.errMsg');
    });

    it('blocks submission when form schedule is expired and late submissions not allowed', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
          isDuplicate: false,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.isFormScheduleExpired = true;
      wrapper.vm.isLateSubmissionAllowed = false;
      wrapper.vm.form = {
        schedule: {
          message: 'Form has expired',
        },
      };

      addNotificationSpy.mockReset();

      const errMsg = await wrapper.vm.doSubmit({
        data: {
          lateEntry: false,
        },
      });

      expect(errMsg).toEqual('Form has expired');
      expect(addNotificationSpy).toBeCalledTimes(1);
      expect(addNotificationSpy).toBeCalledWith({
        text: 'Form has expired',
        consoleError: 'Submission blocked: Form has expired',
      });
      expect(updateSubmissionSpy).toBeCalledTimes(0);
    });

    it('allows submission when form schedule is expired but late submissions allowed', async () => {
      updateSubmissionSpy.mockImplementationOnce(() => {
        return {
          status: 200,
          data: {
            submission: { testKey: 'testValue' },
          },
        };
      });

      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
          isDuplicate: false,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.isFormScheduleExpired = true;
      wrapper.vm.isLateSubmissionAllowed = true;

      const errMsg = await wrapper.vm.doSubmit({
        data: {
          lateEntry: false,
        },
      });

      expect(errMsg).toBeUndefined();
      expect(updateSubmissionSpy).toBeCalledTimes(1);
    });

    it('allows submission normally when form schedule is not expired', async () => {
      updateSubmissionSpy.mockImplementationOnce(() => {
        return {
          status: 200,
          data: {
            submission: { testKey: 'testValue' },
          },
        };
      });

      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
          isDuplicate: false,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.isFormScheduleExpired = false;
      wrapper.vm.isLateSubmissionAllowed = false;

      const errMsg = await wrapper.vm.doSubmit({
        data: {
          lateEntry: false,
        },
      });

      expect(errMsg).toBeUndefined();
      expect(updateSubmissionSpy).toBeCalledTimes(1);
    });

    it('renders FormViewerActions when expired and read-only', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId,
          submissionId: '123',
          readOnly: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.isFormScheduleExpired = true;
      wrapper.vm.isLateSubmissionAllowed = false;

      await wrapper.vm.$nextTick();

      expect(wrapper.findComponent({ name: 'Form' }).exists()).toBe(true);
    });

    it('does not render FormViewerActions when expired and editable', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId,
          submissionId: '123',
          readOnly: false,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.isFormScheduleExpired = true;
      wrapper.vm.isLateSubmissionAllowed = false;

      await wrapper.vm.$nextTick();

      expect(wrapper.findComponent({ name: 'Form' }).exists()).toBe(false);
    });
  });

  it('extractSubmissionData returns response.data when submissionId exists and isDuplicate is true', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
        isDuplicate: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    const response = {
      data: { id: 'submission-123', testKey: 'testValue' },
    };

    const result = wrapper.vm.extractSubmissionData(response);

    expect(result).toEqual({ id: 'submission-123', testKey: 'testValue' });
  });

  it('extractSubmissionData returns response.data.submission when submissionId exists and isDuplicate is false', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
        isDuplicate: false,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    const response = {
      data: {
        submission: { id: 'submission-123', testKey: 'testValue' },
      },
    };

    const result = wrapper.vm.extractSubmissionData(response);

    expect(result).toEqual({ id: 'submission-123', testKey: 'testValue' });
  });

  it('extractSubmissionData returns response.data when submissionId is null/undefined', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    const response = {
      data: { id: 'submission-123', testKey: 'testValue' },
    };

    const result = wrapper.vm.extractSubmissionData(response);

    expect(result).toEqual({ id: 'submission-123', testKey: 'testValue' });
  });

  it('extractErrorMessage returns schedule expiration message when error.response.status is 403', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.form = {
      schedule: {
        message: 'Form has expired',
      },
    };

    const error = {
      response: {
        status: 403,
        data: {
          detail: 'Schedule expired detail',
        },
      },
    };

    const result = wrapper.vm.extractErrorMessage(error);

    expect(result).toEqual('Schedule expired detail');
  });

  it('extractErrorMessage returns formScheduleExpireMessage when error.response.status is 403 and no detail/message', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.form = {
      schedule: {
        message: 'Form has expired',
      },
    };

    const error = {
      response: {
        status: 403,
        data: {},
      },
    };

    const result = wrapper.vm.extractErrorMessage(error);

    expect(result).toEqual('Form has expired');
  });

  it('extractErrorMessage returns error.response.data.detail when it exists', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    const error = {
      response: {
        status: 500,
        data: {
          detail: 'Error detail message',
        },
      },
    };

    const result = wrapper.vm.extractErrorMessage(error);

    expect(result).toEqual('Error detail message');
  });

  it('extractErrorMessage returns error.response.data.message when detail does not exist', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    const error = {
      response: {
        status: 500,
        data: {
          message: 'Error message',
        },
      },
    };

    const result = wrapper.vm.extractErrorMessage(error);

    expect(result).toEqual('Error message');
  });

  it('extractErrorMessage returns default error message translation when none of the above exist', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    const error = {
      response: {
        status: 500,
        data: {},
      },
    };

    const result = wrapper.vm.extractErrorMessage(error);

    expect(result).toEqual('trans.formViewer.errMsg');
  });

  describe('onSubmit', () => {
    it('creates one record when submit events overlap and while redirecting', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: { formId },
        global: {
          provide: { setWideLayout: vi.fn() },
          plugins: [pinia],
          stubs: STUBS,
        },
      });
      await flushPromises();
      wrapper.vm.isFormScheduleExpired = false;

      let resolveSave;
      createSubmissionSpy.mockImplementationOnce(
        () => new Promise((resolve) => (resolveSave = resolve))
      );
      const emit = vi.fn();
      wrapper.vm.currentForm = { events: { emit } };
      const submission = { data: {} };

      const firstSubmit = wrapper.vm.onSubmit(submission);
      await wrapper.vm.onSubmit(submission);
      expect(createSubmissionSpy).toHaveBeenCalledTimes(1);

      resolveSave({ status: 201, data: { id: 'saved-submission' } });
      await firstSubmit;
      await wrapper.vm.onSubmit(submission);

      expect(createSubmissionSpy).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith('formio.submitDone');
    });

    it('if preview, it will alert and set confirmSubmit to false', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
          preview: true,
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.reRenderFormIo = 0;

      alertSpy.mockImplementationOnce(() => {});

      await wrapper.vm.onSubmit({});

      expect(alertSpy).toBeCalledTimes(1);
      expect(wrapper.vm.confirmSubmit).toBeFalsy();
    });
    it('if there are no errors it will call the currentForm.events.emit function', async () => {
      // override default implementation
      updateSubmissionSpy.mockImplementationOnce(() => {
        return {
          status: 200,
          data: {
            submission: { testKey: 'testValue' },
          },
        };
      });
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      const emit = vi.fn();

      wrapper.vm.currentForm = {
        events: {
          emit: emit,
        },
      };
      await wrapper.vm.onSubmit({
        data: {
          lateEntry: false,
        },
      });

      expect(emit).toBeCalledTimes(1);
    });
    it('if there are errors it will addNotification', async () => {
      // override default implementation
      updateSubmissionSpy.mockImplementationOnce(() => {
        return {
          status: 500,
          data: {
            submission: { testKey: 'testValue' },
          },
        };
      });
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      addNotificationSpy.mockReset();

      await wrapper.vm.onSubmit({
        data: {
          lateEntry: false,
        },
      });

      expect(addNotificationSpy).toBeCalledTimes(1);
    });

    it('shows a save error and allows the next submit to reach the submission service', async () => {
      // override default implementation
      updateSubmissionSpy.mockImplementationOnce(() => {
        return {
          status: 500,
          data: {
            submission: { testKey: 'testValue' },
          },
        };
      });
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      wrapper.vm.reRenderFormIo = 0;
      const emit = vi.fn();

      wrapper.vm.currentForm = {
        events: {
          emit: emit,
        },
      };

      addNotificationSpy.mockReset();

      const submission = {
        data: {
          lateEntry: false,
        },
      };
      await wrapper.vm.onSubmit(submission);

      expect(updateSubmissionSpy).toHaveBeenCalledTimes(1);
      expect(wrapper.vm.reRenderFormIo).toEqual(1);
      expect(addNotificationSpy).toBeCalledTimes(1);
      expect(emit).toBeCalledTimes(0);

      await wrapper.vm.onSubmit(submission);

      expect(updateSubmissionSpy).toHaveBeenCalledTimes(2);
      expect(emit).toHaveBeenCalledExactlyOnceWith('formio.submitDone');
    });

    it('allows the next submit to reach the submission service after verification is cancelled', async () => {
      const wrapper = shallowMount(FormViewer, {
        props: { formId },
        global: {
          provide: { setWideLayout: vi.fn() },
          plugins: [pinia],
          stubs: { ...STUBS, VDialog: true },
        },
      });
      await flushPromises();
      wrapper.vm.form = {
        id: formId,
        identityProviders: [{ code: 'bceid-basic' }],
      };
      wrapper.vm.isFormScheduleExpired = false;
      const emit = vi.fn();
      wrapper.vm.currentForm = { events: { emit } };
      createSubmissionSpy.mockRejectedValueOnce({
        response: { status: 403, data: { code: 'TURNSTILE_REQUIRED' } },
      });
      const submission = { data: {} };

      const firstSubmit = wrapper.vm.onSubmit(submission);
      await flushPromises();
      expect(wrapper.vm.showVerification).toBe(true);

      wrapper.vm.resolveVerification(false);
      await firstSubmit;
      expect(createSubmissionSpy).toHaveBeenCalledTimes(1);
      expect(emit).not.toHaveBeenCalled();

      await wrapper.vm.onSubmit(submission);

      expect(createSubmissionSpy).toHaveBeenCalledTimes(2);
      expect(emit).toHaveBeenCalledExactlyOnceWith('formio.submitDone');
    });

    it('emits submitDone event when doSubmit succeeds', async () => {
      // override default implementation
      updateSubmissionSpy.mockImplementationOnce(() => {
        return {
          status: 200,
          data: {
            submission: { testKey: 'testValue' },
          },
        };
      });
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId: formId,
          submissionId: '123',
        },
        global: {
          provide: {
            setWideLayout: vi.fn(),
          },
          plugins: [pinia],
          stubs: STUBS,
        },
      });

      await flushPromises();

      const emit = vi.fn();

      wrapper.vm.currentForm = {
        events: {
          emit: emit,
        },
      };

      await wrapper.vm.onSubmit({
        data: {
          lateEntry: false,
        },
      });

      expect(emit).toBeCalledTimes(1);
      expect(emit).toBeCalledWith('formio.submitDone');
    });
  });

  it('onSubmitDone will emit submission-updated if staffEditMode is true', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
        staffEditMode: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.onSubmitDone();

    expect(wrapper.emitted()).toHaveProperty('submission-updated');
  });

  it('onSubmitDone will push to router if staffEditMode is false', async () => {
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({
      push,
    }));
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
        staffEditMode: false,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.onSubmitDone();

    expect(push).toBeCalledTimes(1);
  });

  it('onCustomEvent will just make an alert right now', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.onCustomEvent({ type: 'custom' });

    expect(alertSpy).toBeCalledTimes(1);
  });

  it('leaveThisPage will push to router if saveDraftState is 0 or if there is a bulkFile value', async () => {
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({
      push,
    }));
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.saveDraftState = 0;

    wrapper.vm.leaveThisPage();

    expect(push).toBeCalledTimes(1);
    push.mockReset();

    wrapper.vm.saveDraftState = 1;
    wrapper.vm.bulkFile = true;

    wrapper.vm.leaveThisPage();

    expect(push).toBeCalledTimes(1);
    push.mockReset();

    wrapper.vm.saveDraftState = 1;
    wrapper.vm.bulkFile = false;

    wrapper.vm.leaveThisPage();

    expect(push).toBeCalledTimes(0);
    expect(wrapper.vm.bulkFile).toBeTruthy();
  });

  it('yes will call saveDraftFromModal', async () => {
    // override default implementation
    updateSubmissionSpy.mockImplementationOnce(() => {});
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.yes();

    expect(updateSubmissionSpy).toBeCalledTimes(1);
  });

  it('no will call leaveThisPage', async () => {
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({
      push,
    }));
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.no();

    expect(push).toBeCalledTimes(1);
  });

  it('showdoYouWantToSaveTheDraftModalForSwitch will set doYouWantToSaveTheDraft to true if the form had data entered and showModal is true', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.formDataEntered = true;
    wrapper.vm.showModal = true;

    wrapper.vm.showdoYouWantToSaveTheDraftModalForSwitch();

    expect(wrapper.vm.doYouWantToSaveTheDraft).toBeTruthy();

    wrapper.vm.formDataEntered = false;
    wrapper.vm.showModal = false;
    wrapper.vm.doYouWantToSaveTheDraft = false;

    wrapper.vm.showdoYouWantToSaveTheDraftModalForSwitch();
    expect(wrapper.vm.doYouWantToSaveTheDraft).toBeFalsy();
    // leaveThisPage will just toggle bulkFile
    expect(wrapper.vm.bulkFile).toBeTruthy();
  });

  it('showdoYouWantToSaveTheDraftModal will set doYouWantToSaveTheDraft to true it is not a bulk upload, if (submissionId is not undefined or the form had data entered) and enableSubmitterDraft is enabled', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: undefined,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.showModal = true;
    wrapper.vm.form.enableSubmitterDraft = true;

    wrapper.vm.showdoYouWantToSaveTheDraftModal();

    expect(wrapper.vm.doYouWantToSaveTheDraft).toBeTruthy();
  });

  it('showdoYouWantToSaveTheDraftModal will call leaveThisPage otherwise', async () => {
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({
      push,
    }));
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: undefined,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.showModal = false;
    wrapper.vm.form.enableSubmitterDraft = true;

    wrapper.vm.showdoYouWantToSaveTheDraftModal();

    expect(wrapper.vm.doYouWantToSaveTheDraft).toBeFalsy();
    expect(push).toBeCalledTimes(1);
  });

  it('showdoYouWantToSaveTheDraftModal will call leaveThisPage if bulkFile is enabled', async () => {
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({
      push,
    }));
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: undefined,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.bulkFile = true;

    wrapper.vm.showdoYouWantToSaveTheDraftModal();

    expect(wrapper.vm.doYouWantToSaveTheDraft).toBeFalsy();
    expect(push).toBeCalledTimes(1);
  });

  it('switchView will call showdoYouWantToSaveTheDraftModalForSwitch and does not toggle bulkFile if bulkFile is false', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.formDataEntered = true;
    wrapper.vm.showModal = true;
    wrapper.vm.bulkFile = false;

    wrapper.vm.switchView();

    expect(wrapper.vm.bulkFile).toBeFalsy();
  });

  it('switchView will call toggle bulkFile if bulkFile is true', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.formDataEntered = false;
    wrapper.vm.showModal = false;
    wrapper.vm.bulkFile = true;

    wrapper.vm.switchView();

    expect(wrapper.vm.bulkFile).toBeFalsy();
  });

  it('saveDraftFromModalNow will call sendSubmission and then leaveThisPage', async () => {
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({
      push,
    }));
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    addNotificationSpy.mockReset();

    await wrapper.vm.saveDraftFromModalNow();

    expect(updateSubmissionSpy).toBeCalledTimes(1);
    expect(addNotificationSpy).toBeCalledTimes(0);
  });

  it('saveDraftFromModalNow will call addNotification if an error occurs', async () => {
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({
      push,
    }));
    // override default implementation
    updateSubmissionSpy.mockImplementationOnce(() => {
      throw new Error();
    });
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    addNotificationSpy.mockReset();

    await wrapper.vm.saveDraftFromModalNow();

    expect(updateSubmissionSpy).toBeCalledTimes(1);
    expect(addNotificationSpy).toBeCalledTimes(1);
  });

  it('saveDraftFromModal will call saveDraftFromModalNow if there is an event', async () => {
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({
      push,
    }));
    // override default implementation
    updateSubmissionSpy.mockImplementationOnce(() => {
      throw new Error();
    });
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    addNotificationSpy.mockReset();

    wrapper.vm.saveDraftFromModal({});

    expect(updateSubmissionSpy).toBeCalledTimes(1);
    expect(addNotificationSpy).toBeCalledTimes(0);
  });

  it('saveDraftFromModal will call leaveThisPage if there is no event', async () => {
    const push = vi.fn();
    useRouter.mockImplementationOnce(() => ({
      push,
    }));
    // override default implementation
    updateSubmissionSpy.mockImplementationOnce(() => {
      throw new Error();
    });
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    addNotificationSpy.mockReset();

    wrapper.vm.bulkFile = true;

    wrapper.vm.saveDraftFromModal();

    expect(updateSubmissionSpy).toBeCalledTimes(0);
    expect(addNotificationSpy).toBeCalledTimes(0);
    expect(push).toBeCalledTimes(1);
  });

  it('closeBulkYesOrNo sets doYouWantToSaveTheDraft to false', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    wrapper.vm.doYouWantToSaveTheDraft = true;

    wrapper.vm.closeBulkYesOrNo();

    expect(wrapper.vm.doYouWantToSaveTheDraft).toBeFalsy();
  });

  it('beforeWindowUnload calls the events preventDefault and sets returnValue to an empty string if preview is disabled and it is not read only', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    const preventDefault = vi.fn();

    wrapper.vm.beforeWindowUnload({
      preventDefault: preventDefault,
      returnValue: 'return some value',
    });

    expect(preventDefault).toBeCalledTimes(1);
  });

  it('deleteFile will call fileServices deleteFile', async () => {
    const deleteFileSpy = vi.spyOn(fileService, 'deleteFile');
    deleteFileSpy.mockImplementation(() => {});
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.deleteFile('asdf');
    expect(deleteFileSpy).toBeCalledWith(undefined);
    await wrapper.vm.deleteFile({ id: '123' });
    expect(deleteFileSpy).toBeCalledWith('123');
    await wrapper.vm.deleteFile({ data: { id: '123' } });
    expect(deleteFileSpy).toBeCalledWith('123');
  });

  it('getFile will call form stores downloadFile for json', async () => {
    let createObjectURLSpy = vi.spyOn(window.URL, 'createObjectURL');
    createObjectURLSpy.mockImplementation((data) => data);
    downloadFileSpy.mockImplementationOnce(() => {
      formStore.downloadedFile = {
        headers: {
          'content-type': 'application/json',
          'content-disposition': 'attachment; filename="test.json"',
        },
        data: {
          testKey: 'testValue',
        },
      };
    });
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.getFile('asdf');
    expect(downloadFileSpy).toBeCalledTimes(1);
    expect(getDispositionSpy).toBeCalledTimes(1);
  });

  it('getFile will call form stores downloadFile for other file types', async () => {
    let createObjectURLSpy = vi.spyOn(window.URL, 'createObjectURL');
    createObjectURLSpy.mockImplementation((data) => data);
    downloadFileSpy.mockImplementationOnce(() => {
      formStore.downloadedFile = {
        headers: {
          'content-type': 'text/csv',
          'content-disposition': 'attachment; filename="test.csv"',
        },
        data: 'cell1,cell2,cell3',
      };
    });
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.getFile('asdf');
    expect(downloadFileSpy).toBeCalledTimes(1);
    expect(getDispositionSpy).toBeCalledTimes(1);
  });

  it('getFile will download json file as blob', async () => {
    const jsonBlob = new Blob([JSON.stringify({ testKey: 'testValue' })], {
      type: 'application/json',
    });

    const createObjectURLSpy = vi
      .spyOn(window.URL, 'createObjectURL')
      .mockReturnValue('blob:test-url');

    const revokeObjectURLSpy = vi
      .spyOn(window.URL, 'revokeObjectURL')
      .mockImplementation(() => {});

    downloadFileSpy.mockImplementationOnce(() => {
      formStore.downloadedFile = {
        headers: {
          'content-type': 'application/json',
          'content-disposition': 'attachment; filename="test.json"',
        },
        data: jsonBlob,
      };
    });

    const wrapper = shallowMount(FormViewer, {
      props: {
        formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.getFile('asdf');

    expect(downloadFileSpy).toBeCalledTimes(1);
    expect(downloadFileSpy).toHaveBeenCalledWith('asdf', expect.anything());

    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(createObjectURLSpy).toHaveBeenCalledWith(jsonBlob);

    expect(getDispositionSpy).toBeCalledTimes(1);
    expect(getDispositionSpy).toHaveBeenCalledWith(
      'attachment; filename="test.json"'
    );

    createObjectURLSpy.mockRestore();
    revokeObjectURLSpy.mockRestore();
  });

  it('uploadFile sends the formId prop and the submission being edited', async () => {
    const uploadFileSpy = vi.spyOn(fileService, 'uploadFile');
    uploadFileSpy.mockImplementation(() => {});
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: '123',
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.uploadFile('this is a file object');
    expect(uploadFileSpy).toBeCalledTimes(1);
    expect(uploadFileSpy).toBeCalledWith('this is a file object', expect.objectContaining({ formId, formSubmissionId: '123' }));
  });

  it('uploadFile sends the form loaded with the submission when there is no formId prop (staff edit)', async () => {
    getSubmissionSpy.mockImplementationOnce(() => ({
      data: {
        submission: { submission: { data: { submit: true } }, draft: false },
        form: { id: 'loaded-form-id', identityProviders: [{ code: IdentityMode.PUBLIC }] },
        version: { id: '123', schema: { components: [] }, version: 1 },
      },
    }));
    const uploadFileSpy = vi.spyOn(fileService, 'uploadFile');
    uploadFileSpy.mockImplementation(() => {});
    const wrapper = shallowMount(FormViewer, {
      props: {
        submissionId: 'sub-1',
        staffEditMode: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.uploadFile('this is a file object', { onUploadProgress: 'progress' });
    expect(getSubmissionSpy).toBeCalledWith('sub-1');
    expect(uploadFileSpy).toBeCalledWith(
      'this is a file object',
      expect.objectContaining({ formId: 'loaded-form-id', formSubmissionId: 'sub-1', onUploadProgress: 'progress' })
    );
  });

  it('uploadFile sends the formId prop in preview, not the loaded version row', async () => {
    readVersionSpy.mockImplementation(() => ({ data: { id: 'version-row-id', schema: { components: [] }, version: 1 } }));
    const uploadFileSpy = vi.spyOn(fileService, 'uploadFile');
    uploadFileSpy.mockImplementation(() => {});
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        versionId: 'version-row-id',
        preview: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.uploadFile('this is a file object');
    expect(readVersionSpy).toBeCalled();
    const config = uploadFileSpy.mock.calls[0][1];
    expect(config.formId).toBe(formId);
    expect(config).not.toHaveProperty('formSubmissionId');
  });

  it('uploadFile does not name the source submission when copying it', async () => {
    const uploadFileSpy = vi.spyOn(fileService, 'uploadFile');
    uploadFileSpy.mockImplementation(() => {});
    const wrapper = shallowMount(FormViewer, {
      props: {
        formId: formId,
        submissionId: 'source-submission',
        isDuplicate: true,
      },
      global: {
        provide: {
          setWideLayout: vi.fn(),
        },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    await wrapper.vm.uploadFile('this is a file object');
    const config = uploadFileSpy.mock.calls[0][1];
    expect(config.formId).toBe(formId);
    expect(config).not.toHaveProperty('formSubmissionId');
  });

  it('offline edit aborts cleanly when the schema cannot load, so Save cannot overwrite the queued entry', async () => {
    const entryId = 'entry-abc';
    const entry = {
      id: entryId,
      dedupKey: 'dk-1',
      formId,
      versionId: 'v-1',
      status: MockQueueStatus.PENDING,
      body: { draft: false, submission: { data: { field: 'value' } } },
      note: null,
    };
    mockOfflineQueue.entries.value = [entry];
    mockOfflineQueue.ensureLoaded.mockResolvedValue();
    mockOfflineQueue.beginEdit.mockClear();
    mockOfflineQueue.endEdit.mockClear();
    mockOfflineQueue.update.mockClear();

    // Enter edit mode for this entry, and give it a router.replace spy.
    useRoute.mockReturnValueOnce({ query: { editOffline: entryId, f: formId } });
    const replaceSpy = vi.fn();
    useRouter.mockReturnValueOnce({ push: vi.fn(), replace: replaceSpy });

    // Cache miss -> readVersion; simulate the offline fetch failing.
    readVersionSpy.mockReset();
    readVersionSpy.mockRejectedValue(new Error('Network Error'));

    const wrapper = shallowMount(FormViewer, {
      props: { formId, displayTitle: true },
      global: {
        provide: { setWideLayout: vi.fn() },
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    await flushPromises();

    // Edit state is fully unwound: the banner never renders, so its Save
    // (which would call offlineQueue.update with an empty submission) is
    // unreachable.
    expect(mockOfflineQueue.beginEdit).toHaveBeenCalledWith(entryId);
    expect(mockOfflineQueue.endEdit).toHaveBeenCalledWith(entryId);
    expect(wrapper.vm.editingEntry).toBeNull();
    expect(mockOfflineQueue.update).not.toHaveBeenCalled();

    // Routed back to a fresh form with the "unavailable" notice.
    expect(replaceSpy).toHaveBeenCalledWith({
      name: 'FormSubmit',
      query: { f: formId },
    });
    expect(addNotificationSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'trans.offlineSubmission.editEntryUnavailable',
      })
    );
  });

  it('sends a dedupKey on the online submit and reuses the same key when a lost response falls back to the offline queue', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: { formId, displayTitle: true },
      global: {
        provide: { setWideLayout: vi.fn() },
        plugins: [pinia],
        stubs: STUBS,
      },
    });
    await flushPromises();

    // Offline-capable form, new submission, currently online, schedule not expired.
    wrapper.vm.form = {
      id: formId,
      name: 'Form',
      enableOfflineSubmission: true,
      showSubmissionConfirmation: false,
    };
    wrapper.vm.isFormScheduleExpired = false;
    await nextTick();

    // The online create reaches the server but the response is lost (network error).
    const networkErr = Object.assign(new Error('Network Error'), {
      code: 'ERR_NETWORK',
    });
    createSubmissionSpy.mockReset();
    createSubmissionSpy.mockRejectedValueOnce(networkErr);
    mockOfflineQueue.enqueue.mockReset();
    mockOfflineQueue.enqueue.mockResolvedValueOnce({ id: 'e1', dedupKey: 'x' });

    await wrapper.vm.doSubmit({ data: {} });
    await flushPromises();

    // The online POST carried a Dedup-Key...
    expect(createSubmissionSpy).toHaveBeenCalledTimes(1);
    const sentKey = createSubmissionSpy.mock.calls[0][3]?.dedupKey;
    expect(sentKey).toBeTruthy();

    // ...and the offline fallback reused the SAME key, so the eventual drain replays
    // instead of creating a duplicate submission.
    expect(mockOfflineQueue.enqueue).toHaveBeenCalledTimes(1);
    expect(mockOfflineQueue.enqueue.mock.calls[0][0].dedupKey).toBe(sentKey);
  });

  it.each([false, true])(
    'retries a protected published-form load after verification (duplicate: %s)',
    async (isDuplicate) => {
      readPublishedSpy.mockReset();
      readPublishedSpy
        .mockRejectedValueOnce({
          response: { status: 403, data: { code: 'TURNSTILE_REQUIRED' } },
        })
        .mockResolvedValueOnce({
          data: { versions: [{ id: 'published', version: 1, schema: {} }] },
        });
      const wrapper = shallowMount(FormViewer, {
        props: {
          formId,
          isDuplicate,
          submissionId: isDuplicate ? 'original-submission' : undefined,
        },
        global: {
          provide: { setWideLayout: vi.fn() },
          plugins: [pinia],
          stubs: { ...STUBS, VDialog: true },
        },
      });

      await flushPromises();
      expect(wrapper.vm.showVerification).toBe(true);
      expect(readPublishedSpy).toHaveBeenCalledTimes(1);
      expect(getSubmissionSpy).not.toHaveBeenCalled();

      wrapper.vm.resolveVerification(true);
      await flushPromises();
      expect(readPublishedSpy).toHaveBeenNthCalledWith(2, formId);
      expect(getSubmissionSpy).toHaveBeenCalledTimes(isDuplicate ? 1 : 0);
      wrapper.unmount();
    }
  );

  it('retries a protected versioned form load after verification', async () => {
    const versionId = 'published-version';
    const schema = { components: [] };
    readVersionSpy
      .mockRejectedValueOnce({
        response: { status: 403, data: { code: 'TURNSTILE_REQUIRED' } },
      })
      .mockResolvedValueOnce({ data: { version: 1, schema } });
    const wrapper = shallowMount(FormViewer, {
      props: { formId, versionId },
      global: {
        provide: { setWideLayout: vi.fn() },
        plugins: [pinia],
        stubs: { ...STUBS, VDialog: true },
      },
    });

    await flushPromises();
    expect(wrapper.vm.showVerification).toBe(true);
    expect(readVersionSpy).toHaveBeenCalledTimes(1);

    wrapper.vm.resolveVerification(true);
    await flushPromises();
    expect(readVersionSpy).toHaveBeenNthCalledWith(2, formId, versionId);
    expect(wrapper.vm.formSchema).toEqual(schema);
    wrapper.unmount();
  });

  it('pauses a protected submission until renewed proof is confirmed', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: { formId, displayTitle: true },
      global: {
        provide: { setWideLayout: vi.fn() },
        plugins: [pinia],
        stubs: { ...STUBS, VDialog: true },
      },
    });
    await flushPromises();
    wrapper.vm.form = {
      id: formId,
      identityProviders: [{ code: 'bceid-basic' }],
    };
    wrapper.vm.isFormScheduleExpired = false;
    createSubmissionSpy.mockClear();
    createSubmissionSpy.mockRejectedValueOnce({
      response: { status: 403, data: { code: 'TURNSTILE_REQUIRED' } },
    });
    const data = { answer: 'saved answer', files: [{ id: 'file-id' }] };

    const pending = wrapper.vm.doSubmit({ data });
    await flushPromises();
    expect(wrapper.vm.showVerification).toBe(true);
    expect(createSubmissionSpy).toHaveBeenCalledTimes(1);

    wrapper.vm.resolveVerification(true);
    await pending;
    expect(createSubmissionSpy).toHaveBeenCalledTimes(2);
    expect(createSubmissionSpy.mock.calls[1]).toEqual(createSubmissionSpy.mock.calls[0]);
    expect(createSubmissionSpy.mock.calls[1][2].submission.data).toMatchObject(data);
    wrapper.unmount();
  });

  it('retries finalizing an existing draft after verification and preserves its payload', async () => {
    const wrapper = shallowMount(FormViewer, {
      props: { submissionId: 'saved-draft' },
      global: {
        provide: { setWideLayout: vi.fn() },
        plugins: [pinia],
        stubs: { ...STUBS, VDialog: true },
      },
    });
    await flushPromises();
    const sub = { data: { answer: 'saved answer', files: [{ id: 'file-id' }] } };
    const response = { status: 200 };
    updateSubmissionSpy.mockReset();
    updateSubmissionSpy.mockRejectedValueOnce({
      response: { status: 403, data: { code: 'TURNSTILE_REQUIRED' } },
    }).mockResolvedValueOnce(response);

    const pending = wrapper.vm.sendSubmission(false, sub);
    await flushPromises();
    expect(wrapper.vm.showVerification).toBe(true);
    expect(updateSubmissionSpy).toHaveBeenCalledTimes(1);
    wrapper.vm.resolveVerification(true);

    await expect(pending).resolves.toEqual(response);
    expect(updateSubmissionSpy).toHaveBeenNthCalledWith(2, 'saved-draft', { draft: false, submission: sub });
    wrapper.unmount();
  });
});
