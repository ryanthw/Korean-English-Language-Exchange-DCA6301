import { Model } from 'sequelize';

// One row per user per local day (migration 25create-UserDailyActivity).
// Written through dailyActivityService.recordActivity; never insert directly.
export default (sequelize, DataTypes) => {
  class UserDailyActivity extends Model {
    static associate(models) {
      if (models.UserAccount) {
        UserDailyActivity.belongsTo(models.UserAccount, { foreignKey: 'userId', as: 'user' });
      }
    }
  }

  const counter = () => ({
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  });

  UserDailyActivity.init({
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      primaryKey: true,
    },
    activityDate: {
      type: DataTypes.DATEONLY,
      allowNull: false,
      primaryKey: true,
    },
    xpEarned: counter(),
    gamesCompleted: counter(),
    tutorMessages: counter(),
    tutorSessions: counter(),
    chatMessages: counter(),
    speakingSeconds: counter(),
    callMinutes: counter(),
    callsCompleted: counter(),
    // AI Tutor (migration 29add-tutor-counters-to-UserDailyActivity): per-user AI limit and tutor XP cap.
    aiOtherCalls: counter(),
    tutorXpEarned: counter(),
    // Writing Journal (migration 36add-journal-counters-to-UserDailyActivity): the daily check limit,
    // and the day's first successful check (practice + the once-a-day XP guard).
    journalChecks: { ...counter(), type: DataTypes.INTEGER.UNSIGNED },
    journalEntries: { ...counter(), type: DataTypes.INTEGER.UNSIGNED },
  }, {
    sequelize,
    modelName: 'UserDailyActivity',
    tableName: 'UserDailyActivity',
  });

  return UserDailyActivity;
};
