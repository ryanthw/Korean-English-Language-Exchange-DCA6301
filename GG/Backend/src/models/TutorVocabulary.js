import { Model } from 'sequelize';

// Words a learner met in AI Tutor sessions (migration 30create-Tutor-tables). One row per
// (userId, term, language); written by D6KELE-32. sessionId is where it was first seen
// (SET NULL when that session is deleted, so learned words stay).
export default (sequelize, DataTypes) => {
  class TutorVocabulary extends Model {
    static associate(models) {
      if (models.UserAccount) TutorVocabulary.belongsTo(models.UserAccount, { foreignKey: 'userId', as: 'user' });
      if (models.TutorSession) TutorVocabulary.belongsTo(models.TutorSession, { foreignKey: 'sessionId', as: 'session' });
    }
  }

  TutorVocabulary.init({
    id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    sessionId: { type: DataTypes.INTEGER, allowNull: true },
    term: { type: DataTypes.STRING(100), allowNull: false },
    translation: { type: DataTypes.STRING(255), allowNull: false },
    language: { type: DataTypes.STRING(20), allowNull: false },
    timesSeen: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    mastered: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    lastSeenAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }, {
    sequelize,
    modelName: 'TutorVocabulary',
    tableName: 'TutorVocabulary',
    indexes: [{ unique: true, fields: ['userId', 'term', 'language'], name: 'TutorVocabulary_userId_term_language' }],
  });

  return TutorVocabulary;
};
