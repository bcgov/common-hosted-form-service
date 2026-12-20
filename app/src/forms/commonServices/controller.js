const service = require('./service');

module.exports = {
  queryIdirUsers: async (req, res, next) => {
    try {
      const users = await service.queryIdirUsers(req.query, req.currentUser);
      res.status(200).json(users);
    } catch (error) {
      next(error);
    }
  },
};
