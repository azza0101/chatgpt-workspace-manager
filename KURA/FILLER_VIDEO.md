# Filler video — Codex/MCP execution brief
Task: produce an actual finished 40-second vertical MP4, not a storyboard or slideshow. Read README.md and open linked original brand Bible, palette, font files and visual references first. Use authorized connected browser/Drive/stock access and local workstation tools; inspect what is actually available, never assume a connector can download files. Do not change sharing permissions or publish to social. No credentials, licensed fonts, stock files or client data in git.

## Creative direction
Title exact, three lines: "4 VIAGGI INVERNALI" / "non preconfezionati" / "pt. 1". Premium editorial travel montage, aesthetic and curiosity-led rather than generic tourism ad. Actual moving footage, no AI landscapes or still-photo slideshows. Use existing brand assets and true Eastman typefaces, paper texture, subtle irregular torn edges, handwritten arrows, occasional flat 2D paper-cut Giulia (octagonal glasses, eyes per reference) only if it enhances the edit. Negative space, varied typography and scale; don't make everything huge. Graphic motion can be stepped at 8–12fps while real footage remains smooth. No fake parallax. No voiceover. Music indie/cinematic, light rhythmic sound design, no tacky stock transitions.

## Destination choices (proposed; confirm KURA offer, seasonal suitability and accurate location before claiming these are bookable)
1. Lofoten, Norway — snowy peaks, fishing cabins, sea, blue hour; aurora if genuinely filmed there.
2. Oman — desert dunes, wadi, intimate travel details.
3. Nagano, Japan — snowy villages, onsen atmosphere, snow monkeys filmed ethically.
4. Sri Lanka — tea landscapes, train windows, tropical coast; choose winter-appropriate regions.
If clips unavailable or KURA doesn't offer a destination, substitute a verified KURA destination and document why. Do not mislabel generic footage.

## Timing
0–3s hook title over strongest moving shot, not a static title card.
3–11s destination 1, 3–4 cuts.
11–19s destination 2, 3–4 cuts.
19–27s destination 3, 3–4 cuts.
27–35s destination 4, 3–4 cuts.
35–40s final inviting shot + "Salva il post" / "Quest'inverno, parti con KURA" + original logo.
Use short destination titles and one evocative micro-line each, exact Italian spelling. Match cuts between motion, texture, composition and rhythm; alternate wides and tactile details. Do not obscure footage with large opaque graphics.

## Execution workflow
1. Inspect local tools (ffmpeg/ffprobe, Node, Remotion, fonts, GPU, existing project files). Read and render the brand references. Use exact palette/font weights from originals.
2. Source 3–5 genuine moving clips per destination from existing authorized footage, Pexels, Pixabay, Mixkit, Artlist, Envato Elements (only via authorized user access). Use legitimate downloads/API and verify license for commercial social use, track restrictions and attribution. No scraping behind access controls or bypassing paywalls. Save source URL, creator, license, clip ID, acquisition date, geography and any registration requirement to manifest. If assets blocked, use other licensed clips rather than generated substitutes. Do not use unlicensed music. 
3. Download into local ignored assets directory. Probe codecs, fps, duration, resolution; reject watermarks, wrong locations, low quality, duplicate shots. Frame vertical crops manually or with subject-aware crop. Keep 16–20 distinct shots, actual movement, subtle consistent grading (film texture without excessive filters).
4. Build reusable Remotion timeline with JSON episode config, typography and transitions. Prefer deterministic FFmpeg preprocessing and H.264 export. Use real logo and paper-cut PNG assets. Font installation stays local; no uploading licensed font files to git. Add .gitignore for assets, secrets, cache, renders.
5. Render preview 540x960 then inspect contact sheet at least once per shot and playback with audio. Fix clipping, unreadable titles, broken framing, wrong geography, black frames, excessive loudness, motion discontinuities, and accidental stills. Export 1080x1920, 25fps, 40s (1000 frames), H.264 yuv420p, AAC 48kHz, faststart. Keep mobile safe area clear of platform controls. Loudness target around -14 to -16 LUFS integrated, peak <= -1 dBTP as appropriate.
6. Deliver actual MP4, contact sheet, source/license manifest, editable source and config, reproduction commands, QA report. Store outputs in a user-authorized local folder or Drive destination, report exact path/link and measured duration/resolution. Do not claim success unless ffprobe and visual review confirm. Do not send or publish without user instruction.

## Automation
Parameterize series title, part, season, four locations, microcopy, shot list, source metadata, timings, logo and brand assets, music and transition style. Build template first episode with manual quality gates, then reuse; automate retrieval only where provider terms and credentials allow. Never log API keys. Suggested local output structure:
- episodes/winter-01.json
- src/ (Remotion components)
- assets/ (ignored licensed media)
- manifests/winter-01.sources.json
- output/KURA_4_VIAGGI_INVERNALI_PT01.mp4
- output/winter-01_contact_sheet.jpg
- output/winter-01_QA.md

The user wants execution now, not a prompt-only response. Make best effort, report missing dependencies honestly and continue with lawful accessible alternatives. 

## Implementazione locale
Il [renderer Python e FFmpeg](filler-local/README.md) contiene la configurazione del primo episodio e le istruzioni per replicare il formato.
