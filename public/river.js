/**
 * Driftline Game Engine
 * Cozy river drifting — Canvas 2D, no fail states, pure vibes.
 */
// ---------- Constants ----------
const BANK_WIDTH_RATIO = 0.25;
const DRIFT_SPEED = 2.05;
const FISHING_SPOT_DURATION = 8000;
const FESTIVAL_INTERVAL = 180000; // 3 min
const FESTIVAL_DURATION = 60000; // 1 min
const TREASURE_TYPES = [
    { name: 'River Glass', icon: '💎', rarity: 'common', weight: 40 },
    { name: 'Smooth Pebble', icon: '🪨', rarity: 'common', weight: 35 },
    { name: 'Driftwood', icon: '🪵', rarity: 'common', weight: 30 },
    { name: 'Seashell', icon: '🐚', rarity: 'uncommon', weight: 20 },
    { name: 'River Lily', icon: '🪷', rarity: 'uncommon', weight: 15 },
    { name: 'Old Bottle', icon: '🍾', rarity: 'rare', weight: 8 },
    { name: 'Golden Koi Scale', icon: '✨', rarity: 'legendary', weight: 2 },
];
const FLOATER_NAMES = [
    'Willow', 'Pebble', 'Marsh', 'Cinder', 'Brook', 'Fern', 'Slate', 'Wren',
    'Alder', 'Reed', 'Moss', 'Hazel', 'Cove', 'Ember', 'Juniper', 'Sorrel',
];
const WAVE_MESSAGES = [
    'drifts by and waves 👋',
    'says "lovely current today"',
    'hums a quiet tune',
    'releases a paper boat',
    'points at something sparkling underwater',
    'rests their paddle across the gunwales',
    'offers you a snack',
];
// ---------- Seeded RNG ----------
function mulberry32(seed) {
    return function () {
        seed |= 0;
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
// ---------- Audio (procedural, no assets) ----------
class CozyAudio {
    ctx = null;
    masterGain = null;
    ambientGain = null;
    ambientNodes = [];
    muted = false;
    init() {
        if (this.ctx)
            return;
        try {
            this.ctx = new AudioContext();
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = 0.3;
            this.masterGain.connect(this.ctx.destination);
            this.startAmbient();
        }
        catch { /* audio unavailable */ }
    }
    startAmbient() {
        if (!this.ctx || !this.masterGain)
            return;
        this.ambientGain = this.ctx.createGain();
        this.ambientGain.gain.value = 0.15;
        this.ambientGain.connect(this.masterGain);
        // Gentle water: layered low oscillators with slow LFO
        const freqs = [80, 120, 180, 240];
        freqs.forEach((f, i) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            const lfo = this.ctx.createOscillator();
            const lfoGain = this.ctx.createGain();
            osc.type = i < 2 ? 'sine' : 'triangle';
            osc.frequency.value = f + Math.random() * 10;
            gain.gain.value = 0.02 + Math.random() * 0.02;
            lfo.type = 'sine';
            lfo.frequency.value = 0.1 + Math.random() * 0.15;
            lfoGain.gain.value = 0.015;
            lfo.connect(lfoGain).connect(gain.gain);
            osc.connect(gain).connect(this.ambientGain);
            osc.start();
            lfo.start();
            this.ambientNodes.push(osc);
        });
    }
    pluck(freq = 440, duration = 0.3, type = 'sine', vol = 0.1) {
        if (!this.ctx || !this.masterGain || this.muted)
            return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(vol, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
        osc.connect(gain).connect(this.masterGain);
        osc.start();
        osc.stop(this.ctx.currentTime + duration);
    }
    splash() {
        this.pluck(200, 0.15, 'triangle', 0.08);
        setTimeout(() => this.pluck(300, 0.1, 'sine', 0.05), 50);
    }
    collect() {
        this.pluck(523, 0.2, 'sine', 0.1);
        setTimeout(() => this.pluck(659, 0.25, 'sine', 0.08), 80);
        setTimeout(() => this.pluck(784, 0.35, 'sine', 0.06), 160);
    }
    fishBite() {
        this.pluck(880, 0.1, 'square', 0.06);
    }
    fishCatch() {
        this.pluck(392, 0.15, 'triangle', 0.1);
        setTimeout(() => this.pluck(523, 0.2, 'triangle', 0.1), 100);
        setTimeout(() => this.pluck(659, 0.3, 'triangle', 0.1), 200);
        setTimeout(() => this.pluck(784, 0.5, 'sine', 0.08), 300);
    }
    lanternRelease() {
        this.pluck(587, 0.4, 'sine', 0.06);
        setTimeout(() => this.pluck(880, 0.6, 'sine', 0.04), 200);
    }
    festivalChime() {
        [523, 587, 659, 784, 880].forEach((f, i) => {
            setTimeout(() => this.pluck(f, 0.8, 'sine', 0.07), i * 150);
        });
    }
    toggleMute() {
        this.muted = !this.muted;
        if (this.masterGain) {
            this.masterGain.gain.value = this.muted ? 0 : 0.3;
        }
        return this.muted;
    }
}
function oval(ctx, x, y, rx, ry, fill, angle = 0) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    ctx.fill();
}
function canoe(ctx, phase, wake, trim = '#df8863') {
    const hull = () => {
        ctx.beginPath();
        ctx.moveTo(0, -44);
        ctx.bezierCurveTo(24, -27, 23, 27, 0, 43);
        ctx.bezierCurveTo(-23, 27, -24, -27, 0, -44);
        ctx.closePath();
    };
    ctx.lineJoin = 'round';
    for (let i = 0; i < 4; i++) {
        const y = 25 + i * 8, spread = 10 + i * 3;
        ctx.strokeStyle = 'rgba(218,249,220,' + (.12 + wake * .16 - i * .019) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-spread, y - 3);
        ctx.quadraticCurveTo(0, y + 20 + Math.sin(phase + i) * 2, spread, y - 3);
        ctx.stroke();
    }
    oval(ctx, 1, 9, 22, 36, '#062e4054');
    const wood = ctx.createLinearGradient(-17, 0, 18, 0);
    wood.addColorStop(0, '#813e3c');
    wood.addColorStop(.24, trim);
    wood.addColorStop(.63, '#edaf77');
    wood.addColorStop(1, '#864b3a');
    hull();
    ctx.fillStyle = wood;
    ctx.fill();
    ctx.strokeStyle = '#ffe4ac';
    ctx.lineWidth = 2.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -35);
    ctx.bezierCurveTo(16, -20, 15, 22, 0, 34);
    ctx.bezierCurveTo(-15, 22, -16, -20, 0, -35);
    ctx.closePath();
    ctx.fillStyle = '#653e3d';
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (let y = -34; y < 36; y += 7) {
        ctx.fillStyle = y % 2 ? '#9a6653' : '#b68466';
        ctx.fillRect(-16, y, 32, 5.8);
    }
    ctx.restore();
    ctx.fillStyle = '#e0a776';
    ctx.fillRect(-13, -10, 26, 4);
    ctx.fillRect(-12, 13, 24, 5);
    oval(ctx, 1, -22, 7.8, 6.4, '#d0a178');
    ctx.strokeStyle = '#73534a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-5, -24);
    ctx.lineTo(7, -18);
    ctx.moveTo(5, -26);
    ctx.lineTo(-5, -18);
    ctx.stroke();
    oval(ctx, 0, 2, 10.1, 12.2, '#e9ad58');
    oval(ctx, -2, -1, 6.1, 5.5, '#ffcb6b');
    oval(ctx, 0, -8, 7.7, 6.8, '#d6a279');
    oval(ctx, 0, -10, 9.4, 6.1, '#4a554c');
    oval(ctx, -1, -12, 6.3, 3.8, '#66776b');
    ctx.save();
    ctx.translate(0, 3);
    ctx.rotate(.24 + Math.sin(phase) * (.29 + wake * .28));
    ctx.strokeStyle = '#efcd94';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(-25, -1);
    ctx.lineTo(25, 1);
    ctx.stroke();
    for (const side of [-1, 1]) {
        oval(ctx, side * 26, side * .75, 7, 3.2, '#e4b778', side * .03);
        oval(ctx, side * 27, side * .75, 4.2, 1.7, '#f6d7a4');
    }
    ctx.restore();
}
function keepsake(ctx, name) {
    if (name === 'River Lily') {
        oval(ctx, 0, 4, 10, 6, '#77a56b', -.2);
        for (let i = 0; i < 6; i++)
            oval(ctx, Math.cos(i) * 5, Math.sin(i) * 3, 5, 2.6, '#f1b4b8', i);
        oval(ctx, 0, -1, 2.4, 2, '#f3d172');
        return;
    }
    if (name === 'Old Bottle') {
        ctx.rotate(-.35);
        ctx.fillStyle = '#92ccbc';
        ctx.beginPath();
        ctx.roundRect(-6, -4, 12, 16, 4);
        ctx.fill();
        ctx.fillRect(-2, -11, 4, 8);
        ctx.fillStyle = '#d5a66e';
        ctx.fillRect(-3, -13, 6, 4);
        ctx.fillStyle = '#f1d8ad';
        ctx.fillRect(-5, 1, 10, 4);
        return;
    }
    if (name === 'Smooth Pebble' || name === 'Seashell') {
        oval(ctx, 0, 0, 10, 6, name === 'Seashell' ? '#f3d4ab' : '#b5b5a2', -.28);
        oval(ctx, -2, -2, 5, 2.5, '#f9e5bfac', -.28);
        return;
    }
    if (name === 'Driftwood') {
        ctx.rotate(-.22);
        ctx.fillStyle = '#b98357';
        ctx.beginPath();
        ctx.roundRect(-11, -4, 22, 8, 4);
        ctx.fill();
        oval(ctx, 8, 0, 3.5, 3.2, '#e2b27d');
        return;
    }
    const rare = name === 'Golden Koi Scale';
    ctx.fillStyle = rare ? '#f9d381' : '#9de0d7';
    ctx.strokeStyle = '#e1f6d9';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-9, -5);
    ctx.lineTo(4, -8);
    ctx.lineTo(9, -3);
    ctx.lineTo(5, 7);
    ctx.lineTo(-5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-5, -3);
    ctx.lineTo(2, -5);
    ctx.lineTo(3, 4);
    ctx.stroke();
}
// ---------- Main Engine ----------
export class DriftlineGame {
    canvas;
    ctx;
    terrain = document.createElement('canvas');
    wake = [];
    audio = new CozyAudio();
    raf = 0;
    running = false;
    // Viewport
    w = 0;
    h = 0;
    riverLeft = 0;
    riverRight = 0;
    // Player
    playerX = 0;
    playerY = 0;
    boatLean = 0;
    paddleUntil = 0;
    paddlePower = 0;
    scrapeUntil = 0;
    targetX = 0;
    targetY = 0;
    bobPhase = 0;
    distance = 0;
    // World
    treasures = [];
    floaters = [];
    lanterns = [];
    fishes = [];
    ripples = [];
    rocks = [];
    flow = DRIFT_SPEED;
    rapid = 0;
    riverSeed = Math.floor(Math.random() * 100000);
    rng = mulberry32(this.riverSeed);
    worldOffset = 0;
    current = 0;
    currentTarget = 0;
    nextCurrent = Date.now() + 5000;
    journal = document.getElementById('hud-current');
    // Fishing
    fishing = false;
    fishingSpot = null;
    hookedFish = null;
    // Festival
    festivalActive = false;
    festivalStartTime = 0;
    nextFestivalTime = Date.now() + FESTIVAL_INTERVAL;
    // Collection
    collection = new Map();
    totalTreasures = 0;
    // Input
    keys = new Set();
    mouseX = 0;
    mouseY = 0;
    mouseDown = false;
    // HUD
    hudDistance;
    hudTreasures;
    festivalBanner;
    festivalTimer;
    driftFeed;
    constructor(config) {
        this.canvas = config.canvas;
        this.ctx = this.canvas.getContext('2d');
        // HUD refs
        this.hudDistance = document.getElementById('hud-distance');
        this.hudTreasures = document.getElementById('hud-treasures');
        this.festivalBanner = document.getElementById('festival-banner');
        this.festivalTimer = document.getElementById('festival-timer');
        this.driftFeed = document.getElementById('drift-feed');
        try {
            const saved = JSON.parse(localStorage.getItem('drift-liner-collection') || '{}');
            for (const { name } of TREASURE_TYPES) {
                const count = saved?.[name];
                if (Number.isSafeInteger(count) && count > 0) {
                    this.collection.set(name, count);
                    this.totalTreasures += count;
                }
            }
        }
        catch {
            // The river still works in a browser without local storage.
        }
        this.resize();
        this.bindEvents();
        this.spawnInitialWorld();
    }
    // ---------- Setup ----------
    resize() {
        this.w = this.canvas.clientWidth || window.innerWidth;
        this.h = this.canvas.clientHeight || window.innerHeight;
        const ratio = Math.min(2, devicePixelRatio || 1);
        this.canvas.width = this.w * ratio;
        this.canvas.height = this.h * ratio;
        this.ctx.scale(ratio, ratio);
        this.terrain.width = Math.ceil(this.w);
        this.terrain.height = Math.ceil(this.h);
        this.wake.length = 0;
        this.riverLeft = this.w * BANK_WIDTH_RATIO;
        this.riverRight = this.w * (1 - BANK_WIDTH_RATIO);
        for (const rock of this.rocks)
            rock.x = Math.max(this.riverLeft + 22, Math.min(this.riverRight - 22, rock.x));
        if (this.playerX === 0) {
            this.playerX = this.w / 2;
            this.playerY = this.h * 0.6;
            this.targetX = this.playerX;
            this.targetY = this.playerY;
        }
        this.playerX = Math.max(this.riverLeft + 19, Math.min(this.riverRight - 19, this.playerX));
        this.playerY = Math.max(115, Math.min(this.h - 85, this.playerY));
    }
    bindEvents() {
        window.addEventListener('resize', () => this.resize());
        // Keyboard
        window.addEventListener('keydown', (e) => {
            if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter'))
                return;
            if (e.code.startsWith('Arrow') || e.code === 'Space')
                e.preventDefault();
            this.keys.add(e.code);
            if (e.repeat)
                return;
            if (e.code === 'Space')
                this.paddle();
            if (e.code === 'KeyF')
                this.toggleFishing();
            if (e.code === 'KeyC')
                this.wave();
            if (e.code === 'KeyL')
                this.releaseLantern();
            if (e.code === 'KeyM')
                this.toggleMute();
            if (e.code === 'KeyI')
                this.toggleCollection();
        });
        window.addEventListener('keyup', (e) => this.keys.delete(e.code));
        const point = (event) => {
            const rect = this.canvas.getBoundingClientRect();
            const horizon = this.h * .10;
            const projected = Math.max(0, Math.min(1, (event.clientY - rect.top - horizon) / (this.h - horizon)));
            this.mouseY = this.h * (1.9 * projected / (1 + .9 * projected));
            const scale = this.depthScale(this.mouseY);
            this.mouseX = this.w / 2 + (event.clientX - rect.left - this.w / 2) / scale;
        };
        let pointer = null;
        this.canvas.addEventListener('pointerdown', event => {
            if (pointer !== null)
                return;
            pointer = event.pointerId;
            point(event);
            this.mouseDown = true;
            this.canvas.setPointerCapture(pointer);
        });
        this.canvas.addEventListener('pointermove', event => { if (event.pointerId === pointer)
            point(event); });
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
            this.canvas.addEventListener(type, event => {
                if (event.pointerId === pointer) {
                    pointer = null;
                    this.mouseDown = false;
                }
            });
        }
        window.addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; });
        document.getElementById('btn-paddle')?.addEventListener('click', () => this.paddle());
        // Buttons
        document.getElementById('btn-fish')?.addEventListener('click', () => this.toggleFishing());
        document.getElementById('btn-chat')?.addEventListener('click', () => this.wave());
        document.getElementById('btn-lantern')?.addEventListener('click', () => this.releaseLantern());
        document.getElementById('btn-mute')?.addEventListener('click', () => this.toggleMute());
        document.getElementById('btn-collection')?.addEventListener('click', () => this.toggleCollection());
        document.getElementById('btn-close-collection')?.addEventListener('click', () => this.toggleCollection());
        document.getElementById('btn-close-sandcastle')?.addEventListener('click', () => this.toggleSandcastle());
        // First interaction = init audio
        window.addEventListener('pointerdown', () => this.audio.init(), { once: true });
    }
    spawnInitialWorld() {
        // Spawn treasures
        for (let i = 0; i < 15; i++) {
            this.spawnTreasure();
        }
        const first = this.treasures[0];
        first.x = this.w * .5 + 18;
        first.y = this.h * .6 - 188;
        this.rocks.push({ x: this.riverLeft + (this.riverRight - this.riverLeft) * .23, y: this.h * .6 - 330, r: 20, tilt: .42 });
        this.rocks.push({ x: this.riverLeft + (this.riverRight - this.riverLeft) * .77, y: this.h * .6 - 755, r: 28, tilt: .06 });
        // Spawn floaters
        for (let i = 0; i < 4; i++) {
            this.spawnFloater();
        }
        // Spawn fish
        for (let i = 0; i < 6; i++) {
            this.spawnFish();
        }
    }
    spawnTreasure() {
        const rand = this.rng();
        let cumulative = 0;
        let selected = TREASURE_TYPES[0];
        for (const t of TREASURE_TYPES) {
            cumulative += t.weight;
            if (rand * 100 <= cumulative) {
                selected = t;
                break;
            }
        }
        this.treasures.push({
            id: Math.random().toString(36).slice(2),
            name: selected.name,
            icon: selected.icon,
            rarity: selected.rarity,
            x: this.riverLeft + 30 + this.rng() * (this.riverRight - this.riverLeft - 60),
            y: -50 - this.rng() * 300,
            collected: false,
            bobPhase: this.rng() * Math.PI * 2,
        });
    }
    spawnFloater() {
        const side = this.rng() > 0.5 ? 1 : -1;
        this.floaters.push({
            id: Math.random().toString(36).slice(2),
            name: FLOATER_NAMES[Math.floor(this.rng() * FLOATER_NAMES.length)],
            x: side > 0 ? this.riverRight - 47 : this.riverLeft + 47,
            y: -100 - this.rng() * 400,
            hue: Math.floor(this.rng() * 360),
            vx: (this.rng() - 0.5) * 0.3,
            vy: DRIFT_SPEED * (0.8 + this.rng() * 0.4),
            lastWave: 0,
        });
    }
    spawnFish() {
        this.fishes.push({
            x: this.riverLeft + 20 + this.rng() * (this.riverRight - this.riverLeft - 40),
            y: this.h + 50 + this.rng() * 200,
            depth: 0.3 + this.rng() * 0.7,
            speed: 0.5 + this.rng() * 1,
            direction: this.rng() > 0.5 ? 1 : -1,
            hue: 160 + this.rng() * 80,
            size: 6 + this.rng() * 10,
            hooked: false,
        });
    }
    // ---------- Public Actions ----------
    start() {
        this.running = true;
        document.getElementById('loading')?.classList.add('hidden');
        this.loop();
    }
    stop() {
        this.running = false;
        cancelAnimationFrame(this.raf);
    }
    // ---------- Game Actions ----------
    paddle() {
        this.paddleUntil = Date.now() + 1550;
        if (this.fishing)
            this.toggleFishing();
        this.audio.splash();
    }
    toggleFishing() {
        if (this.fishing) {
            this.fishing = false;
            this.fishingSpot = null;
            this.hookedFish = null;
            this.addFeed('You reel in your line.');
        }
        else {
            this.fishing = true;
            this.fishingSpot = {
                x: this.playerX,
                y: this.playerY - 40,
                startTime: Date.now(),
            };
            this.addFeed('You cast a line and ease into the current.');
            this.audio.splash();
        }
    }
    wave() {
        this.addFeed('You wave at the river 👋');
        this.audio.pluck(440, 0.2, 'sine', 0.06);
        // Nearby floaters wave back
        this.floaters.forEach(f => {
            const dist = Math.hypot(f.x - this.playerX, f.y - this.playerY);
            if (dist < 200 && Date.now() - f.lastWave > 5000) {
                f.lastWave = Date.now();
                setTimeout(() => {
                    this.addFeed(`${f.name} ${WAVE_MESSAGES[Math.floor(Math.random() * WAVE_MESSAGES.length)]}`);
                }, 500 + Math.random() * 1500);
            }
        });
    }
    releaseLantern() {
        const lantern = {
            x: this.playerX,
            y: this.playerY - 20,
            vx: (Math.random() - 0.5) * 0.3,
            vy: -0.8 - Math.random() * 0.5,
            hue: 30 + Math.random() * 20,
            life: 1,
            maxLife: 400 + Math.random() * 200,
            size: 8 + Math.random() * 6,
        };
        this.lanterns.push(lantern);
        this.audio.lanternRelease();
        this.addFeed('You release a lantern 🏮');
        // During festival, lanterns are extra bright
        if (this.festivalActive) {
            lantern.size *= 1.5;
            lantern.maxLife *= 1.5;
        }
    }
    toggleMute() {
        const muted = this.audio.toggleMute();
        const btn = document.getElementById('btn-mute');
        if (btn)
            btn.textContent = muted ? '🔇' : '🔊';
    }
    toggleCollection() {
        const panel = document.getElementById('collection-panel');
        if (!panel)
            return;
        const isHidden = panel.classList.contains('hidden');
        if (isHidden) {
            this.renderCollection();
            panel.classList.remove('hidden');
        }
        else {
            panel.classList.add('hidden');
        }
    }
    toggleSandcastle() {
        const panel = document.getElementById('sandcastle-panel');
        if (!panel)
            return;
        panel.classList.toggle('hidden');
    }
    renderCollection() {
        const grid = document.getElementById('collection-grid');
        if (!grid)
            return;
        grid.innerHTML = '';
        TREASURE_TYPES.forEach(t => {
            const count = this.collection.get(t.name) || 0;
            const div = document.createElement('div');
            div.className = 'collection-item' + (count === 0 ? ' empty' : '');
            div.innerHTML = `${t.icon}<span>${t.name}${count > 0 ? ` ×${count}` : ''}</span>`;
            grid.appendChild(div);
        });
    }
    addFeed(text) {
        const item = document.createElement('div');
        item.className = 'feed-item';
        item.textContent = text;
        this.driftFeed.appendChild(item);
        setTimeout(() => item.remove(), 5000);
        // Keep max 4 items
        while (this.driftFeed.children.length > 4) {
            this.driftFeed.firstChild?.remove();
        }
    }
    // ---------- Update Loop ----------
    lastFrame = 0;
    remainder = 0;
    loop = (now = performance.now()) => {
        if (!this.running)
            return;
        this.remainder += Math.min(75, this.lastFrame ? now - this.lastFrame : 1000 / 60);
        this.lastFrame = now;
        while (this.remainder >= 1000 / 60) {
            this.update();
            this.remainder -= 1000 / 60;
        }
        this.render();
        this.raf = requestAnimationFrame(this.loop);
    };
    update() {
        const now = Date.now();
        // Player movement — gentle drift toward target
        if (this.mouseDown) {
            this.targetX = this.mouseX - this.bend(this.mouseY);
            this.targetY = this.mouseY;
        }
        // Keyboard nudge
        const nudgeSpeed = 4.4;
        if (this.keys.has('ArrowLeft') || this.keys.has('KeyA'))
            this.targetX -= nudgeSpeed;
        if (this.keys.has('ArrowRight') || this.keys.has('KeyD'))
            this.targetX += nudgeSpeed;
        if (this.keys.has('ArrowUp') || this.keys.has('KeyW'))
            this.targetY -= nudgeSpeed;
        if (this.keys.has('ArrowDown') || this.keys.has('KeyS'))
            this.targetY += nudgeSpeed;
        // Clamp to river
        this.targetX = Math.max(this.riverLeft + 20, Math.min(this.riverRight - 20, this.targetX));
        this.targetY = Math.max(Math.min(112, this.h * .3), Math.min(this.h - 85, this.targetY));
        if (now >= this.nextCurrent) {
            const swing = this.rng() - .5;
            this.currentTarget = Math.abs(swing) < .14 ? 0 : swing * 1.6;
            this.nextCurrent = now + 4700 + this.rng() * 6400;
        }
        this.current += (this.currentTarget - this.current) * .027;
        const surge = Math.max(0, Math.sin(this.worldOffset / 500 - .52)) ** 2;
        this.rapid += (surge - this.rapid) * .015;
        const paddling = (this.keys.has('Space') || now < this.paddleUntil) && !this.fishing;
        this.paddlePower += ((paddling ? 1 : 0) - this.paddlePower) * .10;
        this.boatLean += (Math.max(-.5, Math.min(.5, (this.targetX - this.playerX) * .021 + this.current * .1)) - this.boatLean) * .19;
        this.playerX = Math.max(this.riverLeft + 17, Math.min(this.riverRight - 17, this.playerX + (this.targetX - this.playerX) * .093 + this.current * 1.25));
        this.playerY += (this.targetY - this.playerY) * .081;
        this.bobPhase += .07 + this.paddlePower * .13;
        const bobY = Math.sin(this.bobPhase) * 2;
        const base = DRIFT_SPEED + this.rapid * 1.65 + this.paddlePower * 1.95;
        const targetFlow = this.fishing ? .72 : now < this.scrapeUntil ? base * .53 : base;
        this.flow += (targetFlow - this.flow) * .11;
        const flow = this.flow;
        this.distance += flow * .095;
        this.worldOffset += flow;
        const tail = this.wake[this.wake.length - 1];
        if (!tail || this.worldOffset - tail.offset > 6) {
            this.wake.push({ x: this.playerX, y: this.playerY, offset: this.worldOffset, power: this.paddlePower });
            if (this.wake.length > 34)
                this.wake.shift();
        }
        if (this.journal) {
            this.journal.textContent = this.fishing ? 'Fishing pool' : paddling ? 'Paddling' : this.rapid > .45 ? 'Rapids' : 'Flowing';
            document.getElementById('hud-flow-rate').textContent = (flow * .095 * 60).toFixed(0) + ' m/s';
        }
        for (const rock of this.rocks) {
            rock.y += flow;
            const gap = Math.hypot((this.playerX - rock.x) * 1.25, this.playerY - rock.y);
            if (gap < rock.r + 17 && now > this.scrapeUntil) {
                this.scrapeUntil = now + 1020;
                const side = this.playerX >= rock.x ? 1 : -1;
                this.targetX = this.playerX + side * (rock.r + 27);
                this.ripples.push({ x: rock.x, y: rock.y, radius: 8, maxRadius: 40, alpha: .7 });
                this.audio.splash();
            }
        }
        this.rocks = this.rocks.filter(rock => rock.y < this.h + 65);
        while (this.rocks.length < 3) {
            const side = this.rng() > .5 ? .24 : .77;
            const x = this.riverLeft + (this.riverRight - this.riverLeft) * side;
            this.rocks.push({ x, y: Math.min(-80, ...this.rocks.map(r => r.y)) - 390 - this.rng() * 190, r: 15 + this.rng() * 15, tilt: this.rng() });
        }
        // Treasures drift down (river flows toward player)
        this.treasures.forEach(t => {
            t.y += flow;
            t.bobPhase += 0.02;
            // Check collection
            if (!t.collected) {
                const dist = Math.hypot(t.x - this.playerX, t.y - (this.playerY + bobY));
                if (dist < 35) {
                    t.collected = true;
                    this.totalTreasures++;
                    this.collection.set(t.name, (this.collection.get(t.name) || 0) + 1);
                    try {
                        localStorage.setItem('drift-liner-collection', JSON.stringify(Object.fromEntries(this.collection)));
                    }
                    catch {
                        // Keep this session's collection when persistence is unavailable.
                    }
                    this.audio.collect();
                    this.addFeed(`Found ${t.icon} ${t.name}!`);
                    this.ripples.push({
                        x: t.x, y: t.y, radius: 5, maxRadius: 40, alpha: 0.6,
                    });
                }
            }
        });
        this.treasures = this.treasures.filter(t => t.y < this.h + 50 && !t.collected);
        // Respawn
        while (this.treasures.length < 12)
            this.spawnTreasure();
        // Floaters drift
        this.floaters.forEach(f => {
            f.y += flow * .77 + f.vy * .12;
            f.x = Math.max(this.riverLeft + 24, Math.min(this.riverRight - 24, f.x + f.vx + Math.sin(f.y * .01) * .3));
            // Occasionally say something
            if (Math.random() < 0.00025) {
                this.addFeed(`${f.name} ${WAVE_MESSAGES[Math.floor(Math.random() * WAVE_MESSAGES.length)]}`);
            }
        });
        this.floaters = this.floaters.filter(f => f.y < this.h + 100);
        while (this.floaters.length < 3)
            this.spawnFloater();
        if (this.fishingSpot && this.fishing && Math.random() < .027 && this.fishes.length < 9) {
            this.spawnFish();
            const fish = this.fishes.at(-1);
            fish.x = this.fishingSpot.x + (this.rng() < .5 ? -1 : 1) * 44;
            fish.direction = fish.x < this.fishingSpot.x ? 1 : -1;
            fish.y = this.fishingSpot.y + this.rng() * 10;
        }
        // Fish swim
        this.fishes.forEach(f => {
            f.x += f.speed * f.direction;
            f.y -= 0.15; // slight upward drift
            if (f.x < this.riverLeft + 10 || f.x > this.riverRight - 10) {
                f.direction *= -1;
            }
            // Fishing logic
            if (this.fishing && this.fishingSpot && !this.hookedFish) {
                const dist = Math.hypot(f.x - this.fishingSpot.x, f.y - this.fishingSpot.y);
                if (dist < 37 && Math.random() < 0.023) {
                    this.hookedFish = f;
                    f.hooked = true;
                    this.audio.fishBite();
                    this.addFeed('Something tugged the line!');
                }
            }
        });
        // Handle hooked fish
        if (this.hookedFish && this.fishingSpot) {
            this.hookedFish.x += (this.fishingSpot.x - this.hookedFish.x) * 0.1;
            this.hookedFish.y += (this.fishingSpot.y - this.hookedFish.y) * 0.1;
            // Reel in after delay
            if (Date.now() - this.fishingSpot.startTime > 2000) {
                this.audio.fishCatch();
                this.addFeed(`Caught a shimmering fish! 🐟`);
                this.totalTreasures += 3;
                this.fishes = this.fishes.filter(f => f !== this.hookedFish);
                this.hookedFish = null;
                this.fishing = false;
                this.fishingSpot = null;
                this.spawnFish();
            }
        }
        // Fishing spot timeout
        if (this.fishingSpot && Date.now() - this.fishingSpot.startTime > FISHING_SPOT_DURATION) {
            this.fishing = false;
            this.fishingSpot = null;
            this.addFeed('The fish aren\'t biting right now.');
        }
        this.fishes = this.fishes.filter(f => f.y > -50);
        while (this.fishes.length < 5)
            this.spawnFish();
        // Lanterns rise
        this.lanterns.forEach(l => {
            l.y += l.vy;
            l.x += l.vx + Math.sin(l.y * 0.02) * 0.3;
            l.life -= 1 / l.maxLife;
        });
        this.lanterns = this.lanterns.filter(l => l.life > 0 && l.y > -100);
        // Ripples expand
        this.ripples.forEach(r => {
            r.y += flow * .24;
            r.radius += 1.5;
            r.alpha *= 0.96;
        });
        this.ripples = this.ripples.filter(r => r.alpha > 0.01);
        // Festival logic
        if (!this.festivalActive && now >= this.nextFestivalTime) {
            this.festivalActive = true;
            this.festivalStartTime = now;
            this.audio.festivalChime();
            this.addFeed('🏮 The Lantern Festival begins! Release lanterns together!');
            this.festivalBanner.style.display = 'flex';
        }
        if (this.festivalActive) {
            const elapsed = now - this.festivalStartTime;
            const remaining = Math.max(0, FESTIVAL_DURATION - elapsed);
            const mins = Math.floor(remaining / 60000);
            const secs = Math.floor((remaining % 60000) / 1000);
            this.festivalTimer.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
            // Auto-release lanterns during festival
            if (Math.random() < 0.02) {
                this.releaseLantern();
            }
            if (elapsed >= FESTIVAL_DURATION) {
                this.festivalActive = false;
                this.nextFestivalTime = now + FESTIVAL_INTERVAL;
                this.festivalBanner.style.display = 'none';
                this.addFeed('The festival winds down. The river glows softly.');
            }
        }
        // HUD update
        this.hudDistance.textContent = `${Math.floor(this.distance)}m`;
        this.hudTreasures.textContent = String(this.totalTreasures);
    }
    bend(y) {
        const phase = (this.worldOffset - y) / 185;
        return this.w * .235 * (Math.sin(phase) * .77 + Math.sin(phase * .57 + .7) * .23);
    }
    depthScale(y) { return .48 + .66 * Math.max(0, Math.min(1, y / this.h)); }
    projectedY(y) {
        const t = y / this.h;
        return this.h * (.10 + .90 * t / (1.9 - .9 * t));
    }
    // ---------- Render ----------
    render() {
        const ctx = this.terrain.getContext('2d');
        const out = this.ctx;
        const land = ctx.createLinearGradient(0, 0, this.w, this.h);
        land.addColorStop(0, '#456b4e');
        land.addColorStop(.55, '#315a49');
        land.addColorStop(1, '#447350');
        ctx.fillStyle = land;
        ctx.fillRect(0, 0, this.w, this.h);
        const groundHeight = this.h + 110;
        for (let i = 0; i < 144; i++) {
            const y = (((i * 63 + this.worldOffset) % groundHeight + groundHeight) % groundHeight) - 50;
            const left = i % 2 === 0, side = left ? this.riverLeft : this.riverRight;
            const space = 16 + (i * 49 % Math.max(18, this.w * .21));
            const x = side + this.bend(y) + (left ? -1 : 1) * space;
            const color = ['#638461', '#7d986a', '#456b58', '#8ba374', '#3c5d50'][i % 5];
            if (i % 5 === 0) {
                oval(ctx, x + 7, y + 12, 22 + i % 10, 12, '#1f40405b');
                oval(ctx, x, y, 21 + i % 12, 15, color);
                oval(ctx, x - 5, y - 6, 14, 10, '#78935e');
                oval(ctx, x - 8, y - 8, 7, 4, '#9aab70');
            }
            else if (i % 3 === 0) {
                oval(ctx, x, y, 4 + i % 7, 2 + i % 4, '#beb183a5', -.22);
                oval(ctx, x - 1, y - 1, 3 + i % 5, 1.4, '#e0c999a5');
            }
            else {
                ctx.strokeStyle = color;
                ctx.lineWidth = 1.5;
                for (let j = -1; j < 2; j++) {
                    ctx.beginPath();
                    ctx.moveTo(x, y + 4);
                    ctx.quadraticCurveTo(x + j * 2, y - 3, x + j * 5, y - 12 - i % 7);
                    ctx.stroke();
                }
            }
        }
        ctx.save();
        ctx.beginPath();
        for (let y = -4; y <= this.h + 10; y += 10)
            ctx.lineTo(this.riverLeft + this.bend(y), y);
        for (let y = Math.ceil(this.h / 10) * 10 + 4; y >= -4; y -= 10)
            ctx.lineTo(this.riverRight + this.bend(y), y);
        ctx.closePath();
        ctx.strokeStyle = '#8d9f74';
        ctx.lineWidth = 14;
        ctx.stroke();
        ctx.strokeStyle = '#bcb08c';
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.clip();
        const riverGrad = ctx.createLinearGradient(this.riverLeft, 0, this.riverRight, 0);
        const twilight = this.festivalActive;
        riverGrad.addColorStop(0, twilight ? '#32737d' : '#6caa9c');
        riverGrad.addColorStop(.2, twilight ? '#2a697a' : '#258d91');
        riverGrad.addColorStop(.47, twilight ? '#204d65' : '#147589');
        riverGrad.addColorStop(.73, twilight ? '#295e70' : '#218996');
        riverGrad.addColorStop(1, twilight ? '#367e82' : '#80bcba');
        ctx.fillStyle = riverGrad;
        ctx.fillRect(0, 0, this.w, this.h);
        const run = this.riverRight - this.riverLeft;
        for (let i = 0; i < 210; i++) {
            const y = ((i * 81.7 + this.worldOffset * (.82 + (i % 4) * .16)) % (this.h + 116)) - 58;
            const u = (i * 59.1 % run) + this.riverLeft;
            const x = u + this.bend(y) + Math.sin(y / 33 + i) * 3;
            const length = 4 + (i % 8) * 1.9 + this.flow * 2.6;
            const end = y + length;
            ctx.strokeStyle = i % 13 === 0 ? '#dcf4cf9c' : i % 3 === 0 ? '#c0e8c963' : '#9fdbc149';
            ctx.lineWidth = i % 13 === 0 ? 1.8 : .83;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.quadraticCurveTo(x + (i % 3 - 1) * 2, y + length * .65, u + this.bend(end) + 1, end);
            ctx.stroke();
        }
        for (let y = -20; y < this.h + 25; y += 42) {
            const yy = y + (this.worldOffset % 42);
            for (const side of [-1, 1]) {
                const x = (side < 0 ? this.riverLeft + 3 : this.riverRight - 3) + this.bend(yy);
                ctx.strokeStyle = '#d7ead18a';
                ctx.lineWidth = 1.35;
                ctx.beginPath();
                ctx.moveTo(x, yy - 8);
                ctx.quadraticCurveTo(x - side * 4, yy + 1, x, yy + 10);
                ctx.stroke();
            }
        }
        for (const rock of this.rocks) {
            const x = rock.x + this.bend(rock.y), y = rock.y, r = rock.r;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rock.tilt - .45);
            oval(ctx, 3, 5, r * 1.15, r * .72, '#143c4d7e');
            ctx.fillStyle = '#778c84';
            ctx.strokeStyle = '#aac2b2';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(-r, r * .12);
            ctx.lineTo(-r * .65, -r * .53);
            ctx.lineTo(r * .27, -r * .72);
            ctx.lineTo(r * .91, -r * .28);
            ctx.lineTo(r * .83, r * .29);
            ctx.lineTo(r * .05, r * .54);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            oval(ctx, -r * .22, -r * .21, r * .61, r * .39, '#97a99a', -.26);
            oval(ctx, -r * .37, -r * .3, r * .37, r * .22, '#b5bda1', -.27);
            for (let i = 0; i < 3; i++) {
                ctx.strokeStyle = '#d6f2d77c';
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.ellipse(1, 4 + i * 3, r + i * 4, r * .52 + i * 3, 0, 0, Math.PI * .84);
                ctx.stroke();
            }
            ctx.restore();
        }
        // Ripples
        this.ripples.forEach(r => {
            ctx.beginPath();
            ctx.arc(r.x + this.bend(r.y), r.y, r.radius, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(255,255,255,${r.alpha * 0.3})`;
            ctx.lineWidth = 1.5;
            ctx.stroke();
        });
        // Fish (underwater, semi-transparent)
        this.fishes.forEach(f => {
            ctx.save();
            ctx.globalAlpha = 0.4 * f.depth;
            ctx.translate(f.x + this.bend(f.y), f.y);
            ctx.scale(f.direction, 1);
            ctx.fillStyle = `hsl(${f.hue}, 60%, 55%)`;
            // Simple fish shape
            ctx.beginPath();
            ctx.ellipse(0, 0, f.size, f.size * 0.4, 0, 0, Math.PI * 2);
            ctx.fill();
            // Tail
            ctx.beginPath();
            ctx.moveTo(-f.size, 0);
            ctx.lineTo(-f.size - 5, -4);
            ctx.lineTo(-f.size - 5, 4);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        });
        // Treasures
        this.treasures.forEach(t => {
            const bobY = Math.sin(t.bobPhase) * 4;
            ctx.save();
            ctx.translate(t.x + this.bend(t.y + bobY), t.y + bobY);
            // Glow for rare items
            if (t.rarity === 'rare' || t.rarity === 'legendary') {
                const glowSize = t.rarity === 'legendary' ? 25 : 18;
                const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, glowSize);
                glow.addColorStop(0, t.rarity === 'legendary' ? 'rgba(255,215,0,0.4)' : 'rgba(100,200,255,0.3)');
                glow.addColorStop(1, 'transparent');
                ctx.fillStyle = glow;
                ctx.fillRect(-glowSize, -glowSize, glowSize * 2, glowSize * 2);
            }
            keepsake(ctx, t.name);
            ctx.restore();
        });
        // Wake originates at previous stern positions and widens as it drifts.
        for (const side of [-1, 1]) {
            for (let i = 1; i < this.wake.length; i++) {
                const a = this.wake[i - 1], b = this.wake[i];
                const from = this.worldOffset - a.offset, to = this.worldOffset - b.offset;
                const alpha = Math.max(0, 1 - from / 210) * (.33 + b.power * .37);
                if (alpha <= 0)
                    continue;
                const ay = a.y + from + 25, by = b.y + to + 25;
                ctx.strokeStyle = `rgba(216,252,239,${alpha})`;
                ctx.lineWidth = 1.5 + b.power;
                ctx.beginPath();
                ctx.moveTo(a.x + this.bend(ay) + side * (6 + from * .11), ay);
                ctx.lineTo(b.x + this.bend(by) + side * (6 + to * .11), by);
                ctx.stroke();
            }
        }
        // Fishing line
        if (this.fishing && this.fishingSpot) {
            ctx.strokeStyle = 'rgba(240,230,211,0.5)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(this.playerX + this.bend(this.playerY), this.playerY - 15);
            ctx.lineTo(this.fishingSpot.x + this.bend(this.fishingSpot.y), this.fishingSpot.y);
            ctx.stroke();
            // Bobber
            ctx.beginPath();
            ctx.arc(this.fishingSpot.x + this.bend(this.fishingSpot.y), this.fishingSpot.y, 4, 0, Math.PI * 2);
            ctx.fillStyle = '#d4a853';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(this.fishingSpot.x + this.bend(this.fishingSpot.y), this.fishingSpot.y - 2, 2, 0, Math.PI * 2);
            ctx.fillStyle = '#f0e6d3';
            ctx.fill();
        }
        // Passing paddlers are local characters.
        this.floaters.forEach(f => {
            ctx.save();
            ctx.translate(f.x + this.bend(f.y), f.y);
            ctx.scale(.56, .56);
            ctx.rotate(Math.sin(f.y * .017) * .17);
            canoe(ctx, f.y * .1, .32, 'hsl(' + f.hue + ' 33% 53%)');
            ctx.font = '700 16px system-ui';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fff3d7';
            ctx.fillText(f.name, 0, -58);
            ctx.restore();
        });
        // Lanterns
        this.lanterns.forEach(l => {
            ctx.save();
            ctx.globalAlpha = Math.min(1, l.life * 2);
            // Glow
            const glow = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.size * 3);
            glow.addColorStop(0, `hsla(${l.hue}, 80%, 65%, 0.4)`);
            glow.addColorStop(1, 'transparent');
            ctx.fillStyle = glow;
            ctx.fillRect(l.x - l.size * 3, l.y - l.size * 3, l.size * 6, l.size * 6);
            // Lantern body
            ctx.beginPath();
            ctx.ellipse(l.x, l.y, l.size * 0.7, l.size, 0, 0, Math.PI * 2);
            ctx.fillStyle = `hsla(${l.hue}, 85%, 70%, 0.9)`;
            ctx.fill();
            // Top and bottom caps
            ctx.fillStyle = `hsl(${l.hue}, 60%, 40%)`;
            ctx.fillRect(l.x - l.size * 0.4, l.y - l.size - 2, l.size * 0.8, 3);
            ctx.fillRect(l.x - l.size * 0.4, l.y + l.size - 1, l.size * 0.8, 3);
            ctx.restore();
        });
        ctx.restore();
        // Festival overlay
        if (this.festivalActive) {
            ctx.fillStyle = 'rgba(212, 168, 83, 0.03)';
            ctx.fillRect(0, 0, this.w, this.h);
        }
        // Vignette
        const vignette = ctx.createRadialGradient(this.w / 2, this.h / 2, this.h * 0.3, this.w / 2, this.h / 2, this.h * 0.8);
        vignette.addColorStop(0, 'transparent');
        vignette.addColorStop(1, 'rgba(10, 25, 35, 0.4)');
        ctx.fillStyle = vignette;
        ctx.fillRect(0, 0, this.w, this.h);
        const sky = out.createLinearGradient(0, 0, 0, this.h * .22);
        sky.addColorStop(0, '#749eab');
        sky.addColorStop(1, '#c9ddbb');
        out.fillStyle = sky;
        out.fillRect(0, 0, this.w, this.h);
        const horizon = this.projectedY(0);
        out.fillStyle = '#739d85';
        out.beginPath();
        out.moveTo(0,horizon);
        for(let x=0;x<=this.w+35;x+=35){
            const ridge = Math.sin(x*.010+this.worldOffset*.00018)*.62+Math.sin(x*.024+1)*.38;
            out.lineTo(x,horizon-12-(ridge+1)*32);
        }
        out.lineTo(this.w,horizon+4);
        out.lineTo(0,horizon+4);
        out.closePath();
        out.fill();
        const distanceLand = out.createLinearGradient(0,horizon,0,this.h);
        distanceLand.addColorStop(0,'#466b4d');
        distanceLand.addColorStop(.5,'#315a49');
        distanceLand.addColorStop(1,'#426c4d');
        out.fillStyle=distanceLand;
        out.fillRect(0,horizon,this.w,this.h-horizon);
        for (let y = 0; y < this.h; y += 3) {
            const bottom = Math.min(this.h, y + 3);
            const width = this.w * this.depthScale((y + bottom) / 2);
            const top = this.projectedY(y);
            out.drawImage(this.terrain, 0, y, this.w, bottom - y, (this.w - width) / 2, top, width, this.projectedY(bottom) - top + .7);
        }
        const py = this.playerY;
        const depth = this.depthScale(py);
        const boat = this.w / 2 + (this.playerX + this.bend(py) - this.w / 2) * depth;
        out.save();
        out.translate(boat,this.projectedY(py) + Math.sin(this.bobPhase)*1.5);
        out.rotate(this.boatLean + Math.sin(this.bobPhase*.7)*.048);
        const boatScale = Math.min(1.05,this.w/390) * depth;
        out.scale(boatScale,boatScale*.83);
        canoe(out,this.bobPhase,Math.min(1,(this.flow-1)*.27));
        out.restore();
        // Raised bank trees use the same depth as their roots, with vertical trunks and canopies.
        const spacing = 47;
        for (let y = this.worldOffset % spacing - spacing; y < this.h + 35; y += spacing) {
            if (y < 0) continue;
            const depth = this.depthScale(y), foot = this.projectedY(y);
            const seed = (y-this.worldOffset)*.061;
            for (const side of [-1, 1]) for (let row=1; row>=0; row--) {
                const bank = side < 0 ? this.riverLeft : this.riverRight;
                const root = this.w / 2 + (bank + this.bend(y) + side * (19 + row*53 + 15*Math.sin(seed+side+row)) - this.w / 2) * depth;
                const height = (61 + row*18 + 24 * Math.cos(seed*1.6 + side*2.7 + row)) * depth;
                oval(out, root + 8 * depth, foot + 2, 22 * depth, 7 * depth, '#133b346b');
                out.fillStyle = '#594435';
                out.fillRect(root - 2.4 * depth, foot - height * .64, 4.8 * depth, height * .64);
                if (Math.sin(seed*.83 + row + side) > .3) {
                    for(let tier=0;tier<3;tier++){
                        const y=foot-height*(.28+tier*.22), r=depth*(25-tier*4);
                        out.beginPath();
                        out.moveTo(root-r,y);
                        out.quadraticCurveTo(root-r*.45,y-height*.16,root,y-height*.46);
                        out.quadraticCurveTo(root+r*.42,y-height*.16,root+r,y);
                        out.quadraticCurveTo(root,y+height*.09,root-r,y);
                        out.fillStyle=['#235746','#376a4e','#52815f'][tier];out.fill();
                    }
                } else {
                    oval(out, root+3*depth, foot-height*.68, 23*depth, height*.33, '#225549');
                    oval(out, root-7*depth, foot-height*.83, 21*depth, height*.29, '#487a57',-.19);
                    oval(out, root-13*depth, foot-height*.9, 12*depth, height*.18, '#7ba36b',-.25);
                }
            }
        }
    }
}
