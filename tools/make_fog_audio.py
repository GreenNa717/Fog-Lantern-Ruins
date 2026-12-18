#!/usr/bin/env python3
"""Generate Fog Lantern Ruins' original v2 sound pack.
Needs Python + numpy and ffmpeg with libmp3lame. Emits browser-ready local MP3 assets.
"""
from __future__ import annotations
import argparse
from pathlib import Path
import subprocess
import tempfile
import wave
import numpy as np

SR = 44100
RNG = np.random.default_rng(20261218)


def tm(seconds):
    return np.arange(int(round(seconds * SR))) / SR


def sig(seconds):
    return np.zeros(len(tm(seconds)), np.float64)


def note(t, hz, to=None):
    phase = 2 * np.pi * (hz * t if to is None else (hz * t + .5 * (to - hz) * t * t / max(t[-1], .001)))
    return np.sin(phase)


def env(t, attack=.005, decay=.075):
    return -np.expm1(-t / attack) * np.exp(-t / decay)


def noise(t, lo, hi):
    src = RNG.normal(0, 1, len(t))
    f = np.fft.rfftfreq(len(t), 1 / SR)
    band = (1 - np.exp(-(f / max(1, lo)) ** 2)) * np.exp(-(f / hi) ** 2)
    x = np.fft.irfft(np.fft.rfft(src) * band, n=len(t))
    return x / max(np.std(x), 1e-5)


def beep(sec, hz, to=None, attack=.005, decay=.09, partials=((1,1), (2,.17))):
    t = tm(sec)
    return sum(amp * note(t, hz*m, None if to is None else to*m) for m,amp in partials) * env(t, attack, decay)


def modal(sec, hz, modes=((1,.8,.12),(2.09,.26,.08),(3.81,.12,.04),(5.27,.08,.02))):
    t = tm(sec)
    return sum(amp * note(t, hz*m) * env(t, .0015, decay) for m,amp,decay in modes)


def add(dest, clip, sec, gain=1.):
    begin = round(sec * SR)
    n = min(len(clip), len(dest) - begin)
    if n > 0:
        dest[begin:begin + n] += clip[:n] * gain


def airy(sec, attack, decay, a=300, b=7500):
    t = tm(sec)
    return noise(t, a, b) * env(t, attack, decay)


def steel_swing(combo=False):
    t = tm(.33 if combo else .27)
    L = len(t)
    edge = np.exp(-((t-(.077 if combo else .065))/(.031 if combo else .023))**2)
    air = (noise(t,390,6400)*edge*.34 + noise(t,85,1650)*env(t,.018,.06)*.13)
    air += note(t,1080,160) * edge * .15
    air += note(t,260,74) * env(t,.026,.09) * .19
    add(air, modal(.19,490 if combo else 720), .078, .16)
    if combo:
        add(air, modal(.24,271), .084, .38)
        add(air, airy(.12,.005,.03,650,6500), .112, .23)
    p = np.sin(t*8)*.17 + np.linspace(-.12,.15,L)
    return np.column_stack((air*(1-p),air*(1+p)))


def hit():
    t = tm(.26)
    x = .66*note(t,118,42)*env(t,.001,.049) + .21*noise(t,110,870)*env(t,.001,.07)
    x += .22*noise(t,880,5600)*env(t,.001,.018)
    add(x,modal(.24,381),.007,.58)
    add(x,airy(.1,.001,.027,1700,7000),.04,.10)
    return x


def horizontal_sweep(heavy=False, reverse=False):
    """Broad air cut: lateral pass over ~130 ms, with no impact baked into it."""
    seconds=.24 if heavy else .19
    t=tm(seconds)
    center=.032 if heavy else .027
    front=np.exp(-((t-center)/.017)**2)
    tail=np.exp(-np.clip((t-.035)/(.044 if heavy else .036),0,None))*np.clip(t/.026,0,1)
    air=noise(t,480,7800)*(.24*front+.18*tail)
    mid=noise(t,150,2700)*(.13*front+.14*tail)
    cut=note(t,1018 if heavy else 1490,170)*front*.17
    edge=note(t,432 if heavy else 612,92)*env(t,.011,.041)*.20
    if heavy: edge+=note(t,182,46)*env(t,.013,.061)*.16
    # A short, later breath preserves stereo motion after the blade crosses.
    crest=np.exp(-((t-.071)/.026)**2)
    core=air+mid+cut+edge+noise(t,370,4200)*crest*.16
    sweep_pan=.91*np.tanh((t-.040)/.028)
    if reverse: sweep_pan=-sweep_pan
    angle=(sweep_pan+1)*np.pi/4
    return np.column_stack((core*np.cos(angle),core*np.sin(angle)))


def impact_material(material):
    durations={'flesh':.19,'metal':.27,'stone':.31,'ground':.40}
    t=tm(durations[material])
    if material=='metal':
        core=.53*note(t,180,65)*env(t,.001,.037)
        core+=.31*noise(t,800,7350)*env(t,.001,.018)
        add(core,modal(.24,524,((1,.68,.12),(2.29,.3,.061),(4.13,.14,.034),(6.97,.06,.018))),.006,.63)
    elif material=='flesh':
        core=.68*note(t,112,53)*env(t,.0015,.038)
        core+=.31*noise(t,140,2130)*env(t,.001,.047)
        core+=.08*noise(t,1260,6400)*env(t,.001,.018)
    elif material=='stone':
        core=.64*note(t,127,49)*env(t,.001,.053)
        core+=.36*noise(t,280,4900)*env(t,.0017,.06)
        for j,f in enumerate([281,183,309]):
            add(core,modal(.18,f,((1,.64,.057),(2.64,.19,.043))),.013+.021*j,.28-.05*j)
    else:
        core=.63*note(t,89,32)*env(t,.001,.076)
        core+=.26*noise(t,93,1900)*env(t,.004,.098)
        add(core,airy(.23,.007,.065,165,3760),.036,.27)
    return core


def leap(landing=False):
    t=tm(.20 if landing else .24)
    if landing:
        y=.52*note(t,117,55)*env(t,.0018,.038)+.20*noise(t,100,2300)*env(t,.002,.044)
        add(y,airy(.08,.003,.024,500,4400),.035,.14)
    else:
        y=.42*note(t,113,308)*env(t,.0038,.041)+.22*noise(t,250,4230)*env(t,.004,.059)
        y+=.10*note(t,255,567)*env(t,.014,.070)
    return y


def hurt():
    t = tm(.31)
    x = noise(t,65,1250)*env(t,.002,.095)*.30
    x += note(t,98,40)*env(t,.002,.079)*.69
    x += note(t,213,66)*env(t,.01,.086)*.16
    add(x, airy(.09,.004,.027,100,400),.055,.38)
    return x


def crumble():
    x=sig(.54)
    for when, hz, gain in [(0,95,1),(.039,77,.53),(.103,115,.35),(.137,54,.36),(.225,132,.21),(.284,107,.18)]:
        add(x,beep(.24,hz,hz*.58,.001,.054),when,gain*.37)
        add(x,airy(.22,.001,.032,160,3000),when,gain*.22)
    return x


def torch():
    t=tm(.62)
    x=noise(t,180,4200)*env(t,.015,.153)*.33
    x+=note(t,86,55)*env(t,.019,.126)*.22
    for when, hz, gain in [(0.012,1320,.15),(.046,886,.12),(.073,975,.17),(.101,566,.14),(.174,709,.07),(.248,925,.08)]:
        add(x,modal(.22,hz,((1,.7,.066),(2.4,.12,.030),(4.2,.09,.014))),when,gain)
    for when in [.109,.166,.205,.241,.292,.336,.385,.436]:
        add(x,airy(.055,.001,.015,1100,6000),when,.09)
    return x


def dash():
    t=tm(.32)
    x=.55*noise(t,250,6050)*env(t,.014,.071)
    x+=.26*note(t,365,65)*env(t,.008,.081)
    add(x,airy(.12,.001,.024,140,1000),.13,.19)
    return np.column_stack((x*(.95+.22*np.sin(t*22)),x*(1.06-.22*np.sin(t*22))))


def relic(signature='loot'):
    sequence={
      'loot':[(0,393),(.061,523.25),(.135,659.25)],
      'heal':[(0,261.63),(.083,329.63),(.163,392)],
      'equip':[(0,329.63),(.072,493.88)],
      'coin':[(0,950),(.044,1270)],
      'revive':[(0,174.61),(.081,261.63),(.163,349.23),(.287,523.25)],
    }[signature]
    x=sig(.7 if signature=='revive' else .48)
    for i,(when,hz) in enumerate(sequence):
        add(x,modal(.39,hz,((1,.7,.128),(2.01,.24,.084),(3.91,.09,.038))),when,.52 + i*.045)
    if signature in ['equip','coin']:
        add(x,airy(.08,.0015,.025,1700,6500),0,.11)
    return x


def warning(family='telegraph'):
    settings={
      'telegraph':(96,116, .39),
      'weaver':(212,300,.41),
      'charger':(67,83,.43),
      'warden':(62,49,.64)
    }
    hz, end, sec = settings[family]
    t=tm(sec)
    trem=.61+.39*np.sin(2*np.pi*(10*t+14*t*t))**2
    x=(note(t,hz,end)*.65+note(t,2.02*hz,2*end)*.24+note(t,3.24*hz,3.14*end)*.13) * trem * env(t,.017,.16)
    x+=noise(t,350,2700)*env(t,.044,.102)*.13
    if family in ['warden','charger']:
       add(x,beep(.37,hz*2,hz*.9,.004,.074),.125,.265)
    if family=='weaver':
       add(x,modal(.22,610),.164,.21)
    return x


def bolt():
    t=tm(.29)
    shape=np.exp(-((t-.057)/.044)**2)
    x=.37*note(t,836,188)*shape+.31*noise(t,550,5500)*shape
    add(x,modal(.15,774),.032,.23)
    return x


def skill():
    x=sig(.81)
    t=tm(.71)
    add(x,note(t,102,37)*env(t,.012,.132),.04,.77)
    add(x,airy(.54,.028,.128,535,7800),0,.36)
    for at,hz,k in [(0,239,.45),(.043,307,.35),(.08,431,.3),(.152,520,.37),(.185,737,.20),(.226,932,.12),(.294,469,.12)]:
       add(x,modal(.5,hz,((1,.7,.175),(2.37,.23,.087),(4.64,.17,.051))),at,k)
    return x


def phase():
    t=tm(1.24)
    rise = np.sin(np.pi * np.clip(t/.9,0,1))**2
    x=.24*noise(t,82,1480)*rise
    x+=(note(t,49,73)+note(t,98,131)*.39)*rise*.42
    add(x,beep(.65,65,34,.01,.17),.43,.58)
    add(x,modal(.51,177),.48,.37)
    add(x,modal(.41,264),.66,.23)
    return x


def ending(win=True):
    x=sig(1.78 if win else 1.2)
    sequence=[(.0,261.63),(.109,392),(.238,523.25),(.36,659.25),(.55,783.99),(.58,523.25),(.61,329.63)] if win else [(0,196),(.14,155.56),(.32,130.81),(.43,65.406)]
    for when,hz in sequence:
       add(x,modal(.95,hz,((1,.65,.29),(2.04,.22,.17),(3.15,.11,.08))),when,.30)
    add(x,beep(1.10,65.406,52,.07,.35),0,.16)
    return x


def ambience(boss=False):
    # Frequencies and modulation have integral cycles in the loop for clean joins.
    sec=12.
    t=tm(sec)
    center=noise(t,36,335) * (.15 + .025*np.sin(t*2*np.pi/sec))
    wind=noise(t,160,1500)*.036*(1+.47*np.cos(t*4*np.pi/sec))
    root=(65.4166666 if boss else 55.)
    chord=(root,root*1.5,root*2.001 if boss else root*2.68)
    bed=center + wind
    for idx,hz in enumerate(chord):
       f=round(hz*sec)/sec
       bed += (.14/(idx+1))*np.sin(2*np.pi*f*t + .65*np.sin(t*(idx+1)*2*np.pi/sec))*(1+.31*np.cos(t*2*np.pi/sec))
    if boss:
       for i in range(8):
           add(bed,beep(.4,56,42,.013,.08),.40+i*1.46,.35)
           add(bed,beep(.34,69,48,.013,.097),.68+i*1.46,.17)
    else:
       for at, f in [(1.24,913),(4.9,711),(7.68,882),(10.09,749)]:
           add(bed,modal(.74,f,((1,.61,.255),(2.91,.17,.093))),at,.047)
    p=noise(t,115,770)*.062
    return np.column_stack((bed+p, bed-p))


def limit(x, peak_db, loop=False):
    # Tight head/tail on discrete clips, no bit crunch, preserve room for layering.
    y=np.tanh(x*.85)
    if not loop:
        start=min(len(y),round(SR*.002))
        tail=min(len(y),round(SR*.065))
        s=np.linspace(0.,1.,start)
        e=np.linspace(1.,0.,tail)
        if y.ndim==2:
            s=s[:,None];e=e[:,None]
        y[:start]*=s;y[-tail:]*=e
    return y * (10 ** (peak_db/20)) / max(np.max(np.abs(y)), 1e-7)


SFX = {
  'swing': (steel_swing, -8.6), 'combo': (lambda:steel_swing(True), -7.7), 'hit': (hit, -6.5),
  'hurt': (hurt, -8.0), 'kill': (crumble, -8.7), 'torch': (torch, -9.5), 'dash': (dash, -10.2),
  'loot': (lambda:relic('loot'), -9.4), 'heal': (lambda:relic('heal'), -11.7),
  'equip': (lambda:relic('equip'), -11.2), 'coin': (lambda:relic('coin'), -14.0),
  'revive': (lambda:relic('revive'), -10.0), 'telegraph': (warning, -11.6),
  'warn-weaver': (lambda:warning('weaver'), -11.3), 'warn-charger': (lambda:warning('charger'), -11.5),
  'warn-warden': (lambda:warning('warden'), -9.6), 'bolt': (bolt, -11.0), 'skill': (skill, -7.5),
  'boss-phase': (phase,-7.9), 'victory': (ending,-8.3), 'defeat': (lambda:ending(False),-10.1),
  'ambience-field': (ambience,-19.0), 'ambience-boss': (lambda:ambience(True),-17.0)
}


SFX_V3 = {
  'sweep': (horizontal_sweep,-9.0), 'sweep-reverse': (lambda:horizontal_sweep(reverse=True),-9.0),
  'sweep-heavy': (lambda:horizontal_sweep(heavy=True),-8.5),
  'sweep-heavy-reverse': (lambda:horizontal_sweep(heavy=True,reverse=True),-8.5),
  'hit-flesh': (lambda:impact_material('flesh'),-8.0),
  'hit-metal': (lambda:impact_material('metal'),-7.8),
  'hit-stone': (lambda:impact_material('stone'),-8.3),
  'impact-ground': (lambda:impact_material('ground'),-8.0),
  'jump': (leap,-12.7), 'land': (lambda:leap(True),-13.0),
}


def techniques(kind):
    if kind == 'cleave':
        return horizontal_sweep(heavy=True)
    if kind == 'lunge':
        t=tm(.155); swell=np.sin(np.pi*np.clip(t/.116,0.,1.))**2
        return .62*noise(t,750,10000)*swell+.38*note(t,590,1600)*env(t,.002,.039)
    if kind == 'plunge':
        x=sig(.38); t=tm(.34)
        add(x,(.78*note(t,102,42)+.20*note(t,235,81))*env(t,.002,.076),0,.83)
        add(x,noise(t,43,2850)*env(t,.002,.044),0,.37)
        add(x,modal(.29,208),.036,.19)
        return x
    t=tm(.23)
    return .34*noise(t,230,2800)*env(t,.029,.13)+.58*note(t,142,278)*env(t,.042,.18)


def encounter_cue(alarm=False):
    x=sig(.43)
    for j,hz in enumerate((246,152,181) if alarm else (382,482,608)):
        add(x,modal(.31,hz,((1,.74,.10),(2.36,.27,.071))),j*.052,.49)
    return x


SFX_V4={
  'tech-cleave': (lambda:techniques('cleave'), -8.7),
  'tech-lunge': (lambda:techniques('lunge'), -10.4),
  'tech-plunge': (lambda:techniques('plunge'), -8.2),
  'tech-windup': (lambda:techniques('windup'), -16.7),
  'encounter-alarm': (lambda:encounter_cue(True), -12.1),
  'encounter-result': (encounter_cue, -13.7),
}


def main():
    p=argparse.ArgumentParser()
    p.add_argument('directory',nargs='?',type=Path,default=Path(__file__).resolve().parents[1]/'public'/'audio')
    p.add_argument('--v3-only',action='store_true',help='Regenerate only the v3 additions')
    p.add_argument('--v4-only',action='store_true',help='Regenerate only the v4 additions')
    a=p.parse_args()
    bank = SFX_V4 if a.v4_only else SFX_V3 if a.v3_only else {**SFX, **SFX_V3, **SFX_V4}
    a.directory.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='fog-audio-') as tmp:
        for name,(make,peak) in bank.items():
            is_loop=name.startswith('ambience')
            clip=limit(make(),peak,is_loop)
            wav=Path(tmp)/f'{name}.wav'
            channels=clip.shape[1] if clip.ndim==2 else 1
            with wave.open(str(wav),'wb') as f:
                f.setnchannels(channels);f.setsampwidth(2);f.setframerate(SR)
                f.writeframes(np.rint(clip*32767).astype('<i2').tobytes())
            dest=a.directory/f'{name}.mp3'
            subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-y','-i',str(wav),'-map_metadata','-1','-c:a','libmp3lame','-q:a','4' if is_loop else '5',str(dest)],check=True)
    print(f'Generated {len(bank)} original sounds')


if __name__ == '__main__':
    main()
