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

        // Busca cargo e status direto do banco (não do token) para refletir mudanças
        // de permissão/homologação em tempo real (RF16).
        const { data: profile, error: profileError } = await supabaseAdmin
            .from('profiles')
            .select('nome, cargo, homologacao_status, ativo, ong_id, permissoes')
            .eq('id', data.user.id)
            .single();

        if (profileError || !profile) {
            return res.status(403).json({ message: "Perfil do usuário não encontrado." });
        }

        // Conta suspensa pelo dev: derruba a sessão na próxima requisição.
        if (profile.ativo === false) {
            return res.status(403).json({ message: "Conta suspensa." });
        }

        req.userId = data.user.id;
        req.userCargo = profile.cargo;
        req.userStatus = profile.homologacao_status;
        req.userAtivo = profile.ativo;
        // Organização à qual a pessoa pertence: membro aponta pra ONG dona; dono/dev é ele mesmo.
        // Todo escopo de ONG (animais, tags, vaquinhas, vagas, candidaturas) usa req.ongId.
        req.ongId = profile.ong_id ?? data.user.id;
        req.userNome = profile.nome;
        // Permissões só valem para MEMBRO. A conta principal (ong_id null) manda em tudo.
        req.ehDonoOng = !profile.ong_id;
        req.permissoes = profile.permissoes ?? {};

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

// Middleware 3 (defense-in-depth): rotas exclusivas de ONG exigem homologação aprovada.
// Mesmo com um token válido, uma ONG pendente/rejeitada é barrada aqui.
export const verificarOngAprovada = (req, res, next) => {
    if (req.userCargo === 'ong' && req.userStatus !== 'aprovada') {
        return res.status(403).json({
            message: "Sua ONG ainda não foi homologada."
        });
    }
    next();
};

// Middleware 4: cobra uma permissão específica do membro da equipe.
// Dev e conta principal da ONG passam direto — o dono nunca se tranca fora do
// próprio painel. Esta é a trava que vale: esconder o botão no front é só conforto,
// porque o membro consegue chamar a API direto.
export const exigirPermissao = (chave) => {
    return (req, res, next) => {
        if (req.userCargo === 'desenvolvedor') return next();
        if (req.ehDonoOng) return next();
        if (req.permissoes && req.permissoes[chave] === true) return next();
        return res.status(403).json({
            message: "Você não tem permissão para esta ação. Fale com a conta principal da sua ONG.",
            permissao: chave
        });
    };
};
