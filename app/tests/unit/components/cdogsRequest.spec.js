const { renderBody } = require('../../../src/components/cdogsRequest');

const options = { convertTo: 'pdf', overwrite: true, reportName: 'report' };
const template = { content: 'SGVsbG8=', encodingType: 'base64', fileType: 'txt' };
const data = { firstName: 'Jane', items: [{ id: 1 }] };

describe('renderBody', () => {
  it('keeps data, options and template', () => {
    expect(renderBody({ data, options, template })).toEqual({ data, options, template });
  });

  it('drops other top-level fields', () => {
    expect(renderBody({ data, options, template, extra: 1, other: { a: 1 } })).toEqual({ data, options, template });
  });

  it('drops other option and template fields', () => {
    const body = renderBody({
      data,
      options: { ...options, lang: 'fr', other: 'x' },
      template: { ...template, extra: 'x' },
    });

    expect(body.options).toEqual(options);
    expect(body.template).toEqual(template);
  });

  it('keeps only the option and template fields that are set', () => {
    expect(renderBody({ options: { convertTo: 'docx' }, template: { content: 'x' } })).toEqual({ options: { convertTo: 'docx' }, template: { content: 'x' } });
  });

  it('keeps only scalar values for option and template fields', () => {
    const body = renderBody({
      options: { convertTo: { formatName: 'pdf' }, overwrite: false, reportName: ['a'] },
      template: { content: null, encodingType: 'base64', fileType: 7 },
    });

    expect(body).toEqual({ options: { overwrite: false }, template: { encodingType: 'base64', fileType: 7 } });
  });

  it('uses the fields set on the object', () => {
    const inherited = Object.create({ reportName: 'inherited' });
    inherited.convertTo = 'pdf';

    expect(renderBody({ options: inherited }).options).toEqual({ convertTo: 'pdf' });
  });

  it.each([undefined, null, 'text', 1, []])('returns an empty body for %p', (value) => {
    expect(renderBody(value)).toEqual({});
  });

  it.each([null, 'text', ['a']])('omits options and template that are not objects: %p', (value) => {
    expect(renderBody({ data, options: value, template: value })).toEqual({ data });
  });
});
