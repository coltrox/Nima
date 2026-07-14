import supabaseAdmin from '../config/supabaseClient.js';

// Middleware 1: Verifica a validade do token emitido pelo Supabase Auth (RF03)
export const verificarToken = async (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Formato: "Bearer TOKEN"

    if (!token) {
        return res.status(401).json({ message: "Acesso negado. Token não fornecido." });
    }

    try {
        const { data, error } = await supabaseAdmin.auth.getUser(token);

        if (error || !data.user) {
            return res.status(403).json({ message: "Token inválido ou expirado." });
        }

        // Busca o cargo direto do banco (não do token) para refletir mudanças de permissão em tempo real (RF16)
        const { data: profile, error: profileError } = await supabaseAdmin
            .from('profiles')
            .select('cargo')
            .eq('id', data.user.id)
            .single();

        if (profileError || !profile) {
            return res.status(403).json({ message: "Perfil do usuário não encontrado." });
        }

        req.userId = data.user.id;
        req.userCargo = profile.cargo;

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
