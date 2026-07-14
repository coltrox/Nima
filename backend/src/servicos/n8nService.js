// Integração com o n8n: envia as respostas do questionário para o fluxo de IA
// e recebe de volta o parecer técnico (RF05/RF09). Configurável por N8N_WEBHOOK_URL.

// Extrai a "Nota Final: X/100" do relatório em texto (o prompt da IA não retorna JSON).
const extrairNota = (texto) => {
    if (!texto) return null;
    const m = String(texto).match(/Nota\s*Final\s*:?\s*(\d{1,3})\s*\/\s*100/i);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    return Number.isFinite(n) ? Math.min(Math.max(n, 0), 100) : null;
};

/**
 * Envia o payload ao webhook do n8n e devolve o parecer.
 * @returns {Promise<{ok:boolean, motivo?:string, relatorio:string|null, score:number|null}>}
 */
export const analisarQuestionario = async (payload) => {
    const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL;

    if (!N8N_WEBHOOK_URL) {
        return { ok: false, motivo: 'N8N_WEBHOOK_URL não configurado', relatorio: null, score: null };
    }

    try {
        const resp = await fetch(N8N_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            // LLMs podem demorar; damos uma folga generosa
            signal: AbortSignal.timeout(120000)
        });

        if (!resp.ok) {
            return { ok: false, motivo: `n8n respondeu HTTP ${resp.status}`, relatorio: null, score: null };
        }

        // O n8n pode devolver JSON { relatorio, score } ou o texto (markdown) direto
        const contentType = resp.headers.get('content-type') || '';
        let relatorio;
        let score;

        if (contentType.includes('application/json')) {
            const data = await resp.json();
            relatorio = data.relatorio ?? data.report ?? data.output ?? data.text
                ?? (typeof data === 'string' ? data : JSON.stringify(data));
            score = data.score ?? data.nota ?? extrairNota(relatorio);
        } else {
            relatorio = await resp.text();
            score = extrairNota(relatorio);
        }

        return { ok: true, relatorio: relatorio || null, score: score ?? null };
    } catch (error) {
        const motivo = error.name === 'TimeoutError' ? 'tempo limite ao aguardar o n8n' : error.message;
        return { ok: false, motivo, relatorio: null, score: null };
    }
};
