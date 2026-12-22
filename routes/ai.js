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
import { connectDB, tryGetDB } from "../lib/db.js";
import { escapeRegex } from "../lib/validate.js";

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
const ROMAN_BANGLA = ["kivabe","korbo","kori","koro","hobe","ache","nai","keno","diye","theke","chaile","jante","bolo","daw","hoi","hocche","lagbe","parbo","dhonnobad","salam","assalamu","valo","bhalo","ekhon","tarpor","prothome","ami","tumi","amar","tomar","korte","chao","khujcho","jiggasa","bujhi","taka","koto","kothai","somosya","somadhan","post korbo","bhule","gechi","khujchi","porashonay","chakri","somosya","hoise","korecho","chaile"];
function detectLang(message) {
  if (/[\u0980-\u09FF]/.test(message)) return "bn";
  const text = " " + message.toLowerCase() + " ";
  if (ROMAN_BANGLA.some((w) => text.includes(" " + w) || text.includes(w + " "))) return "roman";
  return "en";
}
const ANSWERS = {
  "bn": {
    "category": "ক্যাটাগরি আছে: প্রযুক্তি, শিক্ষা, বাসাবাড়ি, ব্যবসা, দৈনন্দিন জীবন, ভ্রমণ, সফটওয়্যার আর ইন্টারনেট।",
    "expert": "বিশেষজ্ঞ হলেন বিশ্বস্ত অবদানকারী, যাদের সমাধান অনেক মানুষের কাজে লেগেছে। তাদের প্রোফাইল বিশেষজ্ঞ পেজে পাবেন।",
    "fallback": "আমি এখন তৈরি উত্তরের মোডে আছি। Wi-Fi, কম্পিউটার slow, password, payment, পড়াশোনা, চাকরি, লগইন বা সমস্যা পোস্ট নিয়ে জিজ্ঞাসা করুন — অথবা সমস্যাটা লিখুন, summary সাজিয়ে দেব।",
    "greeting": "আসসালামু আলাইকুম! আমি আপনাকে সাহায্য করতে পারি। Wi-Fi, কম্পিউটার slow, password, payment, পড়াশোনা, চাকরি — কোনটা নিয়ে সমস্যা?",
    "job": "চাকরি খুঁজতে: ১) সৎ CV বানান, যা পারেন শুধু তাই লিখুন ২) নিজের কাজের live link যোগ করুন ৩) প্রতিদিন অল্প করে আবেদন করুন ৪) Interview-এর সাধারণ প্রশ্ন practice করুন।\nকোন ধরনের চাকরি চান বলুন।",
    "login": "লগইন করতে উপরে 'লগইন' ক্লিক করুন। অ্যাকাউন্ট না থাকলে রেজিস্টার করুন, Google দিয়েও লগইন করা যাবে।\nPassword ভুলে গেলে আমাকে বলুন, ধাপ বলে দেব।",
    "password": "Password সমস্যা হলে: ১) Caps Lock বন্ধ আছে কিনা দেখুন ২) 'Forgot password' থেকে ইমেইলে reset link নিন ৩) নতুন password অন্তত ৮ অক্ষরের দিন, কারো সাথে শেয়ার করবেন না।\nReset ইমেইল না এলে spam ফোল্ডার দেখুন।",
    "payment": "Payment নিয়ে সাবধান: ১) কাউকে OTP/PIN দেবেন না ২) টাকা পাঠানোর আগে নাম-নম্বর মিলিয়ে নিন ৩) সমস্যা হলে ব্যাংক/সেবার official নম্বরে ফোন করুন, অচেনা লিংকে ক্লিক করবেন না।\nঠিক কী হয়েছে লিখুন, summary সাজিয়ে দেব যাতে সাপোর্টে বলতে পারেন।",
    "post": "সমস্যা পোস্ট করতে: ১) লগইন করুন ২) উপরে 'সমস্যা শেয়ার করুন' ক্লিক করুন ৩) শিরোনাম, বিস্তারিত, ক্যাটাগরি, দেশ দিয়ে সাবমিট করুন।\nশিরোনাম সাজাতে সাহায্য চাইলে সমস্যাটা এখানে লিখুন, আমি summary বানিয়ে দেব।",
    "price": "SolveAtlas এখন ফ্রি। সমস্যা পোস্ট আর সমাধান দিতে কোনো টাকা লাগবে না।",
    "slow": "কম্পিউটার slow হলে: ১) অপ্রয়োজনীয় app বন্ধ করুন ২) Startup app কমান (Task Manager > Startup) ৩) Disk-এ জায়গা খালি করুন ৪) Restart দিন ৫) Antivirus scan করুন।\nকোনটা করেছেন বলুন, পরের ধাপ বলব।",
    "solution": "সমাধান দিতে: 'সমস্যা দেখুন' পেজে একটি সমস্যা খুলুন, নিচের বক্সে ধাপে ধাপে সমাধান লিখুন। কত সময়/টাকা লাগতে পারে জানলে সেটাও লিখুন।",
    "study": "পড়াশোনায় ভালো করতে: ১) প্রতিদিন নির্দিষ্ট সময়ে অল্প অল্প পড়ুন ২) কঠিন বিষয় আগে, সহজ পরে ৩) পড়ার পর নিজে নিজে প্রশ্ন করে যাচাই করুন ৪) মোবাইল দূরে রাখুন।\nকোন বিষয়ে সমস্যা বলুন, plan সাজিয়ে দেব।",
    "summaryAsk": "অবশ্যই! আপনার সমস্যাটা ২-৩ লাইনে লিখুন — কী হয়েছে, কবে থেকে, কী কী চেষ্টা করেছেন। আমি পোস্ট করার মতো শিরোনাম আর summary সাজিয়ে দেব।",
    "thanks": "স্বাগতম! আরো কিছু জানতে চাইলে জিজ্ঞাসা করুন।",
    "wifi": "Wi-Fi সমস্যা হলে ধাপে ধাপে করুন: ১) Router বন্ধ করে ৩০ সেকেন্ড পর চালু করুন ২) মোবাইল/কম্পিউটারে Wi-Fi off-on করুন ৩) Router-এর কাছে গিয়ে test করুন ৪) তবু না হলে internet provider-কে ফোন করুন।\nকোন ধাপে আটকালেন বলুন।"
  },
  "en": {
    "category": "Categories: Technology, Education, Home, Business, Daily Life, Travel, Software and Internet.",
    "expert": "Experts are trusted contributors whose solutions helped many people. Find them on the Experts page.",
    "fallback": "I am in ready-answer mode. Ask about Wi-Fi, a slow computer, password, payment, study, jobs, login or posting a problem — or write your problem and I will summarise it.",
    "greeting": "Hello! I can help with Wi-Fi, a slow computer, password, payment, study, jobs and more. What is your problem?",
    "job": "Job hunting: 1) Make an honest CV, only skills you really have 2) Add live links to your work 3) Apply a little every day 4) Practice common interview questions.\nWhat kind of job are you looking for?",
    "login": "Click 'Login' at the top. No account yet? Register with email or use Google login.\nForgot your password? Tell me and I will guide you.",
    "password": "Password trouble: 1) Check Caps Lock is off 2) Use 'Forgot password' to get a reset link by email 3) Set a new password of 8+ characters and never share it.\nNo reset email? Check the spam folder.",
    "payment": "Stay safe with payments: 1) Never share OTP/PIN 2) Check name and number before sending money 3) If something went wrong, call the bank/service on its official number, never click unknown links.\nWrite what happened and I will prepare a summary for support.",
    "post": "To post a problem: 1) Log in 2) Click 'Share a Problem' 3) Add title, details, category and country, then submit.\nWant help with the title? Write your problem here and I will make a summary.",
    "price": "SolveAtlas is free right now. Posting problems and giving solutions costs nothing.",
    "slow": "Slow computer: 1) Close unused apps 2) Reduce startup apps (Task Manager > Startup) 3) Free up disk space 4) Restart 5) Run an antivirus scan.\nTell me what you tried and I will suggest the next step.",
    "solution": "To give a solution: open a problem from Explore and write step-by-step instructions in the box below. Add time/cost if you know it.",
    "study": "Study better: 1) Study a little every day at a fixed time 2) Hard topics first, easy later 3) Test yourself after reading 4) Keep your phone away.\nTell me the subject and I will help plan.",
    "summaryAsk": "Of course! Write your problem in 2-3 lines — what happened, since when, and what you already tried. I will prepare a title and summary ready to post.",
    "thanks": "You are welcome! Ask me anything else.",
    "wifi": "Wi-Fi trouble, step by step: 1) Turn the router off, wait 30 seconds, turn it on 2) Toggle Wi-Fi off/on on your device 3) Test near the router 4) Still failing? Call your internet provider.\nTell me which step you reached."
  },
  "roman": {
    "category": "Category ache: Technology, Education, Home, Business, Daily Life, Travel, Software ar Internet.",
    "expert": "Expert holo trusted contributor, jader solution onek manush er kaje legeche. Profile Experts page a paba.",
    "fallback": "Ami ekhon ready answer mode a achi. Wi-Fi, computer slow, password, payment, porashona, chakri, login ba problem post niye jiggasa koro — othoba problem ta lekho, summary sajiye dibo.",
    "greeting": "Assalamu alaikum! Ami help korte pari. Wi-Fi, computer slow, password, payment, porashona, chakri — kon ta niye somosya?",
    "job": "Chakri khujte: 1) sot CV banou, ja paro sudhu tai lekho 2) nijer kajer live link jog koro 3) protidin olpo kore abedon koro 4) Interview er sadharon prosno practice koro.\nKon dhoroner chakri chao bolo.",
    "login": "Login korte upore 'Login' click koro. Account na thakle Register koro, Google diyeo login hobe.\nPassword bhule gele bolo, step bole dibo.",
    "password": "Password somosya hole: 1) Caps Lock off ache kina dekho 2) 'Forgot password' theke email a reset link nao 3) notun password kompokkhe 8 character daw, karo sathe share koro na.\nReset email na asle spam folder dekho.",
    "payment": "Payment niye sabdhan: 1) kauke OTP/PIN dio na 2) taka pathanor age naam-number miliye nao 3) somosya hole bank/sebar official number a phone koro, ochena link a click koro na.\nThik ki hoise lekho, summary sajiye dibo jate support a bolte paro.",
    "post": "Problem post korte: 1) Login koro 2) upore 'Share a Problem' click koro 3) title, details, category, country diye submit koro.\nTitle sajate help chaile problem ta ekhane lekho, ami summary baniye dibo.",
    "price": "SolveAtlas ekhon free. Problem post ar solution deya te kono taka lagbe na.",
    "slow": "Computer slow hole: 1) oproyojonio app bondho koro 2) Startup app komao (Task Manager > Startup) 3) Disk a jayga khali koro 4) Restart daw 5) Antivirus scan koro.\nKon ta korecho bolo, porer step bolbo.",
    "solution": "Solution dite: Explore page a ekta problem kholo, niche box a step by step solution lekho. Somoy/taka lagle setao lekho.",
    "study": "Porashonay bhalo korte: 1) protidin nirdisto somoye olpo olpo poro 2) kothin bisoy age, shohoj pore 3) porar por nije nije prosno kore jachai koro 4) mobile dure rakho.\nKon bisoye somosya bolo, plan sajiye dibo.",
    "summaryAsk": "Obossoi! Tomar problem ta 2-3 line a lekho — ki hoise, kobe theke, ki ki chesta korecho. Ami post korar moto title ar summary sajiye dibo.",
    "thanks": "Welcome! Aro kichu jante chaile jiggasa koro.",
    "wifi": "Wi-Fi somosya hole step by step koro: 1) Router off kore 30 second por on koro 2) mobile/computer a Wi-Fi off-on koro 3) Router er kache giye test koro 4) tobu na hole internet provider ke phone koro.\nKon step a atkaila bolo."
  }
};
const SUGGESTIONS = {
  "bn": {
    "category": [
      "সমস্যা পোস্ট করব কীভাবে?",
      "Wi-Fi সমস্যা"
    ],
    "expert": [
      "সমাধান দেব কীভাবে?",
      "সমস্যা পোস্ট করব কীভাবে?"
    ],
    "fallback": [
      "Wi-Fi সমস্যা",
      "কম্পিউটার slow",
      "সমস্যার summary বানাও"
    ],
    "greeting": [
      "Wi-Fi সমস্যা",
      "কম্পিউটার slow",
      "সমস্যার summary বানাও"
    ],
    "job": [
      "পড়াশোনায় সমস্যা",
      "সমস্যার summary বানাও"
    ],
    "login": [
      "Password ভুলে গেছি",
      "সমস্যা পোস্ট করব কীভাবে?"
    ],
    "password": [
      "লগইন সমস্যা",
      "সমস্যার summary বানাও"
    ],
    "payment": [
      "সমস্যার summary বানাও",
      "সমস্যা পোস্ট করব কীভাবে?"
    ],
    "post": [
      "সমস্যার summary বানাও",
      "লগইন সমস্যা",
      "কী কী ক্যাটাগরি আছে?"
    ],
    "price": [
      "সমস্যা পোস্ট করব কীভাবে?",
      "লগইন সমস্যা"
    ],
    "slow": [
      "Wi-Fi সমস্যা",
      "সমস্যার summary বানাও"
    ],
    "solution": [
      "সমস্যা পোস্ট করব কীভাবে?",
      "কী কী ক্যাটাগরি আছে?"
    ],
    "study": [
      "চাকরি খুঁজছি",
      "সমস্যার summary বানাও"
    ],
    "summary": [
      "সমস্যা পোস্ট করব কীভাবে?",
      "লগইন সমস্যা"
    ],
    "thanks": [
      "Wi-Fi সমস্যা",
      "সমস্যার summary বানাও"
    ],
    "wifi": [
      "কম্পিউটার slow",
      "সমস্যার summary বানাও",
      "সমস্যা পোস্ট করব কীভাবে?"
    ]
  },
  "en": {
    "category": [
      "How do I post a problem?",
      "Wi-Fi problem"
    ],
    "expert": [
      "How do I give a solution?",
      "How do I post a problem?"
    ],
    "fallback": [
      "Wi-Fi problem",
      "Computer is slow",
      "Make a problem summary"
    ],
    "greeting": [
      "Wi-Fi problem",
      "Computer is slow",
      "Make a problem summary"
    ],
    "job": [
      "Study problem",
      "Make a problem summary"
    ],
    "login": [
      "I forgot my password",
      "How do I post a problem?"
    ],
    "password": [
      "Login problem",
      "Make a problem summary"
    ],
    "payment": [
      "Make a problem summary",
      "How do I post a problem?"
    ],
    "post": [
      "Make a problem summary",
      "Login problem",
      "What categories are there?"
    ],
    "price": [
      "How do I post a problem?",
      "Login problem"
    ],
    "slow": [
      "Wi-Fi problem",
      "Make a problem summary"
    ],
    "solution": [
      "How do I post a problem?",
      "What categories are there?"
    ],
    "study": [
      "I am looking for a job",
      "Make a problem summary"
    ],
    "summary": [
      "How do I post a problem?",
      "Login problem"
    ],
    "thanks": [
      "Wi-Fi problem",
      "Make a problem summary"
    ],
    "wifi": [
      "Computer is slow",
      "Make a problem summary",
      "How do I post a problem?"
    ]
  },
  "roman": {
    "category": [
      "Problem post korbo kivabe?",
      "Wi-Fi somosya"
    ],
    "expert": [
      "Solution dibo kivabe?",
      "Problem post korbo kivabe?"
    ],
    "fallback": [
      "Wi-Fi somosya",
      "Computer slow",
      "Problem er summary banou"
    ],
    "greeting": [
      "Wi-Fi somosya",
      "Computer slow",
      "Problem er summary banou"
    ],
    "job": [
      "Porashonay somosya",
      "Problem er summary banou"
    ],
    "login": [
      "Password bhule gechi",
      "Problem post korbo kivabe?"
    ],
    "password": [
      "Login somosya",
      "Problem er summary banou"
    ],
    "payment": [
      "Problem er summary banou",
      "Problem post korbo kivabe?"
    ],
    "post": [
      "Problem er summary banou",
      "Login somosya",
      "Ki ki category ache?"
    ],
    "price": [
      "Problem post korbo kivabe?",
      "Login somosya"
    ],
    "slow": [
      "Wi-Fi somosya",
      "Problem er summary banou"
    ],
    "solution": [
      "Problem post korbo kivabe?",
      "Ki ki category ache?"
    ],
    "study": [
      "Chakri khujchi",
      "Problem er summary banou"
    ],
    "summary": [
      "Problem post korbo kivabe?",
      "Login somosya"
    ],
    "thanks": [
      "Wi-Fi somosya",
      "Problem er summary banou"
    ],
    "wifi": [
      "Computer slow",
      "Problem er summary banou",
      "Problem post korbo kivabe?"
    ]
  }
};
function topicOf(text) {
  if (/(summary|সারাংশ|sajiye|sajao|সাজিয়ে|সাজাও)/.test(text)) return "summary";
  if (/(password|পাসওয়ার্ড|forgot|bhule|ভুলে গেছি)/.test(text)) return "password";
  if (/(wifi|wi-fi|internet|ইন্টারনেট|ওয়াইফাই|router)/.test(text)) return "wifi";
  if (/(slow|স্লো|hang|freeze)/.test(text)) return "slow";
  if (/(payment|bkash|nagad|পেমেন্ট|otp|bank|ব্যাংক)/.test(text)) return "payment";
  if (/(study|porashona|পড়াশোনা|exam|পরীক্ষা|porikkha)/.test(text)) return "study";
  if (/(job|chakri|চাকরি|interview|ইন্টারভিউ)/.test(text)) return "job";
  if (/(login|register|sign up|লগইন|রেজিস্টার)/.test(text)) return "login";
  if (/(solution|answer|সমাধান|somadhan|দেব কীভাবে|dibo kivabe)/.test(text)) return "solution";
  if (/(category|categories|ক্যাটাগরি)/.test(text)) return "category";
  if (/(expert|বিশেষজ্ঞ|এক্সপার্ট)/.test(text)) return "expert";
  if (/(price|cost|free|টাকা|taka|koto)/.test(text)) return "price";
  if (/(thank|ধন্যবাদ|dhonnobad)/.test(text)) return "thanks";
  if (/(post|share|problem|সমস্যা|পোস্ট|somosya)/.test(text)) return "post";
  if (/(hello|hi|salam|সালাম|আসসালামু)/.test(text)) return "greeting";
  return "fallback";
}
// Problem summary help: turn a longer description into a post-ready summary.
function summarise(message, lang) {
  const clean = message.trim();
  const first = clean.split(/[.!?।\n]/)[0].trim();
  const title = first.length > 70 ? first.slice(0, 70) + "…" : first;
  const t = clean.toLowerCase();
  const cat = /(wifi|internet|router)/.test(t) ? "Internet" : /(study|exam|পড়া|পরীক্ষা)/.test(t) ? "Education" : /(job|চাকরি|chakri)/.test(t) ? "Daily Life" : "Technology";
  if (lang === "bn") return "আপনার সমস্যার summary:\nশিরোনাম: " + title + "\nবিস্তারিত: " + clean + "\nসাজানো ক্যাটাগরি: " + cat + "\nপোস্ট করার সময় 'কী কী চেষ্টা করেছেন' ঘরে আপনার চেষ্টাগুলো লিখুন।";
  if (lang === "roman") return "Tomar problem er summary:\nTitle: " + title + "\nDetails: " + clean + "\nSuggested category: " + cat + "\nPost korar somoy 'ki ki chesta korecho' ghore tomar chestagula lekho.";
  return "Your problem summary:\nTitle: " + title + "\nDetails: " + clean + "\nSuggested category: " + cat + "\nWhen posting, add what you already tried.";
}
function readyAnswer(message) {
  const lang = detectLang(message);
  const topic = topicOf(message.toLowerCase());
  let reply;
  if (topic === "summary") {
    const rest = message.replace(/.*(summary|সারাংশ|sajiye|sajao|সাজিয়ে|সাজাও)[:\-]?/i, "").trim();
    reply = rest.length >= 25 ? summarise(rest, lang) : ANSWERS[lang].summaryAsk;
  } else if (topic === "fallback" && message.trim().length >= 90) {
    reply = summarise(message, lang); // long description -> summary help
  } else {
    reply = ANSWERS[lang][topic];
  }
  return { reply, suggestions: SUGGESTIONS[lang][topic] || SUGGESTIONS[lang].fallback };
}

function fallbackLabel(message) {
  const lang = detectLang(message);
  if (lang === "bn") return "তৈরি উত্তর — AI key এখনো বসানো হয়নি";
  if (lang === "roman") return "Ready answer — AI key ekhono bosano hoi nai";
  return "Ready answer — AI key not set yet";
}

// Conversation history from the client, sanitised and capped at 10.
function cleanHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .filter((h) => h && ["user", "assistant"].includes(h.role) && typeof h.content === "string" && h.content.trim())
    .slice(-10)
    .map((h) => ({ role: h.role, content: h.content.trim().slice(0, 2000) }));
}

// Similar real problems from the DB (keyword match on title/description).
// Returns [] when the DB is unavailable — never invents problems.
const STOPWORDS = new Set(["the", "and", "for", "with", "how", "what", "why", "can", "this", "that", "have", "has", "not", "are", "you", "your", "problem", "somosya", "kivabe", "korbo", "amar", "ami"]);
async function similarProblems(message) {
  if (!process.env.MONGO_URI) return [];
  try {
    let db = tryGetDB();
    if (!db) {
      db = await Promise.race([
        connectDB(),
        new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
      ]);
    }
    if (!db) return [];
    const words = [...new Set(
      message.toLowerCase().split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length >= 4 && !STOPWORDS.has(w))
    )].slice(0, 6);
    if (!words.length) return [];
    const rx = new RegExp(words.map(escapeRegex).join("|"), "i");
    const found = await db.collection("problems")
      .find({ $or: [{ title: rx }, { description: rx }] })
      .sort({ createdAt: -1 }).limit(3)
      .project({ title: 1, category: 1 })
      .toArray();
    return found.map((p) => ({ _id: p._id, title: p.title, category: p.category || "" }));
  } catch {
    return [];
  }
}

function followUpQuestion(message) {
  const lang = detectLang(message);
  const topic = topicOf(message.toLowerCase());
  const questions = {
    bn: {
      wifi: "Router restart করে দেখেছেন কি?",
      slow: "কোন app খুললে সবচেয়ে বেশি slow হয়?",
      password: "Reset email কি spam ফোল্ডারে এসেছে?",
      payment: "Payment-এর screenshot বা transaction নম্বর আছে কি?",
      study: "কোন বিষয়ে সবচেয়ে বেশি সমস্যা হচ্ছে?",
      job: "কোন ধরনের চাকরি খুঁজছেন?",
      fallback: "সমস্যাটা কবে থেকে হচ্ছে, আর কী কী চেষ্টা করেছেন?",
    },
    en: {
      wifi: "Have you tried restarting the router?",
      slow: "Which app makes it slowest?",
      password: "Did the reset email land in spam?",
      payment: "Do you have a screenshot or transaction number?",
      study: "Which subject is hardest for you?",
      job: "What kind of job are you looking for?",
      fallback: "Since when is this happening, and what have you already tried?",
    },
    roman: {
      wifi: "Router restart kore dekhecho ki?",
      slow: "Kon app khulle sobcheye beshi slow hoy?",
      password: "Reset email ki spam folder a asche?",
      payment: "Payment er screenshot ba transaction number ache ki?",
      study: "Kon bisoye sobcheye beshi somosya hocche?",
      job: "Kon dhoroner chakri khujcho?",
      fallback: "Somosya ta kobe theke hocche, ar ki ki chesta korecho?",
    },
  };
  return questions[lang][topic] || questions[lang].fallback;
}

async function askRealAi(message, history = []) {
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
          ...history,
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
  const history = cleanHistory(req.body?.history);
  const [similar, followUp] = await Promise.all([
    similarProblems(message),
    Promise.resolve(followUpQuestion(message)),
  ]);

  if (process.env.AI_API_KEY) {
    const reply = await askRealAi(message, history);
    if (reply) {
      const l = detectLang(message);
      return res.json({
        reply,
        suggestions: readyAnswer(message).suggestions,
        source: "ai",
        label: l === "bn" ? "AI উত্তর — যাচাই করা নয়" : l === "roman" ? "AI answer — verified na" : "AI answer — not verified",
        similarProblems: similar,
        followUpQuestion: followUp,
      });
    }
  }
  const ready = readyAnswer(message);
  return res.json({
    reply: ready.reply,
    suggestions: ready.suggestions,
    source: "fallback",
    label: fallbackLabel(message),
    similarProblems: similar,
    followUpQuestion: followUp,
  });
});

export default router;
