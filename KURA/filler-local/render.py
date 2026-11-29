import json, subprocess, sys, wave
import xml.etree.ElementTree as ET
from pathlib import Path
import pymupdf as fitz
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / 'assets'
OUT = ROOT / 'output'
OUT.mkdir(exist_ok=True)
CFG = json.loads(Path(sys.argv[1] if len(sys.argv)>1 else ROOT/'episode.json').read_text(encoding='utf-8'))
W,H,FPS = 1080,1920,25
CREAM = '#FFF2D6'
GREEN = '#1F5828'

def ff(*args):
    subprocess.run(['ffmpeg','-hide_banner','-v','error','-y',*map(str,args)],check=True)

def card(name, lines, kind):
    im=Image.new('RGBA',(W,H))
    draw=ImageDraw.Draw(im)
    if kind in ('hook','end'):
        center=850 if kind=='hook' else 1000
        for y in range(H):
            alpha=round(145*np.exp(-((y-center)/315)**2))
            draw.line((0,y,W,y),fill=(12,24,16,alpha))
    if kind=='hook':
        sizes=[85,57,34]
        ys=[740,851,945]
    elif kind=='end':
        sizes=[69,46]
        ys=[1030,1128]
    else:
        sizes=[83,43]
        ys=[1190,1300]
    for i,(line,size,y) in enumerate(zip(lines,sizes,ys)):
        font_path=ASSETS/(CFG.get('headline_font',CFG['font']) if kind=='hook' and i==0 else CFG['font'])
        font=ImageFont.truetype(str(font_path),size)
        while draw.textlength(line,font=font)>860:
            size-=1
            font=ImageFont.truetype(str(font_path),size)
        x=96 if kind=='chapter' else 540
        anchor='lt' if kind=='chapter' else 'mt'
        if kind=='chapter' and i==0:
            width=int(draw.textlength(line,font=font))+44
            draw.polygon([(81,y-13),(81+width,y-15),(77+width,y+size-6),(95,y+size-3),(80,y+size-8)],fill=CREAM)
            draw.text((x,y),line,font=font,anchor=anchor,fill=GREEN)
        else:
            draw.text((x,y+2),line,font=font,anchor=anchor,fill='#101A14',stroke_width=3,stroke_fill='#161E17')
            draw.text((x,y),line,font=font,anchor=anchor,fill=CREAM)
    if kind=='end':
        with fitz.open(ASSETS/CFG['logo']) as doc:
            page=doc[0]
            pix=page.get_pixmap(matrix=fitz.Matrix(250/page.rect.width,250/page.rect.width),alpha=True)
            logo=Image.frombytes('RGBA',(pix.width,pix.height),pix.samples)
        white_logo=Image.new('RGBA',logo.size,CREAM)
        white_logo.putalpha(logo.getchannel('A'))
        im.alpha_composite(white_logo,(415,780))
    path=OUT/f'{name}.png'
    im.save(path)
    return path

def score(path):
    sr=48000
    total=40
    samples=np.zeros((sr*total,2))
    rng=np.random.default_rng(13)
    def note(start,hz,length,amp,pan,pluck=False):
        n=min(int(length*sr),len(samples)-int(start*sr))
        if n<=0:return
        t=np.arange(n)/sr
        envelope=np.minimum(1,t/(.025 if pluck else .5))*np.minimum(1,(length-t)/.55)
        if pluck:envelope*=np.exp(-2.3*t)
        phase=2*np.pi*hz*t
        signal=(np.sin(phase)+.29*np.sin(2.002*phase)+.13*np.sin(3.001*phase))*envelope*amp
        samples[int(start*sr):int(start*sr)+n]+=signal[:,None]*np.array([1-pan,pan])
    for index,root in enumerate([146.83,130.81,110,98,146.83,130.81,110,98,146.83,146.83]):
        start=index*4
        for j,ratio in enumerate([.5,1,1.5,1.78]):
            note(start,root*ratio,4.8,.064,.27+.15*j)
        for j,ratio in enumerate([2,3,2.67,1.5,3.56,2]):
            note(start+j*.55,root*ratio,1.8,.075,.24+.5*rng.random(),True)
    t=np.arange(len(samples))/sr
    samples*=np.minimum(1,t/.32)[:,None]*np.clip((40-t)/2.3,0,1)[:,None]
    with wave.open(str(path),'wb') as output:
        output.setparams((2,2,sr,0,'NONE','not compressed'))
        output.writeframes((samples*32767).astype('<i2').tobytes())

hook=card('hook',CFG['title'],'hook')
closing=card('closing',CFG['end'],'end')
shots=[(CFG['hook'],hook)]
for i,(place,line,clips) in enumerate(CFG['chapters'],1):
    overlay=card(f'chapter{i}',[place,line],'chapter')
    shots.extend((clip,overlay if j==0 else None) for j,clip in enumerate(clips))
shots.extend((clip,closing) for clip in CFG['closing'])
assert sum(round(clip[2]*FPS) for clip,_ in shots)==1000
parts=[]
for i,((stock,start,seconds,horizontal),overlay) in enumerate(shots):
    path=OUT/f'shot{i:02}.mp4'
    crop=f'fps=25,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920:(iw-ow)*{horizontal}:(ih-oh)/2,setsar=1,eq=saturation=0.92'
    src=ASSETS/f'pexels_{stock}.mp4'
    args=['-ss',start,'-i',src]
    if overlay:
        args+=['-i',overlay,'-filter_complex_threads','2','-filter_complex',f'[0:v]{crop}[base];[base][1:v]overlay=format=auto,format=yuv420p[v]','-map','[v]']
    else:
        args+=['-vf',crop]
    ff(*args,'-an','-frames:v',round(seconds*FPS),'-c:v','libx264','-threads','4','-preset','fast','-crf','17','-pix_fmt','yuv420p',path)
    frames=subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=nb_frames','-of','csv=p=0',str(path)])
    if int(frames)!=round(seconds*FPS): raise ValueError(f'Shot {i} has {frames!r} frames')
    parts.append(path)
    print(f'{i+1}/{len(shots)}',flush=True)
(OUT/'cuts.txt').write_text(''.join(f"file '{p.name}'\n" for p in parts),encoding='ascii')
music=OUT/'score.wav'
score(music)
ff('-f','concat','-safe','0','-i',OUT/'cuts.txt','-i',music,'-map','0:v:0','-map','1:a:0','-c:v','copy','-af','loudnorm=I=-15:TP=-1.5:LRA=8','-ar','48000','-c:a','aac','-b:a','256k','-t','40','-movflags','+faststart',OUT/'KURA_4_VIAGGI_INVERNALI_PT01.mp4')
sheet=Image.new('RGB',(900,320*((len(shots)+4)//5)),'#161E17')
for i,path in enumerate(parts):
    still=OUT/'still.jpg'
    ff('-ss',1,'-i',path,'-frames:v',1,'-vf','scale=180:320',still)
    with Image.open(still) as thumb:
        sheet.paste(thumb,((i%5)*180,(i//5)*320))
sheet.save(OUT/'contact.jpg',quality=92)

# Resolve can import the cut as individual rendered segments and separate music.
xml=ET.Element('fcpxml',version='1.9')
resources=ET.SubElement(xml,'resources')
ET.SubElement(resources,'format',id='r1',frameDuration='1/25s',width=str(W),height=str(H),name='KURA Vertical')
library=ET.SubElement(xml,'library')
event=ET.SubElement(library,'event',name='Kura Reels mcp')
project=ET.SubElement(event,'project',name='4 Viaggi Invernali - Pt. 1')
sequence=ET.SubElement(project,'sequence',format='r1',duration='40s',tcStart='0s',tcFormat='NDF')
spine=ET.SubElement(sequence,'spine')
offset=0
master=OUT/'KURA_4_VIAGGI_INVERNALI_PT01.mp4'
audio_asset=ET.SubElement(resources,'asset',id='ra',name='KURA score',duration='40s',hasAudio='1',audioSources='1',audioChannels='2')
ET.SubElement(audio_asset,'media-rep',kind='original-media',src=music.as_uri())
for i,(path,(clip,_)) in enumerate(zip(parts,shots)):
    duration=round(clip[2]*FPS)
    ref=f'r{i+2}'
    asset=ET.SubElement(resources,'asset',id=ref,name=path.stem,duration=f'{duration}/25s',hasVideo='1',format='r1')
    ET.SubElement(asset,'media-rep',kind='original-media',src=path.as_uri())
    item=ET.SubElement(spine,'asset-clip',ref=ref,name=path.stem,offset=f'{offset}/25s',start='0s',duration=f'{duration}/25s')
    if i==0:
        ET.SubElement(item,'asset-clip',ref='ra',name='KURA score',lane='-1',offset='0s',start='0s',duration='40s',audioRole='music')
    offset+=duration
ET.ElementTree(xml).write(OUT/'Kura_Reels.fcpxml',encoding='utf-8',xml_declaration=True)
