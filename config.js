// Site settings.
//
// AI_PROXY_URL: the address of your Cloudflare Worker (see worker.js and the README).
// When it is set, everyone who opens the site can use the AI without typing a key.
// The key itself is NOT here: it is stored safely inside the Worker.
// Leave it as '' to use demo mode, or a personal key typed in About → AI settings.

export const AI_PROXY_URL = 'https://molde-ai.fredroquette94.workers.dev';

// The Gemini model the Worker should use.
export const AI_PROXY_MODEL = 'gemini-4-hydrogen';
