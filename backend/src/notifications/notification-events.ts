import { EventEmitter } from 'events';

export const NOTIFICATION_NEW = 'notification:new';
export const NOTIFICATION_REMOVED = 'notification:removed';
export const APPLICATION_UPDATED = 'application:updated';

/** Shared in-process bus between NotificationsService and the socket gateway. */
export const notificationEvents = new EventEmitter();
notificationEvents.setMaxListeners(0);
