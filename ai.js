// Talks to Claude (Anthropic API) directly from the browser.
// The API key is typed by the user in About → AI settings and stays in their browser.

const API_URL = 'https://api.anthropic.com/v1/messages';
export const DEFAULT_MODEL = 'claude-sonnet-5-5';

const OBJECT_FORMAT = `Return ONLY a JSON object, no other text:
{
  "name": string,
  "summary": string,            // one plain sentence describing the object
  "reply": string,              // one or two short sentences to the user about what you made or changed
  "parts": [
    {
      "id": string,             // short, unique, e.g. "base", "leg_1"
      "name": string,           // e.g. "Base", "Front leg"
      "material": string,       // which of the user's materials, e.g. "Cardboard (shoebox)", "Glass jar"
      "shape": "box" | "cylinder" | "tube" | "cone" | "sphere",
      "size": { "w": n, "h": n, "d": n }      // box
            | { "r": n, "h": n }              // cylinder or tube (tube = open hollow cylinder)
            | { "r": n, "rTop": n, "h": n }   // cone (r = bottom radius, rTop = top radius, open)
            | { "r": n },                     // sphere
      "position": [x, y, z],    // centre of the part
      "rotation": [x, y, z]     // degrees, optional
    }
  ]
}`;

const OBJECT_SYSTEM = `You are the design engine of a web app that helps anyone build useful objects at home,
using materials they already have and only basic tools (scissors, craft knife, ruler, glue, tape, needle and thread, string).

Describe the object as a set of simple parts made from the user's materials.
- Units are centimetres. Y points up. The floor is y = 0. A part's position is its centre.
- Use realistic sizes for household items (a jam jar is about r 4, h 10; a shoebox about 33 × 12 × 20; a toilet roll tube r 2.2, h 10; a wine bottle r 3.8, h 30).
- Only use the materials the user listed, unless they ask otherwise. Glue, tape and string can be assumed.
- It must be buildable by hand: parts touch or overlap where they are joined, nothing floats, the base is stable, nothing needs a machine.
- Respect the look the user describes and any reference image.
- Use between 3 and 20 parts.

${OBJECT_FORMAT}`;

const STEPS_SYSTEM = `You write step-by-step build instructions for an object made of simple parts, built at home by anyone
with basic tools (scissors, craft knife, ruler, glue, tape, needle and thread, string).

Rules:
- 5 to 12 items in total, in a sensible build order.
- Each normal step says what to do in one to three short, plain sentences. Do not repeat measurements: the app shows the sizes of the parts next to each step.
- Each normal step lists the ids of the parts it involves.
- Include 2 to 4 decision moments, placed exactly where they matter in the build. A decision is a point where the right answer depends on the person: their body, the place where the object will be used, how the material feels in their hands, or the finish they want.
- Write decisions as short, neutral, practical questions. No philosophy, no comments about AI, machines or humans.
- At most one decision can be a slider; use it only for the overall height of the object, with param min and max as scale factors around 1 (e.g. 0.7 to 1.4). All other decisions are text.

Return ONLY a JSON object, no other text:
{
  "steps": [
    { "type": "step", "title": string, "text": string, "parts": [part ids] },
    { "type": "decision", "kind": "text", "title": string, "question": string },
    { "type": "decision", "kind": "slider", "title": string, "question": string, "param": { "min": n, "max": n } }
  ]
}`;

function briefText(form) {
  return [
    `What I want to make: ${form.what || '(not given)'}`,
    `Materials I have: ${form.materials || '(not given)'}`,
    `The look I like: ${form.look || '(no preference)'}`,
  ].join('\n');
}

function imageBlock(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|gif|webp));base64,(.+)$/.exec(dataUrl || '');
  return m ? { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } } : null;
}

export function parseJSON(text) {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('The AI did not return usable data. Try again.');
  return JSON.parse(text.slice(a, b + 1));
}

async function call(settings, system, content, maxTokens = 4000) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': settings.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: settings.model || DEFAULT_MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content }],
    }),
  });
  if (!res.ok) {
    let msg = `error ${res.status}`;
    try {
      const j = await res.json();
      msg = j.error?.message || msg;
    } catch {}
    throw new Error(`AI request failed: ${msg}`);
  }
  const data = await res.json();
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  return parseJSON(text);
}

export function generateObject(settings, form) {
  const content = [];
  const img = imageBlock(form.image);
  if (img) content.push(img, { type: 'text', text: 'This is my reference image for the look.' });
  content.push({ type: 'text', text: `${briefText(form)}\n\nDesign a first version of the object.` });
  return call(settings, OBJECT_SYSTEM, content);
}

export function editObject(settings, form, object, message) {
  const content = [
    {
      type: 'text',
      text: `${briefText(form)}\n\nCurrent object:\n${JSON.stringify(object)}\n\nChange I want: ${message}\n\nReturn the full updated object.`,
    },
  ];
  return call(settings, OBJECT_SYSTEM, content);
}

export function generateSteps(settings, form, object) {
  const content = [
    { type: 'text', text: `${briefText(form)}\n\nObject to build:\n${JSON.stringify(object)}\n\nWrite the instructions.` },
  ];
  return call(settings, STEPS_SYSTEM, content);
}
