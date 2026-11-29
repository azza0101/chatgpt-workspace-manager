"""Render a local KURA episode and a Resolve interchange timeline."""
from __future__ import annotations

import argparse
import io
import json
import random
import subprocess
import wave
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import pymupdf
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
WIDTH, HEIGHT, FPS, SAMPLE_RATE = 1080, 1920, 25, 48000
CREAM, GREEN = "#FFF2D6", "#1F5828"

def ffmpeg(*args, capture=False):
    return subprocess.run(
        ["ffmpeg", "-hide_banner", "-v", "error", "-y", *map(str, args)],
        stdout=subprocess.PIPE if capture else None, check=True,
    ).stdout

def make_overlay(shot, episode, output, index):
    mode = shot.get("overlay")
    label = shot.get("label")
    if not mode and not label:
        return None
    image = Image.new("RGBA", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(image)
    brand = episode["brand"]

    def typography(line, x, y, size, *, face="body", color=CREAM, anchor="lt", limit=870):
        font = ImageFont.truetype(str(ASSETS / brand[face]), size)
        while draw.textlength(line, font=font) > limit:
            size -= 1
            font = ImageFont.truetype(str(ASSETS / brand[face]), size)
        draw.text((x, y), line, font=font, anchor=anchor, fill=color)
        return round(draw.textlength(line, font=font))

    if mode:
        center = {"hook": 1280, "title": 910, "end": 1060}[mode]
        for y in range(HEIGHT):
            alpha = int(155 * np.exp(-((y - center) / 355) ** 2))
            draw.line((0, y, WIDTH, y), fill=(10, 20, 18, alpha))

    if mode == "hook":
        typography(episode["hook"], 86, 1242, 59, face="headline", limit=820)
    elif mode == "title":
        title = episode["title"]
        typography(title[0], 540, 800, 94, face="headline", anchor="mt")
        typography(title[1], 540, 911, 60, anchor="mt")
        typography(title[2], 540, 1005, 40, face="headline", anchor="mt")
    elif mode == "end":
        with pymupdf.open(ASSETS / brand["logo"]) as document:
            page = document[0]
            size = 196 / page.rect.width
            pixels = page.get_pixmap(matrix=pymupdf.Matrix(size, size), alpha=True)
        original = Image.frombytes("RGBA", (pixels.width, pixels.height), pixels.samples)
        logo = Image.new("RGBA", original.size, CREAM)
        logo.putalpha(original.getchannel("A"))
        image.alpha_composite(logo, ((WIDTH - original.width)//2, 911))
        typography(episode["end"][0], 540, 1070, 61, face="headline", anchor="mt")
        typography(episode["end"][1], 540, 1150, 40, anchor="mt")
    elif label:
        seed = random.Random(index)
        title, detail = label
        face = ImageFont.truetype(str(ASSETS / brand["body"]), 67)
        width = int(draw.textlength(title, font=face)) + 56
        left, top = 82, 1170
        points = [(left, top + 2), (left + width, top), (left + width - 3, top + 85)]
        points.extend((x, top + 87 + seed.randint(-5, 4)) for x in range(left + width - 14, left, -10))
        points.append((left + 2, top + 87))
        for y in range(1240, 1395):
            alpha = int(138 * np.exp(-((y - 1310) / 78) ** 2))
            for x in range(0, 880, 4):
                fade = 1 - min(1, max(0, (x - 400) / 480))
                draw.line((x, y, x + 3, y), fill=(12, 23, 17, int(alpha * fade)))
        draw.polygon(points, fill=CREAM)
        typography(title, left + 24, top + 16, 67, color=GREEN, limit=780)
        typography(detail, left + 4, 1283, 41, limit=810)
    dest = output / f"overlay_{index:02}.png"
    image.save(dest)
    return dest

def render_shot(shot, overlay, dest, width, height):
    zoom = shot.get("zoom", 1)
    bounds_w, bounds_h = round(width * zoom / 2) * 2, round(height * zoom / 2) * 2
    x, y = shot.get("x", .5), shot.get("y", .5)
    grade = shot.get("grade", "saturation=0.95:contrast=1.025")
    base = (
        f"fps={FPS},scale={bounds_w}:{bounds_h}:force_original_aspect_ratio=increase:"
        f"force_divisible_by=2:flags=lanczos,crop={width}:{height}:(iw-ow)*{x}:(ih-oh)*{y},"
        f"setsar=1,eq={grade}"
    )
    args = ["-ss", shot["in"], "-i", ASSETS / shot["media"]]
    if overlay:
        show = "between(n,8,99999)" if shot.get("overlay") == "hook" and shot.get("early") else "1"
        graphic = f"scale={width}:{height},format=rgba"
        if shot.get("overlay") == "end":
            fade_start = (shot["frames"] - 17) / FPS
            graphic += f",fade=t=in:st=0.44:d=0.36:alpha=1,fade=t=out:st={fade_start}:d=0.32:alpha=1"
        args.extend([
            "-loop", 1, "-framerate", FPS, "-i", overlay,
            "-filter_complex_threads", 2, "-filter_complex",
            f"[0:v]{base}[base];[1:v]{graphic}[graphic];"
            f"[base][graphic]overlay=enable='{show}',format=yuv420p[v]", "-map", "[v]",
        ])
    else:
        args.extend(["-vf", base, "-map", "0:v:0"])
    ffmpeg(*args, "-map_metadata", "-1", "-write_tmcd", 0, "-an", "-frames:v", shot["frames"],
           "-c:v", "libx264", "-threads", 4, "-preset", "fast", "-crf", 17,
           "-pix_fmt", "yuv420p", dest)
    probe = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
        "stream=nb_frames", "-of", "csv=p=0", str(dest),
    ])
    if int(probe) != shot["frames"]:
        raise RuntimeError(f"Unexpected frame count for {shot['media']}: {probe!r}")

def audio_track(cues, frames, target_db, filename):
    length = frames * SAMPLE_RATE // FPS
    track = np.zeros((length, 2), dtype=np.float32)
    for cue in cues:
        offset = round(cue["at"] * SAMPLE_RATE)
        seconds = min(cue.get("length", length / SAMPLE_RATE), (length - offset) / SAMPLE_RATE)
        data = ffmpeg("-ss", cue["in"], "-i", ASSETS / cue["file"], "-t", seconds,
                      "-ac", 2, "-ar", SAMPLE_RATE, "-f", "f32le", "-", capture=True)
        clip = np.frombuffer(data, dtype="<f4").copy().reshape(-1, 2)[:length-offset]
        if not len(clip):
            raise ValueError(f"Empty audio cue: {cue['file']}")
        rms = max(float(np.sqrt(np.mean(clip**2))), .001)
        clip *= 10 ** ((target_db + cue["gain_db"]) / 20) / rms
        for key, output in [("fade_in", False), ("fade_out", True)]:
            n = min(len(clip), round(SAMPLE_RATE * cue[key]))
            if n:
                curve = np.sin(np.linspace(0, np.pi / 2, n)) ** 2
                if output:
                    clip[-n:] *= curve[::-1, None]
                else:
                    clip[:n] *= curve[:, None]
        track[offset:offset + len(clip)] += clip
    if filename is not None:
        write_wave(filename, track)
    return track

def write_wave(filename, track):
    with wave.open(str(filename), "wb") as output:
        output.setparams((2, 2, SAMPLE_RATE, 0, "NONE", "not compressed"))
        output.writeframes((np.clip(track, -.999, .999) * 32767).astype("<i2").tobytes())

def contact_sheet(parts, shots, destination):
    sheet=Image.new("RGB", (1000, 365 * ((len(parts) + 4) // 5)), "#151D17")
    draw=ImageDraw.Draw(sheet)
    frame=0
    for i, (path, shot) in enumerate(zip(parts, shots)):
        time=shot["frames"] / FPS * .52
        data=ffmpeg("-ss",time,"-i",path,"-frames:v",1,"-vf","scale=192:340",
                    "-f","image2pipe","-c:v","mjpeg","-threads",1,"-",capture=True)
        x, y = (i % 5)*200, (i // 5)*365
        with Image.open(io.BytesIO(data)) as still:
            sheet.paste(still,(x+4,y))
        draw.text((x+8,y+342), f"{frame/FPS:05.2f}s  {i+1:02d}", fill=CREAM)
        frame+=shot["frames"]
    sheet.save(destination,quality=92)

def write_interchange(parts, shots, audio, output):
    xml=ET.Element("fcpxml",version="1.9")
    resources=ET.SubElement(xml,"resources")
    ET.SubElement(resources,"format",id="r1",frameDuration="1/25s",width=str(WIDTH),height=str(HEIGHT),name="KURA Vertical")
    lib=ET.SubElement(xml,"library")
    event=ET.SubElement(lib,"event",name="Kura Reels mcp")
    project=ET.SubElement(event,"project",name="4 Viaggi Invernali - V2")
    sequence=ET.SubElement(project,"sequence",format="r1",duration="40s",tcStart="0s",tcFormat="NDF")
    spine=ET.SubElement(sequence,"spine")
    for i, path in enumerate(audio,1):
        asset=ET.SubElement(resources,"asset",id=f"a{i}",name=path.stem,duration="40s",hasAudio="1",audioSources="1",audioChannels="2")
        ET.SubElement(asset,"media-rep",kind="original-media",src=path.resolve().as_uri())
    offset=0
    for i,(path,shot) in enumerate(zip(parts,shots)):
        duration=f"{shot['frames']}/25s"
        ref=f"r{i+2}"
        asset=ET.SubElement(resources,"asset",id=ref,name=path.stem,duration=duration,hasVideo="1",format="r1")
        ET.SubElement(asset,"media-rep",kind="original-media",src=path.resolve().as_uri())
        item=ET.SubElement(spine,"asset-clip",ref=ref,name=path.stem,offset=f"{offset}/25s",start="0s",duration=duration)
        if i==0:
            for j,(path,role) in enumerate(zip(audio,("music","effects")),1):
                ET.SubElement(item,"asset-clip",ref=f"a{j}",name=path.stem,lane=str(-j),offset="0s",start="0s",duration="40s",audioRole=role)
        offset+=shot["frames"]
    ET.ElementTree(xml).write(output / "Kura_Reels_V2.fcpxml",encoding="utf-8",xml_declaration=True)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("episode", nargs="?", type=Path, default=ROOT / "episode_v2.json")
    parser.add_argument("--preview", action="store_true")
    args=parser.parse_args()
    episode=json.loads(args.episode.read_text(encoding="utf-8-sig"))
    shots=episode["shots"]
    frames=sum(shot["frames"] for shot in shots)
    if frames != 1000:
        raise ValueError(f"Expected 1000 frames, got {frames}")
    output=ROOT / "output" / ("v2_preview" if args.preview else "v2")
    output.mkdir(parents=True, exist_ok=True)
    width,height=(540,960) if args.preview else (WIDTH,HEIGHT)
    parts=[]
    for i,shot in enumerate(shots):
        overlay=make_overlay(shot, episode, output, i)
        dest=output / f"{i+1:02}_{Path(shot['media']).stem}.mp4"
        render_shot(shot, overlay, dest, width, height)
        parts.append(dest)
        print(f"{i+1}/{len(shots)} {shot['media']}", flush=True)
    cuts=output / "concat.txt"
    cuts.write_text("".join(f"file '{item.name}'\n" for item in parts),encoding="utf-8")
    music, effects, mix = (output / f"{name}.wav" for name in ("music","effects","mix"))
    song=audio_track([episode["music"]],frames,-15,None)
    times=np.arange(len(song)) / SAMPLE_RATE
    for cue in episode.get("music_ducks", []):
        duck = np.interp(times, cue["time"], cue["gain_db"], left=0, right=0)
        song *= (10 ** (duck / 20))[:, None]
    write_wave(music,song)
    foley=audio_track(episode["effects"],frames,-14,effects)
    write_wave(mix, song + foley)
    ffmpeg("-f","concat","-safe",0,"-i",cuts,"-i",mix,"-map","0:v:0","-map","1:a:0",
           "-c:v","copy","-af","loudnorm=I=-15:TP=-1.5:LRA=11","-ar",48000,"-c:a","aac","-b:a","256k",
           "-t",40,"-movflags","+faststart",output / "KURA_4_VIAGGI_INVERNALI_PT01_V2.mp4")
    contact_sheet(parts,shots,output / "contact.jpg")
    if not args.preview:
        write_interchange(parts,shots,[music,effects],output)

if __name__ == "__main__":
    main()
