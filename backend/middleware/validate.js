const { body, param, validationResult } = require('express-validator');

// Middleware zur Auswertung der Validierungsfehler
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      message: errors.array()[0].msg,
      errors: errors.array(),
    });
  }
  next();
};

const idParamRule = [
  param('id').isInt({ min: 1 }).withMessage('Ungültige ID.'),
  validate,
];

const loginRules = [
  body('username').trim().notEmpty().withMessage('Benutzername ist erforderlich.'),
  body('password').notEmpty().withMessage('Passwort ist erforderlich.'),
  validate,
];

const createUserRules = [
  body('name').trim().isLength({ min: 1, max: 100 }).withMessage('Name ist erforderlich (max. 100 Zeichen).'),
  body('username').trim().isLength({ min: 2, max: 50 }).withMessage('Benutzername ist erforderlich (2–50 Zeichen).'),
  body('password').isLength({ min: 6, max: 128 }).withMessage('Passwort muss mindestens 6 Zeichen lang sein.'),
  body('role').optional().isIn(['admin', 'employee']).withMessage('Ungültige Rolle.'),
  body('employment_type')
    .isIn(['minijob', 'teilzeit', 'vollzeit'])
    .withMessage('Ungültiger Vertragstyp.'),
  body('weekly_hours')
    .isFloat({ min: 0.5, max: 60 })
    .withMessage('Ungültige Wochenstunden.'),
  body('email')
    .optional({ values: 'falsy' })
    .isEmail()
    .withMessage('Ungültige E-Mail-Adresse.'),
  body('notes')
    .optional({ values: 'falsy' })
    .isLength({ max: 500 })
    .withMessage('Notiz darf maximal 500 Zeichen haben.'),
  validate,
];

const updateUserRules = [
  param('id').isInt({ min: 1 }).withMessage('Ungültige Benutzer-ID.'),
  body('name').optional().trim().isLength({ min: 1, max: 100 }).withMessage('Ungültiger Name.'),
  body('username').optional().trim().isLength({ min: 2, max: 50 }).withMessage('Ungültiger Benutzername.'),
  body('employment_type')
    .optional()
    .isIn(['minijob', 'teilzeit', 'vollzeit'])
    .withMessage('Ungültiger Vertragstyp.'),
  body('weekly_hours')
    .optional()
    .isFloat({ min: 0.5, max: 60 })
    .withMessage('Ungültige Wochenstunden.'),
  body('email')
    .optional({ values: 'falsy' })
    .isEmail()
    .withMessage('Ungültige E-Mail-Adresse.'),
  body('notes')
    .optional({ values: 'falsy' })
    .isLength({ max: 500 })
    .withMessage('Notiz darf maximal 500 Zeichen haben.'),
  validate,
];

const createShiftRules = [
  body('user_id').isInt({ min: 1 }).withMessage('Mitarbeiter ist erforderlich.'),
  body('shift_date').isISO8601().withMessage('Ungültiges Datum.'),
  body('start_time')
    .matches(/^\d{2}:\d{2}(:\d{2})?$/)
    .withMessage('Ungültige Startzeit.'),
  body('end_time')
    .matches(/^\d{2}:\d{2}(:\d{2})?$/)
    .withMessage('Ungültige Endzeit.'),
  body('break_minutes')
    .optional()
    .isInt({ min: 0, max: 240 })
    .withMessage('Ungültige Pausenzeit.'),
  body('notes')
    .optional({ values: 'falsy' })
    .isLength({ max: 255 })
    .withMessage('Notiz darf maximal 255 Zeichen haben.'),
  validate,
];

const updateShiftRules = [
  param('id').isInt({ min: 1 }).withMessage('Ungültige Schicht-ID.'),
  body('start_time')
    .optional()
    .matches(/^\d{2}:\d{2}(:\d{2})?$/)
    .withMessage('Ungültige Startzeit.'),
  body('end_time')
    .optional()
    .matches(/^\d{2}:\d{2}(:\d{2})?$/)
    .withMessage('Ungültige Endzeit.'),
  body('break_minutes')
    .optional()
    .isInt({ min: 0, max: 240 })
    .withMessage('Ungültige Pausenzeit.'),
  body('notes')
    .optional({ values: 'falsy' })
    .isLength({ max: 255 })
    .withMessage('Notiz darf maximal 255 Zeichen haben.'),
  validate,
];

const createLeaveRules = [
  body('type').optional().isIn(['urlaub', 'krank', 'sonderurlaub']).withMessage('Ungültiger Abwesenheitstyp.'),
  body('start_date').isISO8601().withMessage('Ungültiges Startdatum.'),
  body('end_date').isISO8601().withMessage('Ungültiges Enddatum.'),
  body('reason').optional({ values: 'falsy' }).isLength({ max: 300 }).withMessage('Grund darf maximal 300 Zeichen haben.'),
  validate,
];

const createSwapRules = [
  body('shift_id').isInt({ min: 1 }).withMessage('Ungültige Schicht-ID.'),
  body('target_user_id').optional({ values: 'null' }).isInt({ min: 1 }).withMessage('Ungültiger Kollege.'),
  body('reason').optional({ values: 'falsy' }).isLength({ max: 300 }).withMessage('Grund darf maximal 300 Zeichen haben.'),
  validate,
];

const reviewStatusRules = [
  param('id').isInt({ min: 1 }).withMessage('Ungültige Antrags-ID.'),
  body('status').isIn(['approved', 'rejected']).withMessage('Status muss approved oder rejected sein.'),
  body('admin_comment').optional({ values: 'falsy' }).isLength({ max: 300 }).withMessage('Kommentar zu lang.'),
  validate,
];

const sortOrderRules = [
  body('orderedIds').isArray({ min: 1 }).withMessage('Ungültige Reihenfolge.'),
  body('orderedIds.*').isInt({ min: 1 }).withMessage('Ungültige Benutzer-ID in Reihenfolge.'),
  validate,
];

const balanceRules = [
  param('id').isInt({ min: 1 }).withMessage('Ungültige Benutzer-ID.'),
  body('balance').isFloat({ min: -1000, max: 1000 }).withMessage('Ungültiger Guthaben-Wert.'),
  validate,
];

const changePasswordRules = [
  param('id').isInt({ min: 1 }).withMessage('Ungültige Benutzer-ID.'),
  body('newPassword').isLength({ min: 6, max: 128 }).withMessage('Passwort muss 6–128 Zeichen lang sein.'),
  validate,
];

const availabilityRules = [
  body('avail_date').isISO8601().withMessage('Ungültiges Datum.'),
  body('status').isIn(['available', 'limited', 'unavailable']).withMessage('Ungültiger Verfügbarkeitsstatus.'),
  body('start_time')
    .optional({ values: 'falsy' })
    .matches(/^\d{2}:\d{2}(:\d{2})?$/)
    .withMessage('Ungültige Startzeit.'),
  body('end_time')
    .optional({ values: 'falsy' })
    .matches(/^\d{2}:\d{2}(:\d{2})?$/)
    .withMessage('Ungültige Endzeit.'),
  body('note')
    .optional({ values: 'falsy' })
    .isLength({ max: 255 })
    .withMessage('Notiz darf maximal 255 Zeichen haben.'),
  validate,
];

module.exports = {
  validate,
  idParamRule,
  loginRules,
  createUserRules,
  updateUserRules,
  sortOrderRules,
  balanceRules,
  changePasswordRules,
  createShiftRules,
  updateShiftRules,
  createLeaveRules,
  createSwapRules,
  reviewStatusRules,
  availabilityRules,
};
