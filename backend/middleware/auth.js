const jwt = require('jsonwebtoken');
const User = require('../models/User');

// JWT-Token überprüfen und aktiven Benutzerstatus verifizieren
const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Nicht autorisiert. Bitte melden Sie sich an.' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    const user = await User.findById(decoded.id);
    if (!user || !user.is_active) {
      return res.status(401).json({ message: 'Konto deaktiviert oder nicht gefunden. Bitte erneut anmelden.' });
    }
    req.user = { id: user.id, username: user.username, role: user.role };
    next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError' || err.name === 'NotBeforeError') {
      return res.status(401).json({ message: 'Ungültiges oder abgelaufenes Token.' });
    }
    return res.status(500).json({ message: 'Interner Serverfehler bei der Authentifizierung.' });
  }
};

module.exports = { protect };
