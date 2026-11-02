import { Model } from 'sequelize';

// A dashboard activity feed event (migration 27create-ActivityEvent).
// Written only through activityFeedService.recordEvent / recordEvents.
export const ACTIVITY_EVENT_TYPES = Object.freeze([
  'message',
  'postcard',
  'friend_request',
  'challenge',
  'team_invite',
  'badge_earned',
  'meeting',
  'quest_completed',
]);

export default (sequelize, DataTypes) => {
  class ActivityEvent extends Model {
    static associate(models) {
      if (models.UserAccount) {
        ActivityEvent.belongsTo(models.UserAccount, { foreignKey: 'recipientId', as: 'recipient' });
        ActivityEvent.belongsTo(models.UserAccount, { foreignKey: 'actorId', as: 'actor' });
      }
    }
  }

  ActivityEvent.init({
    id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      autoIncrement: true,
      primaryKey: true,
    },
    recipientId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    actorId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    eventType: {
      type: DataTypes.ENUM(...ACTIVITY_EVENT_TYPES),
      allowNull: false,
    },
    entityType: {
      type: DataTypes.STRING(30),
      allowNull: false,
    },
    entityId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    previewText: {
      type: DataTypes.STRING(120),
      allowNull: false,
      defaultValue: '',
    },
    isRead: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
  }, {
    sequelize,
    modelName: 'ActivityEvent',
    tableName: 'ActivityEvent',
    indexes: [{ name: 'ActivityEvent_recipientId_createdAt', fields: ['recipientId', 'createdAt'] }],
  });

  return ActivityEvent;
};
