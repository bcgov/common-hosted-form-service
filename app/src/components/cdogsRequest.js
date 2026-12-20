const OPTION_FIELDS = ['convertTo', 'overwrite', 'reportName'];
const TEMPLATE_FIELDS = ['content', 'encodingType', 'fileType'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const isScalar = (value) => ['string', 'number', 'boolean'].includes(typeof value);

const pick = (source, fields) => Object.fromEntries(fields.filter((field) => Object.hasOwn(source, field) && isScalar(source[field])).map((field) => [field, source[field]]));

/**
 * Builds a template render request body from the fields CHEFS uses.
 *
 * @param {object} body the render request: data, options and template.
 * @returns {object} the request body to send.
 */
const renderBody = (body) => {
  const result = {};
  if (!isObject(body)) return result;

  if (body.data !== undefined) result.data = body.data;
  if (isObject(body.options)) result.options = pick(body.options, OPTION_FIELDS);
  if (isObject(body.template)) result.template = pick(body.template, TEMPLATE_FIELDS);

  return result;
};

module.exports = { renderBody };
