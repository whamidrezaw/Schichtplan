// Nur für Administratoren zugänglich
const adminOnly = (req, res, next) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ message: 'Dieser Bereich ist nur für Administratoren zugänglich.' });
  }
  next();
};

module.exports = { adminOnly };
