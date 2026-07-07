// src/controladores/AnimalController.js
import Animal from '../modelos/Animal.js';

export const AnimalController = {
  // RF11: Cadastro completo de animais por uma ONG
  async cadastrar(req, res) {
    try {
      const { nome, especie, raca, porte, idade, temperamento, fotos, ong_id } = req.body;

      if (!nome || !especie || !raca || !porte || !idade || !temperamento || !ong_id) {
        return res.status(400).json({ error: 'Campos obrigatórios ausentes.' });
      }

      const animal = await Animal.create({
        nome,
        especie,
        raca,
        porte,
        idade,
        temperamento,
        fotos,
        ong_id
      });

      return res.status(201).json(animal);
    } catch (error) {
      return res.status(500).json({ error: 'Erro ao cadastrar animal.', details: error.message });
    }
  },

  // Listagem Geral (usada para alimentar o feed do Adotante)
  async listarTodos(req, res) {
    try {
      const animais = await Animal.findAll();
      return res.status(200).json(animais);
    } catch (error) {
      return res.status(500).json({ error: 'Erro ao buscar animais.', details: error.message });
    }
  },

  // Buscar detalhes de um animal específico (Ficha pública / Consulta)
  async buscarPorId(req, res) {
    try {
      const { id } = req.params;
      const animal = await Animal.findByPk(id);

      if (!animal) {
        return res.status(404).json({ error: 'Animal não encontrado.' });
      }

      return res.status(200).json(animal);
    } catch (error) {
      return res.status(500).json({ error: 'Erro ao buscar animal.', details: error.message });
    }
  },

  // RF12: Atualizar prontuário digital e histórico vacinal editável pela ONG
  async atualizarProntuarioVacinas(req, res) {
    try {
      const { id } = req.params;
      const { prontuario_vacinas } = req.body; 

      const animal = await Animal.findByPk(id);
      if (!animal) {
        return res.status(404).json({ error: 'Animal não encontrado.' });
      }

      animal.prontuario_vacinas = prontuario_vacinas;
      await animal.save();

      return res.status(200).json({ message: 'Prontuário vacinal atualizado com sucesso.', animal });
    } catch (error) {
      return res.status(500).json({ error: 'Erro ao atualizar prontuário.', details: error.message });
    }
  },

  // RF13: Vincular o ID de uma Smart Tag física a um animal específico
  async vincularSmartTag(req, res) {
    try {
      const { id } = req.params;
      const { smart_tag_id } = req.body;

      if (!smart_tag_id) {
        return res.status(400).json({ error: 'ID da Smart Tag não fornecido.' });
      }

      const animal = await Animal.findByPk(id);
      if (!animal) {
        return res.status(404).json({ error: 'Animal não encontrado.' });
      }

      const tagEmUso = await Animal.findOne({ where: { smart_tag_id } });
      if (tagEmUso && tagEmUso.id !== animal.id) {
        return res.status(400).json({ error: 'Esta Smart Tag já está vinculada a outro animal.' });
      }

      animal.smart_tag_id = smart_tag_id;
      await animal.save();

      return res.status(200).json({ message: 'Smart Tag vinculada com sucesso.', animal });
    } catch (error) {
      return res.status(500).json({ error: 'Erro ao vincular Smart Tag.', details: error.message });
    }
  },

  // RF10 / RF15: Atualizar status do animal (Ex: Mudar para 'Desaparecido' ou 'Adotado')
  async atualizarStatus(req, res) {
    try {
      const { id } = req.params;
      const { status_posse } = req.body;

      const animal = await Animal.findByPk(id);
      if (!animal) {
        return res.status(404).json({ error: 'Animal não encontrado.' });
      }

      animal.status_posse = status_posse;
      await animal.save();

      return res.status(200).json({ message: 'Status do animal updated com sucesso.', animal });
    } catch (error) {
      return res.status(500).json({ error: 'Erro ao atualizar status.', details: error.message });
    }
  }
};