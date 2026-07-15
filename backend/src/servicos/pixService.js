// Gerador de PIX "copia e cola" (BR Code / padrão EMV do Banco Central) — RF21
// O app renderiza o QR Code a partir da string retornada.

const normalizar = (texto, max) => (texto || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // remove acentos
    .replace(/[^\x20-\x7E]/g, '')                      // só ASCII imprimível
    .toUpperCase().trim().slice(0, max);

// Campo EMV: ID(2) + tamanho(2) + valor
const tlv = (id, valor) => `${id}${String(valor.length).padStart(2, '0')}${valor}`;

// CRC16-CCITT (polinômio 0x1021, inicial 0xFFFF) exigido pelo padrão PIX
const crc16 = (payload) => {
    let crc = 0xFFFF;
    for (let i = 0; i < payload.length; i++) {
        crc ^= payload.charCodeAt(i) << 8;
        for (let j = 0; j < 8; j++) {
            crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
            crc &= 0xFFFF;
        }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
};

export const gerarPixCopiaECola = ({ chave, nome, cidade, valor, txid = '***' }) => {
    const mai = tlv('26', tlv('00', 'br.gov.bcb.pix') + tlv('01', chave));
    const amount = valor ? tlv('54', Number(valor).toFixed(2)) : '';
    const adf = tlv('62', tlv('05', txid));

    const semCrc =
        tlv('00', '01') +                                  // payload format
        mai +                                              // merchant account info (PIX)
        tlv('52', '0000') +                                // merchant category code
        tlv('53', '986') +                                 // moeda BRL
        amount +                                           // valor (opcional)
        tlv('58', 'BR') +                                  // país
        tlv('59', normalizar(nome, 25) || 'RECEBEDOR') +   // nome do recebedor
        tlv('60', normalizar(cidade, 15) || 'BRASIL') +    // cidade
        adf +                                              // txid
        '6304';                                            // início do campo CRC

    return semCrc + crc16(semCrc);
};
