import { Model } from 'sequelize';

// A dismissed dashboard recommendation (migration 26create-RecommendationDismissal).
// Written through recommendationService.dismissRecommendation.
export default (sequelize, DataTypes) => {
  class RecommendationDismissal extends Model {
    static associate(models) {
      if (models.UserAccount) {
        RecommendationDismissal.belongsTo(models.UserAccount, { foreignKey: 'userId', as: 'user' });
      }
    }
  }

  RecommendationDismissal.init({
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      primaryKey: true,
    },
    recKey: {
      type: DataTypes.STRING(100),
      allowNull: false,
      primaryKey: true,
    },
    dismissedUntil: {
      type: DataTypes.DATE,
      allowNull: false,
    },
  }, {
    sequelize,
    modelName: 'RecommendationDismissal',
    tableName: 'RecommendationDismissal',
  });

  return RecommendationDismissal;
};
