"""Quantum mechanics diagrams. Coordinates are in a 512-unit square."""
from functools import partial
from math import cos, exp, pi, sin, sqrt

BLUE, GOLD, TEAL, RED = "#588acd", "#cf9239", "#3ca89d", "#db6866"


def line(points, colour=BLUE, width=9):
    coords = " ".join(f"{x:.1f},{y:.1f}" for x, y in points)
    return f'<polyline points="{coords}" fill="none" stroke="{colour}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/>'


def dot(x, y, r=12, colour=GOLD):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{colour}"/>'


def arrow(x, y, a, b, colour=GOLD):
    d = max(1, ((a-x)**2 + (b-y)**2)**.5)
    u, v = (a-x)/d, (b-y)/d
    return line([(x,y),(a,b)], colour, 12) + line([
        (a-30*u+18*v,b-30*v-18*u),(a,b),(a-30*u-18*v,b-30*v+18*u)
    ], colour)


def curve(f, colour=BLUE, base=256, left=50, right=462):
    return line([(left+(right-left)*j/160, base-f(j/160)) for j in range(161)], colour)


def motif(key):
    axis = line([(48,402),(464,402)], TEAL, 6)
    if key == "blackbody":
        return axis + curve(lambda t: 77000*t**3/(exp(8*t)-1) if t else 0, GOLD, 402) + curve(lambda t: 300*t*t, RED, 402, 50, 123)
    if key in ("planck", "line_spectra"):
        steps = [400,300,200,100] if key == "planck" else [400,280,100]
        levels = "".join(line([(72,y),(440,y)]) for y in steps)
        if key == "planck":
            return levels + "".join(arrow(x,y-8,x,y-92) for x,y in zip([130,255,380],steps))
        return levels + arrow(140,110,140,270) + arrow(210,290,210,390) + arrow(350,110,350,390,RED)
    if key == "photoelectric_effect":
        return (line([(50,320),(462,320)], TEAL, 28)
                + line([(60+6*j,100+7*j+23*sin(j)) for j in range(31)])
                + arrow(246,295,385,120) + dot(405,95,21))
    if key == "compton_scattering":
        return (arrow(44,250,244,250,BLUE) + dot(244,250,20)
                + arrow(244,250,309,116,BLUE) + arrow(244,250,379,384))
    if key == "photon":
        return curve(lambda t: 94*sin(6*pi*t)*sin(pi*t)) + arrow(110,112,402,112)
    if key == "electron_diffraction":
        return (line([(50,298),(462,298)],TEAL) + line([(50,400),(462,400)],TEAL)
                + line([(68,110),(256,298),(444,110)]) + line([(68,212),(256,400),(444,212)],GOLD))
    if key == "matter_waves":
        return (curve(lambda t: 45*sin(4*pi*t),BLUE,160)
                + curve(lambda t: 45*sin(8*pi*t),BLUE,335)
                + arrow(80,90,245,90) + arrow(80,265,410,265))
    if key == "double_slit":
        bars = "".join(line([(120,a),(120,b)],BLUE,20) for a,b in [(52,150),(190,310),(350,450)])
        return bars + "".join(line([(120,y),(392,250)],GOLD) for y in (170,330)) + "".join(
            dot(425,y,4+17*cos((y-250)*pi/96)**2,TEAL) for y in range(58,443,24))
    if key == "state":
        return (line([(54,256),(458,256)],TEAL,5) + line([(256,52),(256,460)],TEAL,5)
                + line([(256+175*cos(j*pi/60),256+175*sin(j*pi/60)) for j in range(121)])
                + arrow(256,256,396,151))
    if key == "superposition":
        return (arrow(80,150,248,150) + arrow(258,150,426,150,BLUE)
                + arrow(80,350,248,350) + arrow(248,378,80,378,BLUE))
    if key in ("wavefunction","born_rule"):
        if key == "wavefunction":
            return line([(50,256),(462,256)],TEAL,6) + curve(lambda t: 150*sin(2*pi*t))
        return axis + "".join(line([(x,402),(x,402-260*sin(2*pi*(x-50)/412)**2)],
                                    GOLD if x<180 else BLUE,13) for x in range(60,460,18))
    if key in ("wave_packet","free_particle"):
        if key == "free_particle":
            return (curve(lambda t: 85*exp(-70*(t-.3)**2),GOLD,205)
                    + curve(lambda t: 47.65*exp(-22*(t-.63)**2),BLUE,380) + arrow(190,245,290,245))
        return (curve(lambda t: 150*exp(-16*(t-.5)**2),GOLD)
                + curve(lambda t: 150*exp(-16*(t-.5)**2)*cos(12*pi*t)))
    if key in ("observable","eigenstate"):
        end = (380,131) if key == "eigenstate" else (400,208)
        return (arrow(90,385,*end) + arrow(90,385,235,258,BLUE)
                + dot(90,385,14,TEAL))
    if key in ("expectation","spread"):
        bars = line([(106,400),(106,310)],BLUE,48)
        if key=="expectation":
            return axis + bars + line([(306,400),(306,130)],BLUE,48) + arrow(256,100,256,390)
        return (axis + curve(lambda t: 265*exp(-12*(t-.5)**2),BLUE,402)
                + arrow(256,245,172,245) + arrow(256,245,340,245))
    if key == "position_momentum":
        return (curve(lambda t: 50*sin(4*pi*t),BLUE,150)
                + curve(lambda t: 80*(2*t-1)*sin(4*pi*t),TEAL,350))
    if key == "hamiltonian":
        return curve(lambda t: 290*(2*t-1)**2,BLUE,400) + line([(56,165),(456,165)],GOLD)
    if key == "schrodinger":
        return (line([(98,285),(250,285),(360,285)],TEAL,5)
                + arrow(98,285,98,170) + arrow(250,285,332,203) + arrow(360,285,475,285))
    if key in ("stationary_state","infinite_well"):
        walls = line([(64,82),(64,414),(448,414),(448,82)], TEAL,12)
        if key=="infinite_well":
            return walls + "".join(curve(lambda t: 42*sin(n*pi*t),BLUE,y,64,448)
                                   for n,y in enumerate([370,270,108],1))
        return walls + curve(lambda t: 235*sin(pi*t)**2,GOLD,414,64,448)
    if key=="commutator":
        return (arrow(80,155,240,155,BLUE) + arrow(240,155,240,85)
                + arrow(80,365,80,295) + arrow(80,295,240,295,BLUE)
                + dot(390,125,10,RED) + dot(390,325,42,TEAL))
    if key=="canonical_commutation":
        return (line([(64,228),(448,228)],BLUE,6)
                + curve(lambda t: 112*(2*t-1)*cos(2*pi*t),GOLD,228)
                + curve(lambda t: 95*cos(2*pi*t),BLUE,228))
    if key=="robertson":
        return (line([(378,137),(378,380)],TEAL,6) + arrow(90,380,445,380,BLUE)
                + arrow(90,380,378,137))
    if key=="heisenberg":
        return (curve(lambda t: 280/(1+338*t/50),GOLD,425,112,450)
                + line([(62,76),(62,425),(460,425)],BLUE)
                + dot(162,285,14,TEAL) + dot(310,196,14,TEAL))
    raise KeyError(key)


LABELS = {
    "blackbody": ("Thermal spectrum", "frequency →"),
    "planck": ("Energy steps", "one step = hν"),
    "photoelectric_effect": ("Electron emission", "light in · electron out"),
    "compton_scattering": ("Momentum balance", "photon + recoil"),
    "photon": ("A quantum of light", "p = h / λ"),
    "electron_diffraction": ("Two reflected paths", "extra path = 2d sin θ"),
    "matter_waves": ("Momentum and wavelength", "twice p · half λ"),
    "line_spectra": ("Three energy levels", "3 + 2 = 5"),
    "double_slit": ("Two routes to one point", "equal paths at centre"),
    "state": ("Complex phase", "unit magnitude"),
    "superposition": ("Adding amplitudes", "reinforce · cancel"),
    "wavefunction": ("Signed amplitude", "ψ(x)"),
    "wave_packet": ("Localised oscillation", "wave and envelope"),
    "observable": ("Operator action", "u → Au"),
    "eigenstate": ("An invariant direction", "Au = a u"),
    "born_rule": ("Detector counts", "density = ∣ψ∣²"),
    "expectation": ("Balancing outcomes", "weights 1 to 3"),
    "position_momentum": ("Position weighting", "ψ(x) → x ψ(x)"),
    "hamiltonian": ("Sharing energy", "E = K + V"),
    "schrodinger": ("Phase evolution", "equal time steps"),
    "free_particle": ("A moving packet", "later →"),
    "stationary_state": ("Stationary density", "∣ψ(x,t)∣²"),
    "infinite_well": ("Allowed standing waves", "n = 1, 2, 3"),
    "spread": ("Width of a distribution", "one standard deviation"),
    "commutator": ("Two orders of action", "PS versus SP"),
    "canonical_commutation": ("Product rule", "d(xψ)/dx − xψ′ = ψ"),
    "robertson": ("Bounding an overlap", "projection ≤ length"),
    "heisenberg": ("Allowed spreads", "Δx Δp ≥ ℏ / 2"),
}

MODULES = {
    "origins": ("From photons to matter waves", "photon", "matter_waves"),
    "states": ("From amplitude to probability", "wavefunction", "born_rule"),
    "dynamics": ("Free and confined motion", "free_particle", "infinite_well"),
    "uncertainty": ("From distributions to a bound", "spread", "heisenberg"),
}


def svg(key, variant, size, title, body):
    width, height = size
    label = f"qm-{key}-{variant}"
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
            f'viewBox="0 0 {width} {height}" role="img" aria-labelledby="{label}">'
            f'<title id="{label}">{title}</title>{body}</svg>')


def text(x, y, label):
    return (f'<text x="{x}" y="{y}" text-anchor="middle" font-family="sans-serif" '
            f'font-size="32" fill="#6289b8">{label}</text>')


def concept(key, variant="icon"):
    title, label = LABELS[key]
    body = motif(key)
    if variant == "detail":
        body += text(256, 497, label)
    return svg(key, variant, (512, 512), title, body)


def module(key, variant="icon"):
    title, left, right = MODULES[key]
    body = "".join(f'<g transform="translate({x} 40) scale(.74)">{motif(k)}</g>'
                   for x, k in [(0, left), (388, right)])
    if variant == "detail":
        body += '<rect x="2" y="2" width="764" height="476" rx="24" stroke="#dbe3f3" fill="none"/>'
        body += text(384, 439, title)
    return svg(key, variant, (768, 480), title, body)


CONCEPT_CREATORS = {"qm."+k: partial(concept, k) for k in LABELS}
MODULE_CREATORS = {"qm."+k: partial(module, k) for k in MODULES}
