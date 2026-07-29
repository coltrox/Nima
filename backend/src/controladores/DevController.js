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
            const prefixo = String(req.body.prefixo || 'NIMA-').trim();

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

            // Continua a numeração a partir do maior código existente com esse prefixo.
            const { data: existentes } = await supabaseAdmin
                .from('tags').select('codigo').ilike('codigo', `${prefixo}%`);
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
                const codigo = `${prefixo}${String(n).padStart(4, '0')}`;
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
     * Define a QUANTIDADE total de Patinhas de uma ONG (não incrementa).
     *
     * Pedido do usuário: "se eu colocar 10, a ong vai ficar com 10 patinhas, se
     * eu colocar 8 vai diminuir duas, e vai continuar em ordem 1..8".
     *
     * Regra de segurança: uma Patinha já vinculada a um pet NÃO é apagada em
     * silêncio — ela está fisicamente na coleira de um animal e o link público
     * /tag/... pararia de funcionar. Se a redução esbarrar numa dessas, a
     * operação é recusada com a lista do que trava.
     */
    definirQuantidadeTags: async (req, res) => {
        try {
            const { id: ongId } = req.params;
            const quantidade = parseInt(req.body.quantidade, 10);

            if (!Number.isInteger(quantidade) || quantidade < 0 || quantidade > 500) {
                return res.status(400).json({ message: "Quantidade deve ser um número entre 0 e 500." });
            }

            const { data: ong, error: ongErr } = await supabaseAdmin
                .from('profiles').select('id, cargo, slug, ong_id, prefixo_tag').eq('id', ongId).maybeSingle();
            if (ongErr) throw ongErr;
            // Estoque de Patinhas é da INSTITUIÇÃO (ong_id nulo), não de membro.
            if (!ong || ong.cargo !== 'ong' || ong.ong_id) {
                return res.status(404).json({ message: "ONG não encontrada." });
            }

            // Prefixo do código (migração 018). Fica GRAVADO na ONG: se viesse
            // só no body, mexer na quantidade sem reenviá-lo criaria códigos
            // com prefixo diferente dentro do mesmo estoque.
            let prefixo = ong.prefixo_tag || 'NIMA';
            if (req.body.prefixo !== undefined) {
                const bruto = String(req.body.prefixo).trim().replace(/-+$/, '');
                if (!/^[A-Za-z0-9]{2,12}$/.test(bruto)) {
                    return res.status(400).json({
                        message: "O prefixo deve ter de 2 a 12 letras ou números, sem espaços (ex.: NIMA, PATAS).",
                    });
                }
                prefixo = bruto.toUpperCase();
                if (prefixo !== ong.prefixo_tag) {
                    await supabaseAdmin.from('profiles').update({ prefixo_tag: prefixo }).eq('id', ongId);
                }
            }

            const { data: atuais, error: listErr } = await supabaseAdmin
                .from('tags').select('id, numero, codigo, animal_id, tutor_id, reservado_para')
                .eq('ong_id', ongId).order('numero', { ascending: true });
            if (listErr) throw listErr;

            const total = (atuais || []).length;
            let criadas = 0;
            let removidas = 0;

            if (quantidade > total) {
                const novas = [];
                for (let n = total + 1; n <= quantidade; n += 1) {
                    novas.push({
                        ong_id: ongId,
                        numero: n,
                        codigo: `${prefixo}-${String(n).padStart(4, '0')}`,
                    });
                }
                const { error } = await supabaseAdmin.from('tags').insert(novas);
                if (error) throw error;
                criadas = novas.length;
            } else if (quantidade < total) {
                const excedentes = (atuais || []).filter((t) => t.numero > quantidade);

                // Uma Patinha some do banco, mas NÃO some do mundo. Se ela está
                // na coleira de um pet, entregue a um tutor ou prometida a
                // alguém, apagar quebraria o link impresso na tag física.
                // Desde a 018 "em uso" inclui as que já saíram da posse da ONG.
                const emUso = excedentes.filter((t) => t.animal_id || t.tutor_id || t.reservado_para);

                if (emUso.length) {
                    const motivo = (t) => (
                        t.tutor_id ? 'já entregue a um tutor'
                            : t.reservado_para ? 'reservada para um tutor'
                                : 'vinculada a um pet'
                    );
                    return res.status(409).json({
                        message: `Não dá para reduzir para ${quantidade}: ${emUso.length} Patinha(s) nessa faixa ainda estão em uso.`,
                        bloqueadas: emUso.map((t) => ({
                            id: t.id, codigo: t.codigo, numero: t.numero, motivo: motivo(t),
                        })),
                    });
                }

                const { error } = await supabaseAdmin
                    .from('tags').delete().in('id', excedentes.map((t) => t.id));
                if (error) throw error;
                removidas = excedentes.length;
            }

            const { data: finais } = await supabaseAdmin
                .from('tags').select('*, animal:animais(id, nome)')
                .eq('ong_id', ongId).order('numero', { ascending: true });

            return res.json({
                quantidade: (finais || []).length,
                criadas,
                removidas,
                slug: ong.slug,
                prefixo,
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
