const axios = require('axios');
const express = require('express');
const request = require('supertest');
const uuid = require('uuid');

const { connect, newTag, insertForm, insertSubmission, insertUser, removeRows } = require('../common/dbFixture');
const chesService = require('../../../src/components/chesService');
const jwtService = require('../../../src/components/jwtService');
const { errorHandler } = require('../../../src/forms/common/middleware');

//
// Receipt requests against a real database and a local server in place of
// CHES. JWT signature verification and the CHES login are stubbed.
//

const PREFIX = 'it-emailReceipt-';
const TAG = newTag(PREFIX);
const TO = 'jane@example.com';

const original = { axios: chesService.axios, apiUrl: chesService.apiUrl };
const tokens = {};
let knex;
let appRequest;
let chesServer;
let sent;
let users;
let forms;
let address = 0;

// Each anonymous request comes from its own address.
const send = (submissionId, body, token) => {
  address += 1;
  const req = appRequest.post(`/submissions/${submissionId}/email`).set('X-Forwarded-For', `198.51.100.${address}`);
  return (token ? req.set('Authorization', `Bearer ${token}`) : req).send(body);
};

const newSubmission = async (form, user) => {
  const id = await insertSubmission(knex, TAG, form.versionId);
  if (user) await knex('form_submission_user').insert({ id: uuid.v4(), formSubmissionId: id, userId: user.id, permission: 'submission_read', createdBy: TAG });
  return id;
};

const expectSentTo = (to) => {
  expect(sent).toHaveLength(1);
  expect(sent[0].contexts.map((context) => context.to)).toEqual([[to]]);
};

beforeAll(async () => {
  knex = connect();

  jest.spyOn(jwtService, '_verify').mockImplementation(async (token) => {
    if (!tokens[token]) throw new Error('unexpected token');
    return tokens[token];
  });

  await removeRows(knex, PREFIX);

  users = {};
  for (const key of ['submitter', 'busy', 'other', 'member']) {
    users[key] = await insertUser(knex, TAG, key);
    tokens[key] = users[key].payload;
  }
  forms = {
    public: await insertForm(knex, TAG),
    publicOff: await insertForm(knex, TAG, { enableSubmitterEmailReceipt: false }),
    login: await insertForm(knex, TAG, { idps: ['idir'] }),
    team: await insertForm(knex, TAG, { idps: ['idir'], enableTeamMemberDraftShare: true }),
  };
  await knex('form_role_user').insert({ id: uuid.v4(), formId: forms.team.formId, userId: users.member.id, role: 'form_designer', createdBy: TAG });

  const chesApp = express();
  chesApp.use(express.json());
  chesApp.post('/api/v1/emailMerge', (req, res) => {
    sent.push(req.body);
    res.status(201).json([{ msgId: uuid.v4() }]);
  });
  await new Promise((resolve) => {
    chesServer = chesApp.listen(0, '127.0.0.1', resolve);
  });
  chesService.axios = axios.create();
  chesService.apiUrl = `http://127.0.0.1:${chesServer.address().port}/api`;

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use('/submissions', require('../../../src/forms/submission/routes'));
  app.use(errorHandler);
  appRequest = request(app);
});

beforeEach(() => {
  sent = [];
});

afterAll(async () => {
  Object.assign(chesService, original);
  try {
    if (chesServer) await new Promise((resolve) => chesServer.close(resolve));
    if (knex) await removeRows(knex, TAG);
  } finally {
    jest.restoreAllMocks();
    if (knex) await knex.destroy();
  }
});

describe('POST /submissions/:formSubmissionId/email', () => {
  it('sends a receipt for a public form', async () => {
    const response = await send(await newSubmission(forms.public), { to: ` ${TO} `, priority: 'low' });

    expect(response.status).toBe(200);
    expectSentTo(TO);
    expect(sent[0].priority).toBe('low');
  });

  it('sends a receipt for a form with a login', async () => {
    const response = await send(await newSubmission(forms.login, users.submitter), { to: TO }, 'submitter');

    expect(response.status).toBe(200);
    expectSentTo(TO);
  });

  it('sends nothing without access to the submission', async () => {
    const response = await send(await newSubmission(forms.login, users.submitter), { to: TO }, 'other');

    expect(response.status).toBe(401);
    expect(sent).toEqual([]);
  });

  it('follows the receipt setting of the form', async () => {
    const response = await send(await newSubmission(forms.publicOff), { to: TO });

    expect(response.status).toBe(403);
    expect(sent).toEqual([]);
  });

  it.each([[undefined], [''], ['jane'], [`${TO},joe@example.com`], [`Jane <${TO}>`], [[TO]], [{ a: TO }]])('refuses the address %j', async (to) => {
    const response = await send(await newSubmission(forms.public), { to });

    expect(response.status).toBe(422);
    expect(sent).toEqual([]);
  });

  it('follows the member setting of the form', async () => {
    const id = await newSubmission(forms.team, users.submitter);

    expect((await send(id, { to: TO }, 'submitter')).status).toBe(422);
    expect((await send(id, { to: users.submitter.email }, 'submitter')).status).toBe(422);
    expect(sent).toEqual([]);

    expect((await send(id, { to: users.member.email }, 'submitter')).status).toBe(200);
    expectSentTo(users.member.email);
  });

  it('limits the requests of a user', async () => {
    const id = await newSubmission(forms.login, users.busy);
    const statuses = [];
    for (let i = 0; i < 21; i += 1) statuses.push((await send(id, { to: TO }, 'busy')).status);

    expect(statuses).toEqual([...new Array(20).fill(200), 429]);
    expect(sent).toHaveLength(20);
    expect((await send(await newSubmission(forms.public), { to: TO })).status).toBe(200);
  });
});
