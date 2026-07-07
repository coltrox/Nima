// src/models/Animal.js
import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js'; // Certifique-se de que sua conexão termine com .js

const Animal = sequelize.define('Animal', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
    allowNull: false
  },
  nome: {
    type: DataTypes.STRING(100),
    allowNull: false
  },
  especie: {
    type: DataTypes.ENUM('Cão', 'Gato'),
    allowNull: false
  },
  raca: {
    type: DataTypes.STRING(100),
    allowNull: false
  },
  porte: {
    type: DataTypes.ENUM('Pequeno', 'Médio', 'Grande'),
    allowNull: false
  },
  idade: {
    type: DataTypes.STRING(50),
    allowNull: false
  },
  temperamento: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  fotos: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: []
  },
  prontuario_vacinas: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: []
  },
  status_posse: {
    type: DataTypes.ENUM('Disponível', 'Em Triagem', 'Adotado', 'Desaparecido'),
    allowNull: false,
    defaultValue: 'Disponível'
  },
  smart_tag_id: {
    type: DataTypes.STRING(100),
    allowNull: true,
    unique: true
  },
  ong_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  }
}, {
  tableName: 'animals',
  timestamps: true
});

export default Animal;