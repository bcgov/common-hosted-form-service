// Statuses of a refused request, with the title the server sends when it gives no
// reason.
const DEFAULT_TITLES = {
  403: 'Forbidden',
  409: 'Conflict',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
};

/**
 * @function withRefusalReason
 * Adds the server's reason to a message, if the server refused the request.
 * @param {string} message The message to show
 * @param {object} error The error from the request
 * @returns {string} The message, with the reason when there is one
 */
export function withRefusalReason(message, error) {
  const { status, data } = error?.response ?? {};
  const defaultTitle = DEFAULT_TITLES[status];
  const reason = data?.detail || data?.title;
  const hasReason = typeof reason === 'string' && reason !== defaultTitle;
  return defaultTitle && hasReason ? `${message} ${reason}` : message;
}
