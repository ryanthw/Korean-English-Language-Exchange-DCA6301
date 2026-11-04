import { Model } from 'sequelize';

// One turn of an AI Tutor session (migration 30create-Tutor-tables). Learner turns are
// role "user"; inputMode and speechDurationMs are set only on them. No audio is stored.
export default (sequelize, DataTypes) => {
  class TutorMessage extends Model {
    static associate(models) {
      if (models.TutorSession) TutorMessage.belongsTo(models.TutorSession, { foreignKey: 'sessionId', as: 'session' });
    }
  }

  TutorMessage.init({
    id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
    sessionId: { type: DataTypes.INTEGER, allowNull: false },
    role: { type: DataTypes.ENUM('user', 'assistant'), allowNull: false },
    inputMode: { type: DataTypes.ENUM('text', 'voice'), allowNull: true },
    content: { type: DataTypes.TEXT, allowNull: false },
    speechDurationMs: { type: DataTypes.INTEGER, allowNull: true },
    correctedText: { type: DataTypes.TEXT, allowNull: true },
    feedback: { type: DataTypes.JSON, allowNull: true },
    tokenCount: { type: DataTypes.INTEGER, allowNull: true },
  }, {
    sequelize,
    modelName: 'TutorMessage',
    tableName: 'TutorMessage',
  });

  return TutorMessage;
};
