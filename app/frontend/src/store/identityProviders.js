import { defineStore } from 'pinia';

const getOrder = (p) => (p.extra?.sortOrder ? p.extra.sortOrder : 100);

export const USER_SEARCH_MIN_LENGTH = 3;

const EXACT_USER_SEARCH = {
  text: {
    minLength: USER_SEARCH_MIN_LENGTH,
    message: 'trans.manageSubmissionUsers.exactEmailOrUsername',
  },
  email: {
    exact: true,
    message: 'trans.manageSubmissionUsers.exactEmailOrUsername',
  },
};

export const useIdpStore = defineStore('idps', {
  state: () => ({
    providers: null,
  }),
  getters: {
    loginButtons: (state) => {
      const result = [];
      if (state.providers) {
        for (const p of state.providers) {
          if (p.login) {
            result.push({
              code: p.code,
              display: p.display,
              hint: p.idp,
              order: getOrder(p),
            });
          }
        }
      }
      return result.sort((a, b) => a.order - b.order);
    },
    formAccessButtons: (state) => {
      const result = [];
      if (state.providers) {
        for (const p of state.providers) {
          if (p.login && !p.extra?.canonicalCode) {
            result.push({
              code: p.code,
              display: p.display,
              hint: p.idp,
              order: getOrder(p),
            });
          }
        }
      }
      return result.sort((a, b) => a.order - b.order);
    },
    loginIdpHints: (state) => {
      const result = [];
      if (state.providers) {
        for (const p of state.providers) {
          if (p.login) {
            result.push(p.idp);
          }
        }
      }
      return result;
    },
    primaryIdp: (state) => {
      let result = null;
      if (state.providers) {
        result = state.providers.find((x) => x.primary);
      }
      return result;
    },
    primaryIdpLoginHints: (state) => {
      if (!state.providers) return [];
      const primary = state.providers.find((x) => x.primary);
      if (!primary) return [];
      const canonicalCode = primary.extra?.canonicalCode || primary.code;
      return state.providers
        .filter(
          (p) =>
            p.login &&
            (p.code === canonicalCode ||
              p.extra?.canonicalCode === canonicalCode)
        )
        .map((p) => p.idp);
    },
    addTeamMemberButtons: (state) => {
      const result = [];
      if (state.providers) {
        for (const p of state.providers) {
          if (
            p.login &&
            !p.extra?.canonicalCode &&
            (p.primary || p.extra?.addTeamMemberSearch)
          ) {
            result.push({
              code: p.code,
              display: p.display,
              hint: p.idp,
              order: getOrder(p),
            });
          }
        }
      }
      return result.sort((a, b) => a.order - b.order);
    },
  },
  actions: {
    isPrimary(code) {
      if (code && this.providers) {
        return (
          this.providers.findIndex((x) => x.code === code && x.primary) > -1
        );
      }
      return false;
    },
    isValidIdpHint(hint) {
      if (hint && this.providers) {
        return this.providers.findIndex((x) => x.idp === hint) > -1;
      }
      return false;
    },
    hasFormAccessSettings(code, accessSettingsType) {
      let result = false;
      if (code && accessSettingsType && this.providers) {
        const idp = this.providers.find((x) => x.code === code);
        if (idp) {
          result = idp.extra?.formAccessSettings === accessSettingsType;
        }
      }
      return result;
    },
    teamMembershipSearch(code) {
      if (code && this.providers) {
        const idp = this.providers.find(
          (x) => x.code === code && x.extra?.addTeamMemberSearch
        );
        return idp ? idp.extra?.addTeamMemberSearch : null;
      }
      return null;
    },
    // Rules for searching users of the provider `code` when signed in with
    // `requesterCode`. Null when part of a name, email or username can be
    // searched, which only users of the primary provider can do.
    userSearchRules(code, requesterCode) {
      const rules = this.teamMembershipSearch(code);
      if (rules || this.isPrimary(requesterCode)) return rules;
      return EXACT_USER_SEARCH;
    },
    hasPermission(code, permission) {
      let result = false;
      if (code && permission && this.providers) {
        const idp = this.providers.find((x) => x.code === code);
        if (idp) {
          result = idp.permissions.includes(permission);
        }
      }
      return result;
    },
    listPermissions(code) {
      if (code && this.providers) {
        const idp = this.providers.find((x) => x.code === code);
        if (idp) {
          return idp.permissions;
        }
      }
      return undefined;
    },
    hasRole(code, role) {
      let result = false;
      if (code && role && this.providers) {
        const idp = this.providers.find((x) => x.code === code);
        if (idp) {
          result = idp.roles.includes(role);
        }
      }
      return result;
    },
    listRoles(code) {
      if (code && this.providers) {
        const idp = this.providers.find((x) => x.code === code);
        if (idp) {
          return idp.roles;
        }
      }
      return undefined;
    },
    // True when the provider for this login hint is treated as public for
    // file access (extra.restrictFileDownloads); the API returns 403 for its
    // users' file downloads.
    restrictsFileDownloads(hint) {
      if (hint && this.providers) {
        const idp = this.providers.find((x) => x.idp === hint);
        return idp?.extra?.restrictFileDownloads === true;
      }
      return false;
    },
    findByCode(code) {
      if (code && this.providers) {
        const idp = this.providers.find((x) => x.code === code);
        if (idp) {
          return {
            code: idp.extra?.canonicalCode || idp.code,
            display: idp.display,
            hint: idp.idp,
            order: getOrder(idp),
          };
        }
      }
      return undefined;
    },
    findByHint(hint) {
      if (hint && this.providers) {
        const idp = this.providers.find((x) => x.idp === hint);
        if (idp) {
          return {
            code: idp.extra?.canonicalCode || idp.code,
            display: idp.display,
            hint: idp.extra?.canonicalCode || idp.idp,
            order: getOrder(idp),
          };
        }
      }
      return undefined;
    },
    getTokenMapValue(hint, field, token) {
      if (hint && this.providers) {
        const idp = this.providers.find((x) => x.idp === hint);
        if (idp) {
          // now find this field...
          const tokenKey = idp.tokenmap[field];
          if (tokenKey) {
            return token[tokenKey];
          }
        }
      }
      return undefined;
    },
  },
});
