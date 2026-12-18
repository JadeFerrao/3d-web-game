# Credits & Asset Attribution

## Skyhook street materials and lighting

The following [Poly Haven assets are CC0](https://polyhaven.com/license). Local copies are in `src/public/materials`.

- [Asphalt 02](https://polyhaven.com/a/asphalt_02) supplies the asphalt color, OpenGL normal map and packed ambient occlusion, roughness and metalness map.
- [Concrete Wall 004](https://polyhaven.com/a/concrete_wall_004) supplies the concrete color.
- [Urban Street 01](https://polyhaven.com/a/urban_street_01) supplies the HDR environment for light and reflections.

## Kenney

The imported asset packs are **CC0 (Public Domain)** works by **Kenney** ([kenney.nl](https://kenney.nl)).

## Included Kenney Packs
- **Animated Characters (Protagonists)** — Player & pedestrian character rigs, animations (`Idle`, `Walk`, `Run`, `Jump`, `Crouch`, `Punch`, `Kick`, `Attack`, `Shoot`, `Death`), and skins
- **Car Kit** — Vehicles (taxis, police cars, sedans, SUVs, vans, trucks, ambulances, firetrucks) and street cones/boxes
- **City Kit (Commercial)** — Commercial buildings, skyscrapers, awnings, and low-detail LOD buildings
- **City Kit (Industrial)** — Industrial buildings, rooftop water towers, tanks, chimneys, and shipping containers
- **City Kit (Roads)** — Modular roads, crossroads, intersections, streetlights, traffic lights, street signs, dumpsters, and construction barriers
- **City Kit (Suburban)** — Trees (`tree-large`, `tree-small`), planters, and residential buildings
- **Train Kit** — Modular rail & train assets

## Nightwire
The Kenney attribution above covers the imported packs kept in the project. Dead Air renders Kit, June, the compact cars, elevated train, airship, tower facades, sky and title scene procedurally in Three.js.

The previous edition's title illustration in `src/public/nightwire.jpg` was made with the built-in image generation tool using the following prompt.

Create cinematic AAA action videogame key art wallpaper, widescreen landscape 16:9. NO text or UI or logos. Full bleed. Cinematic extreme height. On the RIGHT half of the frame only, an original agile adult rooftop courier superhero in a dramatic low parkour crouch on a rain-slick rooftop ledge, one gloved hand braced on the lip, knees bent, poised to dive. Side profile facing left with near shoulder and back visible, helmet turned slightly toward camera. Hero fills right side from head near 14% from top to boots at 90%, centered around 73% x. Show an extremely cool intricate matte midnight-black and gunmetal segmented technical fitted armored suit with carbon-fiber fabric insets, sculpted athletic silhouette, vivid electric mint cyan glowing angled chevron strips on back and shoulders, forearm cable launchers, sleek featureless dark full helmet with a single narrow wraparound horizontal glowing mint-cyan visor. Windblown vivid vermilion-orange scarf around neck with two long pointed tails flowing behind to right edge. No cape, no guns, no animal or insect motifs. Fine details with brilliant peach rim light and reflected cyan. Background is a breathtaking dense city skyline of staggered skyscrapers with glowing windows and a distant river way below at twilight. Fiery coral sunset low on horizon behind hero just right of center, bands of brilliant apricot and rose clouds, purple atmospheric haze dropping into deep midnight blue shadows and luminous street canyons. Moody expansive dark blue storm clouds drifting in from upper left. Keep LEFT 45% lower contrast and darker open atmospheric city and sky for title to be laid over later. Nothing obstructs the skyline. High end photorealistic real-time game cinematic, sharp beautiful art direction, strong contrast, intense saturated teal and coral lighting, detailed reflections, slight depth of field, a few sparks in wind. Original fictional design. Absolutely no lettering, symbols, titles, borders or watermarks.

## Last Transmission update

The playable character, June, Vesper, Rook, the street crowd, pets and birds use original procedural geometry and animation. The Kenney character and car packs are retained with the source project. The live pedestrian and vehicle systems no longer load their models.

The title theme **Midtown** is an original synthesized score. The arrangement and offline synthesizer are in `scripts/score.py`. Dialogue is synthesized locally with Kokoro using stock voices. Scripts for rendering use Python with kokoro-onnx, scipy, numpy and lameenc. Browser playback uses the rendered MP3 files, with no model download or speech service at runtime.

- [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)
- [Kokoro ONNX model and voice bank](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0)
- Script and subtitles in `src/ui/lines.json`
- Run `python scripts/voices.py /path/to/kokoro-v1.0.onnx /path/to/voices-v1.0.bin` to render the dialogue and `python scripts/score.py` for the theme.

## Skyhook — Borrowed Sky

The current playable edition uses procedural Three.js geometry for characters, street furniture, buildings, vehicles, aircraft and incident scenes. The four free-roam costumes and title lineup adapt the user-supplied image of Iron Man, Hulk, Captain America and Black Widow. These characters belong to Marvel. The earlier Kenney asset folders and previous editions remain in the workspace for reference. The production media list excludes those packs.

The campaign follows the supplied story of Kai Reyes and Adrian Vale. The title theme **Two Taps** is an original arrangement synthesized by `scripts/anthem.py`. The voices use the Kokoro model and stock voice bank linked above. Run the Python scripts with kokoro-onnx, numpy, scipy and lameenc installed. Use `python scripts/anthem.py` to render the theme. See [the authoring notes](README.md#authoring-and-checks) for the active script files and voice commands.
