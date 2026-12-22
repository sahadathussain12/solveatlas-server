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

// Language detect: Bangla script -> bn, Roman Bangla -> roman, else English.
const ROMAN_BANGLA = ["kivabe","korbo","kori","koro","hobe","ache","nai","keno","diye","theke","chaile","jante","bolo","daw","hoi","hocche","lagbe","parbo","dhonnobad","salam","assalamu","valo","bhalo","ekhon","tarpor","prothome","ami","tumi","amar","tomar","korte","chao","khujcho","jiggasa","bujhi","taka","koto","kothai","somosya","somadhan","post korbo"];
function detectLang(message) {
  if (/[\u0980-\u09FF]/.test(message)) return "bn";
  const text = " " + message.toLowerCase() + " ";
  if (ROMAN_BANGLA.some((w) => text.includes(" " + w) || text.includes(w + " "))) return "roman";
  return "en";
}
const ANSWERS = {
  bn: {
    greeting: "আসসালামু আলাইকুম! আমি আপনাকে সাহায্য করতে পারি। সমস্যা পোস্ট করতে চান, নাকি সমাধান খুঁজছেন?",
    post: "সমস্যা পোস্ট করতে: প্রথমে লগইন করুন, তারপর উপরে 'সমস্যা শেয়ার করুন' বাটনে ক্লিক করুন। শিরোনাম, বিস্তারিত, ক্যাটাগরি আর দেশ দিয়ে সাবমিট করুন।",
    solution: "সমাধান দিতে: 'সমস্যা দেখুন' পেজে গিয়ে একটি সমস্যা খুলুন, নিচে সমাধান লেখার বক্স পাবেন। ধাপে ধাপে লিখলে অন্যের বুঝতে সহজ হবে।",
    login: "লগইন করতে উপরে 'লগইন' বাটনে ক্লিক করুন। অ্যাকাউন্ট না থাকলে রেজিস্টার পেজ থেকে ইমেইল দিয়ে অ্যাকাউন্ট খুলুন, Google দিয়েও লগইন করা যাবে।",
    category: "ক্যাটাগরি আছে: প্রযুক্তি, শিক্ষা, বাসাবাড়ি, ব্যবসা, দৈনন্দিন জীবন, ভ্রমণ, সফটওয়্যার আর ইন্টারনেট। ক্যাটাগরি পেজে সব দেখা যাবে।",
    expert: "বিশেষজ্ঞ হলেন বিশ্বস্ত অবদানকারী, যাদের সমাধান অনেক মানুষের কাজে লেগেছে। তাদের প্রোফাইল বিশেষজ্ঞ পেজে পাবেন।",
    price: "SolveAtlas এখন ফ্রি। সমস্যা পোস্ট আর সমাধান দিতে কোনো টাকা লাগবে না।",
    thanks: "স্বাগতম! আরো কিছু জানতে চাইলে জিজ্ঞাসা করুন।",
    fallback: "আমি এখন তৈরি উত্তরের মোডে আছি, তাই সব বুঝি না। সমস্যা পোস্ট, সমাধান, লগইন বা ক্যাটাগরি নিয়ে জিজ্ঞাসা করুন।",
  },
  roman: {
    greeting: "Assalamu alaikum! Ami tomake help korte pari. Problem post korte chao, naki solution khujcho?",
    post: "Problem post korte: prothome Login koro, tarpor upore 'Share a Problem' button a click koro. Title, details, category ar country diye submit koro.",
    solution: "Solution dite: Explore page a giye ekta problem kholo, niche solution lekhar box paba. Step by step likhle onner bujhte shohoj hobe.",
    login: "Login korte upore 'Login' button a click koro. Account na thakle Register page theke email diye account khulo, Google diyeo login kora jabe.",
    category: "Category ache: Technology, Education, Home, Business, Daily Life, Travel, Software ar Internet. Categories page a sob dekha jabe.",
    expert: "Expert holo trusted contributor, jader solution onek manush er kaje legeche. Expert der profile Experts page a paba.",
    price: "SolveAtlas ekhon free. Problem post ar solution deya te kono taka lagbe na.",
    thanks: "Welcome! Aro kichu jante chaile jiggasa koro.",
    fallback: "Ami ekhon ready answer mode a achi, tai sob bujhi na. Problem post, solution, login ba category niye jiggasa koro.",
  },
  en: {
    greeting: "Hello! I can help you. Do you want to post a problem, or are you looking for a solution?",
    post: "To post a problem: log in, click 'Share a Problem' at the top, then fill in the title, details, category and country and submit.",
    solution: "To give a solution: open a problem from the Explore page and write your step-by-step solution in the box below it.",
    login: "Click 'Login' at the top. No account yet? Register with email, or use Google login.",
    category: "Categories: Technology, Education, Home, Business, Daily Life, Travel, Software and Internet. See them all on the Categories page.",
    expert: "Experts are trusted contributors whose solutions helped many people. You can find their profiles on the Experts page.",
    price: "SolveAtlas is free to use right now. Posting problems and giving solutions costs nothing.",
    thanks: "You are welcome! Ask me anything else.",
    fallback: "I am in ready-answer mode, so I do not understand everything yet. Please ask about posting a problem, solutions, login or categories.",
  },
};
function topicOf(text) {
  if (/(login|register|sign up|লগইন|রেজিস্টার)/.test(text)) return "login";
  if (/(solution|answer|সমাধান|somadhan)/.test(text)) return "solution";
  if (/(category|categories|ক্যাটাগরি)/.test(text)) return "category";
  if (/(expert|বিশেষজ্ঞ|এক্সপার্ট)/.test(text)) return "expert";
  if (/(price|cost|free|টাকা|taka|koto)/.test(text)) return "price";
  if (/(thank|ধন্যবাদ|dhonnobad)/.test(text)) return "thanks";
  if (/(post|share|problem|সমস্যা|পোস্ট|somosya)/.test(text)) return "post";
  if (/(hello|hi|salam|সালাম|আসসালামু)/.test(text)) return "greeting";
  return "fallback";
}

function fallbackReply(message) {
  const lang = detectLang(message);
  return ANSWERS[lang][topicOf(message.toLowerCase())];
}
function fallbackLabel(message) {
  const lang = detectLang(message);
  if (lang === "bn") return "তৈরি উত্তর — AI key এখনো বসানো হয়নি";
  if (lang === "roman") return "Ready answer — AI key ekhono bosano hoi nai";
  return "Ready answer — AI key not set yet";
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
      const l = detectLang(message); return res.json({ reply, source: "ai", label: l === "bn" ? "AI উত্তর — যাচাই করা নয়" : l === "roman" ? "AI answer — verified na" : "AI answer — not verified" });
    }
  }
  return res.json({
    reply: fallbackReply(message),
    source: "fallback",
    label: fallbackLabel(message),
  });
});

export default router;
