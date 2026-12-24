import supabaseAdmin, { criarClientAuth } from '../config/supabaseClient.js';
import { subirDocumento, urlAssinada } from '../servicos/documentos.js';

const CARGOS_VALIDOS = ['usuario', 'ong', 'desenvolvedor'];

export const AuthController = {
    register: async (req, res) => {
        try {
            // Mapeia de acordo com os parâmetros enviados pelo aplicativo mobile
            const { nome, email, cpf, password, cargo, telefone, cnpj, endereco, latitude, longitude, pix_key, whatsapp, instagram } = req.body;
            console.log(`[BACKEND] Tentativa de registro: ${email} como ${cargo || 'usuario'}`);

            if (!nome || !email || !cpf || !password) {
                return res.status(400).json({ message: "Campos obrigatórios ausentes." });
            }

            // Verifica duplicidade de CPF antes de criar o usuário no Supabase Auth
            const { data: cpfExistente, error: erroCpf } = await supabaseAdmin
                .from('profiles')
                .select('id')
                .eq('cpf', cpf)
                .maybeSingle();

            if (erroCpf) throw erroCpf;
            if (cpfExistente) return res.status(400).json({ message: "CPF já cadastrado no sistema" });

            // Registro público cria SOMENTE 'usuario'. ONG entra por /register-ong (fica
            // pendente até o dev homologar); desenvolvedor é provisionado via seed.
            // Fecha o buraco de auto-promoção de cargo pelo corpo da requisição.
            const cargoFinal = 'usuario';

            const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
                email,
                password,
                email_confirm: true,
                user_metadata: { nome, cargo: cargoFinal }
            });

            if (authError) {
                if (/already been registered|already registered/i.test(authError.message)) {
                    return res.status(400).json({ message: "E-mail já cadastrado" });
                }
                throw authError;
            }

            const novoUsuarioId = authData.user.id;

            const { error: profileError } = await supabaseAdmin
                .from('profiles')
                .insert({
                    id: novoUsuarioId,
                    nome,
                    email,
                    cpf,
                    cargo: cargoFinal,
                    telefone: telefone ?? null,
                    cnpj: cnpj ?? null,
                    endereco: endereco ?? null,
                    latitude: latitude ?? null,
                    longitude: longitude ?? null,
                    pix_key: pix_key ?? null,
                    whatsapp: whatsapp ?? null,
                    instagram: instagram ?? null
                });

            if (profileError) {
                // Evita usuário órfão no Auth caso a criação do perfil falhe (ex.: CPF duplicado em corrida)
                await supabaseAdmin.auth.admin.deleteUser(novoUsuarioId);
                if (profileError.code === '23505') {
                    return res.status(400).json({ message: "CPF já cadastrado no sistema" });
                }
                throw profileError;
            }

            res.status(201).json({
                message: "Conta criada com sucesso!",
                id: novoUsuarioId,
                cargo: cargoFinal
            });
        } catch (error) {
            console.error("ERRO NO REGISTRO:", error);
            res.status(500).json({ message: "Erro interno no servidor", error: error.message });
        }
    },

    // Cadastro self-service de ONG. Cria a conta já, mas em 'pendente': a ONG só consegue
    // logar depois que o desenvolvedor homologar. Aceita CNPJ ou CPF como identificação.
    registerOng: async (req, res) => {
        try {
            const {
                nome, email, password, documento,
                telefone, whatsapp, instagram, endereco, descricao,
                latitude, longitude
            } = req.body;

            if (!nome || !email || !password || !documento) {
                return res.status(400).json({ message: "Nome, e-mail, senha e documento (CNPJ ou CPF) são obrigatórios." });
            }
            if (String(password).length < 6) {
                return res.status(400).json({ message: "A senha deve ter ao menos 6 caracteres." });
            }

            // CNPJ (14 dígitos) ou CPF (11). Cada um vai para a sua coluna.
            const doc = String(documento).replace(/\D/g, '');
            let cpf = null;
            let cnpj = null;
            if (doc.length === 11) cpf = doc;
            else if (doc.length === 14) cnpj = doc;
            else return res.status(400).json({ message: "Documento inválido: informe um CNPJ (14 dígitos) ou CPF (11 dígitos)." });

            // Conta no Supabase Auth (senha sob guarda do Auth/bcrypt).
            const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
                email,
                password,
                email_confirm: true,
                user_metadata: { nome, cargo: 'ong' }
            });

            if (authError) {
                if (/already been registered|already registered/i.test(authError.message)) {
                    return res.status(400).json({ message: "E-mail já cadastrado" });
                }
                throw authError;
            }

            const novoId = authData.user.id;

            const { error: profileError } = await supabaseAdmin
                .from('profiles')
                .insert({
                    id: novoId,
                    nome,
                    email,
                    cpf,
                    cnpj,
                    cargo: 'ong',
                    homologacao_status: 'pendente',
                    telefone: telefone ?? null,
                    whatsapp: whatsapp ?? null,
                    instagram: instagram ?? null,
                    endereco: endereco ?? null,
                    descricao: descricao ?? null,
                    latitude: latitude ?? null,
                    longitude: longitude ?? null
                });

            if (profileError) {
                // Não deixa usuário órfão no Auth se o perfil falhar.
                await supabaseAdmin.auth.admin.deleteUser(novoId);
                if (profileError.code === '23505') {
                    return res.status(400).json({ message: "CNPJ, CPF ou e-mail já cadastrado no sistema." });
                }
                throw profileError;
            }

            // Resposta genérica (não vaza dados). A ONG só entra após homologação.
            return res.status(201).json({
                message: "Cadastro enviado! Sua ONG passará por análise e você poderá acessar após a aprovação."
            });
        } catch (error) {
            console.error("ERRO NO REGISTER-ONG:", error);
            return res.status(500).json({ message: "Erro interno ao cadastrar ONG." });
        }
    },

    login: async (req, res) => {
        try {
            const { email, password } = req.body;

            // Cliente descartável só para verificar a senha, sem contaminar o supabaseAdmin
            const authClient = criarClientAuth();
            const { data, error } = await authClient.auth.signInWithPassword({ email, password });

            if (error || !data.session) {
                return res.status(401).json({ message: "Credenciais inválidas" });
            }

            const { data: profile, error: profileError } = await supabaseAdmin
                .from('profiles')
                .select('nome, cpf, cargo, homologacao_status, homologacao_motivo, ativo, ong_id, permissoes')
                .eq('id', data.user.id)
                .single();

            if (profileError) throw profileError;

            // Conta suspensa pelo dev: bloqueia o login de qualquer cargo.
            if (profile.ativo === false) {
                return res.status(403).json({ message: "Conta suspensa. Fale com a administração.", status: 'suspensa' });
            }

            // Trava de homologação: ONG só entra após aprovação do dev.
            // (O token nunca é entregue para uma ONG não-aprovada.)
            if (profile.cargo === 'ong' && profile.homologacao_status !== 'aprovada') {
                if (profile.homologacao_status === 'rejeitada') {
                    return res.status(403).json({
                        message: "Cadastro não aprovado pela administração.",
                        motivo: profile.homologacao_motivo || null,
                        status: 'rejeitada'
                    });
                }
                return res.status(403).json({
                    message: "Cadastro em análise. Você poderá acessar assim que sua ONG for homologada.",
                    status: 'pendente'
                });
            }

            res.json({
                token: data.session.access_token,
                user: {
                    id: data.user.id,
                    nome: profile.nome,
                    email: data.user.email,
                    cargo: profile.cargo,
                    // O front usa isto para montar a sidebar; a trava real é no backend.
                    dono: !profile.ong_id,
                    permissoes: profile.permissoes ?? {}
                }
            });
        } catch (error) {
            console.error("ERRO NO LOGIN:", error);
            res.status(500).json({ error: "Erro interno no login" });
        }
    },

    getProfile: async (req, res) => {
        try {
            const { data: profile, error } = await supabaseAdmin
                .from('profiles')
                .select('id, nome, email, cpf, cargo, telefone, cnpj, endereco, latitude, longitude, pix_key, whatsapp, instagram, documento_tipo, documento_path, comprovante_path')
                .eq('id', req.userId)
                .single();

            if (error || !profile) return res.status(404).json({ message: "Usuário não encontrado" });

            // O dono vê os próprios documentos por signed URL curta; nunca expomos
            // o path bruto do bucket privado. `*_enviado` deixa a UI mostrar o
            // "✓ enviado" sem baixar o arquivo.
            const { documento_path, comprovante_path, ...limpo } = profile;
            res.json({
                ...limpo,
                documento_enviado: !!documento_path,
                comprovante_enviado: !!comprovante_path,
                documento_url: await urlAssinada(documento_path),
                comprovante_url: await urlAssinada(comprovante_path),
            });
        } catch (error) {
            res.status(500).json({ message: "Erro ao buscar perfil" });
        }
    },

    // Atualiza dados do próprio perfil (ONG configura PIX/geo/links aqui). Não altera email/cpf/cargo.
    // O tutor também informa aqui o tipo do documento (RG/CNH); o arquivo em si sobe por /auth/documentos.
    updateProfile: async (req, res) => {
        try {
            const permitidos = ['nome', 'telefone', 'cnpj', 'endereco', 'latitude', 'longitude', 'pix_key', 'whatsapp', 'instagram', 'documento_tipo'];
            const patch = {};
            for (const campo of permitidos) {
                if (campo in req.body) patch[campo] = req.body[campo];
            }
            if (Object.keys(patch).length === 0) {
                return res.status(400).json({ message: "Nenhum campo válido para atualizar." });
            }
            if ('documento_tipo' in patch && patch.documento_tipo && !['RG', 'CNH'].includes(patch.documento_tipo)) {
                return res.status(400).json({ message: "documento_tipo deve ser 'RG' ou 'CNH'." });
            }

            const { data, error } = await supabaseAdmin
                .from('profiles')
                .update(patch)
                .eq('id', req.userId)
                .select('id, nome, email, cpf, cargo, telefone, cnpj, endereco, latitude, longitude, pix_key, whatsapp, instagram, documento_tipo')
                .single();

            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ message: "Erro ao atualizar perfil", error: error.message });
        }
    },

    // Upload de um documento do dossiê para o bucket PRIVADO. `tipo` = 'documento'
    // (RG/CNH) ou 'comprovante' (comprovante de endereço). Grava o path no perfil
    // e devolve uma signed URL curta para a UI confirmar o envio.
    uploadDocumento: async (req, res) => {
        try {
            const tipo = String(req.body.tipo || '').trim();
            if (!['documento', 'comprovante'].includes(tipo)) {
                return res.status(400).json({ message: "tipo deve ser 'documento' ou 'comprovante'." });
            }
            if (!req.file) return res.status(400).json({ message: 'Arquivo "arquivo" não enviado.' });

            const caminho = await subirDocumento(req.userId, tipo, req.file);
            const coluna = tipo === 'documento' ? 'documento_path' : 'comprovante_path';

            const { error } = await supabaseAdmin
                .from('profiles').update({ [coluna]: caminho }).eq('id', req.userId);
            if (error) throw error;

            return res.status(201).json({
                message: 'Documento enviado.',
                tipo,
                url: await urlAssinada(caminho),
            });
        } catch (error) {
            return res.status(500).json({ message: "Erro ao enviar documento", error: error.message });
        }
    },

    // Fluxo de recuperação de senha com código próprio de 6 dígitos.
    // A senha continua sob a guarda do Supabase Auth — a troca final é via admin.updateUserById.
    forgotPassword: async (req, res) => {
        try {
            const { email } = req.body;
            if (!email) return res.status(400).json({ message: "E-mail é obrigatório." });

            const { data: profile, error } = await supabaseAdmin
                .from('profiles')
                .select('id')
                .eq('email', email)
                .maybeSingle();
            if (error) throw error;

            // Só gera código se o e-mail existir, mas responde sempre igual (LGPD/RNF04)
            if (profile) {
                const code = Math.floor(100000 + Math.random() * 900000).toString();
                const expira = new Date(Date.now() + 15 * 60 * 1000).toISOString();

                const { error: updateError } = await supabaseAdmin
                    .from('profiles')
                    .update({ reset_code: code, reset_code_expira: expira })
                    .eq('id', profile.id);
                if (updateError) throw updateError;

                // DEV: imprime o código no terminal. Em produção, troque por envio de e-mail (SMTP/n8n).
                console.log(`🔑 [RESET] Código para ${email}: ${code} (válido por 15 min)`);
            }

            res.json({ message: "Se o e-mail existir, um código de verificação foi enviado." });
        } catch (error) {
            console.error("ERRO NO FORGOT-PASSWORD:", error);
            res.status(500).json({ error: "Erro ao gerar código" });
        }
    },

    verifyCode: async (req, res) => {
        try {
            const { email, code } = req.body;
            if (!email || !code) {
                return res.status(400).json({ message: "Código inválido ou expirado" });
            }

            const { data: profile } = await supabaseAdmin
                .from('profiles')
                .select('reset_code, reset_code_expira')
                .eq('email', email)
                .maybeSingle();

            if (!codigoValido(profile, code)) {
                return res.status(400).json({ message: "Código inválido ou expirado" });
            }

            res.json({ message: "Código válido" });
        } catch (error) {
            res.status(500).json({ error: "Erro na verificação" });
        }
    },

    resetPassword: async (req, res) => {
        try {
            const { email, code, password } = req.body;
            if (!email || !code || !password) {
                return res.status(400).json({ message: "E-mail, código e nova senha são obrigatórios." });
            }

            const { data: profile } = await supabaseAdmin
                .from('profiles')
                .select('id, reset_code, reset_code_expira')
                .eq('email', email)
                .maybeSingle();

            if (!codigoValido(profile, code)) {
                return res.status(400).json({ message: "Código inválido ou expirado." });
            }

            // A senha é atualizada no Supabase Auth (mantém o hash bcrypt como fonte única)
            const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(profile.id, { password });
            if (updateError) throw updateError;

            // Invalida o código após o uso
            await supabaseAdmin
                .from('profiles')
                .update({ reset_code: null, reset_code_expira: null })
                .eq('id', profile.id);

            res.json({ message: "Senha redefinida com sucesso!" });
        } catch (error) {
            console.error("ERRO NO RESET-PASSWORD:", error);
            res.status(500).json({ error: "Erro ao resetar senha" });
        }
    }
};

// Valida o código de recuperação: existe, confere e não expirou
function codigoValido(profile, code) {
    if (!profile || !profile.reset_code || !profile.reset_code_expira) return false;
    if (profile.reset_code !== String(code)) return false;
    return new Date(profile.reset_code_expira) >= new Date();
}
