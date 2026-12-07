exports.handler = async (event) => {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    return { statusCode: 503, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "A chave da ElevenLabs ainda não foi configurada nas variáveis de ambiente do Netlify." }) };
  }

  if (event.httpMethod === "GET") {
    try {
      const response = await fetch("https://api.elevenlabs.io/v1/voices?page_size=100", {
        headers: { "xi-api-key": apiKey }
      });
      const data = await response.json();
      if (!response.ok) return { statusCode: response.status, body: JSON.stringify({ error: data.detail?.message || "Não foi possível consultar as vozes." }) };
      return { statusCode: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        body: JSON.stringify({ voices: (data.voices || []).map(v => ({ voice_id: v.voice_id, name: v.name })) }) };
    } catch (error) {
      return { statusCode: 502, body: JSON.stringify({ error: "Falha ao consultar as vozes da ElevenLabs." }) };
    }
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers: { Allow: "GET, POST" }, body: "Method Not Allowed" };
  }

  try {
    const input = JSON.parse(event.body || "{}");
    const text = String(input.text || "").trim();
    const voiceId = String(input.voice_id || "").trim();
    const speed = Math.min(1.2, Math.max(0.7, Number(input.speed) || 1.0));
    if (!text || !voiceId) return { statusCode: 400, body: JSON.stringify({ error: "Texto ou voz não informado." }) };
    if (text.length > 5000) return { statusCode: 400, body: JSON.stringify({ error: "O texto excede o limite de 5.000 caracteres por áudio." }) };

    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": apiKey, "Content-Type": "application/json", "Accept": "audio/mpeg" },
      body: JSON.stringify({
        text,
        model_id: "eleven_multilingual_v2",
        voice_settings: { stability: 0.48, similarity_boost: 0.78, style: 0.35, use_speaker_boost: true, speed }
      })
    });
    if (!response.ok) {
      let detail = "A ElevenLabs não conseguiu gerar o áudio.";
      try { const err = await response.json(); detail = err.detail?.message || err.detail?.status || detail; } catch (_) {}
      return { statusCode: response.status, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ error: detail }) };
    }
    const audio = Buffer.from(await response.arrayBuffer()).toString("base64");
    return { statusCode: 200, isBase64Encoded: true, headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" }, body: audio };
  } catch (error) {
    return { statusCode: 500, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ error: "Erro ao gerar o áudio. Verifique a configuração da ElevenLabs." }) };
  }
};
