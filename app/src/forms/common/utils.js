const config = require('config');
const falsey = require('falsey');
const clone = require('lodash/clone');
const _ = require('lodash');
const { Regex } = require('./constants');

// CHEFS file ids are UUIDs, as stored in file_storage.id
const FILE_ID = new RegExp(Regex.UUID);

// A '..' segment with encoded characters.
const PARENT_SEGMENT = /(?:\/|%2f|%5c)(?:\.|%2e){2}(?:\/|%2f|%5c|;|%3b|$)/i;

const setupMount = (type, app, routeConfig) => {
  const basePath = `/${type}`;

  if (routeConfig && typeof routeConfig === 'object' && routeConfig.mainRouter) {
    const { mainRouter, subRouters } = routeConfig;

    const dispatcherRouter = require('express').Router();

    // mount sub-routers with specific path patterns first
    // this ensures that they intercept requests before mainRouter's generic /:formId pattern
    if (subRouters && Array.isArray(subRouters)) {
      for (const { router, patterns } of subRouters) {
        // only passes through to this router if path matches patterns
        dispatcherRouter.use((req, res, next) => {
          // extract the next path segment
          const remainingPath = req.path; // relative to basePath

          // check if any pattern matches the next path segment or standalone routes
          const matchesPattern = patterns.some((pattern) => remainingPath.includes(`/${pattern}`) || remainingPath.includes(pattern));

          if (matchesPattern) {
            // request should go to this sub-router
            return router(req, res, next);
          }

          // continue checking other sub-routers or eventually the main router
          next();
        });
      }
    }

    dispatcherRouter.use(mainRouter);

    app.use(basePath, dispatcherRouter);

    return basePath;
  }

  // array of routers for non-form modules
  if (Array.isArray(routeConfig)) {
    for (let r of routeConfig) {
      app.use(basePath, r);
    }
  } else {
    app.use(basePath, routeConfig);
  }

  return basePath;
};

/**
 * Gets the base url used when providing links to the application, such as in
 * emails that are sent out by the application. Handles both localhost and
 * deployed versions of the application, in the form:
 *  - http://localhost:5173/app (localhost development including port)
 *  - https://chefs-dev.apps.silver.devops.gov.bc.ca/pr-1234 (pr deployment)
 *  - https://chefs-dev.apps.silver.devops.gov.bc.ca/app (non-prod deployment)
 *  - https://submit.digital.gov.bc.ca/app (vanity url deployment)
 * @returns a string containing the base url
 */
const getBaseUrl = () => {
  let protocol = 'https';
  let host = process.env.SERVER_HOST;

  if (!host) {
    let port = config.has('frontend.localhostPort') ? config.get('frontend.localhostPort') : 5173;
    protocol = 'http';
    host = `localhost:${port}`;
  }

  const basePath = config.get('frontend.basePath');

  return `${protocol}://${host}${basePath}`;
};

const typeUtils = {
  isInt: (x) => {
    if (isNaN(x)) {
      return false;
    }
    const num = parseFloat(x);
    // use modulus to determine if it is an int
    return num % 1 === 0;
  },
  isNumeric: (x) => {
    return Object.prototype.toString.call(x) === '[object Number]';
  },
  isString: (x) => {
    return Object.prototype.toString.call(x) === '[object String]';
  },
  isBoolean: (x) => {
    return Object.prototype.toString.call(x) === '[object Boolean]';
  },
  isObject: (x) => {
    return Object.prototype.toString.call(x) === '[object Object]';
  },
  isNil: (x) => {
    return x == null;
  },
  isDate: (x) => {
    var d = new Date(x);
    return !isNaN(d.valueOf());
  },
};

const queryUtils = {
  defaultActiveOnly: (params) => {
    if (!params) {
      params = {};
    }
    let active = true;
    if (!typeUtils.isNil(params.active)) {
      // if caller hasn't explicitly set active, then force to active = true, do not return "deleted" forms.
      active = !falsey(params.active);
    }
    params.active = active;
    return params;
  },
};

const periodType = {
  Daily: { name: 'Daily', value: 1, regex: 'days' },
  Weekly: { name: 'Weekly', value: 7, regex: 'days' },
  BiWeekly: { name: 'Bi-weekly', value: 14, regex: 'days' },
  Monthly: { name: 'Monthly', value: 1, regex: 'months' },
  Quaterly: { name: 'Quaterly', value: 3, regex: 'months' },
  SemiAnnually: { name: 'Semi-Annually', value: 6, regex: 'months' },
  Annually: { name: 'Annually', value: 1, regex: 'years' },
};
const flattenComponents = (components, includeAll) => {
  const flattened = [];
  eachComponent(
    components,
    (component, path) => {
      flattened.push(path);
    },
    includeAll
  );
  return flattened.flatMap((path) => path);
};

const eachComponent = (components, fn, includeAll, path, parent, inRecursion) => {
  if (!components) return;
  path = path || '';
  if (inRecursion) {
    if (components.noRecurse) {
      delete components.noRecurse;
      return;
    }
    components.noRecurse = true;
  }
  components.forEach((component) => {
    if (!component) {
      return;
    }

    const hasColumns = component.columns && Array.isArray(component.columns);
    const hasRows = component.rows && Array.isArray(component.rows);
    const hasComps = component.components && Array.isArray(component.components);
    let noRecurse = false;
    const newPath = component.key ? (path ? `${path}.${component.key}` : component.key) : '';

    // Keep track of parent references.
    if (parent) {
      // Ensure we don't create infinite JSON structures.
      component.parent = clone(parent);
      delete component.parent.components;
      delete component.parent.componentMap;
      delete component.parent.columns;
      delete component.parent.rows;
    }

    // there's no need to add other layout components here because we expect that those would either have columns, rows or components
    const layoutTypes = ['htmlelement', 'content', 'simplecontent', 'button'];
    const isLayoutComponent = hasColumns || hasRows || (hasComps && !component.input) || layoutTypes.indexOf(component.type) > -1;
    if (includeAll || component.tree || !isLayoutComponent) {
      let keyPath = [];
      const componentsWithSubValues = ['simplecheckboxes', 'selectboxes', 'survey', 'tree'];
      if (component.type && componentsWithSubValues.includes(component.type)) {
        // for survey component, get field name from obj.questions.value
        if (component.type === 'survey') {
          component.questions.forEach((e) => keyPath.push(path ? `${path}.${component.key}.${e.value}` : `${component.key}.${e.value}`));
        }
        // for checkboxes and selectboxes, get field name from obj.values.value
        else if (component.values) component.values.forEach((e) => keyPath.push(path ? `${path}.${component.key}.${e.value}` : `${component.key}.${e.value}`));
        // else push the parent field
        else {
          keyPath.push(component.key);
        }

        noRecurse = fn(component, keyPath, components);
      } else {
        noRecurse = fn(component, newPath, components);
      }
    }

    const subPath = () => {
      if (
        component.key &&
        !['panel', 'table', 'well', 'columns', 'fieldset', 'tabs', 'form'].includes(component.type) &&
        (['datagrid', 'container', 'editgrid', 'address', 'dynamicWizard', 'datatable', 'tagpad'].includes(component.type) || component.tree)
      ) {
        return newPath;
      } else if (component.key && component.type === 'form') {
        return `${newPath}.data`;
      }
      return path;
    };

    if (!noRecurse) {
      if (hasColumns) {
        component.columns.forEach((column) => eachComponent(column.components, fn, includeAll, subPath(), parent ? component : null), true);
      } else if (hasRows) {
        component.rows.forEach((row) => {
          if (Array.isArray(row)) {
            row.forEach((column) => eachComponent(column.components, fn, includeAll, subPath(), parent ? component : null), true);
          }
        });
      } else if (hasComps) {
        eachComponent(component.components, fn, includeAll, subPath(), parent ? component : null, true);
      }
    }
  });
  if (components.noRecurse) {
    delete components.noRecurse;
  }
};

// True when a component of this type appears anywhere in the schema, inside layout components too
const hasComponentType = (schema, type) => {
  let found = false;
  eachComponent(
    schema?.components,
    (component) => {
      if (component.type === type) found = true;
    },
    true
  );
  return found;
};

const unwindPath = (schema) => {
  let path = [];
  for (let obj of schema) {
    const findField = (obj, keyPath) => {
      let keys = keyPath;
      if (!_.isUndefined(obj) && !_.isNull(obj)) {
        Object.keys(obj).forEach((key) => {
          if (Array.isArray(obj[key]) && !key.includes('address')) {
            path.push(keys !== undefined ? keys + '.' + key : key);
            for (let value of obj[key]) {
              findField(value, keys !== undefined ? keys + '.' + key : key);
            }
          }
          if (obj[key] instanceof Object && !key.includes('address')) {
            findField(obj[key], keys !== undefined ? keys + '.' + key : key);
          }
        });
      }
    };
    findField(obj, undefined);
  }
  return path;
};

const submissionHeaders = (obj) => {
  let objectMap = new Set();

  const findField = (obj, keyPath) => {
    if (_.isUndefined(obj) || _.isNull(obj)) {
      objectMap.add(keyPath);
    } else {
      Object.keys(obj).forEach((key) => {
        if (_.isString(obj[key]) || _.isNumber(obj[key]) || _.isDate(obj[key])) {
          if (key !== 'submit') {
            objectMap.add(keyPath ? keyPath + '.' + key : key);
          }
        } else if (Array.isArray(obj[key])) {
          for (let value of obj[key]) {
            findField(value, keyPath ? keyPath + '.' + key : key);
          }
        } else if (_.isPlainObject(obj[key])) {
          findField(obj[key], keyPath ? keyPath + '.' + key : key);
        }
      });
    }
  };

  findField(obj, undefined);

  return objectMap;
};

const encodeURI = (unsafe) => {
  let textDelimiter = '_';
  let textDelimiterRegex = new RegExp('\\' + ',', 'g');
  return unsafe.replace(textDelimiterRegex, textDelimiter);
};

const chefsTemplate = (submission) => {
  /*
    A helper method to build the data object for CDOGS export.
    `submission` is the composite returned by submissionService.read():
      { submission: <FormSubmission record>, version: <FormVersion>, form }
    so the submitted field data lives at submission.submission.submission.data.
   */
  return {
    ...submission.submission.submission.data,
    chefs: {
      formVersion: submission.version.version,
      submissionId: submission.submission.id,
      confirmationId: submission.submission.confirmationId,
      createdBy: submission.submission.createdBy,
      createdAt: submission.submission.createdAt,
      updatedBy: submission.submission.updatedBy,
      updatedAt: submission.submission.updatedAt,
      isDraft: submission.submission.draft,
      isDeleted: submission.submission.deleted,
    },
  };
};

/**
 * Finds the ids of the files submission data references: the id of each `data` object whose id
 * is a UUID string, at any depth. Any other id (a number, an array, any other string) is not a
 * file reference, so that object is searched like any other. Walks the data with a stack instead
 * of recursion, so deeply nested input cannot overflow the call stack.
 * @param {*} submissionData the submission data
 * @returns {string[]} the file ids, in the order they appear
 */
const findFileIds = (submissionData) => {
  const fileIds = [];
  const stack = [{ value: submissionData }];
  while (stack.length) {
    const { value, fileId } = stack.pop();
    if (fileId) {
      fileIds.push(fileId);
    } else if (typeof value === 'object' && value !== null) {
      // One push per entry: spreading a very large array into push() would exceed the argument limit
      for (const entry of fileSearchEntries(value)) stack.push(entry);
    }
  }
  return fileIds;
};

// The stack entries for an object's or array's children, last to first, so they come off the stack in order
const fileSearchEntries = (value) => {
  const entries = Array.isArray(value) ? value.map((item) => [null, item]) : Object.entries(value);
  return entries.toReversed().map(([key, child]) => (key === 'data' && isFileId(child?.id) ? { fileId: child.id } : { value: child }));
};

const isFileId = (id) => typeof id === 'string' && FILE_ID.test(id);

/**
 * @function isUrlWithin
 * Checks that a url is the base url or a path below it, on the same protocol,
 * host and port. Query strings are not compared.
 * @param {string} baseUrl The base url
 * @param {string} url The url to check
 * @returns {boolean} false if either is not a valid url
 */
const isUrlWithin = (baseUrl, url) => {
  const base = URL.parse(baseUrl);
  const target = URL.parse(url);
  if (!base || base.protocol !== target?.protocol || base.host !== target.host || PARENT_SEGMENT.test(target.pathname)) {
    return false;
  }
  const basePath = base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`;
  return `${target.pathname}/`.startsWith(basePath);
};

// Header names used by the connection, a proxy or CHEFS. An underscore counts as a hyphen.
const RESERVED_HEADERS = new Set([
  'connection',
  'content-length',
  'expect',
  'forwarded',
  'host',
  'keep-alive',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'via',
  'x-form-metadata',
]);
const RESERVED_HEADER_PREFIXES = ['x-chefs-', 'x-forwarded-'];
const HEADER_NAME = /^[\w!#$%&'*+.^`|~-]+$/;

/**
 * @function isCustomHeaderName
 * Checks that a header name is valid and not reserved. Spaces around the name
 * are ignored, as they are when a request is sent.
 * @param {string} name The header name
 * @returns {boolean} true if a form's settings can use the name
 */
const isCustomHeaderName = (name) => {
  if (typeof name !== 'string' || !HEADER_NAME.test(name.trim())) return false;
  const key = name.trim().toLowerCase().replaceAll('_', '-');
  return !RESERVED_HEADERS.has(key) && !RESERVED_HEADER_PREFIXES.some((prefix) => key.startsWith(prefix));
};

module.exports = {
  chefsTemplate,
  falsey,
  findFileIds,
  getBaseUrl,
  isCustomHeaderName,
  isUrlWithin,
  setupMount,
  queryUtils,
  typeUtils,
  periodType,
  flattenComponents,
  hasComponentType,
  unwindPath,
  submissionHeaders,
  encodeURI,
};
