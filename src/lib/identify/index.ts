
import { IdentifyError } from "@/lib/identify/errors";

import { geminiConfigured, identifyWithGemini } from "@/lib/identify/gemini";

import { identifyWithOpenAI, openaiConfigured } from "@/lib/identify/openai";

import type { IdentifyRequest, IdentifyResult } from "@/lib/identify/types";



export { IdentifyError } from "@/lib/identify/errors";

export { identifyWithGemini } from "@/lib/identify/gemini";

export { identifyWithOpenAI } from "@/lib/identify/openai";



export async function identifyFirearm(req: IdentifyRequest): Promise<IdentifyResult> {

  const prefer = (process.env.IDENTIFY_PROVIDER || "auto").toLowerCase();

  if (prefer === "openai") {

    if (!openaiConfigured()) throw new IdentifyError("OPENAI_API_KEY is not set.", 503);

    return identifyWithOpenAI(req);

  }

  if (prefer === "gemini") return identifyWithGemini(req);

  if (geminiConfigured()) {

    try {

      return await identifyWithGemini(req);

    } catch (err) {

      if (openaiConfigured()) return identifyWithOpenAI(req);

      throw err;

    }

  }

  if (openaiConfigured()) return identifyWithOpenAI(req);

  throw new IdentifyError("No vision provider configured.", 503);

}

