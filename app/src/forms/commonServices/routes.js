const routes = require('express').Router();

const jwtService = require('../../components/jwtService');
const currentUser = require('../auth/middleware/userAccess').currentUser;
const controller = require('./controller');

routes.use(jwtService.protect());
routes.use(currentUser);

routes.get('/css/idir/users', async (req, res, next) => {
  await controller.queryIdirUsers(req, res, next);
});

module.exports = routes;
