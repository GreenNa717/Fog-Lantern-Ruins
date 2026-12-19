#!/usr/bin/env python3
"""Synthesize the game's original v8 sound pack (no external recordings)."""
from __future__ import annotations
import argparse
from pathlib import Path
import subprocess
import tempfile
import wave
import numpy as np
from make_fog_audio import SR, tm, sig, note, env, noise, modal, add, airy, beep, limit

def shaped(t, center, width):
    return np.exp(-((t-center)/width)**2)

def pan(x, values):
    theta = (np.clip(values, -.95, .95)+1)*np.pi/4
    return np.column_stack((x*np.cos(theta), x*np.sin(theta)))

def guard():
    x=sig(.64);t=tm(.64)
    x+=(.34*note(t,124,92)+.20*note(t,229,168))*env(t,.003,.20)
    add(x,modal(.55,293.66,((1,.65,.21),(2.01,.12,.154),(3.93,.13,.065))),.022,.50)
    add(x,modal(.50,440,((1,.57,.153),(1.49,.35,.123),(3.11,.16,.066))),.060,.45)
    add(x,airy(.25,.025,.062,345,5500),.014,.18)
    add(x,modal(.36,392),.132,.20)
    return pan(x, .56*np.sin(t*7))

def arrow():
    t=tm(.225);body=shaped(t,.035,.022)
    x=.36*noise(t,1200,7600)*body + .43*note(t,628,225)*env(t,.001,.033)
    add(x,modal(.08,1520,((1,.62,.010),(2.47,.24,.006))),0,.28)
    add(x,beep(.17,1940,858,.003,.052,((1,1),(2,.12))),.023,.33)
    return x

def mend():
    x=sig(.74)
    for time,hz,g in [(0,293.66,1),(.054,369.99,.8),(.117,440,.8),(.171,554.36,.75),(.280,739.98,.52)]:
        add(x,beep(.38,hz,hz*.999,.023,.14,((1,.7),(2,.21),(3.01,.08))),time,g*.33)
        add(x,modal(.26,hz*2,((1,.7,.072),(2.16,.13,.040))),time+.010,.21*g)
    add(x,airy(.5,.065,.149,480,4500),.06,.075)
    return pan(x,.42*np.sin(tm(.74)*9))

def frost():
    x=sig(.55);t=tm(.55)
    x+=.21*noise(t,1700,11200)*env(t,.005,.099)
    for when,hz,g in [(0,1912,.48),(.020,2870,.31),(.046,1164,.48),(.071,1593,.30),(.111,830,.32),(.19,1341,.18)]:
        add(x,modal(.35,hz,((1,.73,.074),(1.49,.23,.065),(2.43,.15,.036),(4.57,.04,.022))),when,g)
    add(x,beep(.4,605,338,.02,.133),.055,.20)
    return pan(x,.57*np.sin(t*13))

def trap(armed=True):
    if armed:
        x=sig(.32)
        for at,h,g in [(0,392,.69),(.022,1084,.35),(.116,751,.68),(.151,1494,.37)]:
            add(x,modal(.14,h,((1,.62,.040),(2.21,.24,.023),(4.14,.20,.015))),at,g)
            add(x,airy(.06,.002,.014,500,6600),at,.19*g)
        return x
    x=sig(.58);t=tm(.58)
    x+=.61*note(t,114,36)*env(t,.0015,.075)
    x+=.34*noise(t,98,4150)*env(t,.002,.077)
    for time,hz,g in [(.018,274,.45),(.053,173,.32),(.110,286,.21),(.174,152,.15)]:
        add(x,modal(.19,hz,((1,.76,.057),(2.41,.18,.018))),time,g)
    add(x,airy(.42,.018,.15,85,900),.062,.30)
    return pan(x,.45*np.sin(t*11))

def lancer():
    t=tm(.42)
    x=(.28*noise(t,320,4500)+.38*note(t,146,31))*env(t,.004,.10)
    x+=.33*note(t,291,1210)*shaped(t,.12,.059)
    add(x,noise(tm(.16),960,7100)*env(tm(.16),.004,.048),.106,.43)
    add(x,beep(.28,788,311,.006,.054),.123,.36)
    return pan(x,.60*np.tanh((t-.143)/.05))

def tide():
    t=tm(.66)
    pull=shaped(t,.077,.066);curl=shaped(t,.187,.151)
    x=.36*noise(t,210,3900)*curl+.23*noise(t,104,1350)*pull
    x+=.40*note(t,269,47)*env(t,.037,.135)+.19*note(t,151,63)*env(t,.09,.17)
    for when,f in [(.13,716),(.192,531),(.31,383)]:
        add(x,beep(.31,f,f*.49,.012,.09,((1,1),(2,.1))),when,.20)
    return pan(x,.72*np.sin(t*10))

def heavy_arc():
    # A broad two-layer *air* sound; dull air pressure, then stretched high edge.
    # There is no impact body or hard clack (those come from hit-metal/stone/flesh).
    t=tm(.37)
    wide=shaped(t,.057,.042)
    x=.44*noise(t,225,4950)*wide+.27*note(t,240,69)*env(t,.014,.10)
    x+=.31*note(t,840,178)*shaped(t,.047,.033)+.18*noise(t,120,1990)*env(t,.025,.10)
    add(x,airy(.2,.028,.07,435,5600),.086,.30)
    return pan(x,.87*np.tanh((t-.055)/.043))

def riposte():
    x=sig(.43);t=tm(.43)
    for at,h,g in [(0,1039,1),(.069,716,.84),(.137,1452,.61)]:
        n=tm(.18)
        add(x,.40*noise(n,500,9200)*env(n,.006,.036)+note(n,h,h*.25)*env(n,.008,.051)*.44,at,g)
    add(x,beep(.34,409,194,.013,.11,((1,.74),(2.65,.26))),.019,.39)
    return pan(x,.88*np.sin(t*27))

def soft_phrase(seq, tail=.36):
    x=sig(seq[-1][0]+tail)
    for when, hz, amp in seq:
        add(x,modal(tail,hz,((1,.68,.111),(1.98,.21,.065),(3.1,.06,.032))),when,amp)
    return x

def parchment():
    t=tm(.31)
    return (.33*noise(t,310,6500)*shaped(t,.062,.033)+ .27*noise(t,130,3600)*shaped(t,.148,.043)+ .13*note(t,141,82)*env(t,.009,.05))

def story_puzzle():
    x=soft_phrase([(0,201,.53),(.046,301,.47)],.31)
    add(x,airy(.14,.002,.049,160,3300),.005,.21)
    return x

def puzzle_step():
    x=sig(.20)
    add(x,modal(.19,415,((1,.70,.043),(2.38,.14,.022),(5.09,.15,.013))),0,.63)
    add(x,airy(.12,.001,.024,245,6100),.009,.31)
    return x

def puzzle_wrong():
    x=soft_phrase([(0,332,.54),(.099,199,.44)],.32)
    add(x,beep(.27,139,118,.013,.091),.030,.24)
    return x

def puzzle_solved():
    x=soft_phrase([(0,392,.62),(.052,523,.56),(.122,659,.40),(.191,784,.29),(.28,523,.15)],.55)
    add(x,beep(.62,196,209,.035,.20,((1,.64),(2.01,.27))),.14,.30)
    return pan(x, .52*np.sin(tm(.83)*5))

def trade():
    x=soft_phrase([(0,523,.41),(.078,698,.51),(.092,1047,.31)],.33)
    add(x,airy(.11,.003,.022,1100,7000),.032,.13)
    return x

def region(name):
    sec=10.
    t=tm(sec)
    u=2*np.pi*t/sec
    base={'frost':73.4,'docks':49.,'mines':55.}[name]
    # Wrap signed integrals across whole clip so loop joins are little more
    # than a soft texture, never a sharp section boundary.
    if name=='frost':
        x=.065*noise(t,217,1950)*(.68+.26*np.cos(u*2))+.046*noise(t,872,3400)*(.6+.32*np.cos(u))
        for time,hz,g in [(1.14,739.9,.077),(4.50,989.9,.052),(7.8,621.8,.039)]:
            add(x,modal(1.75,hz,((1,.6,.42),(2.07,.19,.27))),time,g)
    elif name=='docks':
        x=.088*noise(t,51,473)*(.51+.39*np.sin(u*3)**2)+.034*noise(t,297,2180)*(.28+.64*np.cos(u*2+1.1)**4)
        for time,hz in [(2.87,216),(7.4,157)]:
            add(x,beep(.55,hz,hz*.8,.055,.205,((1,1),(2.6,.24))),time,.039)
    else:
        x=.057*noise(t,51,580)*(.61+.36*np.cos(u))+.016*noise(t,433,2260)
        for time,hz,g in [(1.63,1250,.063),(4.2,955,.038),(4.34,824,.023),(7.98,1470,.041)]:
            add(x,modal(1.65,hz,((1,.62,.23),(1.98,.16,.17),(4.11,.07,.077))),time,g)
    for j,f in enumerate((base,base*1.497,base*2.67)):
        cycles=round(f*sec)
        x+=(.10/(j+1))*np.sin(cycles*u+np.sin(u*(j+1))*.25)*(.87+.12*np.cos(u*(j+2)))
    # A very short overlap join attenuates discontinuous noise with no volume break.
    offset=round(SR*.17); y=x[offset:].copy(); phase=np.linspace(0,1,offset)
    y[-offset:]=x[-offset:]*(1-phase)+x[:offset]*phase
    return pan(y,.17*np.sin(tm(sec-.17)*3))

BANK = {
    'skill-guard':(guard,-9.3), 'skill-arrow':(arrow,-9.9), 'skill-mend':(mend,-12.2),
    'skill-frost':(frost,-9.8), 'skill-trap-set':(trap,-11.7),'skill-trap-blast':(lambda:trap(False),-8.9),
    'skill-lancer':(lancer,-9.9),'skill-tide':(tide,-9.7),
    'tech-cleave':(heavy_arc,-8.9),'tech-riposte':(riposte,-9.5),
    'story-talk':(lambda:soft_phrase([(0,268,.45),(.080,347,.34),(.137,316,.23)],.27),-16.1),
    'story-clue':(parchment,-15.4),'story-puzzle':(story_puzzle,-15.1),
    'puzzle-step':(puzzle_step,-13.7),'puzzle-wrong':(puzzle_wrong,-14.7),
    'puzzle-solved':(puzzle_solved,-11.4),'npc-trade':(trade,-14.7),
    **{f'ambience-{name}':((lambda n=name:region(n)),-20.0) for name in ('frost','docks','mines')},
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('directory',nargs='?',type=Path,default=Path(__file__).resolve().parents[1]/'public/audio')
    out = parser.parse_args().directory
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='fog-sfx-v8-') as tmp:
        wav=Path(tmp)/'clip.wav'
        for name,(make,ceiling) in BANK.items():
            loop=name.startswith('ambience-')
            clip=limit(make(),ceiling,loop)
            with wave.open(str(wav),'wb') as f:
                f.setnchannels(clip.shape[1] if clip.ndim==2 else 1)
                f.setsampwidth(2);f.setframerate(SR)
                f.writeframes(np.rint(clip*32767).astype('<i2').tobytes())
            dest=out/f'{name}.mp3'
            subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-y','-i',str(wav),'-map_metadata','-1','-c:a','libmp3lame','-q:a','5',str(dest)],check=True)
    print(f'Generated {len(BANK)} original v8 cues')

if __name__=='__main__':
    main()
