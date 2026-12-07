// chefs-form-viewer.js
(() => {
  'use strict';

  const NAMESPACE = 'chefs-form-viewer';
  const bool = (v) =>
    v === true || v === 'true' || v === '' || v === 1 || v === '1';

  // A release build replaces these with its version and the SRI hashes of its files
  const RELEASE = {
    version: "1.2.0",
    integrity: {"assets/chefs-assets/BCSans-Bold-DLThXedW.woff":"sha384-ih9r0htFmEVdgplhtPw7f3NWCMLZHGLWlmw54IkPAQBGlB2pk14C1RxSp6X00fdD","assets/chefs-assets/BCSans-BoldItalic-B1wzMjUl.woff":"sha384-SIeYJ8TWWDa7ZD64O0Ph+/d2BaQd1kx5kKWI13CbjSVx7Uze5mUROaA0kqIv1sO/","assets/chefs-assets/BCSans-Italic-DrCEB72l.woff":"sha384-bflnuBtmq1So+gLrt3QPy9EEfTqrO52JilXaLKwsSNA+q6wq1IzkvCOHhly6kPZJ","assets/chefs-assets/BCSans-Regular-D1GWWdtt.woff":"sha384-NRrmKGdKwvU/wJATNxFSFacIWPO8mCCGzAvlh88hzm8jOWBrc/nfHBj73NHfGCoC","assets/chefs-assets/fontawesome-webfont-B-jkhYfk.woff2":"sha384-wmfasCsFE3p9BgQSCciiJ0R6GvOSsKKZJMXBvTiCuWa3ypa5yXGVjSdzuU/ON6P6","assets/chefs-assets/fontawesome-webfont-CDK5bt4p.woff":"sha384-miAIzLueFC2a1i22Q520oFQwc/N2wtaYe93QyrKYlj5f0T0+DkQEpMs7S+MvkTW/","assets/chefs-assets/fontawesome-webfont-CQDK8MU3.ttf":"sha384-arWNUkFcwgK/p/bP6IcquY+ZOXqnmOVkdFBJpkkKX7ldohEAUno5hxI+lm4tn4Cm","assets/chefs-assets/fontawesome-webfont-D13rzr4g.svg":"sha384-cpmd2Pb8rcQw0Rb0JqVxqpRf1aPgEYmq/SvC4aU562SjUEQ+KClejtxnrYLwTOI1","assets/chefs-assets/fontawesome-webfont-G5YE5S7X.eot":"sha384-aT4Js4F9nY6/YfdaUe74bgxzlDR1S188jXIJZQj981StDN6YfBNOetz0JVYt8RRs","assets/chefs-assets/materialdesignicons-webfont-BqTIB9TP.woff":"sha384-9c1lS//yTZYWDba5zEWBLRm2Zacyrr1Pxp/3gc1UgYjZZlDS9V+ts9PF29NA7TqB","assets/chefs-assets/materialdesignicons-webfont-Cd51xsCA.eot":"sha384-6nHfAciRMC2Pbr0xW37OsWd+tTaBF1wTyixV+M1l1HeWcxNnUcl1iNoZtHXtfJXJ","assets/chefs-assets/materialdesignicons-webfont-CfT4HAkQ.ttf":"sha384-qgnDRGn6Nd+onFtmm/UDDP3DAZc/vw8+q8DGV/OkK8ntih/SSDtE+j1rlf+GEv/v","assets/chefs-assets/materialdesignicons-webfont-DsMmahHu.woff2":"sha384-hab/fTqDGJJxJXnedb0ev1oqBm3dqUWM/VFdtawJhPPaxR5hyIZkrENjky+SHTi1","assets/chefs-assets/spritesheet-DpIxuf5L.svg":"sha384-vGiUBPgTxbQczYLBJbzC4xOzcKkNU1zVxPiHGgLZeBkHcNIvicMV3hGb2vqeZgbG","assets/chefs-index.css":"sha384-BMinZog3+Q47e4G7Nc+LTqwQZbIUcOffZ3Wbx0p243Fc4i3aTr1Xl+kVKfcJymmf","assets/chefs-theme.css":"sha384-vqYQKOrSAjLJSyytcA9px3NI5eP3xbkc1uMd67V1Ve8y9hg2FnoVoRc//KIuWR5Q","assets/font-awesome/css/font-awesome.min.css":"sha384-wvfXpqpZZVQGK6TAh5PVlGOfQNHSoD2xbE+QkPxCAFlNEevoEH3Sl0sibVcOQVnN","assets/font-awesome/fonts/FontAwesome.otf":"sha384-7AxH7c5DMKm53fxbc2HaPopOPZBE7W43HdFmP2Itt4aQS9DDq9rkE0IzE2ldLvmw","assets/font-awesome/fonts/fontawesome-webfont.eot":"sha384-aT4Js4F9nY6/YfdaUe74bgxzlDR1S188jXIJZQj981StDN6YfBNOetz0JVYt8RRs","assets/font-awesome/fonts/fontawesome-webfont.svg":"sha384-cpmd2Pb8rcQw0Rb0JqVxqpRf1aPgEYmq/SvC4aU562SjUEQ+KClejtxnrYLwTOI1","assets/font-awesome/fonts/fontawesome-webfont.ttf":"sha384-arWNUkFcwgK/p/bP6IcquY+ZOXqnmOVkdFBJpkkKX7ldohEAUno5hxI+lm4tn4Cm","assets/font-awesome/fonts/fontawesome-webfont.woff":"sha384-miAIzLueFC2a1i22Q520oFQwc/N2wtaYe93QyrKYlj5f0T0+DkQEpMs7S+MvkTW/","assets/font-awesome/fonts/fontawesome-webfont.woff2":"sha384-wmfasCsFE3p9BgQSCciiJ0R6GvOSsKKZJMXBvTiCuWa3ypa5yXGVjSdzuU/ON6P6","assets/formio.full.min.css":"sha384-O6N1enHf71tFCIQWqakjm395eSXP4Gi+TFRJuexVq8a3qfaNEqP86jMXh/eLqFWy","assets/formio.full.min.js":"sha384-JOWjofNsn1acCuE8yE++ek6E2F0fdWpl/hKvZKobve2FcmEsIHLMcE8KDKWHrSIk","assets/formio.full.min.js.LICENSE.txt":"sha384-bThh7tzH/BqB7nEE3tsUvyP3KPxmjLC4bsTrPyEQgAoL4hPW2vrn3Xi0LqkSds8n","chefs-form-viewer-override-template.css":"sha384-rBP6z3/NKUynFz75+Fv/Nz88Zz+zW8/qVkXjpu5+KiiLXT7b2FVNusttKSJ8hw52","chefs-form-viewer-theme-dark.css":"sha384-yAgIv6yrpi1Ps+4XEILz7hZ2GFwH27fDT8FPT7GJx219oKxPJn+erQKnFNCmsjjl","chefs-form-viewer-theme-material.css":"sha384-YIBIXujy0Rv0HEnBl2vEHaHmjj7gREyQt0FsctIbhKvQJXkI2LWbXsYVJCmE7U5Z","form-viewer/bcgov-formio-components.use.min.js":"sha384-VQXSwSa9VeRvXaKHwxAio2VPVi+Ee5xSsPJfGkLr6PGF0621fcaCPED/qwpS0P5s","form-viewer/bcgov-formio-components.use.min.js.LICENSE.txt":"sha384-PMbNtKsWRByTQWUw98m6q1NOaOp6lYr1InWRgXn4Y8t9BuaVsuMMhe0+DBLr2caY","form-viewer/bcgov-theme.css":"sha384-DT4JnPa1B3kN+8uaXNVsuKqTe/MyXEOF7faBnxPv8Pt5nwXotd64omwC4zHrI9+/","form-viewer/chefs-form-viewer.css":"sha384-nQ8QHbmapCQSkwU0Ly/U65bqCp/XH1SUew+Q7UsqBZaKiumLixRwzI7OKIZMpFNv"},
  };

  // Only available while the script first runs
  const SCRIPT_SRC = document.currentScript?.src || null;

  // Assets loaded by the component: how to load each, and its file in a release folder
  const ASSETS = {
    mainCss: { kind: 'css', path: 'assets/chefs-index.css' },
    iconsCss: {
      kind: 'css',
      path: 'assets/font-awesome/css/font-awesome.min.css',
    },
    themeCss: { kind: 'css', path: 'assets/chefs-theme.css' },
    formioJs: { kind: 'js', path: 'assets/formio.full.min.js' },
    componentsJs: {
      kind: 'js',
      path: 'form-viewer/bcgov-formio-components.use.min.js',
    },
  };
  const FONT_AWESOME_FONTS = 'assets/font-awesome/fonts';

  // Added to anonymous request errors, which usually mean the form or website is not set up for it
  const ANONYMOUS_HINT =
    'Embedding without an API key or auth token needs a form that uses the Public login option and lists this website in its allowed origins.';

  // CHEFS lets only a signed-in uploader read a file that is not yet part of a submission, so an
  // anonymous embed never downloads uploads: its file names are shown as text, not links
  const ANONYMOUS_DOWNLOAD_UNAVAILABLE =
    'Uploaded files cannot be downloaded when the form is embedded without an API key or auth token.';

  /**
   * Creates a minimal redaction-aware logger for the component.
   *
   * @param {boolean} enabled - Whether logging is enabled
   * @returns {Object} Logger object with debug, info, warn, error methods
   *
   * **Enabling:**
   * - Set the custom element attribute `debug` (e.g., `<chefs-form-viewer debug ...>`) OR
   * - Set `globalThis.CHEFS_VIEWER_DEBUG = true` before the element is connected.
   *
   * **Behavior:**
   * - When not enabled, all log calls are effectively no-ops (guarded in the internal `log()` helper).
   * - Usage: `this._log.debug(...)`, `this._log.info(...)`, `this._log.warn(...)`, `this._log.error(...)`.
   *
   * @example
   * const logger = createLogger(true);
   * logger.info('Form loaded', { formId: '123' });
   */
  function createLogger(enabled) {
    const log = (level, msg, meta) => {
      if (!enabled) return;
      // eslint-disable-next-line no-console
      (console[level] || console.log)(`[${NAMESPACE}]`, msg, meta ?? '');
    };
    return {
      debug: (m, meta) => log('debug', m, meta),
      info: (m, meta) => log('info', m, meta),
      warn: (m, meta) => log('warn', m, meta),
      error: (m, meta) => log('error', m, meta),
    };
  }

  /**
   * Pure utility functions for easier testing
   *
   * These functions have no side effects and can be easily unit tested.
   * They handle data transformation, validation, and computation logic
   * without touching DOM, network, or global state.
   */
  const FormViewerUtils = {
    /**
     * Validates asset URL for scripts and stylesheets
     * Throws an error if invalid
     * @param {string} url - The asset URL
     * @param {string} type - 'js' or 'css'
     */
    validateAssetUrl(url, type) {
      if (!url || typeof url !== 'string' || !/^https?:\/\//.test(url)) {
        throw new Error(
          `Malformed or missing ${type.toUpperCase()} URL: ${url}`
        );
      }
    },
    /**
     * Parses base URL from window location
     * @param {Object} location - globalThis.location-like object
     * @returns {string} Base URL
     */
    parseBaseUrl(location) {
      const origin =
        location && typeof location.origin === 'string'
          ? location.origin
          : 'undefined';
      let pathname =
        location && typeof location.pathname === 'string'
          ? location.pathname
          : '';
      const match = pathname.match(/^\/(app|pr-\d+)\b/);
      const baseSegment = match ? `/${match[1]}` : '/app';
      return `${origin}${baseSegment}`;
    },
    /**
     * Finds the release folder and CHEFS base URL from a release script's URL
     * @param {string} src - Script URL, e.g. https://host/app/embed/1.0.0/chefs-form-viewer.min.js
     * @param {string} version - Release version
     * @returns {Object|null} { baseUrl, releaseUrl }, or null when src is not in that release
     */
    parseReleaseUrl(src, version) {
      if (typeof src !== 'string' || !version) return null;
      let url;
      try {
        url = new URL(src);
      } catch {
        return null;
      }
      // The release scripts sit directly in the release folder
      const folder = `/embed/${version}/`;
      const at = url.pathname.lastIndexOf(folder);
      if (at < 0 || url.pathname.includes('/', at + folder.length)) return null;
      const baseUrl = `${url.origin}${url.pathname.slice(0, at)}`;
      return { baseUrl, releaseUrl: `${baseUrl}/embed/${version}` };
    },
    /**
     * Attributes that make the browser check a file against its SRI hash
     * @param {string|null} integrity - SRI hash
     * @returns {Object} integrity and crossorigin attributes, or {} without a hash
     */
    sriAttributes(integrity) {
      return integrity ? { integrity, crossorigin: 'anonymous' } : {};
    },
    /**
     * Creates Basic auth header
     * @param {string} formId - Form identifier
     * @param {string} apiKey - API key
     * @returns {Object} Auth header object
     */
    createBasicAuthHeader(username, password, encoder = globalThis.btoa) {
      if (
        typeof username !== 'string' ||
        typeof password !== 'string' ||
        !username ||
        !password
      )
        return {};
      const creds = encoder(`${username}:${password}`);
      return {
        Authorization: `Basic ${creds}`,
      };
    },

    /**
     * Safely parses JSON with error handling
     * @param {string} value - JSON string to parse
     * @param {string} context - Context for error logging
     * @returns {Object} { success: boolean, data: any, error: string|null }
     */
    safeJsonParse(str, context = '') {
      if (typeof str !== 'string') {
        return {
          success: false,
          data: null,
          error: `Invalid JSON in ${context}: Not a string`,
        };
      }
      if (!str.trim()) {
        // treat empty/whitespace as valid empty JSON
        return { success: true, data: null, error: null };
      }
      try {
        return { success: true, data: JSON.parse(str), error: null };
      } catch (e) {
        return {
          success: false,
          data: null,
          error: `Invalid JSON in ${context}: ${e.message}`,
        };
      }
    },

    /**
     * Extracts submission data from CHEFS response format
     * @param {Object} json - Response JSON
     * @returns {Object} { data: Object|null }
     */
    parseSubmissionData(obj) {
      // Top-level must be a non-null object, not array
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        throw new Error(
          'Submission payload must be a non-null object, not array'
        );
      }
      // If obj.submission exists, it must be an object
      if ('submission' in obj) {
        if (
          !obj.submission ||
          typeof obj.submission !== 'object' ||
          Array.isArray(obj.submission)
        ) {
          throw new Error(
            'submission property must be a non-null object, not array'
          );
        }
        // If obj.submission.submission exists, it must be an object
        if ('submission' in obj.submission) {
          if (
            !obj.submission.submission ||
            typeof obj.submission.submission !== 'object' ||
            Array.isArray(obj.submission.submission)
          ) {
            throw new Error(
              'submission.submission property must be a non-null object, not array'
            );
          }
          // Return data from nested submission
          return {
            data: obj.submission.submission.data || obj.submission.submission,
          };
        }
        // Return data from submission
        return { data: obj.submission.data || obj.submission };
      }
      // If obj.data exists, it must be an object
      if ('data' in obj) {
        if (
          !obj.data ||
          typeof obj.data !== 'object' ||
          Array.isArray(obj.data)
        ) {
          throw new Error('data property must be a non-null object, not array');
        }
        return { data: obj.data };
      }
      // If no valid data found, throw
      throw new Error('No valid submission data found in payload');
    },

    /**
     * Validates and parses schema payload from backend
     * Throws error if shape is invalid
     * @param {Object} payload - Backend response JSON
     * @returns {Object} { form, schema }
     */
    parseSchemaPayload(payload) {
      if (!payload || typeof payload !== 'object') {
        throw new Error('Schema payload is not an object');
      }
      // Require payload.form to be an object
      const form = payload.form;
      if (!form || typeof form !== 'object' || Array.isArray(form)) {
        throw new Error('form property must be a non-null object');
      }
      // Require schema to be an object, from payload.schema or payload.form.versions[0].schema
      let schema = null;
      if (
        payload.schema &&
        typeof payload.schema === 'object' &&
        !Array.isArray(payload.schema)
      ) {
        schema = payload.schema;
      } else if (
        form.versions &&
        Array.isArray(form.versions) &&
        form.versions[0] &&
        form.versions[0].schema &&
        typeof form.versions[0].schema === 'object' &&
        !Array.isArray(form.versions[0].schema)
      ) {
        schema = form.versions[0].schema;
      }
      if (!schema) {
        throw new Error('schema property missing or invalid');
      }
      return { form, schema };
    },

    /**
     * Validates Form.io global availability
     * @param {Object} windowObj - window-like object
     * @returns {Object} { available: boolean, hasCreateForm: boolean }
     */
    validateFormioGlobal(windowObj) {
      const formio = windowObj?.Formio;
      return {
        available: !!formio,
        hasCreateForm: typeof formio?.createForm === 'function',
      };
    },

    /**
     * Generates CSS for Font Awesome font faces
     * @param {string} fontPath - URL of the Font Awesome fonts folder
     * @returns {string} CSS string
     */
    generateFontFaceCSS(fontPath) {
      return `@font-face{font-family:'FontAwesome';src:url('${fontPath}/fontawesome-webfont.eot?v=4.7.0');src:url('${fontPath}/fontawesome-webfont.eot?#iefix&v=4.7.0') format('embedded-opentype'),url('${fontPath}/fontawesome-webfont.woff2?v=4.7.0') format('woff2'),url('${fontPath}/fontawesome-webfont.woff?v=4.7.0') format('woff'),url('${fontPath}/fontawesome-webfont.ttf?v=4.7.0') format('truetype'),url('${fontPath}/fontawesome-webfont.svg?v=4.7.0#fontawesomeregular') format('svg');font-weight:normal;font-style:normal;font-display:swap;}`;
    },

    /**
     * Generates CSS for icon color inheritance
     * @returns {string} CSS string
     */
    generateIconColorCSS() {
      return `.formio-form .btn .fa,.formio-form .btn [class*="fa-"]{color:currentColor!important;-webkit-text-fill-color:currentColor!important;}`;
    },

    /**
     * Generates CSS for icon neutralization
     * @returns {string} CSS string
     */
    generateIconNeutralizeCSS() {
      return `.formio-form .fa,.formio-form [class*="fa-"]{font-family:inherit!important;}.formio-form .fa::before,.formio-form [class*="fa-"]::before{content:''!important;}`;
    },

    /**
     * Merges data objects for prefill application
     * @param {Object} existingData - Current form data
     * @param {Object} prefillData - Data to merge in
     * @returns {Object} Merged data object
     */
    mergePrefillData(existingData = {}, prefillData = {}) {
      return { ...existingData, ...prefillData };
    },

    /**
     * Checks if prefill data was successfully applied
     * @param {Object} currentData - Current form data
     * @param {Object} expectedData - Expected prefill data
     * @returns {boolean} True if data appears to be applied
     */
    isPrefillDataApplied(currentData, expectedData) {
      if (
        !currentData ||
        typeof currentData !== 'object' ||
        !expectedData ||
        typeof expectedData !== 'object'
      )
        return false;
      return Object.keys(expectedData).some(
        (key) => currentData[key] === expectedData[key]
      );
    },

    /**
     * Resolves a URL with endpoint overrides and parameter substitution
     * @param {Object} endpoints - All available endpoints
     * @param {string} endpointKey - Key to resolve
     * @param {Object} params - Parameters for substitution (formId, submissionId)
     * @param {Object} overrides - Endpoint overrides (optional)
     * @returns {string} Resolved URL
     */
    resolveUrl(endpoints, endpointKey, params = {}, overrides = {}) {
      const defaultUrl = endpoints[endpointKey];
      const overrideUrl = overrides[endpointKey];
      const baseUrl = overrideUrl || defaultUrl;

      if (!baseUrl) {
        throw new Error(`Unknown endpoint: ${endpointKey}`);
      }

      return this.substituteUrlParams(baseUrl, params);
    },

    /**
     * Substitutes URL parameters
     * @param {string} url - URL template
     * @param {Object} params - Parameters to substitute
     * @returns {string} URL with parameters substituted
     */
    substituteUrlParams(url, params = {}) {
      let result = url;

      // Handle :paramName and /:paramName patterns
      for (const [key, value] of Object.entries(params)) {
        if (value != null) {
          result = result
            .replaceAll(new RegExp(String.raw`/:${key}\b`, 'g'), `/${value}`)
            .replaceAll(new RegExp(String.raw`:${key}\b`, 'g'), value);
        }
      }

      return result;
    },

    /**
     * Creates DOM elements with attributes
     * @param {string} tagName - HTML tag name
     * @param {Object} attributes - Key-value pairs of attributes
     * @param {string} textContent - Text content (optional)
     * @returns {HTMLElement} Created element
     */
    createElement(tagName, attrs = {}, text = '') {
      if (typeof tagName !== 'string' || !tagName) {
        throw new DOMException('Invalid tagName');
      }
      const el = document.createElement(tagName);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, v);
      }
      if (text) el.textContent = text;
      return el;
    },

    /**
     * Safely appends element to parent, handling Shadow DOM vs Light DOM
     * @param {HTMLElement} element - Element to append
     * @param {HTMLElement|ShadowRoot} parent - Parent to append to
     * @param {HTMLElement} fallbackParent - Fallback parent (e.g., document.head)
     */
    appendElement(element, parent, fallbackParent = null) {
      if (parent) {
        parent.appendChild(element);
      } else if (fallbackParent) {
        fallbackParent.appendChild(element);
      }
    },

    /**
     * Creates and appends a style element with CSS
     * @param {string} css - CSS content
     * @param {HTMLElement|ShadowRoot} parent - Where to append the style
     * @param {string} id - Optional ID for the style element
     * @returns {HTMLElement} The created style element
     */
    injectStyle(css, parent, id = null) {
      // Check if style with ID already exists
      if (
        id &&
        parent &&
        parent.querySelector &&
        parent.querySelector(`#${id}`)
      ) {
        return null;
      }
      const style = document.createElement('style');
      if (id) style.id = id;
      style.textContent = css;
      if (parent && parent.appendChild) parent.appendChild(style);
      return style;
    },

    /**
     * Validates if a global object has required methods
     * @param {Object} globalObj - Global object to validate
     * @param {string} property - Property name to check
     * @param {Array<string>} methods - Method names that should exist
     * @returns {boolean} True if all methods exist
     */
    validateGlobalMethods(globalObj, property, methods = []) {
      const target = globalObj?.[property];
      if (!target) return false;

      return methods.every((method) => typeof target[method] === 'function');
    },

    /**
     * Decodes a JWT and returns the exp (expiration time) claim as a Unix timestamp (seconds).
     * Returns null if token is invalid or exp is missing.
     * @param {string} token - JWT string
     * @returns {number|null} Expiry timestamp in seconds, or null if not found/invalid
     */
    getJwtExpiry(token) {
      if (!token || typeof token !== 'string') return null;
      const parts = token.split('.');
      if (parts.length !== 3) return null;
      try {
        // Decode base64url
        let base64 = parts[1].replaceAll('-', '+').replaceAll('_', '/');
        while (base64.length % 4) base64 += '=';
        const json = atob(base64);
        const payload = JSON.parse(json);
        return typeof payload.exp === 'number' ? payload.exp : null;
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error(`[${NAMESPACE}] Error decoding JWT:`, e);
        return null;
      }
    },

    /**
     * Returns the number of seconds until expiry for a JWT token.
     * Returns null if token is invalid or exp is missing.
     * @param {string} token - JWT string
     * @returns {number|null} Seconds until expiry, or null if not found/invalid
     */
    secondsUntilExpiry(token) {
      const exp = this.getJwtExpiry(token);
      if (!exp) return null;
      return exp - Math.floor(Date.now() / 1000);
    },
  };

  globalThis.FormViewerUtils = FormViewerUtils;

  /**
   * CHEFS Form Viewer Web Component
   *
   * A custom HTML element that renders CHEFS forms using Form.io with a clean,
   * event-driven API. Provides Shadow DOM isolation, CHEFS-specific defaults,
   * and comprehensive configuration options.
   *
   * @class ChefsFormViewer
   * @extends HTMLElement
   * @since 1.5.0
   *
   * Element name
   * - <chefs-form-viewer>
   *
   * Quick embed (HTML)
   * - Add the script to your page, then place the element and call load():
   *   <chefs-form-viewer
   *     form-id="YOUR_FORM_ID"
   *     auth-token="YOUR_JWT_TOKEN"
   *     language="en"
   *     token='{"sub":"user123","roles":["admin"]}'
   *     user='{"name":"John Doe","email":"john@example.com"}'
   *     headers='{"X-Custom-Header":"value","Authorization":"Bearer ..."}'
   *     read-only
   *     isolate-styles
   *     debug
   *   ></chefs-form-viewer>
   *   <script>
   *     const el = document.querySelector('chefs-form-viewer');
   *     el.load();
   *   </script>
   *
   * Configuration via attributes
   * - form-id (string): required. The CHEFS/Form.io form identifier.
   * - auth-token (string): JWT authentication token (preferred).
   *   - The auth-token should be fetched by your backend server via POST /app/gateway/v1/auth/token/forms/<form-id> with required Authorization: Basic base64(formId:apiKey).
   *   - The backend should return the short-lived, refreshable token to the frontend for embedding and authenticating form access.
   *   - Enables automatic token refresh based on expiry time. Refreshed 60 seconds before expiry.
   * - api-key (string): API access key (fallback, only if auth-token is not available).
   *   - Used with form-id for same-origin Basic auth when auth-token is not available.
   * - Without auth-token, api-key, onBuildAuthHeader or a schema/submit endpoint override the component
   *   is anonymous: it loads and submits a Public form through /webcomponents/v1/public/, which only
   *   answers websites the form allows. Anonymous requests carry no CHEFS credentials and none of the
   *   onPassthroughHeaders headers. Anonymous embeds upload files to a form with a file upload field,
   *   and can download or remove an upload until it is submitted. They cannot print or load a
   *   submission-id, and show the submitted data read-only after a submit (or clear the form when its
   *   settings hide submission contents). Public forms never allow drafts.
   * - submission-id (string): optional. Prefills from an existing submission.
   * - read-only (boolean): when present/"true"/empty/1 enables read-only.
   * - language (string): i18n language code (default: "en").
   * - base-url (string): override autodetected base (defaults to the CHEFS server and path the
   *   release script was loaded from, otherwise /app or /pr-#### on the page's origin).
   * - debug (boolean): enable console logging.
   * - no-shadow (boolean): render in light DOM instead of Shadow DOM.
   * - submit-button-key (string): key used for submit vs draft flag (default: "submit").
   * - theme-css (string): URL of a theme stylesheet loaded after base styles.
   * - isolate-styles (boolean): minimize inherited page styles inside Shadow DOM.
   * - no-icons (boolean): do not load Font Awesome (icons will not render).
   * - token (string): JSON string containing token object for Form.io evalContext.
   * - user (string): JSON string containing user object for Form.io evalContext.
   * - headers (string): JSON string containing headers object for Form.io evalContext.
   *
   * Notes on boolean attributes
   * - Standard HTML boolean semantics apply: presence, "true", empty string, "1" are treated as true.
   *
   * Programmatic configuration
   * - Properties can be set directly prior to calling load():
   *   const el = document.querySelector('chefs-form-viewer');
   *   el.formId = '...';
   *   el.authToken = '...';
   *   el.token = { sub: 'user123', roles: ['admin'] };
   *   el.user = { name: 'John Doe', email: 'john@example.com' };
   *   el.headers = { 'X-Custom-Header': 'value', 'Authorization': 'Bearer ...' };
   *   el.endpoints = { themeCss: 'https://example.com/theme.css' };
   *   el.load();
   * - User token refresh (for OIDC/OAuth tokens from host application):
   *   el.refreshUserToken({ token: accessToken }); // Auto-extracts expiry from JWT
   *   el.refreshUserToken({ token: opaqueToken, expiresAt: 1234567890 }); // Manual expiry
   *
   * Overriding endpoints
   * - Set el.endpoints = { mainCss, formioJs, componentsJs, themeCss, schema, submit, readSubmission, iconsCss }
   *
   * Core events (CustomEvent)
   * - formio:ready, formio:render, formio:change, formio:submit, formio:submitDone, formio:error
   * - formio:submitDone detail: { submission, showConfirmationId, hideContent }. submission is the
   *   submit response: { id, confirmationId, createdAt, draft }. showConfirmationId and hideContent follow the form's
   *   "show confirmation id" and "hide submission contents" settings so the host can show its own
   *   confirmation.
   * - formio:authTokenRefreshed: fired when auth token is refreshed (includes new and old tokens)
   * - formio:userTokenRefreshed: fired when user token is updated via refreshUserToken()
   * - formio:userTokenExpiring: fired when user token is about to expire (configurable buffer, default 60s)
   * - formio:hostSubmit: fired when submitMode is 'host' or 'none' (for both submit and draft).
   *   Emitted after Form.io validation passes. Detail includes { data, submission, formId,
   *   formName, timestamp, isDraft }. Host can call event.preventDefault() to prevent auto
   *   read-only display (in 'host' mode, submissions only). Use event.detail.waitUntil(promise)
   *   for async operations.
   *
   * Lifecycle overview
   * 1) connectedCallback
   *    - Initialize logger (attribute or window flag)
   *    - Select render root (Shadow DOM by default; light DOM if `no-shadow`)
   *    - Render shell (container only). Does not auto-load
   * 2) load()
   *    - Guard against concurrent loads; emit `formio:beforeLoad` (cancelable)
   *    - _loadSchema() fetches and parses schema via `parsers.schema`
   *    - _initFormio()
   *       a) _ensureAssets() state machine: HINTS → CSS → JS → FONTS → READY
   *       b) _registerAuthPlugin() with dynamic header resolution
   *       c) _initAuthTokenRefresh() to set up automatic token refresh cycle
   *       d) _loadPrefillData() (parallel with setup)
   *       e) Build Form.io options (readOnly, language, hooks)
   *       f) Emit `formio:beforeInit` (cancelable with waitUntil)
   *       g) Create Form.io instance; _configureInstanceEndpoints()
   *       h) _applyPrefill() with single, robust strategy
   *       i) _wireInstanceEvents(); log `ready`
   *    - Emit `formio:ready`
   * 3) User token management (optional, host application responsibility)
   *    - Call refreshUserToken() when user's OIDC/OAuth token is refreshed
   *    - Component will emit formio:userTokenExpiring before expiry (default 60s buffer)
   *    - Host application should refresh token and call refreshUserToken() again
   * 4) submit()/draft()
   *    - _programmaticSubmit(true|false) sets submitKey and calls _manualSubmit()
   *    - _manualSubmit() emits `formio:beforeSubmit` (waitUntil), POSTs to backend, emits `formio:submitDone` or `formio:error`
   * 5) reload()
   *    - destroy() → load()
   * 6) disconnectedCallback
   *    - destroy()
   *
   * Attribute effects during lifecycle
   * - `no-shadow`: switches render root and re-renders shell; styles load into document.head
   * - `isolate-styles`: when in Shadow DOM, applies minimal isolation CSS and re-renders shell
   */
  /**
   * Headers that cannot be overridden by passthrough headers from host applications.
   * These headers are controlled by CHEFS and must not be modified.
   */
  const BLOCKED_PASSTHROUGH_HEADERS = new Set([
    'x-chefs-gateway-token', // CHEFS authentication header
    'x-request-id', // Correlation ID (cls-rtracer)
    'x-powered-by', // Express header
  ]);

  /**
   * Headers that browsers forbid from being set via XMLHttpRequest.setRequestHeader().
   * These headers are automatically set by the browser and cannot be modified by JavaScript.
   * Filtering these prevents "Refused to set unsafe header" warnings in the console.
   *
   * Complete list per W3C specification:
   * https://fetch.spec.whatwg.org/#forbidden-header-name
   */
  const FORBIDDEN_XHR_HEADERS = new Set([
    'accept-charset', // Automatically set by browser
    'accept-encoding', // Automatically set by browser
    'access-control-request-headers', // CORS preflight header
    'access-control-request-method', // CORS preflight header
    'connection', // Automatically set by browser
    'content-length', // Automatically set by browser
    'cookie', // Automatically set by browser
    'cookie2', // Automatically set by browser
    'date', // Automatically set by browser
    'dnt', // Do Not Track header
    'expect', // HTTP/1.1 Expect header
    'host', // Automatically set by browser
    'keep-alive', // Automatically set by browser
    'origin', // Automatically set by browser (CORS)
    'referer', // Automatically set by browser
    'te', // Transfer-Encoding negotiation
    'trailer', // HTTP/1.1 Trailer header
    'transfer-encoding', // Automatically set by browser
    'upgrade', // Automatically set by browser
    'user-agent', // Automatically set by browser (some browsers still block this)
    'via', // Proxy/Via header
  ]);

  /**
   * Checks if a header name matches a forbidden pattern (e.g., proxy-*, sec-*).
   * @param {string} headerName - Header name to check
   * @returns {boolean} True if header matches a forbidden pattern
   */
  function isForbiddenHeaderPattern(headerName) {
    const lowerName = headerName.toLowerCase();
    return (
      lowerName.startsWith('proxy-') || // All proxy-* headers are forbidden
      lowerName.startsWith('sec-') // All sec-* headers are forbidden
    );
  }

  class ChefsFormViewer extends HTMLElement {
    static get observedAttributes() {
      return [
        'form-id',
        'auth-token',
        'api-key',
        'submission-id',
        'read-only',
        'language',
        'base-url',
        'debug',
        'no-shadow',
        'submit-button-key',
        'print-button-key',
        'print-event-name',
        'theme-css',
        'isolate-styles',
        'no-icons',
        'token',
        'user',
        'headers',
        'auto-reload-on-submit',
        'host-data',
        'submit-mode',
      ];
    }

    constructor() {
      super();
      this.attachShadow({ mode: 'open' });

      // State
      this.formId = null;
      this.authToken = null;
      this.apiKey = null;
      this.submissionId = null;
      this.readOnly = false;
      this.language = 'en';
      this.form = {};
      this.formSchema = {};
      this.formioInstance = null;
      this._root = this.shadowRoot;
      this._log = createLogger(false);
      this._isBusy = false; // shared lock for load/submit/draft
      this._lockOwner = null; // the lock submit() or draft() holds, if any
      this.submitButtonKey = 'submit';
      this.printButtonKey = 'print';
      this.printEventName = 'printDocument';
      this.themeCss = null; // optional theme CSS loaded after main CSS
      this.isolateStyles = false; // optional isolation of inherited outside styles
      this.noIcons = false; // optional flag to disable loading icon CSS
      this.token = null; // optional token object for Form.io evalContext
      this.user = null; // optional user object for Form.io evalContext
      this.headers = null; // optional headers object for Form.io evalContext
      this.hostData = null; // arbitrary host application data for Form.io evalContext
      this._prefillData = null; // cached prefill data for submission
      this.autoReloadOnSubmit = true; // auto-reload form as read-only after successful submission
      this.submitMode = 'chefs'; // 'chefs' (default) | 'host' | 'none'

      // Release this script belongs to, and the URL it was loaded from
      this._release = RELEASE;
      this._scriptSrc = SCRIPT_SRC;

      // Asset loading state machine
      this._assetState = 'IDLE';
      this._assetErrors = [];
      this._loadedAssets = new Map();

      // Endpoint overrides via property
      // object is { mainCss, formioJs, componentsJs, themeCss, schema, submit, readSubmission, iconsCss }
      this.endpoints = null;

      // Optional: custom auth header hook
      this.onBuildAuthHeader = null; // (url) => ({ 'X-Chefs-Gateway-Token': '...' })
      this.onPassthroughHeaders = null; // (url) => ({ 'Authorization': 'Bearer ...', 'X-Custom': '...' })

      // if using authToken, then we can set an auto-refresh
      this._jwtRefreshTimer = null;
      this._turnstileProof = null;
      this._turnstileCancel = null;
      this._turnstilePending = null;
      this._activeLoad = null;
      this._activeSubmission = null;

      // User token lifecycle management (mirrors authToken pattern)
      this.userTokenExpiresAt = null; // Unix timestamp from JWT exp claim
      this._userTokenRefreshTimer = null; // Timer reference for cleanup

      // Track auth plugin registration to avoid re-registration
      this._authPluginRegistered = false;

      // simplefile component download file holder
      this.downloadFile = {
        data: null,
        headers: null,
      };

      /**
       * Overrideable parsers for backend payloads (CHEFS-compatible defaults)
       * ...existing code...
       */
      this.parsers = {
        schema: (json) => this._verifyAndParseSchema(json),
        readSubmission: (json) => this._verifyAndParseSubmissionData(json),
        submitResult: (json) => ({ submission: json }),
        error: (json) => json?.detail || json?.message || null,
      };
    }

    /**
     * Reflect attribute changes into internal state
     *
     * Attributes and effects
     * - form-id: string; the form identifier to load.
     * - auth-token: string; JWT authentication token from CHEFS for this form-id. Preferred over api-key.
     *   When set, enables automatic token refresh based on expiry time and dynamic authentication
     *   for all same-origin requests. The token is refreshed 60 seconds before expiry.
     * - api-key: string; pairs with form-id to generate Basic auth for same-origin requests.
     * - submission-id: string; when set, the component will prefetch and apply submission data.
     * - read-only: boolean; passes readOnly to Form.io to disable editing.
     * - language: string; i18n language code (default "en").
     * - base-url: string; overrides autodetected base (e.g., https://myhost.com/app or https://myhost.com/pr-####).
     *   Defaults to the CHEFS server and path a release script was loaded from.
     * - debug: boolean; enables the internal logger (also via globalThis.CHEFS_VIEWER_DEBUG).
     * - no-shadow: boolean; when present, disables Shadow DOM rendering by switching the render root to the
     *   host element and re-rendering the shell. In this mode, styles are loaded into document.head and
     *   page/global CSS can affect the component (useful for integration and debugging).
     * - submit-button-key: string; the data key used to distinguish submit vs draft (default: "submit") Name/APiKey of formio Submit Button.
     * - print-button-key: string; Form.io component key for the print Action button (default: "print").
     *   The viewer keeps this button enabled even in read-only mode so users can print submitted data.
     * - print-event-name: string; Form.io Event action name to trigger print (default: "printDocument").
     * - theme-css: string; URL of theme stylesheet to load after base styles.
     * - isolate-styles: boolean; when true and using Shadow DOM, applies minimal isolation CSS to reduce
     *   inheritance from the host page (via :host { all: initial } and a normalized container). Triggers
     *   a shell re-render so the isolation rules take effect. In light DOM (no-shadow), strict isolation
     *   is not applied; the attribute is effectively a no-op for isolation in that mode.
     * - no-icons: boolean; when true, skips loading Font Awesome. Form.io icon classes will not render.
     * - token: string; JSON string containing a token object that will be available in Form.io's evalContext
     *   for use in custom JavaScript logic, conditional display, calculated values, etc. Must be valid JSON.
     * - user: string; JSON string containing a user object that will be available in Form.io's evalContext
     *   for use in custom JavaScript logic, conditional display, calculated values, etc. Must be valid JSON.
     * - headers: string; JSON string containing a headers object that will be available in Form.io's evalContext
     *   for use in custom JavaScript logic, conditional display, calculated values, etc. Must be valid JSON.
     *   The Authorization header can be updated programmatically via refreshUserToken() for user token management.
     * - auto-reload-on-submit: boolean; when true (default), automatically reloads the form as read-only
     *   after successful submission, showing the submitted data. This provides a CHEFS-like experience
     *   out-of-the-box. A form whose settings hide submission contents on success is cleared instead.
     *   Set to "false" to disable this behavior.
     * - host-data: string; JSON string containing arbitrary host application data that will be available
     *   in Form.io's evalContext as `host`. Use this to pass datasets, lookup tables, configuration objects,
     *   or any structured data that form components need to access via custom JavaScript (calculated values,
     *   conditional logic, default values). Must be valid JSON. Can also be set programmatically via
     *   setHostData() for dynamic updates after form initialization.
     * - submit-mode (string): Controls how form submission and draft saves are handled.
     *   - "chefs" (default): Normal flow - submits/saves to CHEFS backend after validation.
     *   - "host": After validation, emits formio:hostSubmit event for host to handle data.
     *     For submissions: automatically displays read-only unless host calls preventDefault().
     *     For drafts: no auto read-only display (drafts are meant to be edited later).
     *   - "none": After validation, emits formio:hostSubmit but does NOT auto-display read-only.
     *     Host is fully responsible for what happens after (both submit and draft).
     *   Note: Event detail includes isDraft boolean so host can distinguish submit from draft.
     */
    attributeChangedCallback(name, _ov, nv) {
      switch (name) {
        case 'form-id':
          this.formId = nv;
          break;
        case 'auth-token':
          this.authToken = nv;
          break;
        case 'api-key':
          this.apiKey = nv;
          break;
        case 'submission-id':
          this.submissionId = nv;
          break;
        case 'read-only':
          this.readOnly = bool(nv);
          break;
        case 'language':
          this.language = nv || 'en';
          break;
        case 'base-url':
          this.baseUrl = nv || null;
          break;
        case 'debug':
          this._log = createLogger(bool(nv));
          break;
        case 'no-shadow':
          this._root = this.hasAttribute('no-shadow') ? this : this.shadowRoot;
          this.render();
          break;
        case 'submit-button-key':
          this.submitButtonKey = nv || 'submit';
          break;
        case 'print-button-key':
          this.printButtonKey = nv || 'print';
          break;
        case 'print-event-name':
          this.printEventName = nv || 'printDocument';
          break;
        case 'theme-css':
          this.themeCss = nv || null;
          break;
        case 'isolate-styles':
          this.isolateStyles = bool(nv);
          this.render();
          break;
        case 'no-icons':
          this.noIcons = bool(nv);
          break;
        case 'token':
          this.token = this._parseJsonAttribute(nv, 'token');
          break;
        case 'user':
          this.user = this._parseJsonAttribute(nv, 'user');
          break;
        case 'headers':
          this.headers = this._parseJsonAttribute(nv, 'headers');
          break;
        case 'auto-reload-on-submit':
          this.autoReloadOnSubmit = bool(nv);
          break;
        case 'host-data':
          this.hostData = this._parseJsonAttribute(nv, 'host-data');
          break;
        case 'submit-mode':
          this.submitMode = nv || 'chefs';
          break;
      }
    }

    /**
     * Safely parses JSON attribute values with error handling.
     *
     * @param {string} value - The JSON string to parse
     * @param {string} attributeName - Name of attribute (for error logging)
     * @returns {Object|null} Parsed object or null if invalid JSON
     * @private
     */
    _parseJsonAttribute(value, attributeName) {
      const result = FormViewerUtils.safeJsonParse(
        value,
        `${attributeName} attribute`
      );
      if (!result.success) {
        this._log.warn(result.error, { value });
      }
      return result.data;
    }

    /** Initialize logger, decide render root, and paint shell */
    connectedCallback() {
      // Init logger if not set via attribute
      if (!this.hasAttribute('debug')) {
        const globalDebug = globalThis.CHEFS_VIEWER_DEBUG === true;
        this._log = createLogger(globalDebug);
      }
      // Set render root by attribute
      if (this.hasAttribute('no-shadow')) this._root = this;
      this.render();

      // Do not autoload; avoid double-load races with attribute changes and external callers
    }

    disconnectedCallback() {
      // Clean up auth token refresh timer
      if (this._jwtRefreshTimer) {
        clearTimeout(this._jwtRefreshTimer);
        this._jwtRefreshTimer = null;
      }
      // Clean up user token refresh timer
      if (this._userTokenRefreshTimer) {
        clearTimeout(this._userTokenRefreshTimer);
        this._userTokenRefreshTimer = null;
      }
      this.destroy();
    }

    // Public API
    /**
     * Loads the form schema and initializes the Form.io instance.
     *
     * This is the main entry point for rendering a form. Call this method after
     * setting all required attributes (form-id, api-key) and any optional configuration.
     *
     * @returns {Promise<void>} Resolves when form is loaded and ready
     * @throws {Error} If form schema fails to load or Form.io initialization fails
     *
     * @fires ChefsFormViewer#formio:beforeLoad - Before loading begins (cancelable)
     * @fires ChefsFormViewer#formio:beforeLoadSchema - Before schema fetch (cancelable)
     * @fires ChefsFormViewer#formio:loadSchema - After schema is loaded
     * @fires ChefsFormViewer#formio:beforeInit - Before Form.io initialization (cancelable)
     * @fires ChefsFormViewer#formio:ready - When form is ready for interaction
     * @fires ChefsFormViewer#formio:error - If loading fails
     *
     * @example
     * const viewer = document.querySelector('chefs-form-viewer');
     * viewer.formId = '12345';
     * // Set either authToken or apiKey for authentication
     * // authToken is short lived and secured token from CHEFS
     * viewer.authToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9....';
     * // or use apiKey (not both)
     * // apiKey is last resort as it should not be publically known/shared.
     * viewer.apiKey = 'your-api-key';
     * await viewer.load();
     */
    async load() {
      if (!this._acquireBusyLock('load')) return;
      await this._loadHoldingLock();
    }

    /**
     * Loads while the caller holds the busy lock. Releases it before formio:ready
     * so ready handlers can call submit() or draft().
     * @returns {Promise<boolean>} Whether the form loaded; false when a formio:beforeLoad listener cancelled it
     * @private
     */
    async _loadHoldingLock() {
      if (!this._proceedWithLoad()) return false;
      return this._loadAfterBeforeLoad();
    }

    /**
     * Fires formio:beforeLoad. When a listener cancels it, releases the busy lock the
     * caller holds.
     * @returns {boolean} Whether to go on loading
     * @private
     */
    _proceedWithLoad() {
      this._log.info('load:begin', { formId: this.formId });

      const proceed = this._emit(
        'formio:beforeLoad',
        { formId: this.formId },
        { cancelable: true }
      );
      if (!proceed) this._releaseBusyLock();
      return proceed;
    }

    /**
     * The rest of _loadHoldingLock, once formio:beforeLoad has gone ahead.
     * @returns {Promise<boolean>} True once the form has loaded
     * @private
     */
    async _loadAfterBeforeLoad() {
      const lock = this._lockOwner || Symbol('load');
      this._lockOwner = lock;
      const run = (async () => {
        try {
          await this._loadSchema();
          await this._initFormio();
          if (this._lockOwner === lock) this._releaseBusyLock(); // Unlock before emitting ready
          this._emit('formio:ready', { form: this.form });
          this._log.info('load:done');
          return true;
        } catch (e) {
          if (this._lockOwner === lock) this._releaseBusyLock();
          throw e;
        } finally {
          if (this._activeLoad === run) this._activeLoad = null;
        }
      })();
      this._activeLoad = run;
      return run;
    }

    /**
     * Reloads the form schema and re-initializes the Form.io instance.
     *
     * Destroys the current Form.io instance and loads fresh schema and configuration.
     * Useful when form definition has changed or you need to reset form state.
     *
     * @returns {Promise<void>} Resolves when form is reloaded and ready
     * @throws {Error} If reload fails (same conditions as load())
     *
     * @example
     * // Reload after form definition changes
     * await viewer.reload();
     */
    async reload() {
      this._log.info('reload:begin');
      await this.destroy();
      await this.load();
    }

    /**
     * Reloads at the end of a submit. submit() and draft() still hold the busy lock
     * here, so reload() would skip its load; this keeps their lock and loads directly.
     * Any other caller, such as a button submit, takes the lock like load() does.
     * @param {symbol|null} lock - The lock the calling submit() or draft() took, if any
     * @param {Object} state - Properties to set once the reload is certain, such as readOnly
     * @returns {Promise<boolean>} Whether the form reloaded; false when skipped, or when a
     *   formio:beforeLoad listener cancelled the load
     * @private
     */
    async _reloadAfterSubmit(lock = null, state = {}) {
      // A removed element would keep timers running that nothing clears
      if (!this.isConnected) return false;
      const holdsSubmitLock = this._holdsLock(lock);
      if (!holdsSubmitLock && !this._acquireBusyLock('reload')) return false;
      // Asked first, so a cancelled load leaves the current form, its state and token refresh as they are
      if (!this._proceedWithLoad()) return false;
      Object.assign(this, state);
      this._log.info('reload:afterSubmit');
      if (holdsSubmitLock) this._activeSubmission = null;
      try {
        await this.destroy();
      } catch (error) {
        this._releaseBusyLock();
        throw error;
      }
      return this._loadAfterBeforeLoad();
    }

    /**
     * Clears the form at the end of a submit whose contents the form's settings hide.
     * Like the reload, it keeps the calling submit()'s lock or takes the lock, and skips
     * while another call, such as a host load(), holds it.
     * @param {symbol|null} lock - The lock the calling submit() or draft() took, if any
     * @returns {Promise<boolean>} Whether the form was cleared
     * @private
     */
    async _clearAfterSubmit(lock = null) {
      if (!this.isConnected) return false;
      const holdsLock = this._holdsLock(lock);
      if (!holdsLock && !this._acquireBusyLock('clear')) return false;
      try {
        await this._clearForm();
      } finally {
        if (!holdsLock) this._releaseBusyLock();
      }
      return true;
    }

    /** True when the calling submit() or draft() still holds the busy lock */
    _holdsLock(lock) {
      return lock !== null && this._lockOwner === lock;
    }

    /**
     * Refreshes the authentication token by POSTing to the backend refresh endpoint.
     * Updates this.authToken with the new token if successful and automatically
     * schedules the next refresh based on the token's expiry time.
     *
     * The new token is immediately available to all Form.io requests through the
     * dynamic auth plugin without requiring any plugin re-registration.
     * Does nothing without an auth token (an anonymous or API key embed).
     *
     * @returns {Promise<void>} Resolves when refresh completes
     *
     * @fires ChefsFormViewer#formio:authTokenRefreshed - When token refresh succeeds
     * @fires ChefsFormViewer#formio:error - When token refresh fails
     *
     * @example
     * // Manually refresh the token
     * await viewer.refreshAuthToken();
     *
     * @example
     * // Listen for token refresh events
     * viewer.addEventListener('formio:authTokenRefreshed', (event) => {
     *   console.log('New token:', event.detail.authToken);
     *   console.log('Old token:', event.detail.oldToken);
     * });
     */
    async refreshAuthToken() {
      // Nothing to refresh: an empty refresh would only fail
      if (!this.authToken) {
        this._log.info('authToken:refresh:skip:noToken');
        return;
      }
      const base = this.getBaseUrl();
      const refreshUrl = `${base}/gateway/v1/auth/refresh`;
      try {
        const res = await fetch(refreshUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(this.authToken
              ? { Authorization: `Bearer ${this.authToken}` }
              : {}),
          },
          body: JSON.stringify({ refreshToken: this.authToken }),
        });
        if (!res.ok) {
          const msg = await this._parseError(
            res,
            'Failed to refresh auth token'
          );
          this._log.error('authToken:refresh:error', { msg });
          this._emit('formio:error', { error: msg });
          return;
        }
        const data = await res.json();
        if (data?.token) {
          const oldToken = this.authToken;
          this.authToken = data.token;
          this._log.info('authToken:refresh:ok');
          this._emit('formio:authTokenRefreshed', {
            authToken: data.token,
            oldToken,
          });
          // Schedule next refresh - NO plugin re-registration needed
          this._scheduleNextTokenRefresh();
        } else {
          this._log.warn('authToken:refresh:noToken', { data });
          this._emit('formio:error', { error: 'No token in refresh response' });
        }
      } catch (error) {
        this._log.error('authToken:refresh:exception', {
          error: error.message,
        });
        this._emit('formio:error', { error: error.message });
      }
    }

    /**
     * Updates user Authorization header and schedules refresh notification.
     * Expiry is automatically extracted from the JWT token's exp claim.
     *
     * This is for the host application's user token (OIDC/OAuth), which is
     * separate from the CHEFS API auth token (auth-token attribute).
     *
     * @param {Object} options
     * @param {string} options.token - Bearer token (required)
     * @param {number} [options.expiresAt] - Override expiry for non-JWT tokens (optional)
     * @param {number} [options.buffer=60] - Seconds before expiry to notify (optional)
     *
     * @fires ChefsFormViewer#formio:userTokenRefreshed - When token is updated
     * @fires ChefsFormViewer#formio:userTokenExpiring - When token is about to expire
     *
     * @example
     * // Standard JWT - expiry auto-extracted, 60s buffer
     * viewer.refreshUserToken({ token: accessToken });
     *
     * @example
     * // Custom buffer (e.g., 2 minutes before expiry)
     * viewer.refreshUserToken({ token: accessToken, buffer: 120 });
     *
     * @example
     * // Opaque token with manual expiry
     * viewer.refreshUserToken({ token: opaqueToken, expiresAt: 1234567890 });
     */
    refreshUserToken({ token, expiresAt, buffer = 60 }) {
      if (!token || typeof token !== 'string') {
        this._log.warn('refreshUserToken: invalid token');
        return;
      }

      // Auto-extract expiry from JWT, fall back to provided expiresAt
      const expiry = FormViewerUtils.getJwtExpiry(token) || expiresAt;

      // Update Authorization header in headers property
      const currentHeaders = this.headers || {};
      this.headers = { ...currentHeaders, Authorization: `Bearer ${token}` };

      // Update live evalContext if Form.io instance exists
      if (this.formioInstance?.options?.evalContext) {
        this.formioInstance.options.evalContext.headers =
          this._filterForbiddenHeaders(this.headers);
      }

      // Schedule refresh notification if we have an expiry
      if (expiry) {
        this.userTokenExpiresAt = expiry;
        this._scheduleUserTokenRefresh(buffer);
        this._log.info('userToken:refreshed', { expiresAt: expiry, buffer });
      } else {
        this._log.info('userToken:updated (no expiry, refresh not scheduled)');
      }

      this._emit('formio:userTokenRefreshed', { expiresAt: expiry || null });
    }

    /**
     * Sets arbitrary host application data that will be available in Form.io's evalContext.
     *
     * This allows host applications to pass datasets, objects, lookup tables, or any
     * structured data that form components can read via custom JavaScript (calculated
     * values, conditional logic, default values, etc.). The data is accessible in
     * Form.io components as `host` (e.g., `host.myData`, `host.config.setting`).
     *
     * By default, data is shallow-merged with existing hostData. Use `{ replace: true }`
     * to completely replace all existing hostData.
     *
     * If the form is already initialized, the evalContext is updated immediately so
     * components can access the new data without reloading the form.
     *
     * @param {Object} data - Arbitrary data object to add to evalContext. Must be a non-null, non-array object.
     * @param {Object} [options] - Configuration options
     * @param {boolean} [options.replace=false] - If true, replaces all hostData; if false, shallow merges with existing
     * @returns {void}
     *
     * @fires ChefsFormViewer#formio:hostDataChanged - After data is updated, with { hostData } payload
     *
     * @example
     * // Set initial host data
     * viewer.setHostData({
     *   lookupTable: [{ code: 'A', name: 'Alpha' }, { code: 'B', name: 'Beta' }],
     *   config: { maxItems: 10, enableFeatureX: true }
     * });
     *
     * @example
     * // Merge additional data (default behavior)
     * viewer.setHostData({ newDataset: fetchedResults });
     *
     * @example
     * // Replace all hostData
     * viewer.setHostData({ freshData: newData }, { replace: true });
     *
     * @example
     * // In Form.io calculated value or conditional:
     * // value = host.lookupTable?.find(x => x.code === data.selectedCode)?.name || '';
     * // show = host.config?.enableFeatureX === true;
     */
    setHostData(data, options = {}) {
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        this._log.warn(
          'setHostData: data must be a non-null, non-array object'
        );
        return;
      }

      const replace = options.replace === true;

      if (replace) {
        this.hostData = { ...data };
      } else {
        this.hostData = { ...this.hostData, ...data };
      }

      // Update live evalContext if Form.io instance exists
      if (this.formioInstance?.options?.evalContext) {
        this.formioInstance.options.evalContext.host = this.hostData;
      }

      this._log.info('hostData:updated', {
        keys: Object.keys(this.hostData),
        replace,
      });
      this._emit('formio:hostDataChanged', { hostData: this.hostData });
    }

    /**
     * Gets the current host data object.
     *
     * Returns a shallow copy of the hostData to prevent external mutation.
     * Returns null if no hostData has been set.
     *
     * @returns {Object|null} Copy of current hostData or null if not set
     *
     * @example
     * const currentData = viewer.getHostData();
     * console.log(currentData?.config?.maxItems);
     */
    getHostData() {
      return this.hostData ? { ...this.hostData } : null;
    }

    /**
     * Programmatically submits the form data to the backend.
     *
     * Sets the submit flag and posts current form data to the submission endpoint.
     * Equivalent to user clicking a submit button.
     *
     * @returns {Promise<void>} Resolves when submission completes
     *
     * @fires ChefsFormViewer#formio:beforeSubmit - Before submission begins (cancelable)
     * @fires ChefsFormViewer#formio:submit - When submission starts
     * @fires ChefsFormViewer#formio:submitDone - When submission succeeds
     * @fires ChefsFormViewer#formio:beforeAutoReload - Before auto-reload starts (cancelable, if auto-reload enabled)
     * @fires ChefsFormViewer#formio:autoReload - When auto-reload begins (if auto-reload enabled)
     * @fires ChefsFormViewer#formio:autoReloadComplete - When auto-reload completes (if auto-reload enabled)
     * @fires ChefsFormViewer#formio:error - If submission or auto-reload fails
     *
     * @example
     * // Submit form programmatically
     * await viewer.submit();
     */
    async submit() {
      await this._submitHoldingLock('submit', true);
    }

    /**
     * Saves the form data to the backend as a draft (not final submission).
     *
     * Sets the submit flag to false and posts current form data. Allows users
     * to save progress without final submission. Only for forms whose settings
     * allow submitters to save drafts; a Public form never does.
     *
     * @returns {Promise<void>} Resolves when draft save completes
     *
     * @fires ChefsFormViewer#formio:beforeSubmit - Before save begins (cancelable)
     * @fires ChefsFormViewer#formio:submit - When save starts
     * @fires ChefsFormViewer#formio:submitDone - When save succeeds
     * @fires ChefsFormViewer#formio:error - If save fails, or the form does not allow drafts
     *
     * @example
     * // Save as draft
     * await viewer.draft();
     */
    async draft() {
      if (this._submitsToChefs() && !this._draftsAllowed()) {
        this._log.warn('draft:notAllowed', { formId: this.formId });
        this._emit('formio:error', {
          error: 'This form does not allow saving drafts.',
        });
        return;
      }
      await this._submitHoldingLock('draft', false);
    }

    /**
     * CHEFS keeps a draft only when the form allows drafts. A Public form never
     * does: there is no account to return to it.
     * @private
     */
    _draftsAllowed() {
      return (
        this.form?.enableSubmitterDraft === true &&
        !this.form.identityProviders?.some((idp) => idp.code === 'public')
      );
    }

    /** True when submits and drafts go to CHEFS rather than to the host */
    _submitsToChefs() {
      return this.submitMode !== 'host' && this.submitMode !== 'none';
    }

    /**
     * Runs a programmatic submit or draft under the busy lock. A reload at the end
     * releases the lock before formio:ready, and a ready handler may take it again,
     * so the lock is only released here if this call still holds it.
     * @private
     */
    async _submitHoldingLock(actionName, isSubmit) {
      if (!this._acquireBusyLock(actionName)) return;
      const lock = Symbol(actionName);
      this._lockOwner = lock;
      const run = (async () => {
        try {
          await this._programmaticSubmit(isSubmit, lock);
        } finally {
          if (this._lockOwner === lock) this._releaseBusyLock();
          if (this._activeSubmission === run) this._activeSubmission = null;
        }
      })();
      this._activeSubmission = run;
      return run;
    }

    /**
     * Programmatically trigger print using direct print configuration.
     * - If submissionId is present, prints the stored submission.
     * - Otherwise, prints current draft data.
     *
     * @param {Object} options - Optional configuration/context
     * @example
     * await viewer.print(); // auto-detects submission vs draft
     */
    async print(options = {}) {
      if (this._isAnonymous()) {
        this._rejectAnonymous('Printing');
        return;
      }
      if (!this._acquireBusyLock('print')) return;
      try {
        const isSubmissionPrint = !!this.submissionId;
        const url = isSubmissionPrint
          ? this._resolveUrl('printSubmission')
          : this._resolveUrl('printDraft');

        const currentSubmission = this.getSubmission() || {};
        const submissionData =
          options.submissionData ||
          currentSubmission?.data ||
          currentSubmission?.submission?.data ||
          {};

        const payload = isSubmissionPrint
          ? options.payload || {}
          : options.payload || { submission: { data: submissionData } };

        const proceed = this._emitCancelable('formio:beforePrint', {
          formId: this.formId,
          submissionId: this.submissionId,
          isDraft: !isSubmissionPrint,
          url,
          payload,
          options,
        });
        if (!proceed) return;
        const allowed = await this._waitUntil();
        if (!allowed) return;

        const headers = this._mergeHeadersWithAuth(
          payload && Object.keys(payload).length
            ? { 'Content-Type': 'application/json' }
            : {},
          this._buildAuthHeader(url),
          url
        );

        const res = await fetch(url, {
          method: 'POST',
          headers,
          body:
            payload && Object.keys(payload).length
              ? JSON.stringify(payload)
              : undefined,
        });

        if (!res.ok) {
          const msg =
            (await this._parseError(res, 'Print failed')) || 'Print failed';
          this._log.error('print:error', { msg, status: res.status });
          this._emit('formio:error', { error: msg });
          return;
        }

        this._log.debug('print:response:headers', {
          status: res.status,
          contentType: res.headers.get('content-type'),
          contentDisposition: res.headers.get('content-disposition'),
          exposedHeaders: res.headers.get('access-control-expose-headers'),
        });

        this.downloadFile.data = await res.blob();
        this.downloadFile.headers = {
          'content-type':
            res.headers.get('content-type') || 'application/octet-stream',
          'content-disposition':
            res.headers.get('content-disposition') ||
            'attachment; filename="document.pdf"',
        };
        this._triggerFileDownload();

        this._log.info('print:ok', {
          submissionId: this.submissionId,
          isDraft: !isSubmissionPrint,
        });
        this._emit('formio:printDone', {
          submissionId: this.submissionId,
          isDraft: !isSubmissionPrint,
        });
      } catch (error) {
        this._log.error('print:error', { error: error.message });
        this._emit('formio:error', { error: error.message });
      } finally {
        this._releaseBusyLock();
      }
    }

    /**
     * Sets the form data programmatically (pre-fills the form).
     *
     * Updates the Form.io instance with the provided data object.
     * Useful for editing existing submissions or pre-populating forms.
     *
     * @param {Object} data - The data object to populate the form with
     *
     * @example
     * // Pre-fill form with data
     * viewer.setSubmission({
     *   firstName: 'John',
     *   lastName: 'Doe',
     *   email: 'john@example.com'
     * });
     */
    setSubmission(data) {
      if (!this.formioInstance) return;
      if (this.formioInstance.setSubmission)
        this.formioInstance.setSubmission({ data });
      else this.formioInstance.submission = { data };
    }

    /**
     * Gets the current form data from the Form.io instance.
     *
     * Retrieves the current state of all form fields as a data object.
     * Returns null if form is not yet initialized.
     *
     * @returns {Object|null} Current form data object, or null if not available
     *
     * @example
     * // Get current form data
     * const data = viewer.getSubmission();
     * console.log(data?.data?.firstName); // Access field values
     */
    getSubmission() {
      return this.formioInstance?.submission || null;
    }

    /**
     * Displays submission data in read-only mode without submitting to CHEFS.
     *
     * Used internally by submit-mode="host" to display form data after the host
     * handles submission. Reloads the form in read-only mode and populates it
     * with the provided data.
     *
     * @param {Object} data - The form data object to display
     * @param {symbol|null} lock - The lock the calling submit() or draft() took, if any
     * @returns {Promise<boolean>} Whether the form reloaded read-only with the data
     * @private
     */
    async _displayAsReadOnly(data, lock = null) {
      this._log.info('_displayAsReadOnly:begin');

      // A skipped reload leaves the current form as it is, so the data is not applied to it
      if (!(await this._reloadAfterSubmit(lock, { readOnly: true }))) {
        this._log.info('_displayAsReadOnly:skipped');
        return false;
      }
      this.setSubmission(data);

      this._log.info('_displayAsReadOnly:done');
      return true;
    }

    /**
     * Destroys the Form.io instance and cleans up resources.
     *
     * Safely destroys the current Form.io instance to prevent memory leaks.
     * Called automatically when the element is disconnected from DOM.
     *
     * @returns {Promise<void>} Resolves when cleanup is complete
     *
     * @example
     * // Manually destroy (usually not needed)
     * await viewer.destroy();
     */
    async destroy() {
      // Clean up auth token refresh timer
      if (this._jwtRefreshTimer) {
        clearTimeout(this._jwtRefreshTimer);
        this._jwtRefreshTimer = null;
      }
      // Clean up user token refresh timer
      if (this._userTokenRefreshTimer) {
        clearTimeout(this._userTokenRefreshTimer);
        this._userTokenRefreshTimer = null;
      }
      const activeLoad = this._turnstileCancel ? this._activeLoad : null;
      const activeSubmission = this._turnstileCancel
        ? this._activeSubmission
        : null;
      if (this._turnstileCancel) {
        this._turnstileCancel();
        this._turnstileCancel = null;
      }
      if (activeLoad) {
        await activeLoad.catch(() => {});
      }
      if (activeSubmission) {
        await activeSubmission.catch(() => {});
      }
      if (this.formioInstance?.destroy) this.formioInstance.destroy();
      this.formioInstance = null;
    }

    // Internals
    /** Compute base URL when not explicitly provided */
    getBaseUrl() {
      if (this.baseUrl) return this.baseUrl;
      const loadedFrom = this._releaseLocation();
      if (loadedFrom) return loadedFrom.baseUrl;
      return FormViewerUtils.parseBaseUrl(globalThis.location);
    }

    /** Where this release script was loaded from, or null */
    _releaseLocation() {
      return FormViewerUtils.parseReleaseUrl(
        this._scriptSrc,
        this._release.version
      );
    }

    /** URL of this release's folder, e.g. https://host/app/embed/1.0.0 */
    _releaseUrl() {
      const loadedFrom = this._releaseLocation();
      if (loadedFrom) return loadedFrom.releaseUrl;
      return `${this.getBaseUrl()}/embed/${this._release.version}`;
    }

    /** Default asset URLs: the release folder in a release, otherwise the v1 asset routes */
    _defaultAssetUrls(base) {
      if (this._release.version) {
        const root = this._releaseUrl();
        return Object.fromEntries(
          Object.entries(ASSETS).map(([key, asset]) => [
            key,
            `${root}/${asset.path}`,
          ])
        );
      }
      return {
        // Complete CHEFS CSS bundle (includes Bootstrap, Vuetify, Form.io, custom styles)
        mainCss: `${base}/webcomponents/v1/assets/chefs-index.css`,
        formioJs: `${base}/webcomponents/v1/assets/formio.js`,
        componentsJs: `${base}/webcomponents/v1/form-viewer/components`,
        // CHEFS theme CSS with CSS variables and theming
        themeCss: `${base}/webcomponents/v1/assets/chefs-theme.css`,
        // Local Font Awesome 4.7 for Form.io icon classes (fa fa-*), so fonts load in Shadow DOM.
        // Embedders can override via endpoints.iconsCss, or disable via 'no-icons'.
        iconsCss: `${base}/webcomponents/v1/assets/font-awesome/css/font-awesome.min.css`,
      };
    }

    /** URL of the Font Awesome fonts folder used by the default icons CSS */
    _fontAwesomeFontsUrl() {
      if (this._release.version) {
        return `${this._releaseUrl()}/${FONT_AWESOME_FONTS}`;
      }
      return `${this.getBaseUrl()}/webcomponents/v1/assets/font-awesome/fonts`;
    }

    /**
     * SRI hash for an asset loaded from this release's folder. Null for an
     * overridden URL and for a build that is not a release.
     */
    _assetIntegrity(key, url) {
      const asset = ASSETS[key];
      if (!asset || !this._release.version) return null;
      if (url !== `${this._releaseUrl()}/${asset.path}`) return null;
      return this._release.integrity[asset.path] || null;
    }

    /**
     * Attempts to acquire the busy lock for an action.
     * Logs and returns false if already busy, otherwise sets busy and returns true.
     * @param {string} actionName - Name of the action (for logging)
     * @returns {boolean} True if lock acquired, false if busy
     */
    _acquireBusyLock(actionName) {
      if (this._isBusy) {
        this._log.info(`${actionName}:skip:busy`);
        return false;
      }
      this._isBusy = true;
      return true;
    }

    /**
     * Releases the busy lock.
     */
    _releaseBusyLock() {
      this._isBusy = false;
      this._lockOwner = null;
    }

    /**
     * True without CHEFS credentials: requests then use the anonymous Public form routes.
     * A host that points schema or submit at its own endpoint (for example a proxy that
     * adds the key) is not anonymous, so it keeps the keyed behaviour.
     */
    _isAnonymous() {
      return (
        !this.authToken &&
        !this.apiKey &&
        typeof this.onBuildAuthHeader !== 'function' &&
        !this.endpoints?.schema &&
        !this.endpoints?.submit
      );
    }

    /**
     * The schema Form.io renders. Anonymous embeds cannot download uploads, so each file upload
     * field gets Form.io's uploadOnly setting and lists its files as text, not links. The
     * published schema itself is left as it is.
     * @param {Object} schema - The published form schema
     * @returns {Object} The schema to render
     */
    _schemaForMode(schema) {
      if (!this._isAnonymous() || !schema || typeof schema !== 'object') {
        return schema;
      }
      const copy = structuredClone(schema);
      const pending = [copy];
      while (pending.length) {
        const node = pending.pop();
        if (Array.isArray(node)) {
          pending.push(...node);
        } else if (node && typeof node === 'object') {
          if (node.type === 'simplefile') node.uploadOnly = true;
          pending.push(...Object.values(node));
        }
      }
      return copy;
    }

    /**
     * Reports a feature that needs CHEFS credentials when the component has none
     * @param {string} action - What was attempted, e.g. 'Printing'
     * @returns {string} The error message emitted with formio:error
     */
    _rejectAnonymous(action) {
      const error = `${action} needs an API key or auth token.`;
      this._log.warn('anonymous:unsupported', { action });
      this._emit('formio:error', { error });
      return error;
    }

    /** Headers for a schema, submit or file request; anonymous requests carry no credentials or host headers */
    _chefsHeaders(url, headers, anonymous) {
      if (anonymous) {
        return this._turnstileProof
          ? { ...headers, 'X-Chefs-Turnstile-Proof': this._turnstileProof }
          : headers;
      }
      return this._mergeHeadersWithAuth(
        headers,
        this._buildAuthHeader(url),
        url
      );
    }

    async _readErrorJson(res) {
      return res?.json ? res.json().catch(() => null) : null;
    }

    _withAnonymousHint(msg, status, code, anonymous) {
      if (
        anonymous &&
        [401, 403, 404].includes(status) &&
        code !== 'TURNSTILE_REQUIRED'
      ) {
        const sentence = /[.!?]$/.test(msg) ? msg : `${msg}.`;
        return `${sentence} ${ANONYMOUS_HINT}`;
      }
      return msg;
    }

    _formatRequestError(res, errJson, fallback, anonymous) {
      const msg = this.parsers.error(errJson) || fallback;
      return this._withAnonymousHint(msg, res.status, errJson?.code, anonymous);
    }

    /**
     * Error message for a failed schema or submit request
     * @param {boolean} anonymous - Whether the request was sent anonymously
     */
    async _requestError(res, fallback, anonymous) {
      if (anonymous && [401, 403, 404].includes(res.status)) {
        const errJson = await this._readErrorJson(res);
        return this._formatRequestError(res, errJson, fallback, anonymous);
      }
      const msg = await this._parseError(res, fallback);
      return this._withAnonymousHint(msg, res.status, null, anonymous);
    }

    _readTurnstileGateEvent(event, iframe, expectedFormId) {
      if (event.source !== iframe.contentWindow) return null;
      const data = event.data;
      if (!data || typeof data.type !== 'string') return null;
      if (String(data.formId || '').toLowerCase() !== expectedFormId) {
        return null;
      }
      return data;
    }

    _mountTurnstileIframe(host, iframe, onCancel) {
      if (this.formioInstance) {
        const dialog = FormViewerUtils.createElement('dialog', {
          'aria-label': 'Bot verification',
          style:
            'border:0;border-radius:6px;padding:0;width:min(520px,92vw);max-width:520px;box-shadow:0 8px 30px rgba(0,0,0,0.3);overflow:hidden;',
        });
        dialog.appendChild(iframe);
        host.replaceChildren(dialog);
        if (typeof dialog.showModal === 'function') {
          const handleCancel = (event) => {
            event.preventDefault();
            onCancel();
          };
          dialog.addEventListener('cancel', handleCancel);
          dialog.showModal();
          return () => {
            dialog.removeEventListener('cancel', handleCancel);
            if (dialog.open) dialog.close();
            dialog.remove();
          };
        }
      }
      host.replaceChildren(iframe);
      iframe.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      return () => iframe.remove();
    }

    _requestTurnstileVerification() {
      if (this._turnstilePending) return this._turnstilePending;

      const gateBase = this._resolveUrl('turnstileGate');
      const gateUrl = new URL(gateBase, globalThis.location.href);
      gateUrl.searchParams.set('origin', globalThis.location.origin);
      const expectedOrigin = gateUrl.origin;
      const expectedFormId = String(this.formId || '').toLowerCase();

      const host =
        this._root.querySelector('#turnstile-gate-container') ||
        this._root.querySelector('#formio-container');
      if (!host) {
        return Promise.reject(
          new Error('Bot verification could not be shown.')
        );
      }

      this._turnstilePending = new Promise((resolve, reject) => {
        const iframe = FormViewerUtils.createElement('iframe', {
          src: gateUrl.toString(),
          title: 'Bot verification',
          style: 'width:100%;min-height:240px;border:0;display:block;',
        });

        let unmount = () => iframe.remove();
        let readyTimer = setTimeout(() => {
          cleanup();
          reject(new Error('Bot verification is currently unavailable.'));
        }, 15000);

        const cleanup = () => {
          clearTimeout(readyTimer);
          globalThis.removeEventListener('message', onMessage);
          unmount();
          if (this._turnstileCancel === cancel) this._turnstileCancel = null;
          this._turnstilePending = null;
        };

        const cancel = () => {
          cleanup();
          reject(new Error('Bot verification was cancelled.'));
        };

        const onMessage = (event) => {
          if (event.origin !== expectedOrigin) return;
          const data = this._readTurnstileGateEvent(
            event,
            iframe,
            expectedFormId
          );
          if (!data) return;
          if (data.type === 'chefs-turnstile:ready') {
            clearTimeout(readyTimer);
            return;
          }
          if (data.type === 'chefs-turnstile:cancelled') {
            cancel();
            return;
          }
          if (data.type === 'chefs-turnstile:verified') {
            cleanup();
            this._turnstileProof = data.proof || null;
            resolve(this._turnstileProof);
          }
        };

        this._turnstileCancel = cancel;
        globalThis.addEventListener('message', onMessage);
        unmount = this._mountTurnstileIframe(host, iframe, cancel);
      });

      return this._turnstilePending;
    }

    async _ensureFreshTurnstileProof(usedProof) {
      if (this._turnstileProof && this._turnstileProof !== usedProof) {
        return this._turnstileProof;
      }
      if (this._turnstileProof === usedProof) {
        this._turnstileProof = null;
      }
      return this._requestTurnstileVerification();
    }

    async _fetchWithTurnstile(send, anonymous) {
      const usedProof = this._turnstileProof;
      let res = await send();
      if (!anonymous || res.ok || res.status !== 403) {
        return { res, errJson: null };
      }
      const errJson = await this._readErrorJson(res);
      if (errJson?.code !== 'TURNSTILE_REQUIRED') {
        return { res, errJson };
      }
      await this._ensureFreshTurnstileProof(usedProof);
      res = await send();
      return { res, errJson: null };
    }

    /** formio:submitDone detail, with the form's confirmation settings for the host to follow */
    _submitDoneDetail(submission) {
      return {
        submission,
        showConfirmationId: this.form?.showSubmissionConfirmation === true,
        hideContent: this.form?.hideSubmissionContentOnSuccess === true,
      };
    }

    /** Default backend endpoints; embedders can override via .endpoints */
    _defaultEndpoints() {
      const base = this.getBaseUrl();
      const fid = this.formId || ':formId';
      const sid = this.submissionId || ':submissionId';
      // Without credentials, a Public form loads, submits and uploads through the anonymous routes
      const anonymous = this._isAnonymous();
      const formRoutes = anonymous ? 'public' : 'form-viewer';
      const files = anonymous
        ? `${base}/webcomponents/v1/public/${fid}/files`
        : `${base}/webcomponents/v1/files`;
      return {
        ...this._defaultAssetUrls(base),

        schema: `${base}/webcomponents/v1/${formRoutes}/${fid}/schema`,
        submit: `${base}/webcomponents/v1/${formRoutes}/${fid}/submit`,
        readSubmission: `${base}/webcomponents/v1/form-viewer/${fid}/submission/${sid}`,
        printSubmission: `${base}/webcomponents/v1/print/${fid}/submission/${sid}/print`,
        printDraft: `${base}/webcomponents/v1/print/${fid}/print`,

        // simplefile component routes; anonymous embeds have no download route
        files,
        deleteFile: `${files}/:fileId`,
        ...(anonymous
          ? {
              turnstileGate: `${base}/webcomponents/v1/public/${fid}/turnstile-gate`,
            }
          : { getFile: `${files}/:fileId` }),
        uploadFile: anonymous ? files : `${files}?formId=${fid}`,

        // bcgeoaddress component routes
        bcgeoaddress: `${base}/webcomponents/v1/bcgeoaddress/advance/address`,
      };
    }

    _urls() {
      const d = this._defaultEndpoints();
      const u = { ...d, ...this.endpoints };
      return u;
    }

    _buildAuthHeader(url) {
      if (typeof this.onBuildAuthHeader === 'function') {
        const customHeader = this.onBuildAuthHeader(url);
        if (customHeader && typeof customHeader === 'object') {
          return customHeader;
        }
      }

      // Prefer gateway token (X-Chefs-Gateway-Token) over Basic auth
      if (url.startsWith(this.getBaseUrl())) {
        if (this.authToken) {
          return { 'X-Chefs-Gateway-Token': this.authToken };
        }

        if (this.formId && this.apiKey) {
          try {
            return FormViewerUtils.createBasicAuthHeader(
              this.formId,
              this.apiKey
            );
          } catch (e) {
            this._log.warn('Failed to create Basic Auth header', {
              error: e.message,
            });
          }
        }
      }

      return {};
    }

    /**
     * Checks if a header value should be blocked from passthrough.
     * Specifically blocks Authorization Basic auth to prevent overriding CHEFS Basic auth.
     *
     * @param {string} headerName - Header name (case-insensitive)
     * @param {string} headerValue - Header value
     * @returns {boolean} True if header should be blocked
     * @private
     */
    _isPassthroughHeaderBlocked(headerName, headerValue) {
      const lowerName = headerName.toLowerCase();

      // Block headers in the blocklist
      if (BLOCKED_PASSTHROUGH_HEADERS.has(lowerName)) {
        return true;
      }

      // Block Authorization Basic auth (CHEFS may use Basic auth as fallback)
      if (
        lowerName === 'authorization' &&
        headerValue &&
        headerValue.trim().toLowerCase().startsWith('basic ')
      ) {
        return true;
      }

      return false;
    }

    /**
     * Filters out browser-forbidden headers from a headers object.
     * Prevents "Refused to set unsafe header" warnings when headers are used
     * in XMLHttpRequest.setRequestHeader() calls within Form.io custom JavaScript.
     *
     * @param {Object} headers - Headers object to filter
     * @returns {Object} Filtered headers object with forbidden headers removed
     * @private
     */
    _filterForbiddenHeaders(headers) {
      if (!headers || typeof headers !== 'object') {
        return headers;
      }

      const filtered = {};
      for (const [key, value] of Object.entries(headers)) {
        const lowerKey = key.toLowerCase();
        // Skip forbidden headers and forbidden patterns
        if (
          !FORBIDDEN_XHR_HEADERS.has(lowerKey) &&
          !isForbiddenHeaderPattern(key)
        ) {
          filtered[key] = value;
        }
      }
      return filtered;
    }

    /**
     * Gets passthrough headers from host application if provided via callback.
     * Allows host applications to inject headers that will be passed through
     * to CHEFS backend requests for downstream services.
     *
     * @param {string} url - Request URL
     * @returns {Object|undefined} Passthrough headers object or undefined
     * @private
     */
    _getPassthroughHeaders(url) {
      if (typeof this.onPassthroughHeaders === 'function') {
        const result = this.onPassthroughHeaders(url);
        if (result && typeof result === 'object') {
          // Filter out blocked headers
          const filtered = {};
          for (const [key, value] of Object.entries(result)) {
            if (!this._isPassthroughHeaderBlocked(key, value)) {
              filtered[key] = value;
            }
          }
          return Object.keys(filtered).length > 0 ? filtered : undefined;
        }
      }
      return undefined;
    }

    /**
     * Merges auth headers with existing headers, preserving passthrough headers
     * from the host application so they can be passed downstream to CHEFS backend.
     * CHEFS uses X-Chefs-Gateway-Token for authentication, but passthrough headers
     * from the host application are preserved for downstream services.
     *
     * @param {Object} existingHeaders - Existing headers object (may contain passthrough headers)
     * @param {Object} authHeaders - CHEFS auth headers (X-Chefs-Gateway-Token)
     * @param {string} url - Request URL (for callback-based passthrough headers)
     * @returns {Object} Merged headers with passthrough headers preserved
     * @private
     */
    _mergeHeadersWithAuth(existingHeaders = {}, authHeaders = {}, url = '') {
      const merged = { ...existingHeaders, ...authHeaders };

      // Get passthrough headers from callback if provided
      const passthroughHeaders = this._getPassthroughHeaders(url);
      if (passthroughHeaders) {
        // Merge passthrough headers, filtering out blocked headers
        for (const [key, value] of Object.entries(passthroughHeaders)) {
          if (!this._isPassthroughHeaderBlocked(key, value)) {
            merged[key] = value;
          }
        }
      }

      // Preserve Authorization header from existing headers if present
      // (in case Form.io or other code sets it, but don't override CHEFS Basic auth)
      const authKey = Object.keys(existingHeaders).find(
        (key) => key.toLowerCase() === 'authorization'
      );
      if (authKey && existingHeaders[authKey]) {
        // Only preserve if it's not Basic auth (CHEFS Basic auth is already in authHeaders)
        const authValue = existingHeaders[authKey];
        if (!authValue.trim().toLowerCase().startsWith('basic ')) {
          merged[authKey] = existingHeaders[authKey];
        }
      }

      return merged;
    }

    _getSubmitButtonKey() {
      return this.submitButtonKey || 'submit';
    }

    /**
     * Resolve URL using pure function with current component state
     * @param {string} endpointKey - Endpoint key to resolve
     * @param {Object} customParams - Custom parameters (optional)
     * @returns {string} Resolved URL
     */
    _resolveUrl(endpointKey, customParams = {}) {
      const params = {
        formId: this.formId,
        submissionId: this.submissionId,
        ...customParams,
      };
      return FormViewerUtils.resolveUrl(
        this._urls(),
        endpointKey,
        params,
        this.endpoints || {}
      );
    }

    /**
     * Internal helper to perform programmatic submit/draft with a single path
     * @param {boolean} isSubmit True for submit, false for draft
     * @param {symbol|null} lock - The lock the calling submit() or draft() took
     */
    async _programmaticSubmit(isSubmit, lock = null) {
      if (!this.formioInstance) return;
      this._log.info(isSubmit ? 'submit:programmatic' : 'draft:programmatic');
      const currentData =
        this.formioInstance?.submission?.data ||
        (typeof this.formioInstance.getValue === 'function'
          ? this.formioInstance.getValue()
          : this.formioInstance?.data) ||
        {};
      const submitKey = this._getSubmitButtonKey();
      currentData[submitKey] = isSubmit;
      await this._manualSubmit({ data: currentData }, isSubmit, lock);
    }

    _emit(name, detail, opts = {}) {
      // debug: emit
      const ev = new CustomEvent(name, {
        detail,
        bubbles: true,
        composed: true,
        cancelable: !!opts.cancelable,
      });
      return this.dispatchEvent(ev);
    }

    async _createFormioInstance(container, schema, options) {
      const hasCreateForm = FormViewerUtils.validateGlobalMethods(
        globalThis,
        'Formio',
        ['createForm']
      );

      if (hasCreateForm) {
        return globalThis.Formio.createForm(container, schema, options);
      }
      return new globalThis.Formio.Form(container, schema, options);
    }

    _configureInstanceEndpoints() {
      this.formioInstance.url = this._resolveUrl('submit');
    }

    async _parseError(res, fallback) {
      const errJson = await res.json().catch(() => null);
      return this.parsers.error(errJson) || fallback;
    }

    /**
     * Generic resource hint helper
     * @param {string} rel - The relationship type (preload, prefetch, preconnect, dns-prefetch)
     * @param {string} href - The URL to hint
     * @param {Object} options - Additional options (as, type, crossOrigin, etc.)
     */
    _addResourceHint(rel, href, options = {}) {
      if (!href) return;

      // Check if hint already exists
      const selector = `link[rel="${rel}"][href="${href}"]`;
      if (document.querySelector(selector)) return;

      const attributes = {
        rel,
        href,
        ...options,
      };

      const link = FormViewerUtils.createElement('link', attributes);
      FormViewerUtils.appendElement(link, null, document.head);
      this._log.debug(`Added ${rel} hint for: ${href}`);
    }

    /** Load a stylesheet into shadow or document head preserving URL resolution, with timeout and error handling */
    async _loadCssIntoRoot(href, integrity = null) {
      try {
        FormViewerUtils.validateAssetUrl(href, 'css');
      } catch (err) {
        this._log.error(err.message, { href });
        return false;
      }
      return await new Promise((resolve) => {
        let settled = false;
        const timeout = setTimeout(() => {
          if (!settled) {
            settled = true;
            this._log.error('CSS load timed out', { href });
            resolve(false);
          }
        }, 10000); // 10s timeout
        const linkElement = FormViewerUtils.createElement('link', {
          rel: 'stylesheet',
          href,
          ...FormViewerUtils.sriAttributes(integrity),
        });
        linkElement.onload = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            resolve(true);
          }
        };
        linkElement.onerror = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            this._log.error('CSS load failed', { href });
            resolve(false);
          }
        };
        const targetParent =
          this._root === this.shadowRoot ? this.shadowRoot : document.head;
        FormViewerUtils.appendElement(linkElement, targetParent);
      });
    }

    /** Injects a script into document head, with timeout and error handling */
    _injectScript(src, integrity = null) {
      try {
        FormViewerUtils.validateAssetUrl(src, 'js');
      } catch (err) {
        this._log.error(err.message, { src });
        return Promise.resolve(false);
      }
      return new Promise((resolve) => {
        let settled = false;
        const timeout = setTimeout(() => {
          if (!settled) {
            settled = true;
            this._log.error('Script load timed out', { src });
            resolve(false);
          }
        }, 10000); // 10s timeout
        const script = FormViewerUtils.createElement('script', {
          src,
          ...FormViewerUtils.sriAttributes(integrity),
        });
        script.onload = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            resolve(true);
          }
        };
        script.onerror = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            this._log.error('Script load failed', { src });
            resolve(false);
          }
        };
        FormViewerUtils.appendElement(script, null, document.head);
      });
    }

    /** Generate Font Awesome @font-face CSS */
    _getFontFaceCSS() {
      return FormViewerUtils.generateFontFaceCSS(this._fontAwesomeFontsUrl());
    }

    /** Generate icon color inheritance CSS */
    _getIconColorCSS() {
      return FormViewerUtils.generateIconColorCSS();
    }

    /** Generate icon neutralization CSS */
    _getNeutralizeCSS() {
      return FormViewerUtils.generateIconNeutralizeCSS();
    }

    /** Inject global style (document head) */
    _injectGlobalStyle(id, css) {
      FormViewerUtils.injectStyle(css, document.head, id);
    }

    /** Inject style into Shadow DOM */
    _injectShadowStyle(css) {
      if (this._root !== this.shadowRoot) return;
      FormViewerUtils.injectStyle(css, this.shadowRoot);
    }

    /** Apply submission data to the live instance with best-effort redraw */
    async _setSubmissionOnInstance(dataToApply, opts) {
      if (typeof this.formioInstance?.setSubmission === 'function') {
        await this.formioInstance.setSubmission({ data: dataToApply }, opts);
        return;
      }
      this.formioInstance.submission = { data: dataToApply };
      if (typeof this.formioInstance?.redraw === 'function') {
        await this.formioInstance.redraw();
      }
    }

    /** Re-emit core Form.io events as component-level CustomEvents */
    _wireInstanceEvents() {
      this.formioInstance.on('render', () => {
        this._emit('formio:render', { form: this.form });
        this._ensurePrintButtonEnabled('render');
      });
      this.formioInstance.on('change', (evt) =>
        this._emit('formio:change', {
          changed: evt.changed,
          submission: evt.submission,
        })
      );
      this.formioInstance.on('submit', (payload) =>
        this._emit('formio:submit', { submission: payload })
      );
      this.formioInstance.on('submitDone', (result) =>
        this._emit('formio:submitDone', this._submitDoneDetail(result))
      );
      this.formioInstance.on('error', (err) =>
        this._emit('formio:error', { error: err?.message || String(err) })
      );

      // Form.io Event action hook for printing
      if (this.formioInstance?.on && this.printEventName) {
        this.formioInstance.on(this.printEventName, async (evt) => {
          try {
            await this.print({ trigger: 'formioEvent', event: evt });
          } catch (error) {
            this._log.error('print:event:error', { error: error.message });
            this._emit('formio:error', { error: error.message });
          }
        });
      }
    }

    /**
     * Safe component lookup by key without assuming Form.io getComponent signature.
     */
    _findComponentByKey(key) {
      // Try Form.io's getComponent if available (single argument to avoid signature issues)
      if (typeof this.formioInstance?.getComponent === 'function') {
        try {
          const maybe = this.formioInstance.getComponent(key);
          if (maybe) return maybe;
        } catch (err) {
          this._log.debug('print:findComponent:getComponent:error', {
            key,
            error: err?.message || String(err),
          });
        }
      }

      // Fallback: walk components
      if (typeof this.formioInstance?.everyComponent === 'function') {
        let match = null;
        this.formioInstance.everyComponent((comp) => {
          if (!match && comp?.component?.key === key) {
            match = comp;
          }
        });
        if (match) return match;
      }

      return null;
    }

    /**
     * Enable the print button even when the form is rendered read-only.
     * This only targets the configured print button key and is invoked after init/render
     * (including auto-reload) to allow hardcopy printing of submitted data.
     */
    _ensurePrintButtonEnabled(source = 'unknown') {
      const entry = { source, key: this.printButtonKey };

      // Printing needs credentials, so an anonymous form leaves the button as Form.io sets it
      if (!this.formioInstance || !this.printButtonKey || this._isAnonymous())
        return;

      const component = this._findComponentByKey(this.printButtonKey);
      if (!component) {
        this._log.debug('print:enable:notFound', entry);
        return;
      }

      try {
        // Override shouldDisabled for this component only so Form.io readOnly
        // does not disable the configured print button.
        Object.defineProperty(component, 'shouldDisabled', {
          get: () => false,
          configurable: true,
        });

        // Clear disabled flags
        component.component.disabled = false;
        component.disabled = false;
        if (component.options?.disabled) {
          const key = component.component?.key || this.printButtonKey;
          component.options.disabled[key] = false;
        }

        // Apply to DOM if ref exists
        if (typeof component.setDisabled === 'function') {
          const targetRef =
            component.refs?.button ||
            component.refs?.input ||
            component.refs?.buttonMessageContainer;
          component.setDisabled(targetRef, false);
        }

        // Ensure visible (should already be)
        component._visible = true;
        if (typeof component.show === 'function') {
          component.show();
        }

        this._log.debug('print:enable:applied', {
          ...entry,
          disabled: component.disabled,
          componentDisabled: component.component?.disabled,
          optionsDisabled:
            component.options?.disabled &&
            component.options.disabled[this.printButtonKey],
        });
      } catch (error) {
        this._log.error('print:enable:error', {
          ...entry,
          error: error.message,
        });
      }
    }

    /** Fetch and parse the form schema from the backend */
    async _loadSchema() {
      // Decided once, so a beforeLoadSchema listener changing credentials cannot mix the two modes
      const anonymous = this._isAnonymous();
      const url = this._resolveUrl('schema');
      this._log.info('schema:request', { url });
      if (!this._emit('formio:beforeLoadSchema', { url }, { cancelable: true }))
        return;

      let res;
      let errJson;
      try {
        ({ res, errJson } = await this._fetchWithTurnstile(
          () =>
            fetch(url, {
              headers: this._chefsHeaders(url, {}, anonymous),
            }),
          anonymous
        ));
      } catch (error) {
        const msg = error?.message || 'Failed to load form schema';
        this._emit('formio:error', { error: msg });
        this._log.error('schema:error', { msg });
        throw error;
      }
      if (!res.ok) {
        const msg =
          errJson !== null
            ? this._formatRequestError(
                res,
                errJson,
                'Failed to load form schema',
                anonymous
              )
            : await this._requestError(
                res,
                'Failed to load form schema',
                anonymous
              );
        this._emit('formio:error', { error: msg });
        this._log.error('schema:error', { msg });
        throw new Error(msg);
      }
      const data = await res.json();
      const parsed = this.parsers.schema(data);
      this.form = parsed.form;
      this.formSchema = parsed.schema;

      // Set metadata properties for easy access (Approach 1 support)
      this.formName = this.form?.name || null;
      this.formDescription = this.form?.description || null;
      this.formMetadata = this.form || null;

      this._log.info('schema:ok');
      this._emit('formio:loadSchema', {
        form: this.form,
        schema: this.formSchema,
      });
    }

    /**
     * Asset Loading State Machine - simplified and integrated
     * States: IDLE → HINTS → CSS → JS → FONTS → READY
     */
    async _ensureAssets() {
      this._log.info('assets:ensure');
      this._assetState = 'IDLE';
      this._assetErrors = [];
      this._loadedAssets = new Map();

      try {
        await this._transitionAssetState('HINTS');
        await this._transitionAssetState('CSS');
        await this._transitionAssetState('JS');
        await this._transitionAssetState('FONTS');
        await this._transitionAssetState('READY');

        this._log.info('assets:complete', {
          success: true,
          errors: this._assetErrors.length,
        });

        return { success: true, errors: this._assetErrors };
      } catch (error) {
        this._assetState = 'ERROR';
        this._log.error('Asset loading failed', error);
        throw error;
      }
    }

    async _transitionAssetState(newState) {
      const oldState = this._assetState;
      this._log.debug(`Asset loading: ${oldState} → ${newState}`);
      this._assetState = newState;

      // Execute state-specific loading
      switch (newState) {
        case 'HINTS':
          await this._loadAssetHints();
          break;
        case 'CSS':
          await this._loadCssAssets();
          break;
        case 'JS':
          await this._loadJsAssets();
          break;
        case 'FONTS':
          await this._loadFontsAndStyles();
          break;
        case 'READY':
          this._log.info('Asset loading complete');
          break;
      }

      // Emit state change event
      this._emit('formio:assetStateChange', {
        from: oldState,
        to: newState,
        assets: Array.from(this._loadedAssets.keys()),
        errors: this._assetErrors.length,
      });
    }

    async _loadAssetHints() {
      // Critical asset preloads. A preload is only reused by a request with the
      // same integrity and CORS mode, so it carries the asset's SRI attributes.
      const mainCss = this._resolveUrl('mainCss');
      this._addResourceHint('preload', mainCss, {
        as: 'style',
        ...FormViewerUtils.sriAttributes(
          this._assetIntegrity('mainCss', mainCss)
        ),
      });

      const formioAvailable = FormViewerUtils.validateGlobalMethods(
        globalThis,
        'Formio',
        []
      );
      if (!formioAvailable) {
        const formioJs = this._resolveUrl('formioJs');
        this._addResourceHint('preload', formioJs, {
          as: 'script',
          ...FormViewerUtils.sriAttributes(
            this._assetIntegrity('formioJs', formioJs)
          ),
        });
      }

      // Note: We don't prefetch resources that are loaded immediately
      // (schema, componentsJs, readSubmission) to avoid NS_BINDING_ABORTED errors.
      // The browser would abort the prefetch and start a new request anyway.
    }

    async _loadCssAssets() {
      // Critical CSS (required)
      await this._loadAsset(
        'mainCss',
        this._resolveUrl('mainCss'),
        true, // required
        'critical-css'
      );

      // Icons CSS (optional)
      if (!this.noIcons) {
        await this._loadAsset(
          'iconsCss',
          this._resolveUrl('iconsCss'),
          false, // optional
          'icons-css'
        );
      }

      // Theme CSS (optional)
      const themeHref = this.themeCss || this._resolveUrl('themeCss');
      if (themeHref) {
        await this._loadAsset('themeCss', themeHref, false, 'theme-css');
      }
    }

    async _loadJsAssets() {
      // Form.io JS (required, with validation)
      const formioStatus = FormViewerUtils.validateFormioGlobal(globalThis);
      if (!formioStatus.available) {
        await this._loadAsset(
          'formioJs',
          this._resolveUrl('formioJs'),
          true, // required
          'formio-js',
          () => FormViewerUtils.validateFormioGlobal(globalThis).hasCreateForm
        );
      }

      // Components JS (required)
      await this._loadAsset(
        'componentsJs',
        this._resolveUrl('componentsJs'),
        true,
        'components-js'
      );
    }

    async _loadFontsAndStyles() {
      if (this.noIcons) {
        // Neutralize icons in Shadow DOM
        if (this._root === this.shadowRoot) {
          this._injectShadowStyle(this._getNeutralizeCSS());
        }
        return;
      }

      const usingCustomIcons = !!this.endpoints?.iconsCss;
      const shouldPreloadFonts = !usingCustomIcons;

      // Inject @font-face CSS first (only for default setup)
      if (shouldPreloadFonts) {
        // Inject @font-face CSS first so fonts can be discovered
        this._injectGlobalStyle('cfv-fa-face', this._getFontFaceCSS());

        // Preload font after @font-face is available
        const fontHref = `${this._fontAwesomeFontsUrl()}/fontawesome-webfont.woff2?v=4.7.0`;
        this._addResourceHint('preload', fontHref, {
          as: 'font',
          type: 'font/woff2',
          crossOrigin: 'anonymous',
        });
      }

      // Icon color inheritance for Shadow DOM
      if (this._root === this.shadowRoot) {
        this._injectShadowStyle(this._getIconColorCSS());
      }
    }

    /**
     * Loads one asset as the kind declared for its key, with its SRI hash when it
     * comes from this release's folder. Throws when a required asset fails.
     * @param {string} key - Endpoint key, e.g. mainCss or formioJs
     * @param {string} url - URL to load
     * @param {boolean} required - Whether a failure stops the form loading
     * @param {string} assetType - Name used in logs, errors and loaded asset state
     * @param {Function} [validateFn] - Returns true when the asset is usable
     */
    async _loadAsset(key, url, required, assetType, validateFn) {
      if (this._isAssetPreLoaded(assetType, validateFn)) return true;

      const integrity = this._assetIntegrity(key, url);
      this._log.info('Loading asset', { assetType, url, sri: !!integrity });
      let loaded;
      try {
        loaded =
          ASSETS[key]?.kind === 'js'
            ? await this._injectScript(url, integrity)
            : await this._loadCssIntoRoot(url, integrity);
        this._validateLoadedAsset(loaded, assetType, validateFn);
      } catch (err) {
        this._log.error('Asset load failed', {
          assetType,
          error: err.message,
        });
        loaded = false;
      }
      this._handleLoadResult(loaded, url, required, assetType);

      return loaded;
    }

    _isAssetPreLoaded(assetType, validateFn) {
      if (validateFn && validateFn()) {
        this._loadedAssets.set(assetType, 'pre-loaded');
        return true;
      }
      return false;
    }

    _validateLoadedAsset(loaded, assetType, validateFn) {
      if (loaded && validateFn && !validateFn()) {
        throw new Error(`Asset validation failed: ${assetType}`);
      }
    }

    _handleLoadResult(loaded, url, required, assetType) {
      if (!loaded) {
        if (required) {
          throw new Error(`Failed to load required asset: ${assetType}`);
        }
        this._assetErrors.push({
          type: assetType,
          url,
          error: 'Optional asset failed to load',
        });
      } else if (!this._loadedAssets.has(assetType)) {
        this._loadedAssets.set(assetType, url);
      }
    }

    /**
     * Registers a Form.io auth plugin that dynamically attaches auth headers to CHEFS requests.
     * The plugin resolves auth headers on every request, automatically picking up token changes
     * without requiring re-registration. Only registers once per component instance.
     *
     * The plugin prefers gateway token (authToken) sent via X-Chefs-Gateway-Token header
     * over Basic auth (apiKey) and only applies headers to requests targeting the component's base URL.
     *
     * @private
     */
    _registerAuthPlugin() {
      const formioAvailable = FormViewerUtils.validateGlobalMethods(
        globalThis,
        'Formio',
        ['registerPlugin']
      );
      if (!formioAvailable) return;

      // Check if our plugin is already registered
      if (this._authPluginRegistered) return;

      const base = this.getBaseUrl();
      const plugin = {
        priority: 0,
        preRequest: (args) => {
          if (!args?.url?.startsWith(base)) return;

          // DYNAMIC header resolution - gets fresh token every time
          const authHeader = this._buildAuthHeader(args.url);
          if (authHeader && Object.keys(authHeader).length > 0) {
            args.opts = args.opts || {};
            args.opts.headers = this._mergeHeadersWithAuth(
              args.opts.headers,
              authHeader,
              args.url
            );
          }
        },
        preStaticRequest: (args) => {
          if (!args?.url?.startsWith(base)) return;

          // DYNAMIC header resolution
          const authHeader = this._buildAuthHeader(args.url);
          if (authHeader && Object.keys(authHeader).length > 0) {
            args.opts = args.opts || {};
            args.opts.headers = this._mergeHeadersWithAuth(
              args.opts.headers,
              authHeader,
              args.url
            );
          }
        },
      };

      // Register once with a consistent name
      globalThis.Formio.registerPlugin(plugin, 'chefs-viewer-auth');
      this._authPluginRegistered = true;
      this._log.info('Auth plugin registered once');

      // Set global auth type indicator for backward compatibility
      if (this.authToken) {
        globalThis.__chefsViewerAuth = 'bearer';
      } else if (this.apiKey) {
        globalThis.__chefsViewerAuth = 'basic';
      }
    }

    /**
     * Initializes automatic token refresh if an auth token is present.
     * Called during component initialization to set up the refresh cycle.
     *
     * @private
     */
    async _initAuthTokenRefresh() {
      if (this.authToken) {
        this._scheduleNextTokenRefresh();
      }
    }

    /**
     * Schedules the next automatic token refresh based on the current JWT's expiry time.
     * Clears any existing refresh timer and sets up a new one to refresh the token
     * 60 seconds before expiry (minimum 10 seconds from now).
     *
     * This method is called automatically by refreshAuthToken() and _initAuthTokenRefresh().
     * The timer will trigger refreshAuthToken() which will call this method again,
     * creating a continuous refresh cycle.
     *
     * @private
     */
    _scheduleNextTokenRefresh() {
      if (!this.authToken) return;

      // Clear any existing timer
      if (this._jwtRefreshTimer) {
        clearTimeout(this._jwtRefreshTimer);
        this._jwtRefreshTimer = null;
      }

      const expiry = FormViewerUtils.getJwtExpiry(this.authToken);
      if (!expiry) return;

      const now = Math.floor(Date.now() / 1000);
      let secondsUntilRefresh = expiry - now - 60; // 60 seconds before expiry
      if (secondsUntilRefresh < 10) secondsUntilRefresh = 10; // minimum 10 seconds

      this._log.info('authToken:autoRefreshScheduled', {
        refreshIn: secondsUntilRefresh,
        expiry,
        now,
      });

      this._jwtRefreshTimer = setTimeout(async () => {
        this._log.info('authToken:autoRefreshTrigger');
        await this.refreshAuthToken();
        // refreshAuthToken() will call _scheduleNextTokenRefresh() again
      }, secondsUntilRefresh * 1000);
    }

    /**
     * Schedules the user token expiring notification.
     * Fires formio:userTokenExpiring (buffer) seconds before expiry.
     * @param {number} buffer - Seconds before expiry to notify (default: 60)
     * @private
     */
    _scheduleUserTokenRefresh(buffer = 60) {
      // Clear any existing timer
      if (this._userTokenRefreshTimer) {
        clearTimeout(this._userTokenRefreshTimer);
        this._userTokenRefreshTimer = null;
      }

      if (!this.userTokenExpiresAt) return;

      const now = Math.floor(Date.now() / 1000);
      let secondsUntilNotify = this.userTokenExpiresAt - now - buffer;

      // Minimum 10 seconds
      if (secondsUntilNotify < 10) secondsUntilNotify = 10;

      // Check if already expired
      if (now >= this.userTokenExpiresAt) {
        this._emit('formio:userTokenExpiring', {
          expiresAt: this.userTokenExpiresAt,
          expired: true,
        });
        return;
      }

      this._userTokenRefreshTimer = setTimeout(() => {
        this._emit('formio:userTokenExpiring', {
          expiresAt: this.userTokenExpiresAt,
          expired: false,
        });
      }, secondsUntilNotify * 1000);

      this._log.debug('userToken:refreshScheduled', {
        notifyIn: secondsUntilNotify,
        expiresAt: this.userTokenExpiresAt,
      });
    }

    _buildHooks() {
      return {
        beforeSubmit: async (submission, _next) => {
          await this._manualSubmit(submission);
          // Do not call next(); handled manually
        },
        beforeNext: async (currentPage, submission, next) => {
          const proceed = this._emitCancelable('formio:beforeNext', {
            currentPage,
            submission,
          });
          if (!proceed) return;
          const allow = await this._waitUntil('formio:beforeNext', {
            currentPage,
            submission,
          });
          if (allow) next();
        },
        beforePrev: async (currentPage, submission, next) => {
          const proceed = this._emitCancelable('formio:beforePrev', {
            currentPage,
            submission,
          });
          if (!proceed) return;
          const allow = await this._waitUntil('formio:beforePrev', {
            currentPage,
            submission,
          });
          if (allow) next();
        },
      };
    }

    /**
     * Post submission payload to CHEFS backend and emit completion/error
     * @param {symbol|null} lock - The lock the calling submit() or draft() took; null for a button submit
     */
    async _manualSubmit(submission, isSubmit = true, lock = null) {
      this._log.info('beforeSubmit', { submission });
      const proceed = this._emitCancelable('formio:beforeSubmit', {
        submission,
      });
      if (!proceed) return;
      const allow = await this._waitUntil('formio:beforeSubmit', {
        submission,
      });
      if (!allow) return;

      // Handle host-controlled submission modes (both submit and draft)
      if (!this._submitsToChefs()) {
        await this._handleHostSubmit(submission, isSubmit, lock);
        return;
      }

      // Decided once, so a host changing credentials mid-submit cannot mix the two modes
      const anonymous = this._isAnonymous();
      const url = this._resolveUrl('submit');
      // debug: submit post
      this._emit('formio:submit', { submission });
      const body = JSON.stringify({ submission, draft: !isSubmit });
      let res;
      let errJson;
      try {
        ({ res, errJson } = await this._fetchWithTurnstile(
          () =>
            fetch(url, {
              method: 'POST',
              headers: this._chefsHeaders(
                url,
                { 'Content-Type': 'application/json' },
                anonymous
              ),
              body,
            }),
          anonymous
        ));
      } catch (error) {
        const msg = error?.message || 'Submission failed';
        this._log.error('submit:error', { msg });
        this._emit('formio:error', { error: msg });
        throw error;
      }
      if (!res.ok) {
        const msg =
          errJson !== null
            ? this._formatRequestError(
                res,
                errJson,
                'Submission failed',
                anonymous
              )
            : await this._requestError(res, 'Submission failed', anonymous);
        this._log.error('submit:error', { msg });
        this._emit('formio:error', { error: msg });
        return;
      }
      const result = await res.json().catch(() => ({}));
      const submitParsed = this.parsers.submitResult(result);
      this._log.info('submit:ok');
      this._emit(
        'formio:submitDone',
        this._submitDoneDetail(submitParsed.submission)
      );

      // Auto-reload as read-only after successful submission (if enabled and not a draft).
      // The data shown is what was sent, not the live form, which may have changed since.
      if (this.autoReloadOnSubmit && isSubmit && submitParsed.submission?.id) {
        await this._handleAutoReload(
          submitParsed.submission,
          JSON.parse(body).submission?.data,
          anonymous,
          lock
        );
      }
    }

    /**
     * Handles submission/draft when submitMode is 'host' or 'none'.
     * Emits formio:hostSubmit for the host application to handle the data,
     * and optionally displays as read-only (in 'host' mode, for submissions only).
     *
     * Note: Form.io validation has already passed before this method is called
     * (the beforeSubmit hook is only invoked after Form.io's built-in validation).
     *
     * @param {Object} submission - The validated submission object with data
     * @param {boolean} isSubmit - True for final submission, false for draft save
     * @param {symbol|null} lock - The lock the calling submit() or draft() took, if any
     * @returns {Promise<void>} Resolves when host submission handling completes
     * @private
     *
     * @fires ChefsFormViewer#formio:hostSubmit - Emitted for host to handle submission/draft.
     *   Detail includes { data, submission, formId, formName, timestamp, isDraft }.
     *   Host can call event.preventDefault() to prevent auto read-only display (in 'host' mode).
     *   Host can call event.detail.waitUntil(promise) for async operations before display.
     */
    async _handleHostSubmit(submission, isSubmit = true, lock = null) {
      const data = submission?.data || {};
      const isDraft = !isSubmit;

      this._log.info('hostSubmit:begin', {
        submitMode: this.submitMode,
        isDraft,
      });

      // Emit hostSubmit event for host application to handle
      // Note: Validation already passed via Form.io's beforeSubmit hook
      const proceed = this._emitCancelable('formio:hostSubmit', {
        data,
        submission,
        formId: this.formId,
        formName: this.formName,
        timestamp: new Date().toISOString(),
        isDraft,
      });

      // Wait for any async operations from host
      const allowed = await this._waitUntil();

      this._log.info('hostSubmit:eventHandled', { proceed, allowed, isDraft });

      // For 'host' mode: auto-display as read-only unless cancelled (submissions only, not drafts)
      if (this.submitMode === 'host' && proceed && allowed && !isDraft) {
        try {
          await this._displayAsReadOnly(data, lock);
        } catch (error) {
          this._log.error('hostSubmit:displayFailed', { error: error.message });
          this._emit('formio:error', {
            error: `Read-only display failed: ${error.message}`,
          });
        }
      }

      // For 'none' mode or drafts: host is fully responsible, we do nothing more
      this._log.info('hostSubmit:done', {
        submitMode: this.submitMode,
        isDraft,
      });
    }

    /**
     * Handles auto-reload behavior after successful submission (not draft).
     *
     * Emits cancelable events to allow customization of the auto-reload behavior.
     * By default, reloads the form as read-only with the submission data. When the
     * form's settings hide submission contents on success, clears the form instead.
     * Only runs for actual submissions, not draft saves.
     *
     * @param {Object} submission - The submission object from the successful submission
     * @param {Object} [data] - The data that was submitted; shown read-only after an anonymous submit
     * @param {boolean} [anonymous] - Whether the submission was sent anonymously
     * @param {symbol|null} [lock] - The lock the calling submit() or draft() took, if any
     * @returns {Promise<void>} Resolves when auto-reload completes or is cancelled
     *
     * @fires ChefsFormViewer#formio:beforeAutoReload - Before auto-reload starts (cancelable)
     * @fires ChefsFormViewer#formio:autoReload - When auto-reload begins
     * @fires ChefsFormViewer#formio:autoReloadComplete - When auto-reload completes, not when it was skipped
     * @fires ChefsFormViewer#formio:error - If auto-reload fails
     */
    async _handleAutoReload(
      submission,
      data = {},
      anonymous = this._isAnonymous(),
      lock = null
    ) {
      this._log.info('autoReload:starting', {
        submissionId: submission.id,
      });

      // Emit cancelable event to allow customization or cancellation
      const proceed = this._emitCancelable('formio:beforeAutoReload', {
        submission,
        submissionId: submission.id,
      });
      if (!proceed) {
        this._log.info('autoReload:cancelled');
        return;
      }

      // Wait for any async operations to complete
      const allow = await this._waitUntil('formio:beforeAutoReload', {
        submission,
        submissionId: submission.id,
      });
      if (!allow) {
        this._log.info('autoReload:notAllowed');
        return;
      }

      // Emit event that auto-reload is starting
      this._emit('formio:autoReload', {
        submission,
        submissionId: submission.id,
      });

      try {
        // Wait a moment then reload as read-only (like the demo pattern)
        await new Promise((resolve) => setTimeout(resolve, 1000));

        let reloaded = true;
        if (this.form?.hideSubmissionContentOnSuccess === true) {
          // The form's settings hide submission contents on success
          reloaded = await this._clearAfterSubmit(lock);
        } else if (anonymous) {
          // Anonymous submissions cannot be read back, so show what was sent
          reloaded = await this._displayAsReadOnly(data, lock);
        } else {
          reloaded = await this._reloadAfterSubmit(lock, {
            submissionId: submission.id,
            readOnly: true,
          });
        }
        // Removed, another call holds the lock, or a beforeLoad listener cancelled the load:
        // nothing reloaded or cleared, so nothing is reported
        if (!reloaded) {
          this._log.info('autoReload:skipped');
          return;
        }

        this._log.info('autoReload:completed');
        this._emit('formio:autoReloadComplete', {
          submission,
          submissionId: submission.id,
        });
      } catch (error) {
        this._log.error('autoReload:failed', { error: error.message });
        this._emit('formio:error', {
          error: `Auto-reload failed: ${error.message}`,
        });
      }
    }

    /**
     * Removes the form after a submit whose contents the form's settings hide.
     * Token refresh keeps running, so a later load() still has a valid token.
     * @private
     */
    async _clearForm() {
      if (this.formioInstance?.destroy) this.formioInstance.destroy();
      this.formioInstance = null;
      this._root.querySelector('#formio-container')?.replaceChildren();
    }

    /** Emit a cancellable event and collect async waits via detail.waitUntil */
    _emitCancelable(name, detail) {
      const waits = [];
      const ev = new CustomEvent(name, {
        detail: {
          ...detail,
          waitUntil: (p) =>
            p && waits.push(Promise.resolve(p).catch(() => false)),
        },
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      const allowed = this.dispatchEvent(ev);
      this._pendingWaits = waits;
      return allowed;
    }

    /** Await pending waits created during _emitCancelable and clear them */
    async _waitUntil() {
      if (!this._pendingWaits || !this._pendingWaits.length) return true;
      const results = await Promise.all(this._pendingWaits);
      this._pendingWaits = [];
      return !results.includes(false);
    }

    /**
     * Private method to handle file upload
     * @param {FormData} formData - Form data containing the file
     * @param {Object} config - Upload configuration options
     * @returns {Promise<Object>} Upload response
     * @private
     */
    async _handleFileUpload(formData, config = {}) {
      const uploadUrl = this._resolveUrl('uploadFile');
      const anonymous = this._isAnonymous();
      this._log.info('File upload starting', { url: uploadUrl });

      try {
        const usedProof = this._turnstileProof;
        try {
          return await this._uploadFileOnce(
            uploadUrl,
            formData,
            config,
            anonymous
          );
        } catch (error) {
          if (
            anonymous &&
            error?.status === 403 &&
            error?.code === 'TURNSTILE_REQUIRED'
          ) {
            await this._ensureFreshTurnstileProof(usedProof);
            return await this._uploadFileOnce(
              uploadUrl,
              formData,
              config,
              anonymous
            );
          }
          throw error;
        }
      } catch (error) {
        this._log.error('File upload error', { error: error.message });
        // Ensure error has the expected properties for SimpleFile component
        if (!error.detail) {
          error.detail = error.message || 'Unknown error';
        }
        if (!error.status) {
          error.status = 0;
        }
        throw error;
      }
    }

    _buildUploadError(xhr) {
      const statusText = `Upload failed: ${xhr.status} ${xhr.statusText}`;
      const error = new Error(statusText);
      error.status = xhr.status;
      error.detail = `${xhr.status} - ${xhr.statusText}`;
      if (xhr.status === 403 && xhr.responseText) {
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (parsed?.code) error.code = parsed.code;
        } catch {
          // Non-JSON 403 body.
        }
      }
      return error;
    }

    _buildUploadHeaders(uploadUrl, configHeaders, anonymous) {
      const mergedHeaders = this._chefsHeaders(
        uploadUrl,
        configHeaders || {},
        anonymous
      );
      const headers = {};
      for (const [key, value] of Object.entries(mergedHeaders)) {
        if (
          key.toLowerCase() === 'content-type' &&
          value.includes('multipart/form-data')
        ) {
          continue;
        }
        headers[key] = value;
      }
      return headers;
    }

    _handleUploadLoad(xhr, resolve, reject) {
      if (xhr.status < 200 || xhr.status >= 300) {
        this._log.error('File upload failed', {
          status: xhr.status,
          statusText: xhr.statusText,
        });
        reject(this._buildUploadError(xhr));
        return;
      }
      try {
        const response = JSON.parse(xhr.responseText);
        this._log.info('File upload successful', { response });
        resolve({ data: response });
      } catch (parseError) {
        this._log.error('Failed to parse upload response', {
          error: parseError.message,
        });
        const error = new Error('Invalid response format');
        error.status = xhr.status;
        error.detail = `${xhr.status} - Failed to parse response`;
        reject(error);
      }
    }

    _uploadFileOnce(uploadUrl, formData, config, anonymous) {
      // Create XMLHttpRequest for progress tracking
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        if (config.onUploadProgress) {
          xhr.upload.addEventListener('progress', (event) => {
            if (event.lengthComputable) {
              config.onUploadProgress({
                loaded: event.loaded,
                total: event.total,
              });
            }
          });
        }

        xhr.addEventListener('load', () =>
          this._handleUploadLoad(xhr, resolve, reject)
        );

        xhr.addEventListener('error', () => {
          this._log.error('File upload network error');
          const error = new Error('Network error during upload');
          error.status = 0;
          error.detail = '0 - Network error';
          reject(error);
        });

        xhr.addEventListener('timeout', () => {
          this._log.error('File upload timeout');
          const error = new Error('Upload timeout');
          error.status = 0;
          error.detail = '0 - Timeout';
          reject(error);
        });

        xhr.timeout = 30000;
        xhr.open('POST', uploadUrl);

        const headers = this._buildUploadHeaders(
          uploadUrl,
          config.headers,
          anonymous
        );
        for (const [key, value] of Object.entries(headers)) {
          xhr.setRequestHeader(key, value);
        }

        xhr.send(formData);
      });
    }

    /**
     * Private method to handle file download
     * @param {string} fileId - File identifier
     * @param {Object} config - Download configuration options
     * @returns {Promise<void>} Resolves when download completes
     * @private
     */
    async _handleFileDownload(fileId, config = {}) {
      const getFileUrl = this._resolveUrl('getFile', { fileId });
      this._log.info('File download starting', { fileId, url: getFileUrl });

      try {
        const mergedHeaders = this._chefsHeaders(
          getFileUrl,
          config.headers,
          this._isAnonymous()
        );
        const response = await fetch(getFileUrl, {
          headers: mergedHeaders,
          ...config,
        });

        if (!response.ok) {
          // The server says why, e.g. a file that is not yet part of a submission cannot be downloaded
          const errorMsg = await this._parseError(
            response,
            `Download failed: ${response.status} ${response.statusText}`
          );
          this._log.error(errorMsg, { fileId, status: response.status });
          throw new Error(errorMsg);
        }

        // Store the download data for download trigger
        this.downloadFile.data = await response.blob();
        this.downloadFile.headers = {
          'content-type':
            response.headers.get('content-type') || 'application/octet-stream',
          'content-disposition':
            response.headers.get('content-disposition') ||
            `attachment; filename="file-${fileId}"`,
        };

        // Trigger download if responseType is 'blob' (default behavior)
        if (config.responseType === 'blob' || !config.responseType) {
          this._triggerFileDownload();
        }

        this._log.info('File download successful', { fileId });
        return;
      } catch (error) {
        this._log.error('File download error', {
          fileId,
          error: error.message,
        });
        throw error;
      }
    }

    /**
     * Private method to handle file deletion
     * @param {Object} fileInfo - File information object
     * @returns {Promise<void>} Resolves when delete completes
     * @private
     */
    async _handleFileDelete(fileInfo) {
      // Extract file ID from various possible formats
      let fileId;
      if (fileInfo?.data?.id) {
        fileId = fileInfo.data.id;
      } else if (fileInfo?.id) {
        fileId = fileInfo.id;
      } else {
        this._log.error('File delete failed: no file ID found', { fileInfo });
        throw new Error('No file ID provided for deletion');
      }

      const deleteUrl = this._resolveUrl('deleteFile', { fileId });
      const anonymous = this._isAnonymous();
      this._log.info('File delete starting', { fileId, url: deleteUrl });

      try {
        const { res: response } = await this._fetchWithTurnstile(
          () =>
            fetch(deleteUrl, {
              method: 'DELETE',
              headers: this._chefsHeaders(deleteUrl, {}, anonymous),
            }),
          anonymous
        );

        if (!response.ok) {
          const errorMsg = `Delete failed: ${response.status} ${response.statusText}`;
          this._log.error(errorMsg, { fileId, status: response.status });
          throw new Error(errorMsg);
        }

        this._log.info('File delete successful', { fileId });
        return;
      } catch (error) {
        this._log.error('File delete error', { fileId, error: error.message });
        throw error;
      }
    }

    /**
     * Triggers file download using the stored download data
     * @private
     */
    _triggerFileDownload() {
      if (!this.downloadFile.data || !this.downloadFile.headers) {
        this._log.warn('No download data available');
        return;
      }

      let data = this.downloadFile.data;
      const contentType = this.downloadFile.headers['content-type'];

      // Handle JSON data conversion
      if (contentType.includes('application/json')) {
        if (data instanceof Blob) {
          // If it's already a blob, read it as text and re-stringify
          data
            .text()
            .then((text) => {
              const parsedData = JSON.parse(text);
              const jsonString = JSON.stringify(parsedData);
              data = new Blob([jsonString], { type: contentType });
              this._performDownload(data);
            })
            .catch(() => {
              // Fallback to original data
              this._performDownload(data);
            });
          return;
        } else if (typeof data === 'object') {
          data = new Blob([JSON.stringify(data)], { type: contentType });
        } else if (typeof data === 'string') {
          data = new Blob([data], { type: contentType });
        }
      }

      this._performDownload(data);
    }

    /**
     * Performs the actual file download
     * @param {Blob} data - The data to download
     * @private
     */
    _performDownload(data) {
      const url = globalThis.URL.createObjectURL(data);
      const a = FormViewerUtils.createElement('a', {
        href: url,
        download: this._getFilenameFromDisposition(
          this.downloadFile.headers['content-disposition']
        ),
        style: 'display: none',
      });

      a.classList.add('hiddenDownloadTextElement');
      document.body.appendChild(a);
      a.click();

      // Clean up after a short delay
      setTimeout(() => {
        a.remove();
        globalThis.URL.revokeObjectURL(url);
      }, 100);
    }

    /**
     * Extracts filename from content-disposition header
     * @param {string} disposition - Content-disposition header value
     * @returns {string} Filename
     * @private
     */
    _getFilenameFromDisposition(disposition) {
      if (disposition && disposition.includes('attachment')) {
        const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
        const matches = filenameRegex.exec(disposition);
        if (matches != null && matches[1]) {
          return matches[1].replaceAll(/['"]/g, '');
        }
      }
      return 'download';
    }

    /**
     * Creates the SimpleFile component options configuration
     * @returns {Object} SimpleFile component configuration
     * @private
     * @example
     *  const viewer = document.querySelector('chefs-form-viewer');
     *  // Example 1: Security check before upload
     *  viewer.addEventListener('formio:beforeFileUpload', (event) => {
     *    const { formData, config } = event.detail;
     *
     *    // Security check: file size limit
     *    const file = formData.get('files');
     *    if (file.size > 10 * 1024 * 1024) { // 10MB limit
     *      event.preventDefault(); // Cancel the upload
     *      alert('File too large');
     *      return;
     *    }
     *
     *    // Async security check
     *    event.detail.waitUntil(
     *      fetch('/api/security/check-upload-permission')
     *        .then(res => res.ok)
     *        .catch(() => false)
     *    );
     *  });
     *
     *  // Example 2: Authorization check before download
     *  viewer.addEventListener('formio:beforeFileDownload', (event) => {
     *    const { fileId } = event.detail;
     *
     *    // Check user permissions
     *    if (!currentUser.canDownloadFiles) {
     *      event.preventDefault();
     *      return;
     *    }
     *
     *    // Async permission check
     *    event.detail.waitUntil(
     *      checkFilePermissions(fileId)
     *    );
     *  });
     *
     *  // Example 3: Confirmation before delete
     *  viewer.addEventListener('formio:beforeFileDelete', (event) => {
     *    const { fileId } = event.detail;
     *
     *    // Show confirmation dialog
     *    const confirmed = confirm('Are you sure you want to delete this file?');
     *    if (!confirmed) {
     *      event.preventDefault();
     *    }
     *  });
     */
    _getSimpleFileComponentOptions() {
      const filesUrl = this._resolveUrl('files');
      return {
        config: {
          uploads: {
            enabled: true,
            fileMinSize: '0KB',
            fileMaxSize: '25MB',
            webcomponents: true,
            url: filesUrl,
          },
        },

        // File operation functions with cancelable events
        uploadFile: async (formData, config = {}) => {
          const proceed = this._emitCancelable('formio:beforeFileUpload', {
            formData,
            config,
            action: 'upload',
          });
          if (!proceed) throw new Error('File upload cancelled');

          const allowed = await this._waitUntil();
          if (!allowed) throw new Error('File upload not allowed');

          return this._handleFileUpload(formData, config);
        },

        getFile: async (fileId, config = {}) => {
          // File names are text in anonymous embeds (_schemaForMode); refuse anything that still asks
          if (this._isAnonymous())
            throw new Error(ANONYMOUS_DOWNLOAD_UNAVAILABLE);

          const proceed = this._emitCancelable('formio:beforeFileDownload', {
            fileId,
            config,
            action: 'download',
          });
          if (!proceed) throw new Error('File download cancelled');

          const allowed = await this._waitUntil();
          if (!allowed) throw new Error('File download not allowed');

          return this._handleFileDownload(fileId, config);
        },

        deleteFile: async (fileInfo) => {
          const fileId = fileInfo?.data?.id || fileInfo?.id;
          const proceed = this._emitCancelable('formio:beforeFileDelete', {
            fileInfo,
            fileId,
            action: 'delete',
          });
          if (!proceed) throw new Error('File delete cancelled');

          const allowed = await this._waitUntil();
          if (!allowed) throw new Error('File delete not allowed');

          return this._handleFileDelete(fileInfo);
        },

        // Auth token for file operations (used by simplefile component)
        chefsToken: () =>
          this._buildAuthHeader('')?.['X-Chefs-Gateway-Token'] || '',
      };
    }

    /**
     * Creates the BCAddress component options configuration
     * @returns {Object} BCAddress component configuration
     * @private
     */
    _getBCAddressComponentOptions() {
      const geoApiUrl = this._resolveUrl('bcgeoaddress');
      return {
        providerOptions: {
          queryProperty: 'addressString',
          url: geoApiUrl,
        },
        // Pass shadow root for proper DOM attachment
        shadowRoot: this._root === this.shadowRoot ? this.shadowRoot : null,
      };
    }

    /** Build Form.io options object with all configuration */
    _buildFormioOptions() {
      return {
        readOnly: this.readOnly,
        language: this.language,
        sanitizeConfig: {
          addTags: ['iframe'],
          ALLOWED_TAGS: ['iframe'],
        },
        hooks: this._buildHooks(),
        // evalContext: Objects available in Form.io custom JavaScript (calculated values, default values, conditional logic)
        // - token: Token object passed via 'token' attribute
        // - user: User object passed via 'user' attribute
        // - headers: Headers object passed via 'headers' attribute (filtered to remove browser-forbidden headers)
        // - host: Arbitrary host application data passed via 'host-data' attribute or setHostData() method
        evalContext: {
          ...(this.token && { token: this.token }),
          ...(this.user && { user: this.user }),
          ...(this.headers && {
            headers: this._filterForbiddenHeaders(this.headers),
          }),
          ...(this.hostData && { host: this.hostData }),
        },
        componentOptions: {
          simplefile: this._getSimpleFileComponentOptions(),
          bcaddress: this._getBCAddressComponentOptions(),
          simplebcaddress: this._getBCAddressComponentOptions(),
          simpleaddressadvanced: {
            shadowRoot: this._root === this.shadowRoot ? this.shadowRoot : null,
          },
        },
        shadowRoot: this._root === this.shadowRoot ? this.shadowRoot : null,
      };
    }

    /**
     * Unified prefill data loader - handles all data fetching
     * Called once during initialization, stores result for later use
     */
    async _loadPrefillData() {
      if (!this.submissionId) {
        this._prefillData = null;
        return;
      }
      if (this._isAnonymous()) {
        this._rejectAnonymous('Loading a submission');
        this._prefillData = null;
        return;
      }

      const readUrl = this._resolveUrl('readSubmission');

      try {
        const authHeaders = this._buildAuthHeader(readUrl);
        const response = await fetch(readUrl, {
          headers: this._mergeHeadersWithAuth({}, authHeaders, readUrl),
        });
        if (!response.ok) {
          this._log.warn('Prefill data fetch error', {
            status: response.status,
          });
          this._prefillData = null;
          return;
        }

        const data = await response.json();
        const { data: parsedData } = this._verifyAndParseSubmissionData(data);
        this._prefillData = parsedData;
        this._log.info('Prefill data loaded', { hasData: !!parsedData });
      } catch (error) {
        this._log.warn('Prefill data fetch error', { error: error.message });
        this._prefillData = null;
      }
    }

    /**
     * Verifies and parses submission data payload
     * Logs a warning if the payload is invalid (e.g., array)
     * @param {Object} payload - Backend response JSON
     * @returns {Object} { data: Object|null }
     * @private
     */
    _verifyAndParseSubmissionData(payload) {
      try {
        return FormViewerUtils.parseSubmissionData(payload);
      } catch (err) {
        this._log.warn('Invalid submission payload', {
          error: err.message,
          payload,
        });
        return { data: null };
      }
    }

    /**
     * Verifies and parses schema payload
     * Logs a warning if the payload is invalid
     * @param {Object} payload - Backend response JSON
     * @returns {Object} { form, schema }
     * @private
     */
    _verifyAndParseSchema(payload) {
      try {
        return FormViewerUtils.parseSchemaPayload(payload);
      } catch (err) {
        this._log.warn('Invalid schema payload', {
          error: err.message,
          payload,
        });
        return { form: null, schema: null };
      }
    }

    /**
     * Unified prefill application - single, robust strategy
     * Called after Form.io instance is ready
     */
    async _applyPrefill() {
      if (!this._prefillData || !this.formioInstance) return;

      // Single application with comprehensive approach
      try {
        // Method 1: Use Form.io's native setSubmission (preferred)
        if (typeof this.formioInstance.setSubmission === 'function') {
          await this.formioInstance.setSubmission(
            {
              data: this._prefillData,
            },
            {
              fromSubmission: true,
              noValidate: true,
            }
          );
          this._log.info('Prefill applied via setSubmission');
          return;
        }

        // Method 2: Direct assignment + redraw (fallback)
        const mergedData = FormViewerUtils.mergePrefillData(
          this.formioInstance.data,
          this._prefillData
        );
        this.formioInstance.submission = { data: this._prefillData };
        this.formioInstance.data = mergedData;

        if (typeof this.formioInstance.redraw === 'function') {
          await this.formioInstance.redraw();
        }

        this._log.info('Prefill applied via direct assignment');
      } catch (error) {
        this._log.warn('Prefill application failed', { error: error.message });
      }
    }

    /**
     * Setup prefill flow - coordinates loading and application
     * Single entry point for all prefill logic
     */
    async _setupPrefill() {
      // Load data early (can be done during schema loading)
      await this._loadPrefillData();

      // Apply after instance is ready
      if (this.formioInstance) {
        await this._applyPrefill();

        // Single retry after first render (if data wasn't applied)
        if (this._prefillData) {
          this.formioInstance.once('render', () => {
            const currentData = this.formioInstance.submission?.data || {};
            const isApplied = FormViewerUtils.isPrefillDataApplied(
              currentData,
              this._prefillData
            );

            if (!isApplied) {
              this._log.info('Retrying prefill after render');
              this._applyPrefill();
            }
          });
        }
      }
    }

    _overrideGlobalAutocompleter() {
      // Save original autocompleter if it exists
      if (globalThis.autocompleter && !globalThis._originalAutocompleter) {
        globalThis._originalAutocompleter = globalThis.autocompleter;
      }

      // Override global autocompleter to prevent Form.io from creating body autocompleters
      globalThis.autocompleter = (settings) => {
        this._log.debug(
          'Global autocompleter called, blocking for Shadow DOM components',
          {
            input: settings?.input?.tagName,
            inputId: settings?.input?.id,
            container: settings?.container?.tagName,
          }
        );

        // Check if this is being called for a BCAddress component in Shadow DOM
        const input = settings?.input;
        if (input && this.shadowRoot && this.shadowRoot.contains(input)) {
          this._log.debug('Blocking autocompleter for Shadow DOM input');
          return null; // Block autocompleter creation for Shadow DOM inputs
        }

        // For non-Shadow DOM inputs, allow original autocompleter (shouldn't happen in web component)
        if (globalThis._originalAutocompleter) {
          this._log.debug('Allowing autocompleter for non-Shadow DOM input');
          return globalThis._originalAutocompleter(settings);
        }

        this._log.debug('No original autocompleter found, blocking all');
        return null;
      };

      this._log.debug('Global autocompleter override installed');
    }

    async _initFormio() {
      await this._ensureAssets();

      // Register auth plugin once - no retry logic needed
      this._registerAuthPlugin();

      // Initialize auth token refresh if we have a token
      await this._initAuthTokenRefresh();

      // Load prefill data early (parallel with other setup)
      const prefillPromise = this._loadPrefillData();

      const container = this._root.querySelector('#formio-container');
      if (!container) throw new Error('Form container not found');

      const options = this._buildFormioOptions();

      // Wait for prefill data to be loaded
      await prefillPromise;

      // beforeInit interception
      const proceed = this._emitCancelable('formio:beforeInit', { options });
      if (!proceed || !(await this._waitUntil())) return;

      // CRITICAL: Override global autocompleter to prevent Form.io from creating body autocompleters
      this._overrideGlobalAutocompleter();

      // Create Form.io instance
      this.formioInstance = await this._createFormioInstance(
        container,
        this._schemaForMode(this.formSchema),
        options
      );

      // Setup instance configuration (simplified - no prefill complexity)
      this._configureInstanceEndpoints();
      this._wireInstanceEvents();
      this._ensurePrintButtonEnabled('init');

      // now Apply prefill in one shot
      await this._applyPrefill();

      this._log.info('ready', { formId: this.formId });
    }

    render() {
      const isolationCss =
        this.isolateStyles && this._root === this.shadowRoot
          ? `
        /* Minimize inheritance from the page into the shadow tree */
        :host { all: initial; display: block; }
        /* Establish explicit baseline that children will inherit */
        .container { 
          all: revert; 
          font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; 
          font-size: 14px; 
          line-height: 1.4; 
          color: #111; 
        }
      `
          : `
        :host { display: block; }
      `;

      this._root.innerHTML = `
          <style>
            ${isolationCss}
            
            /* CSS variables and Shadow DOM fixes are provided by chefs-theme.css */
            
            /* Form control background safety override */
            .form-control {
              background-color: #fff !important;
              color: #212529 !important;
            }
            
            /* All other styles are loaded from chefs-index.css and chefs-theme.css */
          </style>
          
          <!-- Replicate CHEFS structure exactly: div#app > v-layout > v-main > v-container.main > v-skeleton-loader > v-container--fluid > form-wrapper -->
          <div class="v-application" id="app">
            <div class="v-layout app">
              <main class="v-main app">
                <div class="v-container v-locale--is-ltr main">
                  <div class="v-skeleton-loader">
                    <div class="v-container v-container--fluid v-locale--is-ltr">
                      <div>
                        <div class="form-wrapper">
                          <div id="turnstile-gate-container"></div>
                          <div id="formio-container"></div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </main>
            </div>
          </div>
          <div id="bcaddress-autocomplete-container"></div>
        `;
    }
  }

  customElements.define('chefs-form-viewer', ChefsFormViewer);
})();
