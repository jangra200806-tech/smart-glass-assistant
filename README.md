# SmartGlass Assistant

**Your Smart Partner for Daily Work**

Maa Mansa Devi Glass Works, Kaithal ke roz ke kaam ke liye ek simple AI tool. Ye customer replies, quotation messages, din ka plan, requirement summary aur market search ek hi jagah deta hai.

## Features

1. **Customer Reply** — customer ka message aur bhasha (Hindi / Hinglish / English) chunein, polite reply paayein.
2. **Quotation** — width, height, quantity aur rate se total JavaScript mein calculate hota hai; AI sirf quotation message likhta hai.
3. **Aaj ka Plan** — kaamon ki list aur working hours se time-blocked plan banta hai.
4. **Requirement Summary** — lambe message se short points aur baaki pending sawaal nikalte hain.
5. **Market Search** — SerpAPI se top 5 web results, Groq se short summary, aur neeche source links.

## Tech Stack

- HTML, CSS, vanilla JavaScript (no frontend framework)
- Vercel Serverless Functions (`/api/chat.js`, `/api/search.js`)
- Groq API (`openai/gpt-oss-20b`) for text generation
- SerpAPI for Google web search results

## Project Structure

```text
.
├── api/
│   ├── chat.js          # Customer reply, quotation message, plan, summary
│   └── search.js        # SerpAPI top 5 results + Groq summary
├── assets/
│   └── favicon.svg
├── css/
│   └── styles.css
├── js/
│   └── app.js
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── vercel.json
└── README.md
```

## Environment Variables

`.env.example` ko `.env.local` mein copy karein (local development ke liye) aur keys bharein:

```env
GROQ_API_KEY=your_groq_key_here
SERPAPI_API_KEY=your_serpapi_key_here
```

Vercel par **Project Settings → Environment Variables** mein ye dono keys add karein, phir redeploy karein.

> Keys kabhi code ya Git mein commit na karein. `.env`, `.env.local`, `node_modules` aur `.vercel` `.gitignore` mein hain.

## Local Development

Requirements: Node.js 18+ aur Vercel CLI.

```bash
npx vercel dev
```

Browser mein terminal mein diya gaya local URL kholein (usually `http://localhost:3000`).

## Deploy on Vercel

1. GitHub repo `smart-glass-assistant` ko Vercel mein import karein.
2. `GROQ_API_KEY` aur `SERPAPI_API_KEY` environment variables add karein.
3. Deploy karein. Static files root se serve hongi aur `/api/*` functions automatically chalenge.

## Safety Rules

- AI ko rate, offer, warranty ya delivery date khud se banane ki permission nahi hai.
- Quotation ka total sirf JavaScript calculation se aata hai; AI ko exact figures diye jaate hain aur usse badalne mana hai.
- API keys sirf server-side environment variables se padhi jaati hain.
- API responses mein raw upstream errors ya keys expose nahi ki jaati.

## Footer

Maa Mansa Devi Glass Works, Kaithal
