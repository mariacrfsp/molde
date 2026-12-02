# Feitio (prototype 1)

A web app that helps anyone design and build simple objects with materials they already have at home.
You describe the object, list your materials and the look you like. The app shapes the object with you in 3D,
then turns it into step-by-step instructions. Some steps pause so the person makes a choice.

No build step, no installation: just HTML, CSS and JavaScript. The 3D uses [three.js](https://threejs.org), loaded from a CDN.

## Put it online with GitHub Pages

1. Upload all the files to your repository, keeping the folders (`index.html` at the root, plus `css/` and `js/`).
2. On GitHub, open the repository → **Settings** → **Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, and save.
4. After a minute, the site is live at `https://<your-username>.github.io/<repository-name>/`.

## Run it on your computer

The files use JavaScript modules, so opening `index.html` directly does not work. Start a small local server in the project folder:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Demo mode and AI mode

- **Demo mode** (default): works without any key. It uses simple templates (organiser, lamp, stool, shelf, vase)
  and understands basic edits like "taller", "smaller" or "remove the divider". Good for testing the interface.
- **AI mode**: open **About → AI settings** and paste an Anthropic API key. Then the app can generate any object,
  understand any change you ask for, and write real instructions.
  The key is stored only in your browser. **Never put the key in the code or commit it to GitHub.**
  Each generation uses a small amount of API credit.

## Files

| File | What it does |
|---|---|
| `index.html` | The page shell and top bar |
| `css/style.css` | All the visual design |
| `js/app.js` | Pages and flow: home, new project, board, build steps, decisions, done, gallery, About. **Change the app name here** (`APP_NAME`) |
| `js/viewer.js` | The 3D viewer (rotate, zoom, exploded view, highlighted parts, images for the PDF) |
| `js/ai.js` | Talks to the AI and holds the instructions (prompts) it follows |
| `js/demo.js` | Demo mode templates and the gallery examples |
| `js/objects.js` | Object data helpers (cleaning AI output, scaling, measurements) |
| `js/materials.js` | Colours and surfaces for each material |
| `js/store.js` | Saves projects and settings in the browser |

## Notes

- Projects are saved in the browser (localStorage). They stay on that computer and browser only.
- Export PDF opens the browser's print window: choose **Save as PDF**.
