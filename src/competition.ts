// @ts-ignore Browser helper shared with the other Balagan games.
import {activeCampaigns,drawCampaigns,campaignImage} from './world-campaigns.js';
import { createRiverView } from './river-view';

type Player = { id:string; username:string; x:number; progress:number; hull:number; alive:boolean; paddle:boolean; brake:boolean; steer:number; paid:number; bump?:{serial:number;kind:string;side:number}; healing:{bottle:number;cheesecake:number;yogurt:number} };
type Race = { at:number; day:string; cap:number; count:number; alive:number; reset:string; player:Player; others:Player[]; rocks:{id:number;progress:number;x:number}[]; items:{id:number;progress:number;x:number;type:string}[]; gameOver:boolean };
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const canvas=el<HTMLCanvasElement>('race-canvas');
const fallbackCanvas=el<HTMLCanvasElement>('race-fallback');fallbackCanvas.width=1000;fallbackCanvas.height=700;
const fallbackCtx=fallbackCanvas.getContext('2d')!;
const intro=el('intro'), view=el('race-view'), join=el<HTMLButtonElement>('join'), signIn=el<HTMLAnchorElement>('sign-in');
const status=el('status'), result=el('result');
let receivedAt=performance.now(), visualX:number|null=null, visualProgress=0, lastFrame=0, paddlePower=0, brakePower=0, lean=0, hudAt=0, controlBusy=false, lastBump=0, impactAt=0, impactSide=0;
let state:Race|null=null, inRace=false, steer=0, paddle=false, brake=false, firstPerson=false, busy=false, frame=0, lastControl='';
let renderView:ReturnType<typeof createRiverView>|null=null, fallbackActive=false;

async function api<T>(url:string, init?:RequestInit):Promise<T>{
  const response=await fetch(url,{signal:AbortSignal.timeout(2500),...init,credentials:'same-origin',headers:{...(init?.headers||{}),...(init?.method==='POST'?{'Content-Type':'application/json'}:{})}});
  const data=await response.json().catch(()=>({error:'The race server did not respond.'}));
  if(!response.ok)throw new Error(data.error||'The race server did not respond.');
  return data as T;
}
function acceptRace(next:Race){
  if(state && next.day===state.day && next.at<state.at)return;
  state=next;
  receivedAt=performance.now();
  el('hull-value').textContent=String(Math.round(next.player.hull));
  el<HTMLMeterElement>('hull-meter').value=next.player.hull;
  if(inRace && next.gameOver){
    window.clearTimeout(frame);
    showResult(`Hull ${Math.round(next.player.hull)}%. You travelled ${Math.floor(next.player.progress)} m and earned ${next.player.paid} tokens. A new race opens at 00:05 UTC+3.`);
  }
}
let raceAd:{image:HTMLImageElement;row:number;expires:number}|undefined;
let adElapsed=0,adMark=0,adClock=0,adGeneration=0;
function showRace(){ adElapsed=adMark=0;adClock=performance.now();adGeneration++;raceAd=undefined; intro.hidden=true;view.hidden=false;result.hidden=true;inRace=true; }
function showResult(message:string){ adGeneration++;raceAd=undefined; inRace=false;view.hidden=true;result.hidden=false;el('result-copy').textContent=message; }
function colorFor(type:string){return type==='bottle'?'common':type==='cheesecake'?'rare':'uncommon';}
const riverCurrent=(progress:number,x:number)=>.55*Math.sin(progress/85)+.35*Math.cos(progress/173+x*.55);
const speedAt=(progress:number,x:number,paddling:boolean,braking:boolean)=>Math.max(2.7,Math.min(18,7+Math.min(8,progress/3200)+riverCurrent(progress,x)+(paddling?2.4:0)-(braking?2.7:0)));
const wake:{x:number;y:number;offset:number;power:number}[]=[];
const remotePositions=new Map<string,{x:number;progress:number}>();
function paintFallback(player:Player,rocks:{x:number;y:number;r:number;tilt:number}[],canoes:{x:number;y:number;hue:number}[],treasures:{x:number;y:number;rarity:string;kind:string}[],offset:number){
  const c=fallbackCtx,w=1000,h=700;c.clearRect(0,0,w,h);
  const sky=c.createLinearGradient(0,0,0,300);sky.addColorStop(0,'#a9c7bc');sky.addColorStop(1,'#d4d7b5');c.fillStyle=sky;c.fillRect(0,0,w,h);
  for(let layer=0;layer<3;layer++){c.fillStyle=['#8caa9c','#759887','#668878'][layer];c.beginPath();c.moveTo(0,270+layer*34);for(let x=0;x<=w;x+=35)c.lineTo(x,245+layer*32+Math.sin(x*.012+layer*1.7)*25+Math.cos(x*.023)*12);c.lineTo(w,390);c.lineTo(0,390);c.closePath();c.fill();}
  c.fillStyle='#755f46';c.beginPath();c.moveTo(0,700);c.lineTo(0,364);c.lineTo(355,286);c.lineTo(645,286);c.lineTo(1000,364);c.lineTo(1000,700);c.closePath();c.fill();
  c.fillStyle='#e2c47d';c.beginPath();c.moveTo(0,700);c.lineTo(0,388);c.lineTo(363,300);c.lineTo(637,300);c.lineTo(1000,388);c.lineTo(1000,700);c.closePath();c.fill();
  const water=c.createLinearGradient(0,295,0,700);water.addColorStop(0,'#5d9995');water.addColorStop(.55,'#397e83');water.addColorStop(1,'#28636e');c.fillStyle=water;c.beginPath();c.moveTo(365,298);c.lineTo(635,298);c.lineTo(1000,700);c.lineTo(0,700);c.closePath();c.fill();
  for(let i=0;i<42;i++){const y=315+((i*37+offset*3)%365),span=18+(y-300)*.62,x=((i*137)%1000);c.strokeStyle=i%4?'#d8efcf66':'#eff0cf99';c.lineWidth=i%4?1:2;c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+span*.4,y-3,x+span,y+1);c.stroke();}
  for(let i=0;i<34;i++){const y=300+((i*51+offset*1.7)%350),side=i%2?1:-1,x=side<0?Math.max(14,330-y*.46+(i*29%95)):Math.min(986,670+y*.46-(i*29%95)),size=9+(i*7%16);c.fillStyle='#315f4d';c.beginPath();c.ellipse(x,y+size*.7,size*.65,size*.24,0,0,Math.PI*2);c.fill();c.fillStyle=['#4f785d','#628b67','#78976c'][i%3];c.beginPath();c.arc(x,y,size,0,Math.PI*2);c.fill();c.fillStyle='#b3c58a';c.beginPath();c.arc(x-size*.25,y-size*.25,size*.38,0,Math.PI*2);c.fill();}
  for(const rock of rocks){const x=500+(rock.x-500)*.58,y=Math.max(305,Math.min(690,rock.y));c.fillStyle='#153f4d88';c.beginPath();c.ellipse(x,y+8,rock.r*1.25,rock.r*.6,0,0,Math.PI*2);c.fill();c.fillStyle='#8c9d8e';c.beginPath();c.moveTo(x-rock.r,y);c.lineTo(x-rock.r*.6,y-rock.r*.7);c.lineTo(x+rock.r*.3,y-rock.r*.9);c.lineTo(x+rock.r,y-rock.r*.2);c.lineTo(x+rock.r*.6,y+rock.r*.4);c.closePath();c.fill();}
  for(const item of treasures){
    const x=500+(item.x-500)*.58;
    c.font='25px system-ui';c.textAlign='center';
    c.fillText(item.kind==='bottle'?'🧴':item.kind==='yogurt'?'🥛':'🍰',x,item.y);
  }
  for(const boat of canoes){const x=500+(boat.x-500)*.58,y=boat.y;c.save();c.translate(x,y);c.fillStyle=`hsl(${boat.hue} 42% 42%)`;c.beginPath();c.moveTo(-17,-18);c.quadraticCurveTo(0,30,17,-18);c.quadraticCurveTo(0,-8,-17,-18);c.fill();c.restore();}
  const px=Math.max(150,Math.min(850,500+(player.x-500)*.58));c.save();c.translate(px,592);c.fillStyle='#132e3b66';c.beginPath();c.ellipse(0,8,35,13,0,0,Math.PI*2);c.fill();c.fillStyle='#9d522d';c.beginPath();c.moveTo(-20,-26);c.quadraticCurveTo(-31,8,0,37);c.quadraticCurveTo(31,8,20,-26);c.quadraticCurveTo(0,-9,-20,-26);c.fill();c.strokeStyle='#f2cc83';c.lineWidth=4;c.beginPath();c.moveTo(-18,-23);c.quadraticCurveTo(0,-10,18,-23);c.stroke();c.fillStyle='#30283c';c.beginPath();c.ellipse(0,-8,10,19,0,0,Math.PI*2);c.fill();c.fillStyle='#e5b381';c.beginPath();c.arc(0,-31,8,0,Math.PI*2);c.fill();c.fillStyle='#70442d';c.fillRect(-10,-40,20,5);c.restore();
}
async function selectRaceAd(mark:number,generation:number){
 const [campaign]=drawCampaigns(await activeCampaigns(),1);
 if(!campaign)return;
 const image=await campaignImage(campaign);
 if(image&&inRace&&generation===adGeneration&&mark===adMark&&state){
  raceAd={image,row:Math.floor(-(state.player.progress+34)*11/91),expires:(campaign.ends??0)*1000};
 }
}
document.addEventListener('visibilitychange',()=>{adClock=performance.now();});
function paint(){
  if(!state)return;
  const now=performance.now(), source=state.player;
  const dt=Math.min(.05,Math.max(0,(now-lastFrame)/1000));
  lastFrame=now;
  if(inRace&&!document.hidden&&now-receivedAt<4000)adElapsed+=Math.min(250,now-adClock);
  adClock=now;
  const mark=Math.floor(adElapsed/600_000);
  if(mark>adMark){adMark=mark;void selectRaceAd(mark,adGeneration);}

  if(source.bump&&source.bump.serial>lastBump){lastBump=source.bump.serial;impactAt=now;impactSide=source.bump.side;visualX=source.x;visualProgress=source.progress;}
  const impact=Math.max(0,1-(now-impactAt)/520);
  const age=Math.min(2.4,(now-receivedAt)/1000);
  const speed=speedAt(source.progress,source.x,source.paddle,source.brake);
  paddlePower+=(Number(paddle)-paddlePower)*(1-Math.exp(-6.3*dt));
  brakePower+=(Number(brake)-brakePower)*(1-Math.exp(-8*dt));
  lean+=(steer*.24-lean)*(1-Math.exp(-12.6*dt));
  const targetProgress=source.progress+speed*age;
  if(visualX===null||Math.abs(visualProgress-targetProgress)>20){
    visualX=source.x;
    visualProgress=targetProgress;
  }
  const targetX=source.x+steer*4.8*age;
  const desiredX=visualX+(steer*4.8+.34*Math.sin(visualProgress/119+visualX*.42))*dt;
  const correction=Math.max(-1.6,Math.min(1.6,(targetX-visualX)*2));
  visualX=Math.max(-9.5,Math.min(9.5,desiredX+correction*dt));
  const progressCorrection=Math.max(-speed*.85,Math.min(6,(targetProgress-visualProgress)*3));
  const smoothSpeed=Math.max(2.7,Math.min(18,7+Math.min(8,visualProgress/3200)+riverCurrent(visualProgress,visualX)+paddlePower*2.4-brakePower*2.7));
  visualProgress+=Math.max(smoothSpeed*.55,smoothSpeed+progressCorrection)*dt;
  const p={...source,x:visualX,progress:visualProgress}, width=1000, height=700, center=width/2;
  const offset=p.progress*11;
  if(raceAd&&(p.progress>-raceAd.row*91/11+2||(raceAd.expires&&Date.now()>=raceAd.expires)))raceAd=undefined;
  const tail=wake.at(-1);
  if(!tail||offset-tail.offset>6){
    wake.push({x:center+p.x*30,y:500,offset,power:paddlePower});
    if(wake.length>34)wake.shift();
  }
  const visibleRocks=state.rocks.filter(item=>item.progress>=p.progress-15&&item.progress<=p.progress+95).slice(0,12);
  const pickups=state.items.filter(item=>item.progress>=p.progress-10&&item.progress<=p.progress+110).slice(0,16);
  const visibleBoats=state.others.filter(other=>other.alive&&Math.abs(other.progress-p.progress)<120)
    .sort((a,b)=>Math.abs(a.progress-p.progress)-Math.abs(b.progress-p.progress)).slice(0,6);
  for(const id of remotePositions.keys())if(!visibleBoats.some(boat=>boat.id===id))remotePositions.delete(id);
  const canoes=visibleBoats.map(other=>{
    const targetX=other.x+other.steer*4.8*age;
    const targetProgress=other.progress+speedAt(other.progress,other.x,other.paddle,other.brake)*age;
    const position=remotePositions.get(other.id)??{x:targetX,progress:targetProgress};
    const blend=1-Math.exp(-12*dt);
    position.x+=(targetX-position.x)*blend;
    position.progress+=(targetProgress-position.progress)*blend;
    remotePositions.set(other.id,position);
    return {x:center+position.x*30,y:500-(position.progress-p.progress)*11,hue:(other.id.charCodeAt(0)*31)%360};
  });
  const rocks=visibleRocks.map(item=>({x:center+item.x*30,y:500-(item.progress-p.progress)*11,r:24+(item.id%3)*5,tilt:item.id*.71}));
  const treasures=pickups.map(item=>({x:center+item.x*30,y:500-(item.progress-p.progress)*11,rarity:colorFor(item.type),kind:item.type}));
  if(!fallbackActive && renderView) try {
  const sceneDrawn=renderView.render({width,height,left:0,right:width,offset,waterPhase:offset,lean:lean+impactSide*.82*impact,impact,impactSide,paddle:paddlePower,
    player:{x:center+p.x*30,y:500},bend:(y:number)=>Math.sin((y-p.progress*11)*.006)*18+Math.sin((y-p.progress*11)*.013)*7,
    firstPerson,rocks,canoes,treasures,wake,treeAd:raceAd});
  if(!sceneDrawn)fallbackActive=true;
  } catch {fallbackActive=true;}
  if(fallbackActive){fallbackCanvas.hidden=false;canvas.style.opacity='0';paintFallback(p,rocks,canoes,treasures,offset);}
  if(now-hudAt<160)return;hudAt=now;
  el('hull-value').textContent=String(Math.round(p.hull));
  el<HTMLMeterElement>('hull-meter').value=p.hull;
  el('distance').textContent=`${Math.floor(p.progress)} m`;
  el('alive-count').textContent=`${state.alive} / ${state.cap}`;
  el('seat-count').textContent=String(state.count);
  el('heals').textContent=`Bottle ${p.healing.bottle} · Cheesecake ${p.healing.cheesecake} · Yogurt ${p.healing.yogurt}`;
  el('tokens').textContent=`${p.paid} tokens earned today`;
  el('entry-copy').textContent=`Welcome, ${p.username}. Your boat is in today’s shared race.`;
}
async function refresh(){
  if(!inRace)return;
  try{
    acceptRace(await api<Race>('/api/competition/state'));
    if(!inRace)return;
  }catch(error){status.textContent=(error as Error).message;}
  const population = state?.alive ?? 0;
  const interval = population > 5000 ? 1100 : population > 1000 ? 650 : 250;
  frame=window.setTimeout(refresh,interval+Math.random()*80);
}
async function sendControl(force=false){
  if(!inRace||controlBusy)return;
  const controls=JSON.stringify({steer,paddle,brake});
  if(!force&&controls===lastControl)return;
  lastControl=controls;controlBusy=true;
  try{acceptRace(await api<Race>('/api/competition/control',{method:'POST',body:controls}));}
  catch(error){lastControl='';status.textContent=(error as Error).message;}
  finally{controlBusy=false;if(JSON.stringify({steer,paddle,brake})!==controls)void sendControl();}
}
function applyKeys(){
  const key=(event:KeyboardEvent,down:boolean)=>{
    if(['ArrowLeft','ArrowRight','ArrowDown',' ','a','A','d','D','s','S'].includes(event.key))event.preventDefault();
    if(event.key==='ArrowLeft'||event.key==='a'||event.key==='A')steer=down?-1:(steer===-1?0:steer);
    if(event.key==='ArrowRight'||event.key==='d'||event.key==='D')steer=down?1:(steer===1?0:steer);
    if(event.key===' ')paddle=down;
    if(event.key==='ArrowDown'||event.key==='s'||event.key==='S')brake=down;
    void sendControl();
  };
  window.addEventListener('keydown',event=>{if(!event.repeat)key(event,true);});
  window.addEventListener('keyup',event=>key(event,false));
  window.addEventListener('blur',()=>{steer=0;paddle=false;brake=false;void sendControl(true);});
  document.querySelectorAll<HTMLButtonElement>('[data-steer]').forEach(button=>{
    const direction=Number(button.dataset.steer) as -1|1;
    const down=(event:PointerEvent)=>{event.preventDefault();(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);steer=direction;void sendControl();};
    const up=(event:Event)=>{event.preventDefault();if(steer===direction)steer=0;void sendControl();};
    button.addEventListener('pointerdown',down);button.addEventListener('pointerup',up);button.addEventListener('pointercancel',up);button.addEventListener('pointerleave',up);
  });
  const paddleButton=document.querySelector<HTMLButtonElement>('[data-paddle]')!;
  const paddleDown=(event:Event)=>{event.preventDefault();paddle=true;void sendControl();};
  const paddleUp=(event:Event)=>{event.preventDefault();paddle=false;void sendControl();};
  paddleButton.addEventListener('pointerdown',paddleDown);paddleButton.addEventListener('pointerup',paddleUp);paddleButton.addEventListener('pointercancel',paddleUp);paddleButton.addEventListener('pointerleave',paddleUp);
  const brakeButton=document.querySelector<HTMLButtonElement>('[data-brake]')!;
  const brakeDown=(event:Event)=>{event.preventDefault();brake=true;void sendControl();};
  const brakeUp=(event:Event)=>{event.preventDefault();brake=false;void sendControl();};
  brakeButton.addEventListener('pointerdown',brakeDown);brakeButton.addEventListener('pointerup',brakeUp);brakeButton.addEventListener('pointercancel',brakeUp);brakeButton.addEventListener('pointerleave',brakeUp);
}

join.addEventListener('click',async()=>{
  if(busy)return;busy=true;join.disabled=true;join.textContent='Joining river…';
  try{
    state=await api<Race>('/api/competition/join',{method:'POST',body:'{}'});
    receivedAt=performance.now();lastFrame=receivedAt;visualX=null;wake.length=0;remotePositions.clear();showRace();status.textContent='Your race is live. Keep steering; idle boats drift toward the river edge.';
    paint();void sendControl(true);frame=window.setTimeout(refresh,250);
  }catch(error){status.textContent=(error as Error).message;join.textContent='Enter race · 10 tokens';}
  finally{busy=false;join.disabled=false;}
});
el('view-mode').addEventListener('click',()=>{firstPerson=!firstPerson;el('view-mode').textContent=firstPerson?'First person':'Third person';});
el('return-to-lobby').addEventListener('click',()=>{result.hidden=true;intro.hidden=false;state=null;void profile();});
async function profile(){
  try{
    const data=await api<{user:{username:string}|null;balance:number|null}>('/api/profile');
    if(data.user){signIn.hidden=true;join.hidden=false;el('entry-copy').textContent=`Welcome, ${data.user.username}. Today’s shared race costs 10 tokens.`;}
    else{signIn.hidden=false;join.hidden=true;}
  }catch(error){status.textContent=(error as Error).message;}
}
function resetClock(){
  const shifted=Date.now()+3*3600000, local=new Date(shifted), midnight=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate(),0,0,0)-3*3600000;
  const next=shifted>=midnight?midnight+86400000:midnight, seconds=Math.max(0,Math.floor((next-Date.now())/1000));
  const h=String(Math.floor(seconds/3600)).padStart(2,'0'),m=String(Math.floor(seconds%3600/60)).padStart(2,'0'),s=String(seconds%60).padStart(2,'0');
  el('reset-countdown').textContent=`Race closes in ${h}:${m}:${s} · next entry 00:05 UTC+3`;
}
function animate(){requestAnimationFrame(animate);if(inRace)paint();}
try{renderView=createRiverView(canvas);}catch{fallbackActive=true;}
requestAnimationFrame(animate);canvas.classList.add('visible');applyKeys();void profile();setInterval(resetClock,1000);setInterval(()=>{if(steer||paddle||brake)void sendControl(true);},2000);resetClock();
