const axios = require('axios');
const oauth = require('axios-oauth-client');
const tokenProvider = require('axios-token-interceptor');

const log = require('./log')(module.filename);

// axios-oauth-client removed the "interceptor" in v2.2.0. Replicate it here.

// Expire the cached token early so a request never goes out on a token about to lapse.
const EXPIRY_MARGIN_MS = 30e3;
// Fail a hung token request instead of leaving the API call waiting forever
const TOKEN_TIMEOUT_MS = 30e3;

const getMaxAge = (res) => {
  return Math.max(res.expires_in * 1e3 - EXPIRY_MARGIN_MS, 0);
};

const headerFormatter = (res) => {
  return 'Bearer ' + res.access_token;
};

class ClientConnection {
  constructor({ tokenUrl, clientId, clientSecret }) {
    log.verbose(`Constructed with ${tokenUrl}, ${clientId}, clientSecret`, { function: 'constructor' });
    if (!tokenUrl || !clientId || !clientSecret) {
      log.error('Invalid configuration.', { function: 'constructor' });
      throw new Error('ClientConnection is not configured. Check configuration.');
    }

    this.tokenUrl = tokenUrl;

    // Fetches the token via client credentials and caches it until shortly before expiry
    const getToken = tokenProvider.tokenCache(oauth.clientCredentials(axios.create({ timeout: TOKEN_TIMEOUT_MS }), tokenUrl, clientId, clientSecret), { getMaxAge });

    this.axios = axios.create();
    this.axios.interceptors.request.use(tokenProvider({ getToken, headerFormatter }));
    // On a 401 the cached token was rejected; drop it and retry once with a fresh one
    this.axios.interceptors.response.use(undefined, (error) => {
      // A failed token fetch arrives here with the token request config; never replay it
      if (error.config?.url === tokenUrl || error.response?.status !== 401 || error.config._tokenRetried) throw error;
      log.warn(`401 from ${error.config.url}; refreshing token and retrying once`, { function: 'tokenRetry' });
      getToken.reset();
      error.config._tokenRetried = true;
      return this.axios(error.config);
    });
  }
}

module.exports = ClientConnection;
