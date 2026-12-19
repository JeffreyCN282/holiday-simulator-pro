# Holiday Simulator Pro

**Version 0.9.5**

An interactive, procedural 3D holiday scene simulator built with **Three.js**. My goal is to provide something that's fun to tweak and will hopefully bring you a little joy during the holiday seasons. Currently, it is designed around Christmas decor, but I'm planning on also implementing other holidays and seasons as well. Make a holiday scene that is classic, modern, fantastical, absurd, or all of the above. My intention, was to have something to project to the TV during Christmas parties or gatherings. Have fun with it and come up with your own use-case.

---

## AI Usage Disclosure and Guildlines

Because I understand some people have concerns with the use of AI in projects, I try to be upfront about my use of AI so that you can decide whether or not to use, share, or contribute to the project based on your own ethical guidelines.
- Most of the code in the project was produced by AI in an iterative fashion through the use of prompts.
- The code in this project is NOT guarenteed to have been closely reviewed by a human.
- Images and graphics are mostly produced at run-time using randomized procedural functions.
- There are no image or sound files in the project that are the result of generative AI.
- AI generated contributions are welcomed.

## Features

- **Procedural 3D Christmas Tree**: Multiple species, foliage color presets, detail levels, animated string lights, garlands, tree skirts, presents, and toppers (including a Gold Star, Ruby Finial, Crystal Snowflake, Waterfall, Spinning Disco Ball, and Satin Bow).
- **Procedural Ornaments**: Glass balls, glass teardrops, candy canes, bows/ribbons, procedural snowflakes, serif letters, glowing cosmic orbs, and unique square portrait ornaments generated procedurally via `tilegenengine.js` (loaded as a global script via `window.RetroTileEngine`).
- **Interactive Ornaments**: Click or tap any ornament to gently sway it back and forth from its top attachment point while playing a unique piano note.
- **Interactive Presents**: Click any present to launch its lid off to the floor with a shower of confetti and golden light particles, play `sounds/grand_collect.wav`, and reveal a golden-glowing script message naming a random gift from **100 unique ideas** (classic kids toys, adult gifts, and absurd surprises). Once all presents are opened, they poof into sparkles and regenerate with a smooth fade-in.
- **Christmas Village & Rides**: Configurable village ring with cottages, two-story houses, shops, fountains, trees, street lamps, an animated train set (with optional tunnel), and a customizable roller coaster.
- **Christmas Village Hunt (First-Person Game)**: Launch from the **Play Christmas Village Hunt** button next to the title (`village-hunt.html`) to explore a life-sized, procedurally generated snowy neighborhood with streets, sidewalks, Town Square, lamp posts, pine trees, **4 styles of enterable multi-room homes** (each with its own randomized living-room Christmas tree—no tree fire, mini village, or train sets), and **4 types of enterable multi-room shops**.
  - Open and close doors with `Spacebar`, move with `WASD`/Arrow keys, sprint with `Shift`, click to engage mouse-look without holding the button (`Esc` releases).
  - Intro screen settings for **Home Tree Detail** and **Perimeter Background** (**Random** default, **Snowy Mountains**, **Pine Forest**, **Redwood Forest**, **Birch Forest**, and **Ocean Island**).
  - Hunt for hidden floating **Cosmic Orbs** tucked inside homes, shops, and around the village, tracked by a live **Orbs** counter at the top of the screen.
- **3D Backgrounds & Environments**:
  - **Studio**: Classic dark studio backdrop with optional snowfall.
  - **Mountain Vista**: Procedural low-poly mountain valley with snow-capped peaks, a winding river, pine trees, clouds, adjustable background distance, time of day, and weather.
  - **Forest Escape**: Switch between **Sparse Forest** and **Deep Forest** (towering trunks, overhead canopy with sky openings, and sunbeams), with toggleable rocks, logs, stumps, and ferns.
  - **Cozy Room & Cozy Room 2**: Living room environments featuring fireplaces with realistic flames, couches, bookshelves, lamps, windows looking out onto 3D scenery, and (in Cozy Room) an optional **2 Story** loft and stairway.
  - **Waffle Domicile**: Cozy diner-inspired interior background with exterior mountain/tree views.
  - **Gradient**: 3D sky-dome gradients paired with selectable floor surfaces (Reflective Ice, Snow, Mossy Grass, Warm Wood, Slate Stone, Gradient Match, or Dark Studio).
- **Camera Modes**: Free Roam, Train View, Roller Coaster View, and Cinematic View with smooth crossfade transitions.
- **Optimized Performance**: Pooled present inner lights and preloaded audio for instant unwrapping, throttled hover raycasting, shared procedural textures, proper GPU texture disposal, focused rebuild helpers, and reduced dynamic light overhead.

---

## How to Use

### Camera & General Controls
- **Orbit**: Click and drag anywhere on the 3D scene.
- **Zoom**: Scroll up or down.
- **Full Screen / Hide UI**: Press `F` on your keyboard (or use the Full Screen button) to toggle the control panels on and off.

### View Panel (Top-Right)
Use the **View** dropdown to switch camera modes:
- **Free Roam**: Orbit and zoom freely around the scene.
- **Train View**: Ride along with the village train (requires **Train Set** enabled in the Tree or Village tab).
- **Roller Coaster View**: First-person ride on the village roller coaster (requires **Roller Coaster** enabled in the **Village** tab).
- **Cinematic View**: Automatically cycles through sweeping tree, detail, and ride angles with smooth crossfade transitions. Use the **Scene Duration** dropdown to adjust how long each shot lasts.

### Attributes Panel (Right)
Switch between the four tabs to customize your scene:

1. **🎄 Tree**
   - Choose tree species, needle color preset, and tree seed.
   - Customize **Tree Topper**, **Topper Glow**, **Garland**, **Tree Skirt**, **Ornaments**, and **String Lights** (palette, effect, density, and glow).
   - Toggle **Presents**, **Train Set**, **Auto-Rotate**, **Tree on Fire**, and **Room Lighting**.

2. **🏘️ Village**
   - Enable the **Christmas Village** and adjust its **Height**, **Distance**, **Width**, **Surface** (Wood, Grass, Snow), and **Themes** (Default, Frosted Glass, Clear Glass).
   - Toggle buildings, shops, fountains, trees, lamps, the **Train** (with optional tunnel), and the **Roller Coaster** (with hills, loops, corkscrews, banked turns, and helix toggles).

3. **🏔️ Background**
   - Pick a **Background Style**: **Studio**, **Mountain Vista**, **Forest Escape**, **Cozy Room**, **Cozy Room 2**, **Waffle Domicile**, or **Gradient**.
   - Adjust **Background Distance / Room Size**, **Time of Day** (`Dawn`, `Crisp Day`, `Golden Sunset`, `Starry Night`), **Weather** (`Clear`, `Cloudy`, `Misty / Foggy`, `Snowy`), or click **↻ New Terrain** to generate a new procedural layout.
   - In **Studio** and **Gradient**, toggle **❄ Gentle Snow** directly; in the 3D environments, snow is controlled via **Weather → Snowy**.

4. **⚙️ System**
   - Adjust **Detail & Performance** presets (`Low`, `Medium`, `High`, `Ultra`).
   - Toggle **Light Glow (Bloom)**, **Cast Shadows**, and **Advanced Lighting**.

---

## Running Locally

Because the app uses native ES modules (`<script type="module">`), serve the folder over a local HTTP server rather than opening `index.html` via `file://`:

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000) in your browser.

---

## License

See [LICENSE](LICENSE) for details.
