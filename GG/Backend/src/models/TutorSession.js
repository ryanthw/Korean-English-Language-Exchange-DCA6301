import { Model } from 'sequelize';

// One AI Tutor practice session (migration 30create-Tutor-tables). userId is the owner: every
// access check uses it. contextSummary is the running summary of older turns, internal only.
export const TUTOR_SESSION_STATUSES = Object.freeze(['active', 'completed', 'abandoned']);

export default (sequelize, DataTypes) => {
  class TutorSession extends Model {
    static associate(models) {
      if (models.UserAccount) TutorSession.belongsTo(models.UserAccount, { foreignKey: 'userId', as: 'user' });
      if (models.TutorScenario) TutorSession.belongsTo(models.TutorScenario, { foreignKey: 'scenarioId', as: 'scenario' });
      if (models.TutorMessage) TutorSession.hasMany(models.TutorMessage, { foreignKey: 'sessionId', as: 'messages' });
    }
  }

  TutorSession.init({
    id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    scenarioId: { type: DataTypes.INTEGER, allowNull: true },
    targetLanguage: { type: DataTypes.STRING(20), allowNull: false },
    proficiencyLevel: { type: DataTypes.STRING(20), allowNull: false },
    status: { type: DataTypes.ENUM(...TUTOR_SESSION_STATUSES), allowNull: false, defaultValue: 'active' },
    messageCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    xpEarned: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    summary: { type: DataTypes.TEXT, allowNull: true },
    contextSummary: { type: DataTypes.TEXT, allowNull: true },
    saveHistory: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    voiceEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    startedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    endedAt: { type: DataTypes.DATE, allowNull: true },
  }, {
    sequelize,
    modelName: 'TutorSession',
    tableName: 'TutorSession',
  });

  return TutorSession;
};
