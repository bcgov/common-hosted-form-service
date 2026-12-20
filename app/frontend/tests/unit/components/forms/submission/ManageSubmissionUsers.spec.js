import { flushPromises, mount, shallowMount } from '@vue/test-utils';
import { createTestingPinia } from '@pinia/testing';
import { setActivePinia } from 'pinia';
import { createRouter, createWebHistory } from 'vue-router';
import { beforeEach, expect, vi } from 'vitest';

import { rbacService, userService } from '~/services';
import getRouter from '~/router';
import ManageSubmissionUsers from '~/components/forms/submission/ManageSubmissionUsers.vue';
import { useAuthStore } from '~/store/auth';
import { useFormStore } from '~/store/form';
import { useNotificationStore } from '~/store/notification';
import { useIdpStore } from '~/store/identityProviders';
import { FormPermissions } from '~/utils/constants';
import { useAppStore } from '~/store/app';

const providers = require('../../../fixtures/identityProviders.json');

describe('ManageSubmissionUsers.vue', () => {
  const SUBMISSION_ID = '1111111111-1111-1111-111111111111';
  // mock out all the service calls that may be called in this component
  const getSubmissionUsersSpy = vi.spyOn(rbacService, 'getSubmissionUsers');
  const setSubmissionUserPermissionsSpy = vi.spyOn(
    rbacService,
    'setSubmissionUserPermissions'
  );
  const getUsersSpy = vi.spyOn(userService, 'getUsers');
  const router = createRouter({
    history: createWebHistory(),
    routes: getRouter().getRoutes(),
  });

  beforeEach(() => {
    // we need to reset and give a base implementation
    // without a base implementation we could see Error: connect ECONNREFUSED 127.0.0.1:3000
    // messages in the logs as it tries to make a call to non-running host
    getSubmissionUsersSpy.mockReset();
    setSubmissionUserPermissionsSpy.mockReset();
    getUsersSpy.mockReset();
    getSubmissionUsersSpy.mockImplementation(() => ({ data: [] }));
    setSubmissionUserPermissionsSpy.mockImplementation(() => ({ data: [] }));
    getUsersSpy.mockImplementation(() => ({ data: [] }));
  });

  afterAll(() => {
    // restore all the call spies.
    getSubmissionUsersSpy.mockRestore();
    setSubmissionUserPermissionsSpy.mockRestore();
    getUsersSpy.mockRestore();
  });

  it('renders', () => {
    const pinia = createTestingPinia({ stubActions: false });
    setActivePinia(pinia);
    const formStore = useFormStore(pinia);
    useAppStore(pinia);

    formStore.form.name = 'myForm';
    getSubmissionUsersSpy.mockImplementation(() => ({ data: [] }));
    const wrapper = mount(ManageSubmissionUsers, {
      props: {
        isDraft: false,
        submissionId: SUBMISSION_ID,
        formId: '123',
      },
      global: {
        plugins: [router, pinia],
        stubs: {
          BaseDialog: true,
          VDialog: {
            name: 'VDialog',
            template: '<div class="v-dialog-stub"><slot /></div>',
          },
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
        },
      },
    });

    expect(wrapper.text()).toContain(
      'trans.manageSubmissionUsers.manageTeamMembers'
    );
  });

  it('autocompleteLabel returns exactEmailOrUsername if the selected idp is not the primary, requiredField otherwise', async () => {
    const pinia = createTestingPinia({ stubActions: false });
    const idpStore = useIdpStore(pinia);
    setActivePinia(pinia);
    idpStore.providers = providers;
    useAuthStore(pinia).identityProvider = { code: 'idir' };
    const wrapper = shallowMount(ManageSubmissionUsers, {
      props: {
        isDraft: false,
        submissionId: SUBMISSION_ID,
        formId: '123',
      },
      global: {
        plugins: [router, pinia],
      },
    });

    wrapper.vm.selectedIdp = null;
    await flushPromises();
    // default is null selectedIdp
    expect(wrapper.vm.autocompleteLabel).toEqual(
      'trans.manageSubmissionUsers.exactEmailOrUsername'
    );
    wrapper.vm.selectedIdp = 'idir';
    await flushPromises();
    expect(wrapper.vm.autocompleteLabel).toEqual(
      'trans.manageSubmissionUsers.requiredField'
    );
  });

  it('autocompleteLabel asks other users for an exact email or username', async () => {
    const pinia = createTestingPinia({ stubActions: false });
    const idpStore = useIdpStore(pinia);
    setActivePinia(pinia);
    idpStore.providers = providers;
    useAuthStore(pinia).identityProvider = { code: 'bceid-basic' };
    const wrapper = shallowMount(ManageSubmissionUsers, {
      props: {
        isDraft: false,
        submissionId: SUBMISSION_ID,
        formId: '123',
      },
      global: {
        plugins: [router, pinia],
      },
    });

    wrapper.vm.selectedIdp = 'idir';
    await flushPromises();
    expect(wrapper.vm.autocompleteLabel).toEqual(
      'trans.manageSubmissionUsers.exactEmailOrUsername'
    );
  });

  it('onChangeUserSearchInput searches other users by exact email or username', async () => {
    const pinia = createTestingPinia({ stubActions: false });
    const idpStore = useIdpStore(pinia);
    setActivePinia(pinia);
    idpStore.providers = providers;
    useAuthStore(pinia).identityProvider = { code: 'bceid-basic' };
    const wrapper = shallowMount(ManageSubmissionUsers, {
      props: {
        isDraft: false,
        submissionId: SUBMISSION_ID,
        formId: '123',
      },
      global: {
        plugins: [router, pinia],
      },
    });
    wrapper.vm.selectedIdp = 'idir';
    await flushPromises();
    getUsersSpy.mockImplementation(async () => ({ data: [] }));

    await wrapper.vm.onChangeUserSearchInput('ab');
    await wrapper.vm.onChangeUserSearchInput('jsmith');
    await wrapper.vm.onChangeUserSearchInput('j.smith@example.com');

    expect(getUsersSpy).toHaveBeenCalledTimes(2);
    expect(getUsersSpy).toHaveBeenCalledWith({
      idpCode: 'idir',
      username: 'jsmith',
    });
    expect(getUsersSpy).toHaveBeenCalledWith({
      idpCode: 'idir',
      email: 'j.smith@example.com',
    });
  });

  it('onChangeUserSearchInput needs 3 characters to search by part of a value', async () => {
    const pinia = createTestingPinia({ stubActions: false });
    const idpStore = useIdpStore(pinia);
    setActivePinia(pinia);
    idpStore.providers = providers;
    useAuthStore(pinia).identityProvider = { code: 'idir' };
    const wrapper = shallowMount(ManageSubmissionUsers, {
      props: {
        isDraft: false,
        submissionId: SUBMISSION_ID,
        formId: '123',
      },
      global: {
        plugins: [router, pinia],
      },
    });
    wrapper.vm.selectedIdp = 'idir';
    await flushPromises();
    wrapper.vm.userSearchResults = ['old'];

    await wrapper.vm.onChangeUserSearchInput('ab');

    expect(getUsersSpy).not.toHaveBeenCalled();
    expect(wrapper.vm.userSearchResults).toEqual([]);
  });

  it('onChangeSelectedIdp does nothing if idp did not change, otherwise resets userSearchResults', () => {
    const wrapper = shallowMount(ManageSubmissionUsers, {
      props: {
        isDraft: false,
        submissionId: SUBMISSION_ID,
        formId: '123',
      },
      global: {
        plugins: [router],
      },
    });

    wrapper.vm.userSearchResults = ['we put something in here'];
    // nothing changes if we don't change the idp
    wrapper.vm.onChangeSelectedIdp('idir', 'idir');
    expect(wrapper.vm.userSearchResults).toEqual(['we put something in here']);
    // should reset userSearchResults if idp is changed
    wrapper.vm.onChangeSelectedIdp('idir', 'bceid-basic');
    expect(wrapper.vm.userSearchResults).toEqual([]);
  });

  it('onChangeUserSearchInput should get the userSearchResults', async () => {
    const pinia = createTestingPinia({ stubActions: false });
    const idpStore = useIdpStore(pinia);
    setActivePinia(pinia);
    idpStore.providers = providers;
    useAuthStore(pinia).identityProvider = { code: 'idir' };
    const wrapper = shallowMount(ManageSubmissionUsers, {
      props: {
        isDraft: false,
        submissionId: SUBMISSION_ID,
        formId: '123',
      },
      global: {
        plugins: [router, pinia],
      },
    });

    // no input returns nothing
    wrapper.vm.onChangeUserSearchInput();
    expect(wrapper.vm.userSearchResults).toEqual([]);

    // errors should be caught and swallowed, no results
    getUsersSpy.mockImplementationOnce(async () => {
      throw new Error();
    });
    wrapper.vm.onChangeUserSearchInput('search');
    expect(wrapper.vm.userSearchResults).toEqual([]);

    await flushPromises();

    getUsersSpy.mockReset();
    getUsersSpy.mockImplementation(async () => {
      return {
        data: ['something'],
      };
    });
    wrapper.vm.onChangeUserSearchInput('search');
    expect(wrapper.vm.userSearchResults).toEqual([]);

    // idir means no teamMembershipConfig, getUsers should be called with just the search
    wrapper.vm.onChangeUserSearchInput('search');
    expect(getUsersSpy).toHaveBeenCalledWith({
      idpCode: 'idir',
      search: 'search',
    });
    getUsersSpy.mockReset();

    // bceid has search input length and exact search for email
    wrapper.vm.selectedIdp = 'bceid-basic';

    // should throw an error if search input is shorter than the min length specified by teamMebershipConfig
    getUsersSpy.mockImplementationOnce(async () => {
      throw new Error();
    });
    wrapper.vm.onChangeUserSearchInput('jon');
    expect(wrapper.vm.userSearchResults).toEqual([]);
    getUsersSpy.mockReset();

    // should throw an error if search input is not a valid email specified by teamMebershipConfig
    getUsersSpy.mockImplementationOnce(async () => {
      throw new Error();
    });
    wrapper.vm.onChangeUserSearchInput('john@email.');
    expect(wrapper.vm.userSearchResults).toEqual([]);
    getUsersSpy.mockReset();

    // should return email in the params if it is a valid email
    getUsersSpy.mockImplementationOnce(() => ({ data: [] }));
    wrapper.vm.onChangeUserSearchInput('john@email.com');
    expect(getUsersSpy).toHaveBeenCalledWith({
      idpCode: 'bceid-basic',
      email: 'john@email.com',
    });
    getUsersSpy.mockReset();

    // should return username in the params if it is a valid username
    getUsersSpy.mockImplementationOnce(() => ({ data: [] }));
    wrapper.vm.onChangeUserSearchInput('johndoe');
    expect(getUsersSpy).toHaveBeenCalledWith({
      idpCode: 'bceid-basic',
      username: 'johndoe',
    });
    getUsersSpy.mockReset();
  });

  describe('search order and hints', () => {
    const NOT_FOUND = 'trans.manageSubmissionUsers.userNotFoundErrMsg';
    const user = { id: '1', fullName: 'Jane Smith' };
    let wrapper;

    // A search that answers when told to.
    const laterSearch = () => {
      let answer;
      getUsersSpy.mockReturnValueOnce(
        new Promise((resolve, reject) => (answer = { resolve, reject }))
      );
      return answer;
    };

    beforeEach(async () => {
      const pinia = createTestingPinia({ stubActions: false });
      setActivePinia(pinia);
      useIdpStore(pinia).providers = providers;
      useAuthStore(pinia).identityProvider = { code: 'idir' };
      const slot = { template: '<div><slot /></div>' };
      wrapper = mount(ManageSubmissionUsers, {
        props: { isDraft: true, submissionId: SUBMISSION_ID, formId: '123' },
        global: {
          plugins: [router, pinia],
          stubs: {
            BaseDialog: true,
            VDialog: slot,
            VTooltip: slot,
            VAutocomplete: {
              template: '<div class="no-data"><slot name="no-data" /></div>',
            },
          },
        },
      });
      wrapper.vm.selectedIdp = 'idir';
      await flushPromises();
    });

    it.each([
      ['answers', (search) => search.resolve({ data: [] })],
      ['fails', (search) => search.reject(new Error())],
    ])('keeps the latest results when an earlier search %s late', async (_name, finish) => {
      const first = laterSearch();
      const second = laterSearch();
      const searches = [
        wrapper.vm.onChangeUserSearchInput('smi'),
        wrapper.vm.onChangeUserSearchInput('smith'),
      ];

      second.resolve({ data: [user] });
      await searches[1];
      finish(first);
      await searches[0];

      expect(wrapper.vm.userSearchResults).toEqual([user]);
      expect(wrapper.vm.isLoadingDropdown).toBe(false);
    });

    it('ignores an earlier search that fails', async () => {
      const first = laterSearch();
      const second = laterSearch();
      const searches = [
        wrapper.vm.onChangeUserSearchInput('smi'),
        wrapper.vm.onChangeUserSearchInput('smith'),
      ];

      first.reject(new Error());
      await searches[0];
      expect(wrapper.vm.isLoadingDropdown).toBe(true);
      second.resolve({ data: [user] });
      await searches[1];

      expect(wrapper.vm.userSearchResults).toEqual([user]);
      expect(wrapper.vm.isLoadingDropdown).toBe(false);
    });

    it.each([
      ['the input is cleared', () => wrapper.vm.onChangeUserSearchInput('')],
      ['the input is too short', () => wrapper.vm.onChangeUserSearchInput('sm')],
      ['the idp changes', () => (wrapper.vm.selectedIdp = 'bceid-basic')],
    ])('ignores an earlier search once %s', async (_name, change) => {
      const first = laterSearch();
      const search = wrapper.vm.onChangeUserSearchInput('smith');

      change();
      await flushPromises();
      expect(wrapper.vm.isLoadingDropdown).toBe(false);
      first.resolve({ data: [user] });
      await search;

      expect(wrapper.vm.userSearchResults).toEqual([]);
    });

    it('shows a hint in place of the not found message', async () => {
      expect(wrapper.find('.no-data').html()).toContain(NOT_FOUND);

      await wrapper.vm.onChangeUserSearchInput('sm');
      expect(wrapper.find('.no-data').text()).toBe(
        'trans.manageSubmissionUsers.searchMinLength'
      );

      await wrapper.vm.onChangeUserSearchInput('smith');
      expect(wrapper.find('.no-data').html()).toContain(NOT_FOUND);
    });

    it.each([
      ['jon', 'trans.manageSubmissionUsers.searchMinLength'],
      ['john@email.', 'trans.manageSubmissionUsers.exactBCEIDSearch'],
    ])('shows the rule of the idp for %s', async (input, message) => {
      wrapper.vm.selectedIdp = 'bceid-basic';
      await flushPromises();

      await wrapper.vm.onChangeUserSearchInput(input);

      expect(getUsersSpy).not.toHaveBeenCalled();
      expect(wrapper.find('.no-data').text()).toBe(message);
    });
  });

  it('addUser will add user if they are not on the team otherwise addNotification', async () => {
    const pinia = createTestingPinia({ stubActions: false });
    const notificationStore = useNotificationStore(pinia);
    setActivePinia(pinia);
    const addNotificationSpy = vi
      .spyOn(notificationStore, 'addNotification')
      .mockImplementation(() => {});
    const wrapper = shallowMount(ManageSubmissionUsers, {
      props: {
        isDraft: false,
        submissionId: SUBMISSION_ID,
        formId: '123',
      },
      global: {
        plugins: [router, pinia],
      },
    });

    // if the user is already on the team, it should addNotification as an error
    wrapper.vm.userSearchSelection = {
      id: 1,
    };
    wrapper.vm.formSubmissionUsers = [{ id: 1 }];
    await wrapper.vm.addUser();
    expect(addNotificationSpy).toHaveBeenCalledTimes(1);

    // otherwise it should try to call modifyPermissions
    wrapper.vm.userSearchSelection = {
      id: 1,
      email: 'john@email.com',
    };
    wrapper.vm.formSubmissionUsers = [];
    await wrapper.vm.addUser();

    expect(setSubmissionUserPermissionsSpy).toHaveBeenCalledTimes(1);
    expect(setSubmissionUserPermissionsSpy).toHaveBeenCalledWith(
      {
        permissions: [
          FormPermissions.SUBMISSION_UPDATE,
          FormPermissions.SUBMISSION_READ,
        ],
      },
      { formSubmissionId: SUBMISSION_ID, userId: 1 }
    );

    wrapper.vm.userToDelete = { id: 1, email: 'john@email.com' };
    await wrapper.vm.modifyPermissions(1, []);

    expect(setSubmissionUserPermissionsSpy).toHaveBeenLastCalledWith(
      { permissions: [] },
      { formSubmissionId: SUBMISSION_ID, userId: 1 }
    );
  });

  it.each([
    [true, 1],
    [false, 0],
  ])(
    'addUser checks the user by id when sharing is limited to the team (%s)',
    async (isMember, saves) => {
      const pinia = createTestingPinia({ stubActions: false });
      setActivePinia(pinia);
      useFormStore(pinia).form = {
        name: 'myForm',
        enableTeamMemberDraftShare: true,
      };
      const addNotificationSpy = vi
        .spyOn(useNotificationStore(pinia), 'addNotification')
        .mockImplementation(() => {});
      const isAssignedSpy = vi
        .spyOn(rbacService, 'isUserAssignedToFormTeams')
        .mockResolvedValue({ data: isMember });
      const wrapper = shallowMount(ManageSubmissionUsers, {
        props: {
          isDraft: true,
          submissionId: SUBMISSION_ID,
          formId: '123',
        },
        global: {
          plugins: [router, pinia],
        },
      });

      wrapper.vm.userSearchSelection = { id: 1, email: null };
      await wrapper.vm.addUser();

      expect(isAssignedSpy).toHaveBeenCalledWith({ formId: '123', userId: 1 });
      expect(setSubmissionUserPermissionsSpy).toHaveBeenCalledTimes(saves);
      expect(addNotificationSpy).toHaveBeenCalledTimes(1);
      isAssignedSpy.mockRestore();
    }
  );

  it('modifyPermissions will give a success message depending on permissions length', async () => {
    const pinia = createTestingPinia({ stubActions: false });
    const notificationStore = useNotificationStore(pinia);
    setActivePinia(pinia);
    const wrapper = shallowMount(ManageSubmissionUsers, {
      props: {
        isDraft: false,
        submissionId: SUBMISSION_ID,
        formId: '123',
      },
      global: {
        plugins: [router, pinia],
      },
    });

    await flushPromises();

    const addNotificationSpy = vi
      .spyOn(notificationStore, 'addNotification')
      .mockImplementation(() => {});

    // if an error occurs, a notification should be given
    setSubmissionUserPermissionsSpy.mockImplementation(() => {
      throw new Error();
    });
    await wrapper.vm.modifyPermissions('123', [
      FormPermissions.SUBMISSION_UPDATE,
    ]);
    expect(addNotificationSpy).toHaveBeenCalledTimes(1);
    expect(addNotificationSpy).toHaveBeenCalledWith({
      consoleError: 'trans.manageSubmissionUsers.updateUserErrMsg',
      text: 'trans.manageSubmissionUsers.updateUserErrMsg',
    });
    addNotificationSpy.mockReset();
    setSubmissionUserPermissionsSpy.mockReset();

    setSubmissionUserPermissionsSpy.mockImplementation(async () => {
      return {
        data: [
          {
            userId: 'userId',
            user: {
              email: 'email',
              fullName: 'fullName',
              username: 'username',
            },
            permissions: [FormPermissions.SUBMISSION_CREATE],
          },
        ],
      };
    });
    // we're adding permissions to a user
    wrapper.vm.userSearchSelection = {
      email: 'john@email.com',
    };
    await wrapper.vm.modifyPermissions('123', [
      FormPermissions.SUBMISSION_UPDATE,
    ]);
    expect(addNotificationSpy).toHaveBeenCalledWith({
      color: 'success',
      icon: 'mdi:mdi-check-circle',
      text: 'trans.manageSubmissionUsers.sentInviteEmailTo john@email.com',
      type: 'success',
    });
  });

  it('removeUser should set userToDelete to the selected user and show the delete dialog', () => {
    const wrapper = shallowMount(ManageSubmissionUsers, {
      props: {
        isDraft: false,
        submissionId: SUBMISSION_ID,
        formId: '123',
      },
      global: {
        plugins: [router],
      },
    });

    expect(wrapper.vm.userToDelete).toEqual({});
    expect(wrapper.vm.showDeleteDialog).toBeFalsy();

    wrapper.vm.removeUser({ id: '123' });

    expect(wrapper.vm.userToDelete).toEqual({ id: '123' });
    expect(wrapper.vm.showDeleteDialog).toBeTruthy();
  });
});
