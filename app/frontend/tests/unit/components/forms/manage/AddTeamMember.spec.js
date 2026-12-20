import { createTestingPinia } from '@pinia/testing';
import { setActivePinia } from 'pinia';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, vi } from 'vitest';

import AddTeamMember from '~/components/forms/manage/AddTeamMember.vue';
import { useAuthStore } from '~/store/auth';
import { useIdpStore } from '~/store/identityProviders';
import { FormRoleCodes, AppPermissions } from '~/utils/constants';
import userService from '~/services/userService';

const IDIR = {
  active: true,
  login: true,
  code: 'idir',
  display: 'IDIR',
  extra: {},
  idp: 'idir',
  permissions: [
    AppPermissions.VIEWS_FORM_STEPPER,
    AppPermissions.VIEWS_ADMIN,
    AppPermissions.VIEWS_FILE_DOWNLOAD,
    AppPermissions.VIEWS_FORM_EMAILS,
    AppPermissions.VIEWS_FORM_EXPORT,
    AppPermissions.VIEWS_FORM_MANAGE,
    AppPermissions.VIEWS_FORM_PREVIEW,
    AppPermissions.VIEWS_FORM_SUBMISSIONS,
    AppPermissions.VIEWS_FORM_TEAMS,
    AppPermissions.VIEWS_FORM_VIEW,
    AppPermissions.VIEWS_USER_SUBMISSIONS,
  ],
  primary: true,
  roles: [
    FormRoleCodes.OWNER,
    FormRoleCodes.TEAM_MANAGER,
    FormRoleCodes.FORM_DESIGNER,
    FormRoleCodes.SUBMISSION_APPROVER,
    FormRoleCodes.SUBMISSION_REVIEWER,
    FormRoleCodes.FORM_SUBMITTER,
  ],
  tokenmap: {
    idp: 'identity_provider',
    email: 'email',
    fullName: 'name',
    lastName: 'family_name',
    username: 'idir_username',
    firstName: 'given_name',
    idpUserId: 'idir_user_guid',
    keycloakId: 'idir_user_guid',
  },
};

const BCEIDBASIC = {
  active: true,
  login: true,
  code: 'bceid-basic',
  display: 'Basic BCeID',
  extra: {
    addTeamMemberSearch: {
      email: {
        exact: true,
        message: 'trans.manageSubmissionUsers.exactBCEIDSearch',
      },
      text: {
        message: 'trans.manageSubmissionUsers.searchInputLength',
        minLength: 4,
      },
    },
    userSearch: {
      detail: 'Could not retrieve BCeID users. Invalid options provided.',
      filters: [
        {
          name: 'filterIdpUserId',
          param: 'idpUserId',
          required: 0,
        },
        {
          name: 'filterIdpCode',
          param: 'idpCode',
          required: 0,
        },
        {
          name: 'filterUsername',
          param: 'username',
          exact: true,
          required: 2,
          caseSensitive: false,
        },
        {
          name: 'filterFullName',
          param: 'fullName',
          required: 0,
        },
        {
          name: 'filterFirstName',
          param: 'firstName',
          required: 0,
        },
        {
          name: 'filterLastName',
          param: 'lastName',
          required: 0,
        },
        {
          name: 'filterEmail',
          exact: true,
          param: 'email',
          required: 2,
          caseSensitive: false,
        },
        {
          name: 'filterSearch',
          param: 'search',
          required: 0,
        },
      ],
    },
  },
  idp: 'bceidbasic',
  permissions: [AppPermissions.VIEWS_USER_SUBMISSIONS],
  primary: false,
  roles: [FormRoleCodes.FORM_SUBMITTER],
  tokenmap: {
    idp: 'identity_provider',
    email: 'email',
    fullName: 'name',
    lastName: null,
    username: 'bceid_username',
    firstName: null,
    idpUserId: 'bceid_user_guid',
    keycloakId: 'bceid_user_guid',
  },
};

const BCEIDBUSINESS = {
  active: true,
  login: true,
  code: 'bceid-business',
  display: 'Business BCeID',
  extra: {
    addTeamMemberSearch: {
      email: {
        exact: true,
        message: 'trans.manageSubmissionUsers.exactBCEIDSearch',
      },
      text: {
        message: 'trans.manageSubmissionUsers.searchInputLength',
        minLength: 4,
      },
    },
    formAccessSettings: 'idim',
    userSearch: {
      detail: 'Could not retrieve BCeID users. Invalid options provided.',
      filters: [
        {
          name: 'filterIdpUserId',
          param: 'idpUserId',
          required: 0,
        },
        {
          name: 'filterIdpCode',
          param: 'idpCode',
          required: 0,
        },
        {
          name: 'filterUsername',
          param: 'username',
          exact: true,
          required: 2,
          caseSensitive: false,
        },
        {
          name: 'filterFullName',
          param: 'fullName',
          required: 0,
        },
        {
          name: 'filterFirstName',
          param: 'firstName',
          required: 0,
        },
        {
          name: 'filterLastName',
          param: 'lastName',
          required: 0,
        },
        {
          name: 'filterEmail',
          exact: true,
          param: 'email',
          required: 2,
          caseSensitive: false,
        },
        {
          name: 'filterSearch',
          param: 'search',
          required: 0,
        },
      ],
    },
  },
  idp: 'bceidbusiness',
  permissions: [
    AppPermissions.VIEWS_FORM_EXPORT,
    AppPermissions.VIEWS_FORM_MANAGE,
    AppPermissions.VIEWS_FORM_SUBMISSIONS,
    AppPermissions.VIEWS_FORM_TEAMS,
    AppPermissions.VIEWS_FORM_VIEW,
    AppPermissions.VIEWS_USER_SUBMISSIONS,
  ],
  primary: false,
  roles: [
    FormRoleCodes.TEAM_MANAGER,
    FormRoleCodes.SUBMISSION_REVIEWER,
    FormRoleCodes.FORM_SUBMITTER,
    FormRoleCodes.SUBMISSION_APPROVER,
  ],
  tokenmap: {
    idp: 'identity_provider',
    email: 'email',
    fullName: 'name',
    lastName: null,
    username: 'bceid_username',
    firstName: null,
    idpUserId: 'bceid_user_guid',
    keycloakId: 'bceid_user_guid',
  },
};

const PUBLIC = {
  active: true,
  login: false,
  code: 'public',
  display: 'Public',
  extra: {},
  idp: 'public',
  permissions: [],
  primary: false,
  roles: null,
  tokenmap: null,
};

const STUBS = {
  VTooltip: {
    name: 'VTooltip',
    template: '<div class="v-tooltip-stub"><slot /></div>',
  },
  VBtn: {
    name: 'VBtn',
    template: '<div class="v-btn-stub"><slot /></div>',
  },
  VIcon: {
    name: 'VIcon',
    template: '<div class="v-icon-stub"><slot /></div>',
  },
};

describe('AddTeamMember.vue', () => {
  const formId = '123-456';
  const exampleUser = {
    fullName: 'FULL NAME',
  };

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('shows the add new member button if the button has not been clicked', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    wrapper.vm.selectedIdp = IDIR.code;
    await flushPromises();

    expect(wrapper.text()).toContain('trans.addTeamMember.addNewMember');
  });

  it('shows the add team member modal', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: STUBS,
      },
    });

    wrapper.vm.addingUsers = true;

    await flushPromises();

    const idirInput = wrapper.find('[aria-label="IDIR"]');
    expect(idirInput).not.toBeNull();
    expect(idirInput.element.value).toBe(IDIR.code);
    const bceidBasicInput = wrapper.find('[aria-label="Basic BCeID"]');
    expect(bceidBasicInput).not.toBeNull();
    expect(bceidBasicInput.element.value).toBe(BCEIDBASIC.code);
    const bceidBusinessInput = wrapper.find('[aria-label="Business BCeID"]');
    expect(bceidBusinessInput).not.toBeNull();
    expect(bceidBusinessInput.element.value).toBe(BCEIDBUSINESS.code);
  });

  it('idir should show all roles', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = IDIR.code;

    await flushPromises();

    Object.values(FormRoleCodes).forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });
  });

  it('basic bceid should show only form_submitter role', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBASIC.code;

    await flushPromises();

    [FormRoleCodes.FORM_SUBMITTER].forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    [
      FormRoleCodes.OWNER,
      FormRoleCodes.SUBMISSION_REVIEWER,
      FormRoleCodes.TEAM_MANAGER,
      FormRoleCodes.FORM_DESIGNER,
    ].forEach((frc) => {
      expect(wrapper.text()).not.toContain(frc);
    });
  });

  it('business bceid should show only form_submitter, submission_reviewer, team_manager roles', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBUSINESS.code;

    await flushPromises();

    [
      FormRoleCodes.FORM_SUBMITTER,
      FormRoleCodes.SUBMISSION_REVIEWER,
      FormRoleCodes.TEAM_MANAGER,
    ].forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    [FormRoleCodes.OWNER, FormRoleCodes.FORM_DESIGNER].forEach((frc) => {
      expect(wrapper.text()).not.toContain(frc);
    });
  });

  it('changing idp from idir to bceid basic should only show form submitter role', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = IDIR.code;

    await flushPromises();

    Object.values(FormRoleCodes).forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBASIC.code;

    await flushPromises();

    [FormRoleCodes.FORM_SUBMITTER].forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    [
      FormRoleCodes.OWNER,
      FormRoleCodes.SUBMISSION_REVIEWER,
      FormRoleCodes.TEAM_MANAGER,
      FormRoleCodes.FORM_DESIGNER,
    ].forEach((frc) => {
      expect(wrapper.text()).not.toContain(frc);
    });
  });

  it('changing idp from idir to bceid business should only show form submitter, submission reviewer, team manager roles', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = IDIR.code;

    await flushPromises();

    Object.values(FormRoleCodes).forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBUSINESS.code;

    await flushPromises();

    [
      FormRoleCodes.FORM_SUBMITTER,
      FormRoleCodes.SUBMISSION_REVIEWER,
      FormRoleCodes.TEAM_MANAGER,
    ].forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    [FormRoleCodes.OWNER, FormRoleCodes.FORM_DESIGNER].forEach((frc) => {
      expect(wrapper.text()).not.toContain(frc);
    });
  });

  it('changing idp from bceid business or basic to idir should show all roles', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBASIC.code;

    await flushPromises();

    [FormRoleCodes.FORM_SUBMITTER].forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    [
      FormRoleCodes.OWNER,
      FormRoleCodes.SUBMISSION_REVIEWER,
      FormRoleCodes.TEAM_MANAGER,
      FormRoleCodes.FORM_DESIGNER,
    ].forEach((frc) => {
      expect(wrapper.text()).not.toContain(frc);
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = IDIR.code;

    await flushPromises();

    Object.values(FormRoleCodes).forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBUSINESS.code;

    await flushPromises();

    [
      FormRoleCodes.FORM_SUBMITTER,
      FormRoleCodes.SUBMISSION_REVIEWER,
      FormRoleCodes.TEAM_MANAGER,
    ].forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    [FormRoleCodes.OWNER, FormRoleCodes.FORM_DESIGNER].forEach((frc) => {
      expect(wrapper.text()).not.toContain(frc);
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = IDIR.code;

    await flushPromises();

    Object.values(FormRoleCodes).forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });
  });

  it('changing idp from bceid business to basic should show only form submitter role', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBUSINESS.code;

    await flushPromises();

    [
      FormRoleCodes.FORM_SUBMITTER,
      FormRoleCodes.SUBMISSION_REVIEWER,
      FormRoleCodes.TEAM_MANAGER,
    ].forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    [FormRoleCodes.OWNER, FormRoleCodes.FORM_DESIGNER].forEach((frc) => {
      expect(wrapper.text()).not.toContain(frc);
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBASIC.code;

    await flushPromises();

    [FormRoleCodes.FORM_SUBMITTER].forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    [
      FormRoleCodes.OWNER,
      FormRoleCodes.SUBMISSION_REVIEWER,
      FormRoleCodes.TEAM_MANAGER,
      FormRoleCodes.FORM_DESIGNER,
    ].forEach((frc) => {
      expect(wrapper.text()).not.toContain(frc);
    });
  });

  it('changing idp from bceid basic to business should show only form submitter, submission reviewer, team manager role', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBASIC.code;

    await flushPromises();

    [FormRoleCodes.FORM_SUBMITTER].forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    [
      FormRoleCodes.OWNER,
      FormRoleCodes.SUBMISSION_REVIEWER,
      FormRoleCodes.TEAM_MANAGER,
      FormRoleCodes.FORM_DESIGNER,
    ].forEach((frc) => {
      expect(wrapper.text()).not.toContain(frc);
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBUSINESS.code;

    await flushPromises();

    [
      FormRoleCodes.FORM_SUBMITTER,
      FormRoleCodes.SUBMISSION_REVIEWER,
      FormRoleCodes.TEAM_MANAGER,
    ].forEach((frc) => {
      expect(wrapper.text()).toContain(frc);
    });

    [FormRoleCodes.OWNER, FormRoleCodes.FORM_DESIGNER].forEach((frc) => {
      expect(wrapper.text()).not.toContain(frc);
    });
  });

  it('changing idp from bceid basic to business should clear the selected user and all selected roles', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBASIC.code;

    await flushPromises();

    wrapper.vm.model = exampleUser;
    wrapper.vm.selectedRoles = [FormRoleCodes.FORM_SUBMITTER];

    expect(wrapper.vm.model).toEqual(exampleUser);
    expect(wrapper.vm.selectedRoles).toEqual([FormRoleCodes.FORM_SUBMITTER]);

    wrapper.vm.selectedIdp = BCEIDBUSINESS.code;

    await flushPromises();

    expect(wrapper.vm.model).toBeNull();
    expect(wrapper.vm.selectedRoles).toEqual([]);
  });

  it('changing idp from bceid business to basic should clear the selected user and all selected roles', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBUSINESS.code;

    await flushPromises();

    wrapper.vm.model = exampleUser;
    wrapper.vm.selectedRoles = [FormRoleCodes.FORM_SUBMITTER];

    expect(wrapper.vm.model).toEqual(exampleUser);
    expect(wrapper.vm.selectedRoles).toEqual([FormRoleCodes.FORM_SUBMITTER]);

    wrapper.vm.selectedIdp = BCEIDBASIC.code;

    await flushPromises();

    expect(wrapper.vm.model).toBeNull();
    expect(wrapper.vm.selectedRoles).toEqual([]);
  });

  it('changing idp from bceid basic to idir should clear the selected user and all selected roles', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBASIC.code;

    await flushPromises();

    wrapper.vm.model = exampleUser;
    wrapper.vm.selectedRoles = [FormRoleCodes.FORM_SUBMITTER];

    expect(wrapper.vm.model).toEqual(exampleUser);
    expect(wrapper.vm.selectedRoles).toEqual([FormRoleCodes.FORM_SUBMITTER]);

    wrapper.vm.selectedIdp = IDIR.code;

    await flushPromises();

    expect(wrapper.vm.model).toBeNull();
    expect(wrapper.vm.selectedRoles).toEqual([]);
  });

  it('changing idp from bceid business to IDIR should clear the selected user and all selected roles', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = BCEIDBUSINESS.code;

    await flushPromises();

    wrapper.vm.model = exampleUser;
    wrapper.vm.selectedRoles = [FormRoleCodes.FORM_SUBMITTER];

    expect(wrapper.vm.model).toEqual(exampleUser);
    expect(wrapper.vm.selectedRoles).toEqual([FormRoleCodes.FORM_SUBMITTER]);

    wrapper.vm.addingUsers = true;
    wrapper.vm.selectedIdp = IDIR.code;

    await flushPromises();

    expect(wrapper.vm.model).toBeNull();
    expect(wrapper.vm.selectedRoles).toEqual([]);
  });

  it('filterObject will return true if the query text exists', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    let filteredObject = wrapper.vm.filterObject('', 'john', {
      full_name: 'john doe',
      email: 'email@email.com',
    });

    expect(filteredObject).toBeTruthy();

    filteredObject = wrapper.vm.filterObject('', 'test', {
      full_name: 'john doe',
      email: 'email@email.com',
    });

    expect(filteredObject).toBeFalsy();
  });

  it('filterObject will return true if the query text exists inside a nested object', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    let filteredObject = wrapper.vm.filterObject('', 'john', {
      name: {
        first: 'john',
        last: 'doe',
      },
      email: 'email@email.com',
    });

    expect(filteredObject).toBeTruthy();

    filteredObject = wrapper.vm.filterObject('', 'test', {
      name: {
        first: 'john',
        last: 'doe',
      },
      email: 'email@email.com',
    });

    expect(filteredObject).toBeFalsy();
  });

  it('save will fail if there are no selected roles', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.selectedRoles = [];

    wrapper.vm.save();

    expect(wrapper.vm.showError).toBeTruthy();
  });

  it('save will emit the new users to add', async () => {
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.addingUsers = true;
    wrapper.vm.model = 'john';
    wrapper.vm.selectedRoles = ['owner'];

    expect(wrapper.vm.addingUsers).toBeTruthy();
    wrapper.vm.save();
    expect(wrapper.emitted()).toHaveProperty('new-users');
    expect(wrapper.emitted()).toEqual({
      'new-users': [[['john'], ['owner']]],
    });
    expect(wrapper.vm.model).toEqual(null);
    expect(wrapper.vm.addingUsers).toBeFalsy();
  });

  it('search users will simply return if the input is the same as the model', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.model = 'johndoe';
    wrapper.vm.selectedIdp = BCEIDBASIC.code;
    await wrapper.vm.searchUsers('johndoe');
    expect(wrapper.vm.entries).toEqual([]);
  });

  it('search users will set the search parameters if there is no teamMembershipConfig', async () => {
    const getUsersSpy = vi.spyOn(userService, 'getUsers');

    getUsersSpy.mockImplementation((params) => {
      return {
        data: [params],
      };
    });
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];
    useAuthStore(pinia).identityProvider = { code: IDIR.code };

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.selectedIdp = IDIR.code;
    await wrapper.vm.searchUsers('johndoe');
    expect(wrapper.vm.entries[0].search).toEqual('johndoe');
  });

  it('search users needs 3 characters to search by part of a value', async () => {
    const getUsersSpy = vi.spyOn(userService, 'getUsers');
    getUsersSpy.mockReset();
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];
    useAuthStore(pinia).identityProvider = { code: IDIR.code };

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.selectedIdp = IDIR.code;
    wrapper.vm.entries = [exampleUser];
    await wrapper.vm.searchUsers('jo');

    expect(getUsersSpy).not.toHaveBeenCalled();
    expect(wrapper.vm.entries).toEqual([]);
  });

  it('search users asks other users for an exact email or username', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const getUsersSpy = vi.spyOn(userService, 'getUsers');
    getUsersSpy.mockReset();
    getUsersSpy.mockImplementation((params) => ({ data: [params] }));
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];
    useAuthStore(pinia).identityProvider = { code: BCEIDBASIC.code };

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.selectedIdp = IDIR.code;
    await flushPromises();
    expect(wrapper.vm.autocompleteLabel).toEqual(
      'trans.addTeamMember.enterExactUsername'
    );

    await wrapper.vm.searchUsers('jo');
    expect(getUsersSpy).not.toHaveBeenCalled();

    await wrapper.vm.searchUsers('johndoe');
    expect(getUsersSpy).toHaveBeenLastCalledWith({
      stale: false,
      idpCode: IDIR.code,
      username: 'johndoe',
    });

    await wrapper.vm.searchUsers('john@example.com');
    expect(getUsersSpy).toHaveBeenLastCalledWith({
      stale: false,
      idpCode: IDIR.code,
      email: 'john@example.com',
    });
  });

  it('search users should show a hint if the input is shorter than the idp config text min length', async () => {
    const getUsersSpy = vi.spyOn(userService, 'getUsers');
    getUsersSpy.mockReset();
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.selectedIdp = BCEIDBASIC.code;
    await flushPromises();
    wrapper.vm.entries = [exampleUser];
    await wrapper.vm.searchUsers('jon');
    expect(getUsersSpy).not.toHaveBeenCalled();
    expect(wrapper.vm.entries).toEqual([]);
    expect(wrapper.vm.searchHint).toEqual(
      'trans.manageSubmissionUsers.searchMinLength'
    );
  });

  describe('search order and hints', () => {
    const CANT_FIND = 'trans.addTeamMember.cantFindChefsUsers';
    let getUsersSpy;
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
      vi.spyOn(console, 'error').mockImplementation(() => {});
      getUsersSpy = vi.spyOn(userService, 'getUsers');
      getUsersSpy.mockReset();
      const pinia = createTestingPinia({ stubActions: false });
      setActivePinia(pinia);
      useIdpStore(pinia).providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];
      useAuthStore(pinia).identityProvider = { code: IDIR.code };
      wrapper = mount(AddTeamMember, {
        global: {
          plugins: [pinia],
          stubs: {
            VAutocomplete: {
              name: 'VAutocomplete',
              template: '<div class="no-data"><slot name="no-data" /></div>',
            },
          },
        },
      });
      wrapper.vm.addingUsers = true;
      await flushPromises();
    });

    it.each([
      ['answers', (search) => search.resolve({ data: [] })],
      ['fails', (search) => search.reject(new Error())],
    ])('keeps the latest results when an earlier search %s late', async (_name, finish) => {
      const first = laterSearch();
      const second = laterSearch();
      const searches = [
        wrapper.vm.searchUsers('smi'),
        wrapper.vm.searchUsers('smith'),
      ];

      second.resolve({ data: [exampleUser] });
      await searches[1];
      finish(first);
      await searches[0];

      expect(wrapper.vm.entries).toEqual([exampleUser]);
      expect(wrapper.vm.isLoading).toBe(false);
    });

    it('ignores an earlier search that fails', async () => {
      const first = laterSearch();
      const second = laterSearch();
      const searches = [
        wrapper.vm.searchUsers('smi'),
        wrapper.vm.searchUsers('smith'),
      ];

      first.reject(new Error());
      await searches[0];
      expect(wrapper.vm.isLoading).toBe(true);
      second.resolve({ data: [exampleUser] });
      await searches[1];

      expect(wrapper.vm.entries).toEqual([exampleUser]);
      expect(wrapper.vm.isLoading).toBe(false);
    });

    it.each([
      ['the input is cleared', () => wrapper.vm.searchUsers('')],
      ['the input is too short', () => wrapper.vm.searchUsers('sm')],
      ['the idp changes', () => (wrapper.vm.selectedIdp = BCEIDBASIC.code)],
    ])('ignores an earlier search once %s', async (_name, change) => {
      const first = laterSearch();
      const search = wrapper.vm.searchUsers('smith');

      change();
      await flushPromises();
      expect(wrapper.vm.isLoading).toBe(false);
      first.resolve({ data: [exampleUser] });
      await search;

      expect(wrapper.vm.entries).toEqual([]);
    });

    it('shows a hint in place of the not found message', async () => {
      getUsersSpy.mockResolvedValue({ data: [] });
      expect(wrapper.find('.no-data').html()).toContain(CANT_FIND);

      await wrapper.vm.searchUsers('sm');
      expect(wrapper.find('.no-data').text()).toBe(
        'trans.manageSubmissionUsers.searchMinLength'
      );

      await wrapper.vm.searchUsers('smith');
      expect(wrapper.find('.no-data').html()).toContain(CANT_FIND);

      await wrapper.vm.searchUsers('sm');
      wrapper.vm.selectedIdp = BCEIDBASIC.code;
      await flushPromises();
      expect(wrapper.find('.no-data').html()).toContain(CANT_FIND);
    });
  });

  it('search users should show a hint if there is an @ and it is a bad email but search otherwise', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const getUsersSpy = vi.spyOn(userService, 'getUsers');

    getUsersSpy.mockReset();
    getUsersSpy.mockImplementation((params) => {
      return {
        data: [params],
      };
    });
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.selectedIdp = BCEIDBASIC.code;
    await flushPromises();
    await wrapper.vm.searchUsers('email@email');
    expect(wrapper.vm.searchHint).toEqual(
      BCEIDBASIC.extra.addTeamMemberSearch.email.message
    );
    expect(getUsersSpy).not.toHaveBeenCalled();
    await wrapper.vm.searchUsers('email@email.com');
    expect(wrapper.vm.searchHint).toEqual('');
    expect(wrapper.vm.entries[0].email).toEqual('email@email.com');
  });

  it('search users should return the search value if it is valid', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const getUsersSpy = vi.spyOn(userService, 'getUsers');

    getUsersSpy.mockImplementation((params) => {
      return {
        data: [params],
      };
    });
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.selectedIdp = BCEIDBASIC.code;
    await flushPromises();
    await wrapper.vm.searchUsers('johndoe');
    expect(wrapper.vm.entries[0].username).toEqual('johndoe');
  });

  it('search users should return nothing if there is no input', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const getUsersSpy = vi.spyOn(userService, 'getUsers');

    getUsersSpy.mockImplementation((params) => {
      return {
        data: [params],
      };
    });
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.selectedIdp = BCEIDBASIC.code;
    await wrapper.vm.searchUsers('');
    expect(wrapper.vm.entries).toEqual([]);
  });

  it('clears timeout when unmounted', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const getUsersSpy = vi.spyOn(userService, 'getUsers');

    getUsersSpy.mockImplementation((params) => {
      return {
        data: [params],
      };
    });
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.unmount();

    expect(wrapper.vm.debounceTimer).toBeNull();
  });

  it('clears timeout if debounce timer is already set', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const getUsersSpy = vi.spyOn(userService, 'getUsers');

    getUsersSpy.mockImplementation((params) => {
      return {
        data: [params],
      };
    });
    const pinia = createTestingPinia({ stubActions: false });

    setActivePinia(pinia);
    const idpStore = useIdpStore(pinia);

    idpStore.providers = [IDIR, BCEIDBASIC, BCEIDBUSINESS, PUBLIC];

    const wrapper = mount(AddTeamMember, {
      props: {
        formId: formId,
      },
      global: {
        plugins: [pinia],
        stubs: {
          VTooltip: {
            name: 'VTooltip',
            template: '<div class="v-tooltip-stub"><slot /></div>',
          },
          VBtn: {
            name: 'VBtn',
            template: '<div class="v-btn-stub"><slot /></div>',
          },
          VIcon: {
            name: 'VIcon',
            template: '<div class="v-icon-stub"><slot /></div>',
          },
          VChipGroup: {
            name: 'VChipGroup',
            template: '<div class="v-chip-group-stub"><slot /></div>',
          },
          VChip: {
            name: 'VChip',
            template: '<div class="v-chip-stub"><slot /></div>',
          },
        },
      },
    });

    wrapper.vm.selectedIdp = IDIR.code;

    expect(wrapper.vm.debounceTimer).toBeNull();
    wrapper.vm.debounceSearch('this is some user');
    expect(wrapper.vm.debounceTimer).not.toBeNull();
    wrapper.vm.debounceTime = 1;
    wrapper.vm.debounceSearch('this is another user');
    expect(wrapper.vm.debounceTimer).not.toBeNull();

    vi.runAllTimersAsync();

    await flushPromises();
    expect(getUsersSpy).toBeCalledTimes(1);
  });
});
