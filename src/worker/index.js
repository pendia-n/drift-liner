import {raceSpeed,upstreamSlip} from '../river-flow.js';
import { DurableObject } from "cloudflare:workers";

const GAME = "drift-liner";
const HUB = "https://balagan.live";
const SESSION_COOKIE = "__Host-balagan";
const PENDING_COOKIE = "__Host-drift-handoff";
const COOKIE = "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=";
const MAX_PLAYERS = 15000;
const resetKey = (now = Date.now()) => new Date(now + 3 * 3600000 - 5 * 60000).toISOString().slice(0, 10);
const restWindow = (now = Date.now()) => {
  const local = new Date(now + 3 * 3600000);
  return local.getUTCHours() === 0 && local.getUTCMinutes() < 5;
};
const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const cookie = (request, name) => request.headers.get("Cookie")?.split(/;\s*/).find(value => value.startsWith(name + "="))?.slice(name.length + 1);
const hex = bytes => Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
const random = size => hex(crypto.getRandomValues(new Uint8Array(size)));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const seedValue = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function wallet(env, path, body) {
  return env.BALAGAN_WALLET.fetch(new Request("https://wallet.internal" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
}
function hubFetch(env, path, init) {
  return env.BALAGAN.fetch(new Request(HUB + path, init));
}
async function userFor(request, env) {
  const token = cookie(request, SESSION_COOKIE);
  if (!token || token.length > 2048) return null;
  const response = await hubFetch(env, "/api/session", { headers: { "X-Balagan-Game": GAME, Authorization: "Bearer " + token } });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Session unavailable");
  return response.json();
}
function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(null, { status: 303, headers });
}
async function authRoute(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/auth/start" && request.method === "GET") {
    const verifier = random(32), state = random(16);
    const challenge = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    const query = new URLSearchParams({ game: GAME, state, challenge });
    return redirect(HUB + "/api/authorize?" + query, [PENDING_COOKIE + "=" + verifier + "." + state + COOKIE + "900"]);
  }
  if (url.pathname !== "/auth/callback") return null;
  const [verifier, state] = (cookie(request, PENDING_COOKIE) || "").split(".");
  const code = url.searchParams.get("code");
  if (!verifier || !state || !code || url.searchParams.get("state") !== state) {
    return new Response("Sign-in expired. Return to Drift Liner and try again.", { status: 400 });
  }
  const result = await hubFetch(env, "/api/exchange", { method: "POST", headers: {
    "X-Balagan-Game": GAME, "X-Balagan-Code": code, "X-Balagan-Proof": verifier,
  } });
  if (!result.ok) return new Response("Sign-in expired. Return to Drift Liner and try again.", { status: 401 });
  const session = await result.json();
  if (typeof session.token !== "string" || !Number.isSafeInteger(session.expiresAt)) return new Response("Could not verify sign-in.", { status: 502 });
  const age = Math.max(0, Math.min(77 * 86400, session.expiresAt - Math.floor(Date.now() / 1000)));
  return redirect("/race.html", [PENDING_COOKIE + "=" + COOKIE + "0", SESSION_COOKIE + "=" + session.token + COOKIE + age]);
}

function pickup(index) {
  const roll = seedValue(index * 17 + 3);
  const type = roll < .65 ? "yogurt" : roll < .90 ? "cheesecake" : "bottle";
  return { id: index, progress: 35 + index * 75, x: (seedValue(index * 31 + 9) * 2 - 1) * 6.4, type };
}
function playerSnapshot(player) {
  return {
    id: player.id, username: player.username, x: player.x, progress: player.progress, hull: player.hull,
    alive: player.alive, paddle: player.paddle, brake: Boolean(player.brake), steer: player.steer, paid: player.paid,
    bump: player.bump ?? { serial: 0, kind: "", side: 0 },
    healing: { bottle: player.healing.bottle, cheesecake: player.healing.cheesecake, yogurt: player.healing.yogurt },
  };
}

export class DriftRaceRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS race_boats (
      id TEXT PRIMARY KEY, progress REAL NOT NULL, x REAL NOT NULL,
      seen INTEGER NOT NULL, alive INTEGER NOT NULL, data TEXT NOT NULL
    )`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS boats_position ON race_boats(alive, progress, x)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS boats_presence ON race_boats(alive, seen)");
    ctx.blockConcurrencyWhile(async () => {
      const legacy = await ctx.storage.get("race");
      if (!legacy) return;
      ctx.storage.transactionSync(() => {
        for (const player of Object.values(legacy.players)) this.saveBoat(player, legacy.lastTick, true);
      });
      await ctx.storage.delete("race");
    });
  }

  saveBoat(player, tick, migrate = false) {
    player.tick = tick;
    const verb = migrate ? "INSERT OR IGNORE" : "INSERT OR REPLACE";
    this.sql.exec(verb + " INTO race_boats VALUES (?, ?, ?, ?, ?, ?)",
      player.id, player.progress, player.x, player.lastSeen, Number(player.alive), JSON.stringify(player));
  }

  nearbyBoats(player, now, distance, lateral, limit) {
    return this.sql.exec(`SELECT data FROM race_boats
      WHERE alive = 1 AND progress BETWEEN ? AND ? AND x BETWEEN ? AND ?
      AND seen >= ? AND id <> ? LIMIT ?`,
      player.progress-distance, player.progress+distance, player.x-lateral, player.x+lateral,
      now-20000, player.id, limit).toArray().map(row => JSON.parse(row.data));
  }

  raceCounts(now, fresh = false) {
    if (fresh || !this.counts || now-this.counts.at >= 1000) {
      this.counts = {
        at: now,
        count: this.sql.exec("SELECT COUNT(*) AS n FROM race_boats").one().n,
        alive: this.sql.exec("SELECT COUNT(*) AS n FROM race_boats WHERE alive = 1 AND seen >= ?",now-20000).one().n,
      };
    }
    return this.counts;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const userId = request.headers.get("X-Game-User");
    const username = request.headers.get("X-Game-Name") || "Paddler";
    if (!userId) return json({ error: "Sign in to Balagan." }, 401);
    return this.ctx.blockConcurrencyWhile(async () => {
      const now = Date.now(), day = resetKey(now), closed = restWindow(now);
      const row = this.sql.exec("SELECT data FROM race_boats WHERE id = ?",userId).toArray()[0];
      const current = row ? JSON.parse(row.data) : null;
      const state = { day, lastTick: now, players: Object.create(null) };
      if (current) {
        state.players[userId] = current;
        if (closed) { current.alive = false; current.paddle = false; }
        else this.advance(state, clamp((now-current.tick)/1000,0,2.4), now);
      }
      const path = url.pathname;
      let response;
      if (path === "/join") {
        const existing = state.players[userId];
        if (closed) response = json({ error: "The race is resting for the UTC+3 reset. It reopens at 00:05." }, 409);
        else if (existing) {
          if (!existing.alive) response = json({ error: "Your race is over. You can join the next race after 00:05 UTC+3." }, 409);
          else {
            existing.lastSeen = now;
            await this.payMilestones(existing);
            response = json(this.snapshot(state, existing));
          }
        } else if (this.raceCounts(now,true).alive >= MAX_PLAYERS) {
          response = json({ error: "The race currently has 15,000 living paddlers. A place opens when a paddler is eliminated." }, 409);
        } else {
          const runId = crypto.randomUUID();
          const charged = await wallet(this.env, "/entry", { game: GAME, userId, runId });
          if (charged.status === 402) response = json({ error: "You need 10 Balagan tokens to enter." }, 402);
          else if (!charged.ok) response = json({ error: "The race entry wallet is unavailable. Try again shortly." }, 503);
          else {
            const funds = await charged.json();
            const player = state.players[userId] = {
              id: userId, username: username.slice(0, 32), runId, x: (seedValue(userId.length + now) - .5) * 4,
              progress: 0, hull: 100, alive: true, paddle: false, brake: false, steer: 0, joinedAt: now,
              lastSeen: now, lastInput: now, paid: 0, healing: { bottle: 0, cheesecake: 0, yogurt: 0 },
              picked: [], lastHazard: -1, wallAt: 0, stunUntil: 0, bump: { serial: 0, kind: "", side: 0 },
            };
            this.saveBoat(player,now);
            this.counts=null;
            await this.payMilestones(player);
            response = json({ ...this.snapshot(state, player), balance: funds.balance });
          }
        }
      } else {
        const player = state.players[userId];
        if (!player) response = json({ error: "Join today's race first." }, 404);
        else if (path === "/state") {
          player.lastSeen = now;
          if (player.alive && !closed) await this.payMilestones(player);
          response = json(this.snapshot(state, player));
        } else if (path === "/control") {
          const input = await request.json().catch(() => null);
          if (!input || ![-1, 0, 1].includes(input.steer) || typeof input.paddle !== "boolean" || typeof input.brake !== "boolean") {
            response = json({ error: "Invalid race controls." }, 400);
          } else if (!player.alive) {
            response = json(this.snapshot(state, player));
          } else {
            player.steer = input.steer;
            player.paddle = input.paddle;
            player.brake = input.brake;
            if(input.steer!==0||input.paddle||input.brake)player.lastInput = now;
            player.lastSeen = now;
            response = json(this.snapshot(state, player));
          }
        } else response = json({ error: "Not found." }, 404);
      }
      if (state.players[userId]) this.saveBoat(state.players[userId],now);
      return response;
    });
  }

  advance(state, dt, now) {
    if (!dt) return;
    const players = Object.values(state.players);
    for (const player of players) {
      if (!player.alive) continue;
      if(now-player.lastSeen>20000){player.hull=0;player.alive=false;continue;}
      player.activeMs=(player.activeMs??0)+dt*1000;
      if(now < player.stunUntil)continue;
      const idle = now - player.lastInput;
      player.trailing=idle>30000?(player.trailing??0)+dt*4:Math.max(0,(player.trailing??0)-dt*2);
      if(player.trailing>12){player.hull=0;player.alive=false;continue;}
      player.upstreamSeconds=upstreamSlip(player.upstreamSeconds??0,player.progress*11-500,player.paddle,dt);
      if(player.upstreamSeconds>=4){player.hull=0;player.alive=false;player.paddle=false;continue;}
      const oldProgress = player.progress, oldX = player.x;
      const current = .55*Math.sin(oldProgress/85)+.35*Math.cos(oldProgress/173+oldX*.55);
      const sideCurrent = .34*Math.sin(oldProgress/119+oldX*.42);
      player.x = clamp(player.x + (player.steer*4.8+sideCurrent)*dt, -9.5, 9.5);
      const speed = raceSpeed(oldProgress,oldX,player.paddle,player.brake);
      player.progress += speed * dt;
      const firstRock = Math.max(0, Math.floor((oldProgress-22)/68));
      const lastRock = Math.floor((player.progress-22)/68);
      for (let rockIndex=firstRock;rockIndex<=lastRock;rockIndex++) {
        if (rockIndex < 0 || rockIndex === player.lastHazard) continue;
        const obstacleX = (seedValue(rockIndex * 13 + 19) * 2 - 1) * 7.3;
        const obstacleAt = 22 + rockIndex * 68;
        const ratio=clamp((obstacleAt-oldProgress)/Math.max(.001,player.progress-oldProgress),0,1);
        const impactX=oldX+(player.x-oldX)*ratio;
        if (oldProgress<=obstacleAt+1.1&&player.progress>=obstacleAt-1.1&&Math.abs(impactX-obstacleX)<1.55) {
          player.hull = Math.max(0, player.hull - 15);
          player.lastHazard = rockIndex;
          let side = Math.sign(impactX-obstacleX) || Math.sign(player.steer) || (player.id.charCodeAt(0)%2 ? 1 : -1);
          if (obstacleX + side*2.35 < -9.5 || obstacleX + side*2.35 > 9.5) side *= -1;
          player.x = clamp(obstacleX + side*2.35,-9.5,9.5);
          player.progress = Math.min(player.progress,obstacleAt-1.8);
          player.stunUntil = now + 430;
          player.bump = { serial: (player.bump?.serial ?? 0)+1, kind: "rock", side };
          break;
        }
      }
      if (Math.abs(player.x) > 8.9 && now > player.wallAt) {
        player.hull = Math.max(0, player.hull - 10);
        player.wallAt = now + 1500;
      }
      const firstPickup=Math.max(0,Math.floor((oldProgress-35)/75));
      const lastPickup=Math.floor((player.progress-35)/75);
      for(let pickupIndex=firstPickup;pickupIndex<=lastPickup;pickupIndex++) if (!player.picked.includes(pickupIndex)) {
        const item = pickup(pickupIndex),ratio=clamp((item.progress-oldProgress)/Math.max(.001,player.progress-oldProgress),0,1);
        const pickupX=oldX+(player.x-oldX)*ratio;
        if (oldProgress<=item.progress+2&&player.progress>=item.progress-2&&Math.abs(pickupX-item.x)<1.8) {
          player.picked.push(pickupIndex);
          if (player.picked.length > 100) player.picked.splice(0, player.picked.length - 100);
          player.healing[item.type]++;
          const every = item.type === "bottle" ? 5 : item.type === "cheesecake" ? 10 : 15;
          const amount = item.type === "bottle" ? 20 : item.type === "cheesecake" ? 10 : 5;
          if (player.healing[item.type] % every === 0) player.hull = Math.min(100, player.hull + amount);
        }
      }
      if (player.hull <= 0) { player.hull = 0; player.alive = false; player.paddle = false; }
    }
    for (const player of players) {
      if (!player.alive) continue;
      if(now<player.stunUntil)continue;
      const nearby = this.nearbyBoats(player,now,8,2.4,16);
      for (const boat of nearby) {
        const age = clamp((now-boat.tick)/1000,0,1.2);
        const current=.55*Math.sin(boat.progress/85)+.35*Math.cos(boat.progress/173+boat.x*.55);
        const sideCurrent=.34*Math.sin(boat.progress/119+boat.x*.42);
        const speed = raceSpeed(boat.progress,boat.x,boat.paddle,boat.brake);
        const progress = boat.progress + speed*age;
        const x = clamp(boat.x + (boat.steer*4.8+sideCurrent)*age,-9.5,9.5);
        if (Math.abs(player.progress-progress)>2.2 || Math.abs(player.x-x)>1.7) continue;
        const side=Math.sign(player.x-x)||(player.id<boat.id?-1:1), separation=1.22;
        const otherRow=this.sql.exec("SELECT data FROM race_boats WHERE id = ? AND alive = 1",boat.id).toArray()[0];
        if(!otherRow)continue;
        const other=JSON.parse(otherRow.data);
        const otherAge=clamp((now-other.tick)/1000,0,1.2);
        const otherCurrent=.55*Math.sin(other.progress/85)+.35*Math.cos(other.progress/173+other.x*.55);
        const otherSideCurrent=.34*Math.sin(other.progress/119+other.x*.42);
        const otherSpeed=clamp(7+Math.min(8,other.progress/3200)+otherCurrent+(other.paddle?2.4:0)-(other.brake?2.7:0),2.7,18);
        const otherProgress=other.progress+otherSpeed*otherAge;
        const otherX=clamp(other.x+(other.steer*4.8+otherSideCurrent)*otherAge,-9.5,9.5);
        player.x=clamp(x+side*separation,-9.5,9.5);
        other.x=clamp(otherX-side*separation,-9.5,9.5);
        player.progress=progress;
        other.progress=otherProgress;
        if(Math.abs(player.x-other.x)<1.7){
          const forward=player.progress===other.progress?(player.id<other.id?1:-1):Math.sign(player.progress-other.progress);
          player.progress+=forward*1.2;
          other.progress-=forward*1.2;
        }
        player.stunUntil=now+180;
        other.stunUntil=now+180;
        player.bump={serial:(player.bump?.serial??0)+1,kind:"boat",side};
        other.bump={serial:(other.bump?.serial??0)+1,kind:"boat",side:-side};
        this.saveBoat(other,now);
      }
    }
  }

  async payMilestones(player) {
    const elapsed = Math.max(0, player.activeMs??0);
    const reached = Math.min(76, Math.floor(elapsed / 1800000));
    player.rewardMilestone ??= 0;
    while (player.rewardMilestone < reached) {
      const milestone = player.rewardMilestone + 1;
      const response = await wallet(this.env, "/drift-reward", {
        game: GAME, userId: player.id, runId: player.runId, milestone, cadence: "half-hour",
      });
      if (!response.ok) break;
      player.rewardMilestone = milestone;
      player.paid += 3;
    }
  }

  snapshot(state, player) {
    const now = state.lastTick;
    const others = [
      ...this.nearbyBoats(player,now,24,20,12),
      ...this.nearbyBoats(player,now,105,20,12),
    ];
    const unique = [...new Map(others.map(boat => [boat.id,boat])).values()];
    const counts = this.raceCounts(now);
    const rocks = [];
    for (let i = Math.max(0, Math.floor(player.progress / 68) - 1); i < Math.floor(player.progress / 68) + 3; i++) {
      rocks.push({ id: i, progress: 22 + i * 68, x: (seedValue(i * 13 + 19) * 2 - 1) * 7.3 });
    }
    const items = [];
    for (let i = Math.max(0, Math.floor(player.progress / 75) - 1); i < Math.floor(player.progress / 75) + 3; i++) items.push(pickup(i));
    return {
      at: state.lastTick, day: state.day, cap: MAX_PLAYERS, count: counts.count, alive: counts.alive,
      reset: "00:05 UTC+3", player: playerSnapshot(player), others: unique.map(playerSnapshot),
      rocks, items, gameOver: !player.alive,
    };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/") return Response.redirect(new URL("/river-game.html", url), 302);
    const auth = await authRoute(request, env);
    if (auth) return auth;
    if (url.pathname === "/api/health") return json({ ok: true, game: GAME });
    if (url.pathname === "/api/profile" && request.method === "GET") {
      const user = await userFor(request, env);
      if (!user) return json({ user: null });
      const result = await wallet(env, "/balance", { userId: user.id });
      return json({ user: { username: user.username }, balance: result.ok ? (await result.json()).balance : null });
    }
    const routes = {
      "/api/competition/join": "POST",
      "/api/competition/state": "GET",
      "/api/competition/control": "POST",
    };
    const method = routes[url.pathname];
    if (!method) return env.ASSETS.fetch(request);
    if (request.method !== method) return json({ error: "Method not allowed." }, 405);
    if (method === "POST" && (request.headers.get("Origin") !== url.origin || !/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type") || ""))) {
      return json({ error: "Reload the race and try again." }, 403);
    }
    const user = await userFor(request, env);
    if (!user) return json({ error: "Sign in to Balagan." }, 401);
    const day = resetKey();
    const room = env.RACES.get(env.RACES.idFromName(day));
    return room.fetch(new Request("https://race.internal/" + url.pathname.split("/").pop(), {
      method: request.method, headers: { "X-Game-User": user.id, "X-Game-Name": user.username || "Paddler", "Content-Type": "application/json" },
      body: request.method === "POST" ? request.body : undefined,
    }));
  },
};
