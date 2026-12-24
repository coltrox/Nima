// Documentos do tutor (RG/CNH + comprovante de endereço) no bucket PRIVADO
// 'documentos'. Guardamos o PATH do objeto em profiles; a URL só existe
// assinada e por poucos minutos, para a ONG que analisa a candidatura.
import { randomUUID } from 'node:crypto';
import supabaseAdmin from '../config/supabaseClient.js';

const BUCKET = 'documentos';

// Um objeto por upload; o path novo é gravado em profiles substituindo o
// anterior. O sufixo aleatório evita cache preso na CDN ao trocar o arquivo.
const TIPOS = new Set(['documento', 'comprovante']);

export async function subirDocumento(tutorId, tipo, file) {
  if (!TIPOS.has(tipo)) throw new Error(`tipo de documento inválido: ${tipo}`);
  const ext = (file.mimetype.split('/')[1] || 'bin').replace('jpeg', 'jpg');
  const caminho = `${tutorId}/${tipo}-${randomUUID()}.${ext}`;

  const { error } = await supabaseAdmin.storage
    .from(BUCKET)
    .upload(caminho, file.buffer, { contentType: file.mimetype, upsert: true });
  if (error) throw error;
  return caminho;
}

// Signed URL curta (padrão 2 min) para exibir o documento. Nulo se não houver
// path ou se a assinatura falhar — a UI trata como "documento não enviado".
export async function urlAssinada(path, segundos = 120) {
  if (!path) return null;
  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET)
    .createSignedUrl(path, segundos);
  if (error) return null;
  return data?.signedUrl ?? null;
}
