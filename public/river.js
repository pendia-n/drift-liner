/**
 * Driftline Game Engine
 * Cozy river drifting — Canvas 2D, no fail states, pure vibes.
 */
// ---------- Constants ----------
const RIVER_WIDTH_RATIO = 0.6;
const BANK_WIDTH_RATIO = 0.2;
const DRIFT_SPEED = 0.35;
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
    'settles deeper into their tube',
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
// ---------- Main Engine ----------
export class DriftlineGame {
    canvas;
    ctx;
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
    playerHue = 200;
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
        this.canvas.width = this.w * devicePixelRatio;
        this.canvas.height = this.h * devicePixelRatio;
        this.ctx.scale(devicePixelRatio, devicePixelRatio);
        this.riverLeft = this.w * BANK_WIDTH_RATIO;
        this.riverRight = this.w * (1 - BANK_WIDTH_RATIO);
        if (this.playerX === 0) {
            this.playerX = this.w / 2;
            this.playerY = this.h * 0.6;
            this.targetX = this.playerX;
            this.targetY = this.playerY;
        }
    }
    bindEvents() {
        window.addEventListener('resize', () => this.resize());
        // Keyboard
        window.addEventListener('keydown', (e) => {
            if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter'))
                return;
            if (e.code.startsWith('Arrow'))
                e.preventDefault();
            this.keys.add(e.code);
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
        // Mouse / touch
        this.canvas.addEventListener('mousemove', (e) => {
            const rect = this.canvas.getBoundingClientRect();
            this.mouseX = e.clientX - rect.left;
            this.mouseY = e.clientY - rect.top;
        });
        this.canvas.addEventListener('mousedown', () => { this.mouseDown = true; });
        window.addEventListener('mouseup', () => { this.mouseDown = false; });
        this.canvas.addEventListener('touchstart', (e) => {
            const rect = this.canvas.getBoundingClientRect();
            this.mouseX = e.touches[0].clientX - rect.left;
            this.mouseY = e.touches[0].clientY - rect.top;
            this.mouseDown = true;
            this.audio.init();
        }, { passive: true });
        this.canvas.addEventListener('touchmove', (e) => {
            const rect = this.canvas.getBoundingClientRect();
            this.mouseX = e.touches[0].clientX - rect.left;
            this.mouseY = e.touches[0].clientY - rect.top;
        }, { passive: true });
        this.canvas.addEventListener('touchend', () => { this.mouseDown = false; });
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
            this.addFeed('You cast a line…');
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
        const nudgeSpeed = 3;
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
        this.targetY = Math.max(60, Math.min(this.h - 60, this.targetY));
        if (now >= this.nextCurrent) {
            const roll = this.rng();
            this.currentTarget = roll < .43 ? 0 : (this.rng() - .5) * (roll > .83 ? 2.4 : 1.15);
            this.nextCurrent = now + 5000 + this.rng() * 10000;
        }
        this.current += (this.currentTarget - this.current) * .018;
        if (this.journal) {
            const current = Math.abs(this.current);
            this.journal.textContent = current < .13 ? 'Calm' : (this.current < 0 ? '←' : '→') + (current > .55 ? ' Swift' : ' Gentle');
        }
        // Smooth follow
        this.playerX = Math.max(this.riverLeft + 15, Math.min(this.riverRight - 15, this.playerX + (this.targetX - this.playerX) * .04 + this.current * .82));
        this.playerY += (this.targetY - this.playerY) * 0.04;
        // Bobbing
        this.bobPhase += 0.03;
        const bobY = Math.sin(this.bobPhase) * 3;
        const bobRot = Math.sin(this.bobPhase * 0.7) * 0.05;
        // Distance (always drifting forward slowly)
        const flow = DRIFT_SPEED + Math.abs(this.current) * .24;
        this.distance += flow * .1;
        this.worldOffset += flow;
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
            f.y += f.vy;
            f.x = Math.max(this.riverLeft + 24, Math.min(this.riverRight - 24, f.x + f.vx + Math.sin(f.y * .01) * .3));
            // Occasionally say something
            if (Math.random() < 0.0005) {
                this.addFeed(`${f.name} ${WAVE_MESSAGES[Math.floor(Math.random() * WAVE_MESSAGES.length)]}`);
            }
        });
        this.floaters = this.floaters.filter(f => f.y < this.h + 100);
        while (this.floaters.length < 3)
            this.spawnFloater();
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
                if (dist < 30 && Math.random() < 0.005) {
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
        const phase = (this.worldOffset - y) / 290;
        return Math.min(42, this.w * .09) * (Math.sin(phase) * .72 + Math.sin(phase * .47 + 1) * .28);
    }
    // ---------- Render ----------
    render() {
        const ctx = this.ctx;
        // Sky gradient
        const skyGrad = ctx.createLinearGradient(0, 0, 0, this.h);
        if (this.festivalActive) {
            skyGrad.addColorStop(0, '#1a1a3a');
            skyGrad.addColorStop(0.5, '#2d2a5a');
            skyGrad.addColorStop(1, '#1a3a4a');
        }
        else {
            skyGrad.addColorStop(0, '#2d5a6b');
            skyGrad.addColorStop(0.5, '#3a7a8a');
            skyGrad.addColorStop(1, '#1a3a4a');
        }
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, this.w, this.h);
        ctx.fillStyle = '#344c36';
        ctx.fillRect(0, 0, this.w, this.h);
        ctx.save();
        ctx.beginPath();
        for (let y = 0; y <= this.h + 10; y += 10)
            ctx.lineTo(this.riverLeft + this.bend(y), y);
        for (let y = Math.ceil(this.h / 10) * 10; y >= 0; y -= 10)
            ctx.lineTo(this.riverRight + this.bend(y), y);
        ctx.closePath();
        ctx.strokeStyle = '#8c9a62';
        ctx.lineWidth = 12;
        ctx.stroke();
        ctx.clip();
        // River
        const riverGrad = ctx.createLinearGradient(this.riverLeft, 0, this.riverRight, 0);
        riverGrad.addColorStop(0, '#244751');
        riverGrad.addColorStop(.19, '#36747c');
        riverGrad.addColorStop(.53, '#26636a');
        riverGrad.addColorStop(.81, '#377d83');
        riverGrad.addColorStop(1, '#1b424a');
        ctx.fillStyle = riverGrad;
        ctx.fillRect(0, 0, this.w, this.h);
        // Water shimmer lines
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 20; i++) {
            const y = ((i * 40 + this.worldOffset * 0.8) % (this.h + 40)) - 20;
            const waveAmp = 5 + Math.abs(this.current) * 10;
            const waveFreq = 0.02;
            ctx.beginPath();
            for (let x = this.riverLeft; x <= this.riverRight; x += 8) {
                const wy = y + Math.sin(x * waveFreq + this.worldOffset * 0.02 + i) * waveAmp;
                if (x === this.riverLeft)
                    ctx.moveTo(x, wy);
                else
                    ctx.lineTo(x, wy);
            }
            ctx.stroke();
        }
        // Ripples
        this.ripples.forEach(r => {
            ctx.beginPath();
            ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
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
            ctx.font = '20px serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(t.icon, 0, 0);
            ctx.restore();
        });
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
        // Floaters (other players / NPCs)
        this.floaters.forEach(f => {
            ctx.save();
            ctx.translate(f.x + this.bend(f.y), f.y);
            // Tube
            ctx.beginPath();
            ctx.arc(0, 0, 18, 0, Math.PI * 2);
            ctx.strokeStyle = `hsl(${f.hue}, 50%, 60%)`;
            ctx.lineWidth = 8;
            ctx.stroke();
            // Inner tube shadow
            ctx.beginPath();
            ctx.arc(0, 0, 12, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(0,0,0,0.15)';
            ctx.fill();
            // Head
            ctx.beginPath();
            ctx.arc(0, -4, 7, 0, Math.PI * 2);
            ctx.fillStyle = `hsl(${f.hue}, 40%, 75%)`;
            ctx.fill();
            // Name label
            ctx.font = '10px Nunito, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(240,230,211,0.7)';
            ctx.fillText(f.name, 0, -28);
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
        // Player tube
        ctx.save();
        const playerBobY = Math.sin(this.bobPhase) * 3;
        ctx.translate(this.playerX + this.bend(this.playerY + playerBobY), this.playerY + playerBobY);
        ctx.rotate(Math.sin(this.bobPhase * 0.7) * 0.05);
        // Tube shadow on water
        ctx.beginPath();
        ctx.ellipse(0, 8, 22, 10, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.15)';
        ctx.fill();
        // Tube
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.strokeStyle = '#d4a853';
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.1)';
        ctx.fill();
        // Player body
        ctx.beginPath();
        ctx.arc(0, -2, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#f0e6d3';
        ctx.fill();
        // Simple face
        ctx.beginPath();
        ctx.arc(-3, -4, 1.5, 0, Math.PI * 2);
        ctx.arc(3, -4, 1.5, 0, Math.PI * 2);
        ctx.fillStyle = '#1a3a4a';
        ctx.fill();
        // Smile
        ctx.beginPath();
        ctx.arc(0, -1, 3, 0.2, Math.PI - 0.2);
        ctx.strokeStyle = '#1a3a4a';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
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
    }
}
