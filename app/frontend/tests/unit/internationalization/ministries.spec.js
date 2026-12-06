import { createTestingPinia } from '@pinia/testing';
import { flushPromises, mount, shallowMount } from '@vue/test-utils';
import { setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AdminAPIsTable from '~/components/admin/AdminAPIsTable.vue';
import FormMinistryProfile from '~/components/designer/profile/FormMinistryProfile.vue';
import instance, { i18n } from '~/internationalization';
import { useFormStore } from '~/store/form';
import { Ministries } from '~/utils/constants';

// The shared setup stubs vue-i18n. These specs need the real messages.
vi.unmock('vue-i18n');

const RETIRED = ['EBC', 'EMCR', 'INFR', 'LBR', 'MCM', 'OCIO', 'TACS'];
const UNKNOWN = 'ZZZZ';

describe('ministry names', () => {
  let pinia;

  beforeEach(() => {
    i18n.locale.value = 'en';
    pinia = createTestingPinia();
    setActivePinia(pinia);
  });

  it.each(i18n.availableLocales)('%s names every ministry', (locale) => {
    const ids = [...Ministries.map(({ id }) => id), ...RETIRED];
    const missing = ids.filter((id) => !i18n.te(`trans.ministries.${id}`, locale));

    expect(missing).toEqual([]);
  });

  it('does not offer retired ministries', () => {
    const ids = Ministries.map(({ id }) => id);

    expect(ids.filter((id) => RETIRED.includes(id))).toEqual([]);
  });

  describe('AdminAPIsTable', () => {
    it.each([
      ['en', 'AF', 'Agriculture'],
      ['en', 'LBR', 'Labour'],
      ['fr', 'LBR', 'Travail'],
      ['en', UNKNOWN, UNKNOWN],
    ])('in %s names %s as %s', async (locale, ministry, expected) => {
      i18n.locale.value = locale;
      const wrapper = shallowMount(AdminAPIsTable, {
        global: { plugins: [pinia, instance] },
      });
      await flushPromises();

      expect(wrapper.vm.getMinistryName({ ministry })).toBe(expected);
    });
  });

  describe('FormMinistryProfile', () => {
    function mountProfile(ministry) {
      useFormStore().form = { ministry };
      return mount(FormMinistryProfile, {
        global: { plugins: [pinia, instance] },
      });
    }

    function listedIds(wrapper) {
      return wrapper
        .findComponent({ name: 'VAutocomplete' })
        .props('items')
        .map(({ id }) => id);
    }

    it.each([
      ['AF', 'Agriculture'],
      ['LBR', 'Labour'],
      [UNKNOWN, UNKNOWN],
    ])('shows %s as %s', (ministry, expected) => {
      const wrapper = mountProfile(ministry);

      expect(wrapper.find('.v-autocomplete__selection').text()).toBe(expected);
    });

    it('lists a retired ministry only for a form that holds it', () => {
      expect(listedIds(mountProfile('LBR'))).toContain('LBR');
      expect(listedIds(mountProfile('LBR'))).not.toContain('MCM');
      expect(listedIds(mountProfile('AF'))).not.toContain('LBR');
      expect(listedIds(mountProfile(null))).toHaveLength(Ministries.length);
    });
  });
});
