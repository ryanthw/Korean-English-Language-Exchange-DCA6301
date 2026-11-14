import { Model } from 'sequelize';

// AI Tutor scenario catalog (migration 30create-Tutor-tables; rows from 31seed-TutorScenario).
// systemPrompt is the scenario part of the tutor prompt. It never leaves the server (security.md).
export default (sequelize, DataTypes) => {
  class TutorScenario extends Model {
    static associate(models) {
      if (models.TutorSession) {
        TutorScenario.hasMany(models.TutorSession, { foreignKey: 'scenarioId', as: 'sessions' });
      }
    }
  }

  TutorScenario.init({
    id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
    slug: { type: DataTypes.STRING(80), allowNull: false, unique: true },
    title_en: { type: DataTypes.STRING(120), allowNull: false },
    title_ko: { type: DataTypes.STRING(120), allowNull: false },
    description_en: { type: DataTypes.TEXT, allowNull: false },
    description_ko: { type: DataTypes.TEXT, allowNull: false },
    targetLanguage: { type: DataTypes.STRING(20), allowNull: false },
    difficulty: { type: DataTypes.STRING(20), allowNull: false },
    systemPrompt: { type: DataTypes.TEXT, allowNull: false },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  }, {
    sequelize,
    modelName: 'TutorScenario',
    tableName: 'TutorScenario',
  });

  return TutorScenario;
};
