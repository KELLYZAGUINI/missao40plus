export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/tts") {
      return handleTts(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};

async function handleTts(request, env) {
  const apiKey = env.ELEVENLABS_API_KEY;
  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });

  if (!apiKey) {
    return json({ error: "A chave da ElevenLabs ainda não foi configurada nas variáveis de ambiente do Cloudflare." }, 503);
  }

  if (request.method === "GET") {
    try {
      const response = await fetch("https://api.elevenlabs.io/v1/voices?page_size=100", {
        headers: { "xi-api-key": apiKey }
      });
      const data = await response.json();
      if (!response.ok) {
        return json({ error: data.detail?.message || "Não foi possível consultar as vozes." }, response.status);
      }
      return json({
        voices: (data.voices || []).map(v => ({ voice_id: v.voice_id, name: v.name }))
      });
    } catch {
      return json({ error: "Falha ao consultar as vozes da ElevenLabs." }, 502);
    }
  }

  if (request.method !== "POST") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { "Allow": "GET, POST" }
    });
  }

  try {
    const input = await request.json();
    const text = String(input.text || "").trim();
    const voiceId = String(input.voice_id || "").trim();
    const speed = Math.min(1.2, Math.max(0.7, Number(input.speed) || 1.0));
    const personality = String(input.personality || "brava");
    const voiceStyle = personality === "calma" ? { stability: 0.58, style: 0.35, tag: "[thoughtful]" } : personality === "debochada" ? { stability: 0.32, style: 0.75, tag: "[mischievously]" } : { stability: 0.28, style: 0.82, tag: "[playful]" };

    if (!text || !voiceId) return json({ error: "Texto ou voz não informado." }, 400);
    if (text.length > 5000) {
      return json({ error: "O texto excede o limite de 5.000 caracteres por áudio." }, 400);
    }

    const response = await fetch(
      "https://api.elevenlabs.io/v1/text-to-speech/" +
        encodeURIComponent(voiceId) + "?output_format=mp3_44100_128",
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          "Accept": "audio/mpeg"
        },
        body: JSON.stringify({
          text: voiceStyle.tag + " " + text,
          model_id: "eleven_v4",
          voice_settings: {
            stability: voiceStyle.stability,
            similarity_boost: 0.78,
            style: voiceStyle.style,
            use_speaker_boost: true,
            speed
          }
        })
      }
    );

    if (!response.ok) {
      let detail = "A ElevenLabs não conseguiu gerar o áudio.";
      try {
        const err = await response.json();
        detail = err.detail?.message || err.detail?.status || detail;
      } catch {}
      return json({ error: detail }, response.status);
    }

    return new Response(await response.arrayBuffer(), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store"
      }
    });
  } catch {
    return json({ error: "Erro ao gerar o áudio. Verifique a configuração da ElevenLabs." }, 500);
  }
}
