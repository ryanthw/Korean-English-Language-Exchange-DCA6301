import { Model } from 'sequelize';

// One Writing Journal entry per user per local day (migration 35create-JournalEntry). userId is the
// owner: every access check uses it. checkedContent, tokenCount and model are internal: the API never
// returns them (data-model.md → JournalEntry).
export default (sequelize, DataTypes) => {
  class JournalEntry extends Model {
    static associate(models) {
      if (models.UserAccount) JournalEntry.belongsTo(models.UserAccount, { foreignKey: 'userId', as: 'user' });
    }
  }

  JournalEntry.init({
    id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    entryDate: { type: DataTypes.DATEONLY, allowNull: false },
    targetLanguage: { type: DataTypes.STRING(20), allowNull: false },
    content: { type: DataTypes.TEXT, allowNull: false },
    checkedContent: { type: DataTypes.TEXT, allowNull: true },
    correctedText: { type: DataTypes.TEXT, allowNull: true },
    feedback: { type: DataTypes.JSON, allowNull: true },
    overallComment: { type: DataTypes.TEXT, allowNull: true },
    checkCount: { type: DataTypes.TINYINT.UNSIGNED, allowNull: false, defaultValue: 0 },
    checkedAt: { type: DataTypes.DATE, allowNull: true },
    xpAwarded: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    tokenCount: { type: DataTypes.INTEGER, allowNull: true },
    model: { type: DataTypes.STRING(64), allowNull: true },
  }, {
    sequelize,
    modelName: 'JournalEntry',
    tableName: 'JournalEntry',
    indexes: [{ name: 'JournalEntry_userId_entryDate', unique: true, fields: ['userId', 'entryDate'] }],
  });

  return JournalEntry;
};
