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

async function generateVideo(ai, args) {
  const outPath = path.resolve(args.out || `generated_${Date.now()}.mp4`);
  const aspectRatio = args.aspect || "16:9";
  const model = process.env.VIDEO_MODEL || "veo-3.1-generate-preview";

  const params = {
    model,
    prompt: args.prompt,
    config: { aspectRatio }
  };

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
    console.log('Użycie: node tools/gen_media.js image|video --prompt "opis" --out plik [--image start.png] [--last end.png]');
    process.exit(1);
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("❌ Brak GEMINI_API_KEY! Skopiuj .env.example jako .env i wklej klucz z Google AI Studio.");
    process.exit(1);
  }
  const ai = new GoogleGenAI({ apiKey });
  if (mode === "image") await generateImage(ai, args);
  else await generateVideo(ai, args);
}

main().catch((err) => {
  console.error("❌ Błąd generatora mediów:", err.message || err);
  process.exit(1);
});
