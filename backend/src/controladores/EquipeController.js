// Equipe da ONG: a própria ONG gerencia quem tem acesso ao painel dela.
// Tudo escopado por req.ongId (a organização da pessoa logada) — nunca pelo body.
import supabaseAdmin from '../config/supabaseClient.js';
import { sanitizarPermissoes } from '../servicos/permissoes.js';
import { registrarAtividade } from '../servicos/registrarAtividade.js';

const mapMembro = (row, ongId) => row && {
    id: row.id,
    nome: row.nome,
    email: row.email,
    telefone: row.telefone ?? null,
    ativo: row.ativo,
    // O dono é o perfil da própria ONG (ong_id null); os demais são membros.
    dono: row.id === ongId,
    // O dono manda em tudo; o objeto só descreve o que foi concedido a um membro.
    permissoes: row.permissoes ?? {},
    created_at: row.created_at
};

export const EquipeController = {
    // Lista a conta principal da ONG + os membros dela.
    async listar(req, res) {
        try {
            const ongId = req.ongId;
            const { data, error } = await supabaseAdmin
                .from('profiles')
                .select('id, nome, email, telefone, ativo, ong_id, permissoes, created_at')
                .or(`id.eq.${ongId},ong_id.eq.${ongId}`)
                .order('created_at', { ascending: true });
            if (error) throw error;
            return res.json((data || []).map((r) => mapMembro(r, ongId)));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao listar a equipe.', details: error.message });
        }
    },

    // Adiciona um membro à PRÓPRIA ONG. Cargo é sempre 'ong' (a ONG não cria dev).
    async criar(req, res) {
        try {
            const ongId = req.ongId;
            const { nome, email, senha, telefone, permissoes } = req.body;

            if (!nome || !email || !senha) {
                return res.status(400).json({ error: 'Nome, e-mail e senha são obrigatórios.' });
            }
            if (String(senha).length < 6) {
                return res.status(400).json({ error: 'A senha deve ter ao menos 6 caracteres.' });
            }

            // Herda o status de homologação da ONG (membro entra junto com ela).
            const { data: ong, error: ongErr } = await supabaseAdmin
                .from('profiles').select('id, homologacao_status').eq('id', ongId).maybeSingle();
            if (ongErr) throw ongErr;
            if (!ong) return res.status(404).json({ error: 'ONG não encontrada.' });

            const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
                email,
                password: senha,
                email_confirm: true,
                user_metadata: { nome, cargo: 'ong' }
            });
            if (authError) {
                if (/already been registered|already registered/i.test(authError.message)) {
                    return res.status(400).json({ error: 'E-mail já cadastrado.' });
                }
                throw authError;
            }

            const novoId = authData.user.id;
            const { data, error } = await supabaseAdmin
                .from('profiles')
                .insert({
                    id: novoId,
                    nome,
                    email,
                    cargo: 'ong',
                    ong_id: ongId,
                    homologacao_status: ong.homologacao_status ?? 'aprovada',
                    ativo: true,
                    telefone: telefone ?? null,
                    permissoes: sanitizarPermissoes(permissoes)
                })
                .select('id, nome, email, telefone, ativo, ong_id, permissoes, created_at')
                .single();

            if (error) {
                await supabaseAdmin.auth.admin.deleteUser(novoId); // evita usuário órfão no Auth
                if (error.code === '23505') return res.status(400).json({ error: 'E-mail já cadastrado.' });
                throw error;
            }

            await registrarAtividade(req, {
                acao: 'equipe.criar',
                alvoTipo: 'membro',
                alvoId: data.id,
                descricao: `adicionou ${data.nome} à equipe`
            });

            return res.status(201).json(mapMembro(data, ongId));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao adicionar membro.', details: error.message });
        }
    },

    // Suspende/reativa um MEMBRO da própria ONG (não a conta principal, nem você mesmo).
    async setAtivo(req, res) {
        try {
            const ongId = req.ongId;
            const { id } = req.params;
            const { ativo } = req.body;

            if (typeof ativo !== 'boolean') {
                return res.status(400).json({ error: "Campo 'ativo' (boolean) é obrigatório." });
            }
            if (id === req.userId) {
                return res.status(400).json({ error: 'Você não pode suspender a própria conta.' });
            }
            if (id === ongId) {
                return res.status(400).json({ error: 'A conta principal da ONG não pode ser suspensa aqui.' });
            }

            const { data: alvo, error: aErr } = await supabaseAdmin
                .from('profiles').select('id, ong_id').eq('id', id).maybeSingle();
            if (aErr) throw aErr;
            if (!alvo || alvo.ong_id !== ongId) {
                return res.status(404).json({ error: 'Membro não encontrado na sua equipe.' });
            }

            const { data, error } = await supabaseAdmin
                .from('profiles').update({ ativo }).eq('id', id)
                .select('id, nome, email, telefone, ativo, ong_id, permissoes, created_at').single();
            if (error) throw error;

            await registrarAtividade(req, {
                acao: ativo ? 'equipe.reativar' : 'equipe.suspender',
                alvoTipo: 'membro',
                alvoId: id,
                descricao: `${ativo ? 'reativou' : 'suspendeu'} o acesso de ${data.nome}`
            });

            return res.json(mapMembro(data, ongId));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao atualizar o membro.', details: error.message });
        }
    },

    // Só a conta principal concede/retira permissões, e só de membros da própria ONG.
    async setPermissoes(req, res) {
        try {
            const ongId = req.ongId;
            const { id } = req.params;
            const { permissoes } = req.body;

            if (req.userCargo !== 'desenvolvedor' && !req.ehDonoOng) {
                return res.status(403).json({ error: 'Apenas a conta principal da ONG define permissões.' });
            }
            if (id === ongId) {
                return res.status(400).json({ error: 'A conta principal já tem acesso total.' });
            }

            const { data: alvo, error: aErr } = await supabaseAdmin
                .from('profiles').select('id, ong_id').eq('id', id).maybeSingle();
            if (aErr) throw aErr;
            if (!alvo || alvo.ong_id !== ongId) {
                return res.status(404).json({ error: 'Membro não encontrado na sua equipe.' });
            }

            const limpas = sanitizarPermissoes(permissoes);
            const { data, error } = await supabaseAdmin
                .from('profiles').update({ permissoes: limpas }).eq('id', id)
                .select('id, nome, email, telefone, ativo, ong_id, permissoes, created_at').single();
            if (error) throw error;

            const concedidas = Object.keys(limpas);
            await registrarAtividade(req, {
                acao: 'equipe.permissoes',
                alvoTipo: 'membro',
                alvoId: id,
                descricao: `alterou as permissões de ${data.nome} para ${concedidas.length ? concedidas.join(', ') : 'somente leitura'}`
            });

            return res.json(mapMembro(data, ongId));
        } catch (error) {
            return res.status(500).json({ error: 'Erro ao atualizar permissões.', details: error.message });
        }
    }
};
