// AI chatbot route: POST /api/ai/chat  { message: "..." }
//
// Real AI is optional. Sahadat sets the key himself in the server .env
// (never in chat, never pushed, never in frontend code):
//   AI_API_KEY=...        (OpenAI-compatible key)
//   AI_MODEL=gpt-4o-mini  (optional)
//   AI_API_URL=https://api.openai.com/v1/chat/completions  (optional)
//
// Without a key — or if the AI call fails — the route answers with
// ready-made answers and says so (source: "fallback"). AI answers are
// labelled too (source: "ai") and are never marked verified.
import { Router } from "express";

const router = Router();

const SYSTEM_PROMPT = [
  "You are the SolveAtlas AI Assistant. SolveAtlas is a platform where people share real problems and other people give solutions.",
  "Reply in the same language as the user: Bangla script, Roman Bangla, or English. Keep answers short, clear and step by step.",
  "You can help understand a problem, ask follow-up questions, and suggest safe first steps.",
  "Never claim your answer is verified or expert-reviewed. For medical, legal or money problems, give a safety warning and tell the user to talk to a qualified professional.",
  "Do not invent experts, statistics or success rates.",
].join(" ");

// Ready-made answers, used when there is no AI key or the AI call fails.
function fallbackReply(message) {
  const text = message.toLowerCase();

  if (text.includes("hello") || text.includes("hi") || text.includes("salam") || text.includes("সালাম")) {
    return "Hello! Ami tomake help korte pari. Problem post korte chao, naki solution khujcho?";
  }
  if (
    !text.includes("login") &&
    !text.includes("লগইন") &&
    (text.includes("post") || text.includes("share") || text.includes("problem") ||
      text.includes("সমস্যা") || text.includes("পোস্ট"))
  ) {
    return "Problem post korte: prothome Login koro, tarpor upore 'Share a Problem' button a click koro. Title, details, category ar country diye submit koro. / To post a problem: log in, click 'Share a Problem', then fill in the title, details, category and country.";
  }
  if (text.includes("solution") || text.includes("সমাধান") || text.includes("answer")) {
    return "Solution dite: Explore page a giye ekta problem kholo, niche solution lekhar box paba. Step by step likhle onner bujhte shohoj hobe. / To give a solution: open a problem from the Explore page and write your step-by-step solution below it.";
  }
  if (
    text.includes("login") || text.includes("register") || text.includes("sign up") ||
    text.includes("লগইন") || text.includes("রেজিস্টার")
  ) {
    return "Login korte upore 'Login' button a click koro. Account na thakle Register page theke email diye account khulo, Google diyeo login kora jabe. / Click 'Login' at the top. No account yet? Register with email, or use Google login.";
  }
  if (text.includes("category") || text.includes("categories") || text.includes("ক্যাটাগরি")) {
    return "Category ache: Technology, Education, Home, Business, Daily Life, Travel, Software ar Internet. Categories page a sob dekha jabe. / Categories: Technology, Education, Home, Business, Daily Life, Travel, Software and Internet.";
  }
  if (text.includes("expert") || text.includes("এক্সপার্ট")) {
    return "Expert holo trusted contributor, jader solution onek manush er kaje legeche. Expert der profile Experts page a paba. / Experts are trusted contributors whose solutions helped many people.";
  }
  if (text.includes("price") || text.includes("cost") || text.includes("free") || text.includes("টাকা")) {
    return "SolveAtlas ekhon free. Problem post ar solution deya te kono taka lagbe na. / SolveAtlas is free to use right now.";
  }
  if (text.includes("thank") || text.includes("ধন্যবাদ") || text.includes("dhonnobad")) {
    return "Welcome! Aro kichu jante chaile jiggasa koro. / You are welcome! Ask me anything else.";
  }
  return "Ami ekhon ready answer mode a achi, tai sob bujhi na. Problem post, solution, login ba category niye jiggasa koro. / I am in ready-answer mode. Please ask about posting a problem, solutions, login or categories.";
}

async function askRealAi(message) {
  const url = process.env.AI_API_URL || "https://api.openai.com/v1/chat/completions";
  const model = process.env.AI_MODEL || "gpt-4o-mini";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const r = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.AI_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: message },
        ],
        max_tokens: 500,
      }),
    });
    if (!r.ok) return null;
    const data = await r.json().catch(() => null);
    const reply = data?.choices?.[0]?.message?.content?.trim();
    return reply || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

router.post("/chat", async (req, res) => {
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!message) return res.status(400).json({ message: "Message is required." });
  if (message.length > 2000) return res.status(400).json({ message: "Message is too long." });

  if (process.env.AI_API_KEY) {
    const reply = await askRealAi(message);
    if (reply) {
      return res.json({ reply, source: "ai", label: "AI answer — not verified" });
    }
  }
  return res.json({
    reply: fallbackReply(message),
    source: "fallback",
    label: "Ready answer — AI key not set yet",
  });
});

export default router;
