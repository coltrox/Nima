import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'nima_secret_key_2026';

// Middleware 1: Verifica a validade do Token JWT (RF03)
export const verificarToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Formato: "Bearer TOKEN"

    if (!token) {
        return res.status(401).json({ message: "Acesso negado. Token não fornecido." });
    }

    try {
        const decodificado = jwt.verify(token, JWT_SECRET);
        
        // Injeta os dados mapeados do payload do token
        req.userId = decodificado.id; 
        req.userCargo = decodificado.cargo; 

        next(); 
    } catch (error) {
        return res.status(403).json({ message: "Token inválido ou expirado." });
    }
};

// Middleware 2: Restringe o acesso com base nos privilégios de cargo (RF16)
export const verificarCargo = (cargosPermitidos) => {
    return (req, res, next) => {
        // Valida se o verificarToken rodou antes e se o cargo atual está na lista permitida
        if (!req.userCargo || !cargosPermitidos.includes(req.userCargo)) {
            return res.status(403).json({ 
                message: "Acesso negado. Seu perfil não possui permissão para acessar este recurso." 
            });
        }
        next();
    };
};