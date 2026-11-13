import { Model } from 'sequelize';

// Dedupe record for scheduled-call activity (migration 33create-MeetingCallActivity).
// Written only through meetingCallService.recordMeetingConnected.
export default (sequelize, DataTypes) => {
  class MeetingCallActivity extends Model {
    static associate(models) {
      if (models.UserAccount) {
        MeetingCallActivity.belongsTo(models.UserAccount, { foreignKey: 'userId', as: 'user' });
      }
    }
  }

  MeetingCallActivity.init({
    userId: { type: DataTypes.INTEGER, allowNull: false, primaryKey: true },
    meetingId: { type: DataTypes.INTEGER, allowNull: false, primaryKey: true },
    activityDate: { type: DataTypes.DATEONLY, allowNull: false, primaryKey: true },
  }, {
    sequelize,
    modelName: 'MeetingCallActivity',
    tableName: 'MeetingCallActivity',
    updatedAt: false,
  });

  return MeetingCallActivity;
};
