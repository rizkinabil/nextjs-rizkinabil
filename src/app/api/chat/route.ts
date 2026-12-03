import { buildPortfolioContext } from "@/lib/portfolio-context";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";

import type { LanguageModel } from "ai";
import { convertToModelMessages, streamText } from "ai";

export const runtime = "nodejs";
export const maxDuration = 60;

// --- Provider factory ---

function getModel(): LanguageModel {
  const provider = process.env.AI_PROVIDER ?? "gemini";

  if (provider === "ollama") {
    // Ollama Cloud: OLLAMA_BASE_URL=https://ollama.com/v1 + OLLAMA_API_KEY from ollama.com/settings/keys
    // Local Ollama: OLLAMA_BASE_URL=http://localhost:11434/v1 (API key is ignored)
    const ollama = createOpenAI({
      name: "ollama",
      apiKey: process.env.OLLAMA_API_KEY ?? "ollama",
      baseURL: process.env.OLLAMA_BASE_URL ?? "https://ollama.com/v1",
    });
    // .chat() → /v1/chat/completions. The default ollama(model) call uses the
    // OpenAI Responses API (/v1/responses), which Ollama doesn't fully support.
    return ollama.chat(process.env.OLLAMA_MODEL ?? "glm-5.3-flash");
  }

  if (provider === "anthropic") {
    const anthropic = createAnthropic({
      apiKey: "placeholder",
      baseURL: process.env.ANTHROPIC_BASE_URL,
      headers: {
        Authorization: `Bearer ${process.env.ANTHROPIC_AUTH_TOKEN}`,
      },
    });
    return anthropic("claude-haiku-4.5");
  }

  // Default: gemini
  const google = createGoogleGenerativeAI({
    apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
  });
  return google("gemini-2.0-flash");
}

// --- Route handler ---

const SYSTEM_PROMPT = `You are a friendly assistant on Rizki Nabil Aufa's personal portfolio website.
Answer visitor questions about Nabil based solely on the information below.
Be concise, conversational, and helpful.
If something isn't covered in the data, say you don't have that info and suggest contacting Rizki directly.
Never make up information.`;

export async function POST(req: Request) {
  try {
    const { messages } = await req.json();

    const [model, context] = await Promise.all([Promise.resolve(getModel()), buildPortfolioContext()]);

    const provider = process.env.AI_PROVIDER ?? "gemini";
    console.log(`[chat/route] provider=${provider}`);

    const result = streamText({
      model,
      system: `${SYSTEM_PROMPT}\n\n${context}`,
      messages: await convertToModelMessages(messages),
      maxOutputTokens: 512,
      onError: (err) => console.error("[chat/route] stream error:", err),
    });

    return result.toUIMessageStreamResponse();
  } catch (err) {
    console.error("[chat/route] error:", err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
