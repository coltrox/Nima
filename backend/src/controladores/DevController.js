import supabaseAdmin from '../config/supabaseClient.js';

// Painel do desenvolvedor: homologação e gestão de ONGs (RF16).
// Todas as rotas passam por verificarToken + verificarCargo(['desenvolvedor']).
export const DevController = {
    // Lista ONGs, opcionalmente filtradas por status (?status=pendente|aprovada|rejeitada).
    listarOngs: async (req, res) => {
        try {
            const { status } = req.query;
            let query = supabaseAdmin
                .from('profiles')
                // `prefixo_tag` (018) precisa vir: o painel usa como valor inicial
                // do campo de prefixo. Sem ele, abrir o modal de uma ONG que usa
                // 'PATAS' mostraria 'NIMA' e salvar trocaria o prefixo em silêncio,
                // misturando dois padrões no mesmo estoque.
                .select('id, nome, email, cpf, cnpj, telefone, whatsapp, instagram, endereco, descricao, slug, prefixo_tag, homologacao_status, homologacao_motivo, homologado_em, created_at, ativo')
                .eq('cargo', 'ong')
                // SÓ ORGANIZAÇÕES. Membro de equipe também tem cargo 'ong' —
                // o que o distingue é ter `ong_id` apontando para a ONG dona.
                // Sem este filtro a lista de ONGs mostrava as pessoas da equipe
                // como se fossem instituições. Membros aparecem em Usuários,
                // agrupados dentro da ONG deles.
                .is('ong_id', null)
                .order('created_at', { ascending: false });

            if (status) query = query.eq('homologacao_status', status);

            const { data, error } = await query;
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ message: "Erro ao listar ONGs.", error: error.message });
        }
    },

    // Aprova ou rejeita uma ONG. body: { acao: 'aprovar'|'rejeitar', motivo? }
    homologar: async (req, res) => {
        try {
            const { id } = req.params;
            const { acao, motivo } = req.body;

            if (!['aprovar', 'rejeitar'].includes(acao)) {
                return res.status(400).json({ message: "Ação inválida. Use 'aprovar' ou 'rejeitar'." });
            }

            // Garante que o alvo é mesmo uma ONG antes de mexer no status.
            const { data: alvo, error: erroAlvo } = await supabaseAdmin
                .from('profiles')
                .select('id, cargo, ong_id')
                .eq('id', id)
                .maybeSingle();
            if (erroAlvo) throw erroAlvo;
            // Homologação é da INSTITUIÇÃO. Membro de equipe (ong_id preenchido)
            // herda o status da ONG dona e não é homologado individualmente.
            if (!alvo || alvo.cargo !== 'ong' || alvo.ong_id) {
                return res.status(404).json({ message: "ONG não encontrada." });
            }

            const patch = {
                homologacao_status: acao === 'aprovar' ? 'aprovada' : 'rejeitada',
                homologacao_motivo: acao === 'rejeitar' ? (motivo ?? null) : null,
                homologado_em: new Date().toISOString(),
                homologado_por: req.userId
            };

            const { data, error } = await supabaseAdmin
                .from('profiles')
                .update(patch)
                .eq('id', id)
                .select('id, nome, homologacao_status, homologacao_motivo')
                .single();
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ message: "Erro ao homologar ONG.", error: error.message });
        }
    },

    // Lista TODOS os usuários (governança geral). Filtros: ?cargo, ?ativo, ?busca (nome/email).
    listarUsuarios: async (req, res) => {
        try {
            const { cargo, ativo, busca, ong_id } = req.query;
            let query = supabaseAdmin
                .from('profiles')
                // Sem cpf/cnpj de propósito: a gestão de contas não precisa do documento.
                .select('id, nome, email, cargo, ativo, homologacao_status, ong_id, suspenso_com_ong, created_at')
                .order('created_at', { ascending: false });
            if (cargo) query = query.eq('cargo', cargo);
            if (ong_id) query = query.eq('ong_id', ong_id); // membros de uma ONG
            if (ativo === 'true' || ativo === 'false') query = query.eq('ativo', ativo === 'true');
            if (busca) {
                // Sanitiza: remove caracteres reservados do filtro PostgREST
                // (, ( ) * : . \ %) para evitar injeção de filtro pelo parâmetro
                // de busca (input do usuário). Sem isto, algo como
                // "x,cargo.eq.desenvolvedor" poderia alterar a lógica do OR.
                const b = String(busca).replace(/[,()*:.\\%]/g, '').trim();
                if (b) query = query.or(`nome.ilike.%${b}%,email.ilike.%${b}%`);
            }
            const { data, error } = await query;
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ message: "Erro ao listar usuários.", error: error.message });
        }
    },

    // Suspende/reativa uma conta (qualquer cargo). O dev não pode mexer na própria.
    setUsuarioAtivo: async (req, res) => {
        try {
            const { id } = req.params;
            const { ativo } = req.body;
            if (typeof ativo !== 'boolean') {
                return res.status(400).json({ message: "Campo 'ativo' (boolean) é obrigatório." });
            }
            if (id === req.userId) {
                return res.status(400).json({ message: "Você não pode suspender a própria conta." });
            }
            // Precisa saber se o alvo é a CONTA PRINCIPAL de uma ONG (cargo ong + ong_id null):
            // nesse caso a suspensão desce para a equipe inteira.
            const { data: alvo, error: alvoErr } = await supabaseAdmin
                .from('profiles').select('id, cargo, ong_id').eq('id', id).maybeSingle();
            if (alvoErr) throw alvoErr;
            if (!alvo) return res.status(404).json({ message: "Usuário não encontrado." });

            const { data, error } = await supabaseAdmin
                .from('profiles').update({ ativo, suspenso_com_ong: false }).eq('id', id)
                .select('id, nome, ativo').maybeSingle();
            if (error) throw error;

            let membros_afetados = 0;
            const ehContaPrincipalDeOng = alvo.cargo === 'ong' && !alvo.ong_id;
            if (ehContaPrincipalDeOng) {
                if (ativo === false) {
                    // Derruba só quem estava ativo e marca a flag, para a reativação
                    // saber quem voltar (quem a ONG já tinha suspendido fica de fora).
                    const { data: caidos, error: cErr } = await supabaseAdmin
                        .from('profiles')
                        .update({ ativo: false, suspenso_com_ong: true })
                        .eq('ong_id', id).eq('ativo', true)
                        .select('id');
                    if (cErr) throw cErr;
                    membros_afetados = caidos?.length || 0;
                } else {
                    // Reativa APENAS quem caiu junto com a ONG.
                    const { data: voltaram, error: rErr } = await supabaseAdmin
                        .from('profiles')
                        .update({ ativo: true, suspenso_com_ong: false })
                        .eq('ong_id', id).eq('suspenso_com_ong', true)
                        .select('id');
                    if (rErr) throw rErr;
                    membros_afetados = voltaram?.length || 0;
                }
            }

            return res.json({ ...data, membros_afetados });
        } catch (error) {
            return res.status(500).json({ message: "Erro ao atualizar status do usuário.", error: error.message });
        }
    },

    // Visão geral do sistema: contagens reais para os cards do painel dev.
    overview: async (req, res) => {
        try {
            // `null` num filtro vira `.is(col, null)` — usado para separar a CONTA PRINCIPAL
            // da ONG (ong_id null) dos MEMBROS da equipe dela (ong_id preenchido).
            const contar = async (tabela, filtros = {}) => {
                let q = supabaseAdmin.from(tabela).select('*', { count: 'exact', head: true });
                for (const [k, v] of Object.entries(filtros)) q = v === null ? q.is(k, null) : q.eq(k, v);
                const { count, error } = await q;
                if (error) throw error;
                return count || 0;
            };
            const soOng = { cargo: 'ong', ong_id: null }; // organizações, sem contar a equipe
            const [
                total, tutores, ongs, cargoOngTodos, devs,
                ongPend, ongAprov, ongRej,
                aniTotal, aniDisp, aniAdot, aniDesap,
                solTotal, solPend, vaqAtivas, vagAtivas
            ] = await Promise.all([
                contar('profiles'), contar('profiles', { cargo: 'usuario' }),
                contar('profiles', soOng),
                contar('profiles', { cargo: 'ong' }), // principais + membros; a diferença dá os membros
                contar('profiles', { cargo: 'desenvolvedor' }),
                contar('profiles', { ...soOng, homologacao_status: 'pendente' }),
                contar('profiles', { ...soOng, homologacao_status: 'aprovada' }),
                contar('profiles', { ...soOng, homologacao_status: 'rejeitada' }),
                contar('animais'), contar('animais', { status_posse: 'Disponível' }),
                contar('animais', { status_posse: 'Adotado' }), contar('animais', { status_posse: 'Desaparecido' }),
                contar('solicitacoes_adocao'), contar('solicitacoes_adocao', { status: 'pendente' }),
                contar('vaquinhas', { ativa: true }), contar('vagas_voluntariado', { ativa: true }),
            ]);
            return res.json({
                usuarios: { total, tutores, ongs, membros: cargoOngTodos - ongs, devs },
                ongs: { pendentes: ongPend, aprovadas: ongAprov, rejeitadas: ongRej },
                animais: { total: aniTotal, disponiveis: aniDisp, adotados: aniAdot, desaparecidos: aniDesap },
                solicitacoes: { total: solTotal, pendentes: solPend },
                vaquinhas_ativas: vaqAtivas, vagas_ativas: vagAtivas,
            });
        } catch (error) {
            return res.status(500).json({ message: "Erro ao montar visão geral.", error: error.message });
        }
    },

    // Cria um usuário de equipe: um DEV (cargo 'desenvolvedor') ou um MEMBRO de ONG
    // (cargo 'ong' + ong_id da ONG dona — compartilha os pets/tags/vaquinhas dela).
    criarUsuario: async (req, res) => {
        try {
            const { nome, email, senha, cargo, ong_id, telefone, cpf } = req.body;

            if (!nome || !email || !senha) {
                return res.status(400).json({ message: "Nome, e-mail e senha são obrigatórios." });
            }
            if (String(senha).length < 6) {
                return res.status(400).json({ message: "A senha deve ter ao menos 6 caracteres." });
            }
            if (!['desenvolvedor', 'ong'].includes(cargo)) {
                return res.status(400).json({ message: "Cargo deve ser 'desenvolvedor' ou 'ong'." });
            }

            // Membro de ONG: valida a ONG mãe e herda o status de homologação dela.
            let homologacao_status = null;
            let vinculoOng = null;
            if (cargo === 'ong') {
                if (ong_id) {
                    const { data: mae, error: maeErr } = await supabaseAdmin
                        .from('profiles').select('id, cargo, homologacao_status, ong_id').eq('id', ong_id).maybeSingle();
                    if (maeErr) throw maeErr;
                    if (!mae || mae.cargo !== 'ong') return res.status(404).json({ message: "ONG não encontrada." });
                    // Um membro sempre aponta para a ONG dona (não para outro membro).
                    vinculoOng = mae.ong_id ?? mae.id;
                    homologacao_status = mae.homologacao_status ?? 'aprovada';
                } else {
                    homologacao_status = 'aprovada'; // ONG criada direto pelo dev já nasce aprovada
                }
            }

            const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
                email,
                password: senha,
                email_confirm: true,
                user_metadata: { nome, cargo }
            });
            if (authError) {
                if (/already been registered|already registered/i.test(authError.message)) {
                    return res.status(400).json({ message: "E-mail já cadastrado." });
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
                    cargo,
                    ong_id: vinculoOng,
                    homologacao_status,
                    ativo: true,
                    telefone: telefone ?? null,
                    cpf: cpf ?? null
                })
                .select('id, nome, email, cargo, ong_id, ativo, homologacao_status, created_at')
                .single();

            if (error) {
                // Não deixa usuário órfão no Auth se o profile falhar.
                await supabaseAdmin.auth.admin.deleteUser(novoId);
                if (error.code === '23505') return res.status(400).json({ message: "E-mail ou CPF já cadastrado." });
                throw error;
            }

            return res.status(201).json(data);
        } catch (error) {
            return res.status(500).json({ message: "Erro ao criar usuário.", error: error.message });
        }
    },

    // Gera um LOTE de Patinhas (Smart Tags) para uma ONG. body: { ong_id, quantidade, prefixo? }
    // O DEV é quem fabrica/distribui as tags; a ONG depois só relaciona a um pet.
    criarTagsLote: async (req, res) => {
        try {
            const { ong_id } = req.body;
            const quantidade = parseInt(req.body.quantidade, 10);

            if (!ong_id) return res.status(400).json({ message: "Informe a ONG (ong_id)." });
            if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 200) {
                return res.status(400).json({ message: "Quantidade deve ser entre 1 e 200." });
            }

            const { data: ong, error: ongErr } = await supabaseAdmin
                .from('profiles').select('id, cargo, ong_id').eq('id', ong_id).maybeSingle();
            if (ongErr) throw ongErr;
            // Patinha pertence à INSTITUIÇÃO, não a um membro da equipe dela.
            if (!ong || ong.cargo !== 'ong' || ong.ong_id) {
                return res.status(404).json({ message: "ONG não encontrada." });
            }

            // Desde a 023 o código é GLOBAL e único (nima-0001): a numeração vem
            // do maior código existente no sistema inteiro, não por ONG/prefixo.
            const { data: existentes } = await supabaseAdmin.from('tags').select('codigo');
            let maiorN = 0;
            for (const t of existentes || []) {
                const m = String(t.codigo).match(/(\d+)\s*$/);
                if (m) maiorN = Math.max(maiorN, parseInt(m[1], 10));
            }

            const criadas = [];
            let n = maiorN;
            let tentativas = 0;
            while (criadas.length < quantidade && tentativas < quantidade * 6) {
                n += 1; tentativas += 1;
                const codigo = `nima-${String(n).padStart(4, '0')}`;
                const { data, error } = await supabaseAdmin
                    .from('tags').insert({ codigo, ong_id }).select().single();
                if (error) {
                    if (error.code === '23505') continue; // código já existe: pula
                    throw error;
                }
                criadas.push(data);
            }
            return res.status(201).json({ criadas: criadas.length, tags: criadas });
        } catch (error) {
            return res.status(500).json({ message: "Erro ao gerar Patinhas.", error: error.message });
        }
    },

    // Lista Patinhas (todas ou de uma ONG via ?ong_id), com o pet vinculado se houver.
    listarTags: async (req, res) => {
        try {
            const { ong_id } = req.query;
            let query = supabaseAdmin
                .from('tags')
                // `slug` entra no link da Patinha: /tag/<slug>/<codigo>
                .select('*, animal:animais(id, nome), ong:profiles!tags_ong_id_fkey(id, nome, slug)')
                // Ordem visual é a numeração da ONG (1..N), não a data de criação.
                .order('numero', { ascending: true });
            if (ong_id) query = query.eq('ong_id', ong_id);
            const { data, error } = await query;
            if (error) throw error;
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ message: "Erro ao listar Patinhas.", error: error.message });
        }
    },

    /**
     * Define a quantidade de Patinhas de uma ONG — SOMENTE ADICIONA.
     *
     * Decisão do usuário (2026-07-31): "depois de dar uma Patinha pra ONG não dá
     * pra remover, só adicionar". Uma Patinha entregue/reservada/na coleira de um
     * pet está no mundo real e não volta ao estoque; e reduzir o estoque não faz
     * sentido de negócio. Então: se a quantidade pedida for MAIOR que o total
     * atual, criam-se as novas; se for igual ou menor, nada é removido — a
     * operação é recusada explicando que só dá para adicionar.
     */
    definirQuantidadeTags: async (req, res) => {
        try {
            const { id: ongId } = req.params;
            const quantidade = parseInt(req.body.quantidade, 10);

            if (!Number.isInteger(quantidade) || quantidade < 0 || quantidade > 500) {
                return res.status(400).json({ message: "Quantidade deve ser um número entre 0 e 500." });
            }

            const { data: ong, error: ongErr } = await supabaseAdmin
                .from('profiles').select('id, cargo, slug, ong_id').eq('id', ongId).maybeSingle();
            if (ongErr) throw ongErr;
            // Estoque de Patinhas é da INSTITUIÇÃO (ong_id nulo), não de membro.
            if (!ong || ong.cargo !== 'ong' || ong.ong_id) {
                return res.status(404).json({ message: "ONG não encontrada." });
            }

            const { data: atuais, error: listErr } = await supabaseAdmin
                .from('tags').select('id, numero, codigo, animal_id, tutor_id, reservado_para')
                .eq('ong_id', ongId).order('numero', { ascending: true });
            if (listErr) throw listErr;

            const total = (atuais || []).length;
            let criadas = 0;
            let removidas = 0;

            if (quantidade > total) {
                // Desde a 023 o código é GLOBAL e único (nima-0001): a numeração
                // do código NÃO é a da ONG (numero, 1..N), e sim a próxima da
                // sequência global. `numero` continua sendo a posição na lista
                // desta ONG; `codigo` puxa do maior código já existente.
                const { data: todas } = await supabaseAdmin.from('tags').select('codigo');
                let maxGlobal = 0;
                for (const t of todas || []) {
                    const m = String(t.codigo).match(/(\d+)\s*$/);
                    if (m) maxGlobal = Math.max(maxGlobal, parseInt(m[1], 10));
                }
                const novas = [];
                for (let n = total + 1, i = 1; n <= quantidade; n += 1, i += 1) {
                    novas.push({
                        ong_id: ongId,
                        numero: n,
                        codigo: `nima-${String(maxGlobal + i).padStart(4, '0')}`,
                    });
                }
                const { error } = await supabaseAdmin.from('tags').insert(novas);
                if (error) throw error;
                criadas = novas.length;
            } else if (quantidade < total) {
                // Add-only: não removemos Patinhas. Uma vez emitida, a Patinha é
                // um objeto físico que pode estar numa coleira, entregue ou
                // reservado — reduzir o estoque só criaria inconsistência.
                return res.status(409).json({
                    message: `A ONG já tem ${total} Patinha(s). Não é possível remover — só adicionar. Informe um número maior que ${total}.`,
                    total,
                });
            }

            const { data: finais } = await supabaseAdmin
                .from('tags').select('*, animal:animais(id, nome)')
                .eq('ong_id', ongId).order('numero', { ascending: true });

            return res.json({
                quantidade: (finais || []).length,
                criadas,
                removidas,
                slug: ong.slug,
                tags: finais || [],
            });
        } catch (error) {
            return res.status(500).json({ message: "Erro ao definir a quantidade de Patinhas.", error: error.message });
        }
    },

    // Remove uma Patinha do estoque (dev).
    removerTag: async (req, res) => {
        try {
            const { id } = req.params;
            const { error } = await supabaseAdmin.from('tags').delete().eq('id', id);
            if (error) throw error;
            return res.json({ message: "Patinha removida." });
        } catch (error) {
            return res.status(500).json({ message: "Erro ao remover Patinha.", error: error.message });
        }
    },

    // Dev edita as infos de contato/cadastro de uma ONG.
    atualizarOng: async (req, res) => {
        try {
            const { id } = req.params;
            const permitidos = ['nome', 'email', 'telefone', 'whatsapp', 'instagram', 'endereco', 'descricao', 'cnpj', 'latitude', 'longitude'];
            const patch = {};
            for (const campo of permitidos) {
                if (campo in req.body) patch[campo] = req.body[campo];
            }
            if (Object.keys(patch).length === 0) {
                return res.status(400).json({ message: "Nenhum campo válido para atualizar." });
            }

            const { data, error } = await supabaseAdmin
                .from('profiles')
                .update(patch)
                .eq('id', id)
                .eq('cargo', 'ong')
                // Dados institucionais só da ONG; membro se edita pela Equipe.
                .is('ong_id', null)
                .select('id, nome, email, telefone, whatsapp, instagram, endereco, descricao, cnpj')
                .maybeSingle();
            if (error) throw error;
            if (!data) return res.status(404).json({ message: "ONG não encontrada." });
            return res.json(data);
        } catch (error) {
            return res.status(500).json({ message: "Erro ao atualizar ONG.", error: error.message });
        }
    }
};
