const Problem = require('api-problem');
const config = require('config');
const AxiosService = require('./axiosService');
const log = require('./log')(module.filename);

const SERVICE = 'CHES';
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 1000;
const TIMEOUT_MS = 30000;
// Network errors where the request never reached CHES, so a retry cannot duplicate an email
const RETRYABLE_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN']);

class ChesService extends AxiosService {
  constructor() {
    super({
      tokenUrl: config.get('serviceClient.commonServices.ches.tokenEndpoint'),
      clientId: config.get('serviceClient.commonServices.ches.clientId'),
      clientSecret: config.get('serviceClient.commonServices.ches.clientSecret'),
      apiUrl: config.get('serviceClient.commonServices.ches.endpoint'),
      serviceName: SERVICE,
      version: 'v1',
    });
    // Compressed CHES replies sometimes fail to decompress, leaving the send outcome unknown
    this.axios.defaults.headers.common['Accept-Encoding'] = 'identity';
    // Fail a hung CHES request instead of waiting forever
    this.axios.defaults.timeout = TIMEOUT_MS;
    // Retry transient CHES 5xx and unreachable-host errors with a growing delay before giving up
    this.axios.interceptors.response.use(undefined, async (error) => {
      const attempt = (error.config?._chesRetries ?? 0) + 1;
      const reason = error.response?.status >= 500 ? error.response.status : RETRYABLE_CODES.has(error.code) && error.code;
      // A failed token fetch arrives here with the token request config; never replay it
      if (!reason || attempt > MAX_RETRIES || error.config?.url === this.connection?.tokenUrl) throw error;
      log.warn(`${SERVICE} failed with ${reason} for ${error.config.url}; retry ${attempt} of ${MAX_RETRIES}`, { function: 'retry' });
      error.config._chesRetries = attempt;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * attempt));
      return this.axios(error.config);
    });
  }

  async health() {
    try {
      const response = await this.axios.get(`${this.getBaseUrl()}/health`, {
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (e) {
      this.chesError(e, 'healthcheck');
    }
  }

  async statusQuery(params) {
    try {
      const response = await this.axios.get(`${this.getBaseUrl()}/status`, {
        params: params,
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (e) {
      this.chesError(e, 'status');
    }
  }

  async cancelMsg(msgId) {
    try {
      const response = await this.axios.delete(`${this.getBaseUrl()}/cancel/${msgId}`, {
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (e) {
      this.chesError(e, 'cancelMsg', msgId);
    }
  }

  async cancelQuery(params) {
    try {
      const response = await this.axios.delete(`${this.getBaseUrl()}/cancel`, {
        params: params,
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (e) {
      this.chesError(e, 'cancelQuery');
    }
  }

  async send(email) {
    try {
      const response = await this.axios.post(`${this.getBaseUrl()}/email`, email, {
        headers: {
          'Content-Type': 'application/json',
        },
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
      });
      return response.data;
    } catch (e) {
      this.chesError(e, 'send');
    }
  }

  async merge(data) {
    // eslint-disable-next-line no-console
    try {
      const response = await this.axios.post(`${this.getBaseUrl()}/emailMerge`, data, {
        headers: {
          'Content-Type': 'application/json',
        },
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
      });
      return response.data;
    } catch (e) {
      this.chesError(e, 'emailMerge');
    }
  }

  async preview(data) {
    try {
      const response = await this.axios.post(`${this.getBaseUrl()}/emailMerge/preview`, data, {
        headers: {
          'Content-Type': 'application/json',
        },
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
      });
      return response.data;
    } catch (e) {
      this.chesError(e, 'emailMerge.preview');
    }
  }
  chesError(e, endpoint, msgId) {
    if (e.response) {
      const status = e.response.status;
      const errorData = JSON.stringify(e.response.data);
      if (status === 422) {
        log.warn(`Validation Error during ${SERVICE + '.' + endpoint}. ${SERVICE} returned status ${status} - ${msgId ? 'messageID: ' + msgId : ''} - ${errorData}`);
        throw new Problem(status, { message: 'Validation Failed', details: e.response.data });
      } else {
        log.error(`Error During ${SERVICE}.${endpoint} . ${SERVICE} returned status = ${e.response.status} ${msgId ? 'messageID: ' + msgId : ''} - ${errorData}`);
      }
      throw new Problem(status, e.response.data);
    } else {
      log.error(`Unknown error calling ${SERVICE}.${endpoint}: ${e.message} (code ${e.code})${msgId ? ' - messageID: ' + msgId : ''}`);
      throw new Problem(502, `Unknown ${SERVICE} Error`, { detail: e.message });
    }
  }
}

module.exports = new ChesService();
