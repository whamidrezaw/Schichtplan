const Notification = require('../models/Notification');

// GET /api/notifications
const getMyNotifications = async (req, res) => {
  try {
    const [notifications, unreadCount] = await Promise.all([
      Notification.findByUser(req.user.id, 30),
      Notification.countUnread(req.user.id),
    ]);
    res.json({ notifications, unreadCount });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// PUT /api/notifications/:id/read
const markAsRead = async (req, res) => {
  try {
    await Notification.markRead(req.params.id, req.user.id);
    res.json({ message: 'Als gelesen markiert.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// PUT /api/notifications/read-all
const markAllAsRead = async (req, res) => {
  try {
    await Notification.markAllRead(req.user.id);
    res.json({ message: 'Alle Benachrichtigungen als gelesen markiert.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

module.exports = { getMyNotifications, markAsRead, markAllAsRead };
