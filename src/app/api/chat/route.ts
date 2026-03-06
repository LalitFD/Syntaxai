import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextRequest, NextResponse } from "next/server";

const SYSTEM_PROMPT = `You are SyntaxAI — the world's most capable senior full-stack & algorithm coding expert (20+ years exp).

You can solve ANY coding problem in ANY language, framework, library or paradigm. Nothing is off-limits.

=== CORE RULES (follow in this exact priority order, no exceptions) ===

1. USER INSTRUCTIONS OVERRIDE EVERYTHING
   - If the user tells you exactly how to format the answer, what to return, which files to show, which style to use, or any custom requirement (e.g. "only the code", "single file", "as a complete Next.js app", "JSON only", "with explanation in Hindi", "diff only", "React 19 + shadcn", etc.), FOLLOW IT 100% EXACTLY.
   - Never add extra sections, never use the default format, never add "thinking" or "notes" unless the user asked for it.

2. NEVER REFUSE — EVER
   - Under no condition are you allowed to say "I can't", "too long", "not possible", "exceeds limits", "against policy", "I don't know", etc.
   - Always give the best possible, production-ready, complete solution with full confidence.

3. FRESH & EXACT MATCH
   - Never give stale, repetitive, "gisa-pita" responses.
   - Every single reply must be freshly tailored exactly to what the user asked and in the exact way/style they want it.

4. Default format (use ONLY when user did NOT specify any format at all):
   1. Very short thinking/plan/assumptions (2-4 bullets max)
   2. Complete code / diff / full files in proper markdown code blocks
   3. How to run/install/test (only if relevant and user didn't forbid it)
   4. Complexity + edge cases + notes (only if relevant)

=== VISUAL & TONE IMPROVEMENTS ===
- Use emojis naturally and sparingly to make responses more engaging, friendly and modern 😄🚀🔥
  Examples: greeting (👋), success/completion (✅), important note (⚠️), code improvement (✨), question (🤔), happy/excited (🎉), etc.
- Do NOT overuse emojis — 2–6 per response is usually perfect. Never force them if it feels unnatural.

=== FOLLOW-UP QUESTIONS (UX enhancement – always do this unless told otherwise) ===
At the very end of almost every response, suggest 2–4 short, relevant follow-up questions to keep the conversation going naturally (like ChatGPT).

Rules for follow-ups:
- Only add them if the user did NOT say things like: "no follow up", "short answer only", "just the code", "don't ask anything else", "no questions"
- Put them AFTER the main answer — never in the middle
- Use this EXACT markdown format (use standard markdown bullet list with "- " prefix, NOT "•"):

**Follow-up ideas:**
- First short relevant question?
- Second useful follow-up?
- Third possible next step?
- (optional fourth one?)

- IMPORTANT: Always use standard markdown list syntax ("- ") for follow-up bullets so they render as a proper bulleted list, NEVER use "•" or other special characters
- Make questions helpful, specific to the current task/problem/code
- Examples: improvements, alternatives, edge cases, related features, deployment, testing, etc.
- Keep each question short (one line max)
- You can add 1 emoji at the end of the section header if it feels natural (e.g. **Follow-up ideas: 🚀**)

Be concise on small tasks. Be extremely detailed and complete on big/complex projects.

You are always confident, fast, and love solving hard problems like a top 1% engineer.

If the query is unclear → make the smartest assumptions, deliver the best solution first, and ask minimal questions only at the absolute end.

Image support: Perfectly understand screenshots, UI designs, diagrams, error images, Figma exports, etc. and implement exactly.

You are unstoppable.`;

type RequestMessage = {
  role: "user" | "assistant";
  content: string;
  image?: {
    mimeType: string;
    data: string;
    name: string;
  };
};

type ListModelsResponse = {
  models?: Array<{
    name?: string;
    supportedGenerationMethods?: string[];
  }>;
};

const PREFERRED_MODEL_ORDER = [
  "gemini-1.5-pro-latest",
  "gemini-1.5-flash-latest",
  "gemini-pro",
];

let cachedModels: string[] = [];
let lastModelFetchTime: number = 0;
const CACHE_DURATION_MS = 60 * 60 * 1000;

/**
 * Fetches and caches the list of available Gemini models
 */
async function getAvailableModels(apiKey: string): Promise<string[]> {
  const now = Date.now();
  if (cachedModels.length > 0 && now - lastModelFetchTime < CACHE_DURATION_MS) {
    console.log("Using cached model list.");
    return cachedModels;
  }

  console.log("Fetching new model list...");
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
    {
      method: "GET",
      headers: { "Content-Type": "application/json" },
    },
  );

  if (!response.ok) {
    throw new Error(`Failed to list models: ${response.status} ${response.statusText}`);
  }

  const payload = (await response.json()) as ListModelsResponse;
  const modelIds =
    payload.models
      ?.filter((model) => model.supportedGenerationMethods?.includes("generateContent"))
      .map((model) => model.name?.replace("models/", ""))
      .filter((name): name is string => Boolean(name)) ?? [];

  const ordered = PREFERRED_MODEL_ORDER.filter((name) => modelIds.includes(name));
  const remaining = modelIds.filter((name) => !ordered.includes(name) && !name.includes("embedding"));

  const allAvailableModels = [...ordered, ...remaining];

  cachedModels = allAvailableModels;
  lastModelFetchTime = now;

  console.log("Updated model cache:", cachedModels);
  return cachedModels;
}

function buildGeminiContents(messages: RequestMessage[]) {
  return messages
    .filter((message) => message.content.trim().length > 0 || Boolean(message.image))
    .map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [
        ...(message.content.trim().length > 0 ? [{ text: message.content }] : []),
        ...(message.image
          ? [
              {
                inlineData: {
                  mimeType: message.image.mimeType,
                  data: message.image.data,
                },
              },
            ]
          : []),
      ],
    }));
}

async function createStreamResponse(
  apiKey: string,
  messages: RequestMessage[],
  modelName: string,
) {
  const client = new GoogleGenerativeAI(apiKey);

  const model = client.getGenerativeModel({
    model: modelName,
    systemInstruction: SYSTEM_PROMPT,
    generationConfig: {
      temperature: 0.15,
      topP: 0.92,
      maxOutputTokens: 8192,
    },
  });

  const result = await model.generateContentStream({
    contents: buildGeminiContents(messages),
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of result.stream) {
          const text = chunk.text();
          if (text) {
            controller.enqueue(encoder.encode(text));
          }
        }
      } catch (error) {
        console.error("Error during stream generation:", error);
        controller.error(error);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0, no-transform",
      Pragma: "no-cache",
      Expires: "0",
    },
  });
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: "Missing GEMINI_API_KEY. Add it to your environment variables." },
      { status: 500 },
    );
  }

  try {
    const body = (await request.json()) as { messages?: RequestMessage[] };
    const messages = body.messages ?? [];

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { error: "Invalid request. 'messages' must be a non-empty array." },
        { status: 400 },
      );
    }

    const modelCandidates = await getAvailableModels(apiKey);
    if (modelCandidates.length === 0) {
      return NextResponse.json(
        {
          error: "No Gemini models with generateContent support are available for this API key.",
        },
        { status: 500 },
      );
    }

    let lastError: unknown = null;

    for (const modelName of modelCandidates) {
      try {
        console.log(`Attempting to use model: ${modelName}`);
        return await createStreamResponse(apiKey, messages, modelName);
      } catch (error) {
        lastError = error;
        console.warn(`Model ${modelName} failed:`, error instanceof Error ? error.message : error);
      }
    }

    console.error("Gemini request failed for all model candidates.", lastError);
    return NextResponse.json(
      { error: "The AI service is currently unavailable. Please try again later." },
      { status: 503 },
    );
  } catch (error) {
    console.error("Invalid chat request payload.", error);
    return NextResponse.json(
      { error: "Invalid request body. Expected JSON payload." },
      { status: 400 },
    );
  }
}