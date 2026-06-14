const adminOnly = (req, res, next) => {
    if (!req.user || req.user.rol !== 'admin') {
        return res.status(403).json({ error: 'Acceso restringido. Se requiere rol administrador.' });
    }
    next();
};

module.exports = adminOnly;
