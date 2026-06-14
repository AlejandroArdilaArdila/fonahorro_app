const jwt = require('jsonwebtoken');

const authenticateToken = (req, res, next) => {
    // Acepta token por header Authorization o por query param ?token= (para ventanas nuevas)
    const raw = req.header('Authorization') || (req.query.token ? `Bearer ${req.query.token}` : null);
    if (!raw) return res.status(401).json({ error: 'Acceso denegado. Token requerido.' });

    try {
        const decoded = jwt.verify(raw.replace('Bearer ', ''), process.env.JWT_SECRET);
        req.user = decoded;
        next();
    } catch {
        res.status(403).json({ error: 'Token inválido o expirado.' });
    }
};

module.exports = authenticateToken;
