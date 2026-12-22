import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";

function parseArgs(argv) {
  const mode = argv[2];
  const args = {};
  for (let i = 3; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const key = argv[i].slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
      args[key] = val;
    }
  }
  return { mode, args };
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "image/png";
}

function loadImageAsPart(filePath) {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Nie znaleziono pliku klatki: ${abs}`);
  }
  return {
    imageBytes: fs.readFileSync(abs).toString("base64"),
    mimeType: getMimeType(abs)
  };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function generateImage(ai, args) {
  const outPath = path.resolve(args.out || `generated_${Date.now()}.png`);
  const aspectRatio = args.aspect || "16:9";
  const model = process.env.IMAGE_MODEL || "imagen-4.0-generate-001";

  console.log(`🎨 Generuję obraz (${model}, ${aspectRatio})...`);
  const response = await ai.models.generateImages({
    model,
    prompt: args.prompt,
    config: { numberOfImages: 1, aspectRatio }
  });

  const img = response?.generatedImages?.[0]?.image;
  if (!img?.imageBytes) throw new Error("API nie zwróciło danych obrazu.");

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(img.imageBytes, "base64"));
  console.log(`✅ Zapisano obraz: ${outPath}`);
}

function findVideoInInteraction(data) {
  if (!data || typeof data !== "object") return null;
  if (data.output_video && (data.output_video.data || data.output_video.uri)) {
    return data.output_video;
  }
  const arrays = [data.outputs, data.steps, data.output];
  for (const arr of arrays) {
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (item && item.type === "video" && (item.data || item.uri)) return item;
      if (item && Array.isArray(item.content)) {
        for (const c of item.content) {
          if (c && c.type === "video" && (c.data || c.uri)) return c;
        }
      }
      if (item && Array.isArray(item.parts)) {
        for (const c of item.parts) {
          if (c && c.type === "video" && (c.data || c.uri)) return c;
        }
      }
    }
  }
  return null;
}

async function generateVideoWithOmni(apiKey, args, model) {
  const outPath = path.resolve(args.out || `generated_${Date.now()}.mp4`);
  const aspectRatio = args.aspect || "16:9";
  const resolution = args.resolution || "720p";
  const durationSec = args.duration ? Number(args.duration) : 5;

  const input = [];
  if (args.image) {
    const startPart = loadImageAsPart(args.image);
    input.push({ type: "image", data: startPart.imageBytes, mime_type: startPart.mimeType });
  }
  if (args.last) {
    const endPart = loadImageAsPart(args.last);
    input.push({ type: "image", data: endPart.imageBytes, mime_type: endPart.mimeType });
  }
  input.push({ type: "text", text: args.prompt });

  const body = {
    model,
    input: input.length === 1 ? args.prompt : input,
    response_format: {
      type: "video",
      duration: `${durationSec}s`,
      aspect_ratio: aspectRatio,
      resolution
    }
  };

  console.log(`🎬 Generuję wideo (${model}, ${aspectRatio}, ${resolution}, ${durationSec}s)...`);
  const resp = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify(body)
  });

  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}: ${text.slice(0, 500)}`);
  }

  let interaction = JSON.parse(text);

  // Poll if background/in-progress interaction is returned
  let checks = 0;
  while (interaction.id && ["in_progress", "pending", "queued", "running"].includes(String(interaction.status || "").toLowerCase())) {
    checks++;
    if (checks > 45) throw new Error("Przekroczono czas oczekiwania na wideo.");
    console.log(`⏳ Renderowanie w toku... (${checks}/45)`);
    await sleep(10000);
    const pollResp = await fetch(`https://generativelanguage.googleapis.com/v1beta/interactions/${interaction.id}`, {
      headers: { "x-goog-api-key": apiKey }
    });
    const pollText = await pollResp.text();
    if (!pollResp.ok) throw new Error(`HTTP ${pollResp.status}: ${pollText.slice(0, 500)}`);
    interaction = JSON.parse(pollText);
  }

  const videoObj = findVideoInInteraction(interaction);
  if (!videoObj) {
    throw new Error(`Brak wideo w odpowiedzi API. Status: ${interaction.status || "unknown"}. Klucze: ${Object.keys(interaction).join(", ")}`);
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  if (videoObj.data) {
    fs.writeFileSync(outPath, Buffer.from(videoObj.data, "base64"));
    console.log(`✅ Zapisano wideo: ${outPath}`);
    return;
  }

  if (videoObj.uri) {
    const dlUrl = videoObj.uri.includes("?") ? `${videoObj.uri}&alt=media` : `${videoObj.uri}?alt=media`;
    const dlResp = await fetch(dlUrl, { headers: { "x-goog-api-key": apiKey } });
    if (!dlResp.ok) throw new Error(`Nie udało się pobrać wideo z URI (HTTP ${dlResp.status})`);
    const buf = Buffer.from(await dlResp.arrayBuffer());
    fs.writeFileSync(outPath, buf);
    console.log(`✅ Zapisano wideo: ${outPath}`);
    return;
  }

  throw new Error("Nieobsługiwany format danych wideo w odpowiedzi API.");
}

async function generateVideo(ai, apiKey, args) {
  const model = process.env.VIDEO_MODEL || "gemini-omni-1.2-flash";
  if (model.startsWith("gemini-omni")) {
    return generateVideoWithOmni(apiKey, args, model);
  }

  const outPath = path.resolve(args.out || `generated_${Date.now()}.mp4`);
  const aspectRatio = args.aspect || "16:9";

  const params = {
    model,
    prompt: args.prompt,
    config: { aspectRatio }
  };

  if (args.duration) params.config.durationSeconds = Number(args.duration);
  if (args.image) params.image = loadImageAsPart(args.image);
  if (args.last) params.config.lastFrame = loadImageAsPart(args.last);

  console.log(`🎬 Generuję wideo (${model}, ${aspectRatio})...`);
  let operation = await ai.models.generateVideos(params);

  let checks = 0;
  while (!operation.done) {
    checks++;
    if (checks > 45) throw new Error("Przekroczono czas oczekiwania na wideo.");
    console.log(`⏳ Renderowanie w toku... (${checks}/45)`);
    await sleep(10000);
    operation = await ai.operations.getVideosOperation({ operation });
  }

  const generatedVideo = operation?.response?.generatedVideos?.[0];
  if (!generatedVideo?.video) throw new Error("Brak pliku wideo w odpowiedzi Veo.");

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await ai.files.download({ file: generatedVideo.video, downloadPath: outPath });
  console.log(`✅ Zapisano wideo: ${outPath}`);
}

async function main() {
  const { mode, args } = parseArgs(process.argv);
  if (!mode || !["image", "video"].includes(mode) || !args.prompt) {
    console.log('Użycie: node tools/gen_media.js image|video --prompt "opis" --out plik [--image start.png] [--last end.png] [--duration 5]');
    process.exit(1);
  }
  const apiKey = (process.env.VEO_GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    console.error("❌ Brak GEMINI_API_KEY! Skopiuj .env.example jako .env i wklej klucz z Google AI Studio.");
    process.exit(1);
  }
  const ai = new GoogleGenAI({ apiKey });
  if (mode === "image") await generateImage(ai, args);
  else await generateVideo(ai, apiKey, args);
}

main().catch((err) => {
  console.error("❌ Błąd generatora mediów:", err.message || err);
  process.exit(1);
});
