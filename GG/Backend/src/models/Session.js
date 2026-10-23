import { Model } from 'sequelize';

// Login sessions, stored by connect-session-sequelize (see config/session.js).
export default (sequelize, DataTypes) => {
  class Session extends Model {}

  Session.init({
    sid: {
      type: DataTypes.STRING(36),
      primaryKey: true,
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    expires: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    data: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  }, {
    sequelize,
    modelName: 'Session',
    tableName: 'Session',
  });

  return Session;
};
