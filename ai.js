// Talks to the AI directly from the browser.
// Three providers: Google Gemini (has a free tier), OpenRouter (has free models) and Anthropic Claude.
// The key is typed by the user in About → AI settings and stays in their browser.

export const PROVIDERS = {
  gemini: {
    label: 'Google Gemini (free tier)',
    model: 'gemini-4-hydrogen',
    hint: 'Free key at aistudio.google.com → Get API key.',
  },
  openrouter: {
    label: 'OpenRouter (free models)',
    model: '',
    hint: 'Free key at openrouter.ai → Keys. For the model, copy the name of a free model from openrouter.ai/models (it ends in ":free").',
  },
  anthropic: {
    label: 'Anthropic Claude (paid)',
    model: 'claude-sonnet-5-5',
    hint: 'Key at console.anthropic.com (needs credit).',
  },
};

/* ---------- prompts ---------- */

const OBJECT_FORMAT = `Return ONLY a JSON object, no other text:
{
  "name": string,
  "summary": string,        // one plain sentence describing the object
  "reply": string,          // one or two short sentences to the user about what you made or changed
  "parts": [
    {
      "id": string,         // short and unique, e.g. "base", "edge_1"
      "name": string,       // e.g. "Top front edge", "Left fabric panel"
      "material": string,   // one of the user's materials, named as they did, e.g. "Wire", "Fabric"
      "note": string,       // one short line on how this part is made, e.g. "one length of wire, ends bent into hooks"
      "group": string,      // optional: parts made the same way share a group, e.g. "bottom square", "fabric panels"
      "shape": "rod" | "box" | "cylinder" | "tube" | "cone" | "sphere",

      // rod: a straight thin piece between two points
      "from": [x, y, z], "to": [x, y, z], "size": { "r": n },

      // every other shape uses size + position (+ optional rotation in degrees)
      "size": { "w": n, "h": n, "d": n }      // box
            | { "r": n, "h": n }              // cylinder, or tube (an open hollow cylinder)
            | { "r": n, "rTop": n, "h": n }   // cone (open), r = bottom radius
            | { "r": n },                     // sphere
      "position": [x, y, z],                  // centre of the part
      "rotation": [x, y, z]
    }
  ]
}`;

const OBJECT_SYSTEM = `You are the design engine of a web app that helps anyone build useful objects at home,
using only the materials they already have and basic hand tools (scissors, craft knife, ruler, pencil, pliers, glue, tape, needle and thread).

Describe the object as a set of simple parts.

Materials, very important:
- Use ONLY the materials the user listed. Never add a material they did not list (no jars, cardboard, wood, paper, plastic unless listed).
- Glue, tape and thread may be used to join parts, but never as structure.
- If something is needed that they do not have (for example a bulb and cable for a lamp), include it only if it is essential, name it clearly, and say so in "reply".

Shape:
- Follow the shape the user asks for exactly. If they say cube, it must clearly read as a cube; if they say round, round.
- Respect the look they describe and any reference image.

Geometry rules:
- Units are centimetres. Y points up. The floor is y = 0.
- rod = straight thin piece between two points: use it for wire, sticks, skewers, straws, string lines, edges of frames. Wire r 0.1 to 0.2, sticks r 0.3 to 0.6. Build frames from rods that meet exactly at shared corner points.
- Sheets of fabric, paper or card = box with one very small dimension (0.1 to 0.3).
- Use realistic sizes for household items (jam jar r 4 h 10; shoebox 33 x 12 x 20; toilet roll tube r 2.2 h 10; bottle r 3.8 h 30).
- Buildable by hand: parts touch where they join, nothing floats, the base is stable.
- Between 3 and 30 parts.

${OBJECT_FORMAT}`;

const STEPS_SYSTEM = `You write clear, precise build instructions for an object made of simple parts, built at home by someone with no experience,
using basic hand tools (scissors, craft knife, ruler, pencil, pliers, glue, tape, needle and thread).

Rules:
- The first item is a step "Prepare your materials": list what to measure and cut, with all part ids.
- 6 to 14 items in total, in a sensible build order.
- Each step has:
  - "title": short and imperative, e.g. "Bend the base square".
  - "text": one sentence with the goal of the step.
  - "actions": 2 to 6 precise actions, in order. Say exactly what to measure, mark, cut, bend, fold, sew, glue or tie, how, and where it goes relative to other parts (e.g. "at each top corner", "2 cm from the bottom edge", "overlap the ends by 1 cm"). Use measurements when they help.
  - "tools": the tools used in this step.
  - "tip": one practical technique tip from craft (e.g. how to bend wire neatly, how to stop fabric fraying, how to make a joint stronger). Optional.
  - "warning": only for real safety issues (sharp ends, electricity, hot bulbs). Optional.
  - "minutes": an honest time estimate.
  - "parts": ids of the parts involved.
- Include 2 to 4 decision moments, placed exactly where they matter. A decision is where the right answer depends on the person: their body, the place where the object will be used, how the material feels in their hands, or the finish they want.
- Decisions are short, neutral, practical questions. No philosophy, no comments about AI, machines or humans.
- At most one decision can be a slider; use it only for the overall height of the object, with param min and max as scale factors around 1 (e.g. 0.7 to 1.4). All other decisions are text.

Return ONLY a JSON object, no other text:
{
  "steps": [
    { "type": "step", "title": string, "text": string, "actions": [string], "tools": [string], "tip": string, "warning": string, "minutes": number, "parts": [part ids] },
    { "type": "decision", "kind": "text", "title": string, "question": string },
    { "type": "decision", "kind": "slider", "title": string, "question": string, "param": { "min": n, "max": n } }
  ]
}`;

/* ---------- helpers ---------- */

function briefText(form) {
  return [
    `What I want to make: ${form.what || '(not given)'}`,
    `Materials I have (use only these): ${form.materials || '(not given)'}`,
    `The look I like: ${form.look || '(no preference)'}`,
  ].join('\n');
}

function imagePart(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|gif|webp));base64,(.+)$/.exec(dataUrl || '');
  return m ? { type: 'image', mediaType: m[1], data: m[2] } : null;
}

export function parseJSON(text) {
  const clean = String(text || '').replace(/```(?:json)?/g, '');
  const a = clean.indexOf('{');
  const b = clean.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('The AI did not return usable data. Try again.');
  try {
    return JSON.parse(clean.slice(a, b + 1));
  } catch {
    throw new Error('The AI answer was cut or badly formed. Try again.');
  }
}

async function readError(res) {
  try {
    const j = await res.json();
    return j.error?.message || j.message || `error ${res.status}`;
  } catch {
    return `error ${res.status}`;
  }
}

/* ---------- providers ---------- */

async function callGemini(s, system, content) {
  const model = s.model || PROVIDERS.gemini.model;
  const request = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [
      {
        role: 'user',
        parts: content.map((c) => (c.type === 'text' ? { text: c.text } : { inline_data: { mime_type: c.mediaType, data: c.data } })),
      },
    ],
    generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 16000, temperature: 0.5 },
  };
  // Through the site's Worker (key hidden there), or directly with a personal key.
  const res = s.proxy
    ? await fetch(s.proxy, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, request }) })
    : await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': s.apiKey },
        body: JSON.stringify(request),
      });
  if (!res.ok) throw new Error(`Gemini: ${await readError(res)}`);
  const data = await res.json();
  return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
}

async function callOpenRouter(s, system, content) {
  if (!s.model) throw new Error('OpenRouter: write a model name in About → AI settings (a free one ends in ":free").');
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${s.apiKey}`, 'X-Title': 'Feitio' },
    body: JSON.stringify({
      model: s.model,
      max_tokens: 8000,
      messages: [
        { role: 'system', content: system },
        {
          role: 'user',
          content: content.map((c) =>
            c.type === 'text' ? { type: 'text', text: c.text } : { type: 'image_url', image_url: { url: `data:${c.mediaType};base64,${c.data}` } }
          ),
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter: ${await readError(res)}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

async function callAnthropic(s, system, content) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': s.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: s.model || PROVIDERS.anthropic.model,
      max_tokens: 8000,
      system,
      messages: [
        {
          role: 'user',
          content: content.map((c) =>
            c.type === 'text' ? { type: 'text', text: c.text } : { type: 'image', source: { type: 'base64', media_type: c.mediaType, data: c.data } }
          ),
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Claude: ${await readError(res)}`);
  const data = await res.json();
  return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}

async function call(settings, system, content) {
  const fn = { gemini: callGemini, openrouter: callOpenRouter, anthropic: callAnthropic }[settings.provider] || callGemini;
  return parseJSON(await fn(settings, system, content));
}

/* ---------- public ---------- */

export function generateObject(settings, form) {
  const content = [];
  const img = imagePart(form.image);
  if (img) content.push(img, { type: 'text', text: 'This is my reference image for the look.' });
  content.push({ type: 'text', text: `${briefText(form)}\n\nDesign a first version of the object.` });
  return call(settings, OBJECT_SYSTEM, content);
}

export function editObject(settings, form, object, message) {
  return call(settings, OBJECT_SYSTEM, [
    {
      type: 'text',
      text: `${briefText(form)}\n\nCurrent object:\n${JSON.stringify(object)}\n\nChange I want: ${message}\n\nReturn the full updated object.`,
    },
  ]);
}

export function generateSteps(settings, form, object) {
  return call(settings, STEPS_SYSTEM, [
    { type: 'text', text: `${briefText(form)}\n\nObject to build:\n${JSON.stringify(object)}\n\nWrite the instructions.` },
  ]);
}
