import { riverElevation, riverReach } from './river-reaches';
import * as T from 'three';
type Position = { x: number; y: number };
type RiverView = {
 treeAd?: {image:HTMLImageElement;row:number};
 width: number; height: number; left: number; right: number; offset: number; waterPhase: number; lean: number; impact?: number; impactSide?: number; paddle: number;
 player: Position; bend: (y: number) => number; firstPerson: boolean;
 rocks: (Position & { r: number; tilt: number })[];
 canoes: (Position & { hue: number })[];
 treasures: (Position & { rarity: string; kind?: string })[];
 wake: (Position & { offset: number; power: number })[];
};

export function createRiverView(canvas: HTMLCanvasElement) {
 const renderer = new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(1,window.devicePixelRatio || 1));
 renderer.info.autoReset=false;
 renderer.toneMapping=T.ACESFilmicToneMapping;
 renderer.toneMappingExposure=1.02;
 const scene = new T.Scene();
 scene.background=new T.Color('#bed6d1');
 scene.fog=new T.FogExp2('#bed6d1',.009);
 scene.add(new T.HemisphereLight('#fdf4d0','#183d3a',1.45));
 const sun=new T.DirectionalLight('#fff0c1',2.15);sun.position.set(-14,28,-33);scene.add(sun);
 const rim=new T.DirectionalLight('#c6e7dc',.75);rim.position.set(13,9,7);scene.add(rim);
 const camera = new T.PerspectiveCamera(54,1,.09,151);
 for(let layer=0;layer<2;layer++){
  const ridge=new T.Shape();ridge.moveTo(-170,-6);
  for(let i=0;i<=42;i++){
   const x=-170+i*340/42,y=7+layer*7+Math.sin(i*.47+layer*2)*5+Math.cos(i*.93)*2;
   if(i===0)ridge.lineTo(x,y);else ridge.quadraticCurveTo(x-3,y+1,x,y);
  }
  ridge.lineTo(170,-6);ridge.closePath();
  const hill=new T.Mesh(new T.ShapeGeometry(ridge),new T.MeshBasicMaterial({color:layer?'#9db7b1':'#7f9e96',fog:false}));hill.position.z=-109-layer*16;scene.add(hill);
 }

 const target=new T.Vector3(),eye=new T.Vector3();
 const resizeRenderer=()=>{
  const bounds=canvas.getBoundingClientRect();
  const w=Math.round(bounds.width)||window.innerWidth,h=Math.round(bounds.height)||window.innerHeight;
  if(!w||!h)return;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
 };
 const resize=new ResizeObserver(resizeRenderer);
 resize.observe(canvas);
 window.addEventListener('resize',resizeRenderer,{passive:true});
 resizeRenderer();
 function hasVisibleScenePixels() {
  const gl=renderer.getContext(),pixel=new Uint8Array(4),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
  if(!w||!h)return false;
  // The river occupies the middle and lower view. A clear-color-only frame
  // means the 2D river must remain visible as the fallback.
  for(const [x,y] of [[.5,.52],[.42,.42],[.58,.42],[.5,.32],[.36,.5],[.64,.5]]){
   gl.readPixels(Math.floor(w*x),Math.floor(h*y),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
   if(Math.abs(pixel[0]-190)>12||Math.abs(pixel[1]-214)>12||Math.abs(pixel[2]-209)>12)return true;
  }
  return false;
 }
 const material=(color:string,roughness=.85)=>new T.MeshStandardMaterial({color,roughness,flatShading:false,side:T.DoubleSide});
 function landTexture(colors:string[]) {
  const size=256, tile=document.createElement('canvas');
  tile.width=tile.height=size;
  const draw=tile.getContext('2d')!;
  draw.fillStyle=colors[0];draw.fillRect(0,0,size,size);
  for(let i=0;i<5200;i++){
   const x=(i*78.166)%256,y=(i*174.63)%256;
   draw.fillStyle=colors[1+i%3];
   draw.beginPath();draw.ellipse(x,y,.4+(i%7)*.41,.4+(i%5)*.24,i*.31,0,Math.PI*2);draw.fill();
  }
  const map=new T.CanvasTexture(tile);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;
  return map;
 }
 const rows=54;
 function strip(mat:T.Material) {
  const geo=new T.BufferGeometry(), data=new Float32Array(rows*6), uv=new Float32Array(rows*4);
  const corners=[];
  for(let i=1;i<rows;i++){const j=i*2;corners.push(j-2,j-1,j,j-1,j+1,j);}
  geo.setAttribute('position',new T.BufferAttribute(data,3));geo.setAttribute('uv',new T.BufferAttribute(uv,2));geo.setIndex(corners);
  const mesh=new T.Mesh(geo,mat);mesh.frustumCulled=false;scene.add(mesh);
  return {geo,data,uv};
 }
 const water=new T.ShaderMaterial({
  uniforms:{clock:{value:0},bendAccent:{value:0}},
  side:T.DoubleSide,
  vertexShader:`
    varying vec3 vSurface;
    varying vec2 vEdge;
    void main() {
      vEdge=uv;
      vSurface=(modelMatrix*vec4(position,1.0)).xyz;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
    }
  `,
  fragmentShader:`
    uniform float clock;
    uniform float bendAccent;
    varying vec3 vSurface;
    varying vec2 vEdge;
    void main() {
      vec2 p=vec2(vSurface.x,vSurface.z+clock*.79+sin(vSurface.x*.39+clock*.13)*.75);
      float a=sin(dot(p,vec2(1.05,.72))+clock*.27);
      float b=sin(dot(p,vec2(-.43,1.97))+clock*.69);
      float c=sin(dot(p,vec2(2.31,-.97))+clock*1.14);
      vec3 N=normalize(vec3(a*.095+b*.032+c*.017,1.0,b*.095+c*.04));
      vec3 sight=normalize(cameraPosition-vSurface);
      float grazing=pow(1.0-clamp(dot(N,sight),0.0,1.0),2.7);
      float nearBank=pow(abs(vEdge.x-.5)*2.0,5.5);
      float cloth=sin(p.x*.62+sin(p.y*.38)*1.3)*sin(p.y*.58+cos(p.x*.43));
      vec3 water=mix(vec3(.045,.195,.211),vec3(.18,.37,.31),nearBank*.87);
      vec3 sky=mix(vec3(.10,.21,.23),vec3(.29,.43,.43),clamp(.65+a*.22+b*.15,0.,1.));
      vec3 reflection=reflect(-sight,N);
      float sun=pow(max(0.0,dot(reflection,normalize(vec3(-.32,.42,-.85)))),34.0);
      float ripples=pow(.5+.5*sin(p.y*3.1+a*1.7+b*.9+p.x*.85),16.0);
      float foam=smoothstep(.78,.97,nearBank+cloth*.18+c*.08)*ripples;
      float shoal=pow(max(0.,cloth),2.)*nearBank*(1.-grazing)*.18;
      vec3 surface=mix(water,sky,grazing*.53)+vec3(.89,.83,.66)*sun*.26+vec3(.42,.55,.44)*(foam*.20+shoal)+ripples*.010;
      surface=mix(surface,vec3(.44,.62,.62),smoothstep(32.,115.,distance(cameraPosition,vSurface))*.53);
      gl_FragColor=vec4(surface,1.);
      #include <colorspace_fragment>
    }
  `,
 });
 const bed=strip(water);
 const sandMat=material('#dac194'),grassMat=material('#77a179'),bankMat=material('#b5936c');
 sandMat.map=landTexture(['#c4ab70','#95825a','#ead590','#d0b989']);
 grassMat.map=landTexture(['#8b9b66','#627951','#c6b67a','#a7ab68']);
 bankMat.map=landTexture(['#986f4a','#715c4e','#d1aa79','#ac8969']);
 const sand=[strip(sandMat),strip(sandMat)], lawn=[strip(grassMat),strip(grassMat)], banks=[strip(bankMat),strip(bankMat)];
 const wood=material('#663f2c'), leather=material('#372942'), skin=material('#dca26f');
 const glossy=new T.MeshStandardMaterial({color:'#e4b26a',roughness:.48});
 function canoe() {
  const boat=new T.Group();
  const paint=new T.MeshStandardMaterial({color:'#ad5832',roughness:.27,metalness:.20,side:T.DoubleSide});
  const inner=material('#e4aa64',.43);
  const gunnel=material('#f5cc8d',.43);
  const points=[];const outside=[];const inside=[];
  const sides=42;
  for(let i=0;i<=sides;i++){
   const k=i/sides, width=.067+.64*Math.sin(k*Math.PI)**.72, z=(.5-k)*3.25;
   points.push(-width,.19,z,-width*.69,-.27,z,width*.69,-.27,z,width,.19,z,-width*.88,.15,z,width*.88,.15,z);
   if(i){const a=(i-1)*6,b=i*6;
    for(let j=0;j<3;j++)outside.push(a+j,a+j+1,b+j,b+j,a+j+1,b+j+1);
    inside.push(a+4,a+5,b+4,b+4,a+5,b+5);
   }
  }
  for(const [indices,m] of [[outside,paint],[inside,inner]] as const) {
   const shape=new T.BufferGeometry();shape.setAttribute('position',new T.Float32BufferAttribute(points,3));
   shape.setIndex(indices);shape.computeVertexNormals();boat.add(new T.Mesh(shape,m));
  }
  for(const side of [-1,1]){
   const edge=new T.CatmullRomCurve3(Array.from({length:17},(_,i)=>{
    const t=i/16;
    return new T.Vector3(side*(.067+.64*Math.sin(t*Math.PI)**.72),.191,(.5-t)*3.25);
   }));
   boat.add(new T.Mesh(new T.TubeGeometry(edge,25,.028,5,false),gunnel));
  }
  for(const z of [-.65,.42]){
   const seat=new T.Mesh(new T.CapsuleGeometry(.05,.72,4,8),wood);
   seat.rotation.z=Math.PI/2;seat.scale.z=2.2;seat.position.set(0,.22,z);boat.add(seat);
  }
  const passenger=new T.Group();passenger.position.set(0,.18,.26);boat.add(passenger);
  const coat=new T.Mesh(new T.CapsuleGeometry(.22,.31,5,12),leather);coat.position.y=.30;passenger.add(coat);
  for(const side of [-1,1]){
   const arm=new T.Mesh(new T.CapsuleGeometry(.062,.27,4,8),leather);
   arm.position.set(side*.257,.37,-.071);arm.rotation.set(-1.03,0,side*.33);passenger.add(arm);
   const carry=new T.Mesh(new T.SphereGeometry(.067,9,7),skin);
   carry.position.set(side*.34,.40,-.22);passenger.add(carry);
  }
  const head=new T.Mesh(new T.SphereGeometry(.18,24,16),skin);head.position.y=.65;passenger.add(head);
  const hat=new T.Mesh(new T.CylinderGeometry(.13,.21,.11,32),wood);hat.position.y=.78;passenger.add(hat);
  const oar=new T.Group();oar.position.y=.43;
  const shaft=new T.Mesh(new T.CylinderGeometry(.037,.037,2.1,8),wood);shaft.rotation.z=Math.PI/2;oar.add(shaft);
  for(const side of [-1,1]){
   const blade=new T.Mesh(new T.SphereGeometry(1,10,7),glossy);blade.scale.set(.29,.045,.15);blade.position.x=side*1.12;oar.add(blade);
  }
  boat.add(oar);scene.add(boat);
  return {boat,paint,passenger,oar};
 }
 const player=canoe();
 const boatShadeCanvas=document.createElement('canvas');boatShadeCanvas.width=boatShadeCanvas.height=64;
 const boatPen=boatShadeCanvas.getContext('2d')!,boatGradient=boatPen.createRadialGradient(32,32,1,32,32,32);boatGradient.addColorStop(0,'#082c3c75');boatGradient.addColorStop(1,'#082c3c00');boatPen.fillStyle=boatGradient;boatPen.fillRect(0,0,64,64);
 const boatShade=new T.Mesh(new T.PlaneGeometry(2.4,4.0),new T.MeshBasicMaterial({map:new T.CanvasTexture(boatShadeCanvas),transparent:true,depthWrite:false}));boatShade.rotation.x=-Math.PI/2;scene.add(boatShade);
 const others=Array.from({length:6},canoe);
 const rockMaterial=material('#9a9391');
 const rockGeometry=new T.IcosahedronGeometry(1,2);
 const verts=rockGeometry.attributes.position;
 const colors=new Float32Array(verts.count*3), rockTone=new T.Color();
 for(let i=0;i<verts.count;i++){
  const x=verts.getX(i),z=verts.getZ(i),y=verts.getY(i);
  const phase=Math.sin(x*5.2+z*2.7)*.10+Math.cos(z*4.2-y*3)*.07;
  verts.setXYZ(i,x*(1+phase),y*(1+phase),z*(1+phase));
  rockTone.setHSL(.095+phase*.14,.12+(.2+y)*.12,.47+y*.095+phase*.7).toArray(colors,i*3);
 }
 rockGeometry.setAttribute('color',new T.BufferAttribute(colors,3));rockGeometry.computeVertexNormals();
 rockMaterial.vertexColors=true;rockMaterial.roughness=.92;
 const rocks=Array.from({length:12},()=>{
  const mesh=new T.Mesh(rockGeometry,rockMaterial);scene.add(mesh);return mesh;
 });
 // A branch is a layered fan of needles with an irregular curved outline.
 const branchShape=new T.Shape();
 branchShape.moveTo(0,.65);
 for(let i=1;i<=12;i++){
  const t=i/12, side=i<=6?-1:1, u=i<=6?t*2:(1-t)*2;
  branchShape.lineTo(side*Math.sin(u*Math.PI*.72)*(.32+.20*(i%2)),.65-u*.95);
 }
 branchShape.quadraticCurveTo(.12,.52,0,.65);
 const pine=new T.LatheGeometry([new T.Vector2(0,-.55),new T.Vector2(.32,-.49),new T.Vector2(.43,-.25),new T.Vector2(.30,-.10),new T.Vector2(.34,.05),new T.Vector2(.20,.22),new T.Vector2(.19,.34),new T.Vector2(0,.70)],12);
 const trees=new T.InstancedMesh(pine,material('#ffffff'),840);
 // Cutout leaf fans give the canopy a detailed silhouette without hundreds of spheres.
 const leafCanvas=document.createElement('canvas');leafCanvas.width=leafCanvas.height=128;
 const leafPen=leafCanvas.getContext('2d')!;
 for(let i=0;i<38;i++){const a=i*2.399,r=Math.sqrt(i/38)*52,x=64+Math.cos(a)*r,y=64+Math.sin(a)*r;
   leafPen.fillStyle=['#d7e8ad','#a4c783','#7ca367'][i%3];leafPen.beginPath();leafPen.ellipse(x,y,7+i%4,3.8,a,0,Math.PI*2);leafPen.fill();}
 const leafMap=new T.CanvasTexture(leafCanvas);leafMap.colorSpace=T.SRGBColorSpace;
 const canopyMaterial=new T.MeshStandardMaterial({map:leafMap,alphaTest:.35,side:T.DoubleSide,roughness:.92});
 const canopyParts=[];
 for(let i=0;i<5;i++){const g=new T.PlaneGeometry(2,2);g.rotateY(i*Math.PI/5);g.rotateX(.25*Math.sin(i*2.4));canopyParts.push(g);}
 const canopy=new T.BufferGeometry();const canopyPositions=[];const canopyUV=[];
 for(const g of canopyParts){const flat=g.toNonIndexed();canopyPositions.push(...flat.attributes.position.array);canopyUV.push(...flat.attributes.uv.array);g.dispose();flat.dispose();}
 canopy.setAttribute('position',new T.Float32BufferAttribute(canopyPositions,3));canopy.setAttribute('uv',new T.Float32BufferAttribute(canopyUV,2));canopy.computeVertexNormals();
 const leaves=new T.InstancedMesh(canopy,canopyMaterial,840);
 leaves.frustumCulled=false;scene.add(leaves);
 const brushwood=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),material('#ffffff'),110);
 brushwood.frustumCulled=false;scene.add(brushwood);
 trees.frustumCulled=false;scene.add(trees);
 const trunk=new T.InstancedMesh(new T.CylinderGeometry(.12,.2,1.3,6),wood,56);
 trunk.frustumCulled=false;scene.add(trunk);
 const dummy=new T.Object3D(), color=new T.Color();
 const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=64;
 const shadowPen=shadowCanvas.getContext('2d')!,shadowGradient=shadowPen.createRadialGradient(32,32,1,32,32,32);
 shadowGradient.addColorStop(0,'rgba(15,43,35,.30)');shadowGradient.addColorStop(.4,'rgba(15,43,35,.15)');shadowGradient.addColorStop(1,'rgba(15,43,35,0)');
 shadowPen.fillStyle=shadowGradient;shadowPen.fillRect(0,0,64,64);
 const shadeMap=new T.CanvasTexture(shadowCanvas);
 const shades=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:shadeMap,transparent:true,depthWrite:false}),56);
 shades.frustumCulled=false;scene.add(shades);
 const curls=new T.InstancedMesh(new T.PlaneGeometry(1,.052),new T.MeshBasicMaterial({color:'#b8e4d1',transparent:true,opacity:.47,side:T.DoubleSide}),100);
 curls.frustumCulled=false;scene.add(curls);
 const wakePositions=new Float32Array(34*2*6*3);
 const wakeColors=new Float32Array(34*2*6*4);
 const wakeGeometry=new T.BufferGeometry();
 wakeGeometry.setAttribute('position',new T.BufferAttribute(wakePositions,3));
 wakeGeometry.setAttribute('color',new T.BufferAttribute(wakeColors,4));
 const wakeSurface=new T.Mesh(wakeGeometry,new T.MeshBasicMaterial({
   vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,
 }));
 wakeSurface.frustumCulled=false;scene.add(wakeSurface);
 const tokenGeometry=new T.OctahedronGeometry(.28);
 const tokens=Array.from({length:16},()=>{
  const gem=new T.Mesh(tokenGeometry,new T.MeshStandardMaterial({color:'#88d7e5',metalness:.27,roughness:.26,emissive:'#103d47'}));scene.add(gem);return gem;
 });
 const pickupMaps = Object.fromEntries(['bottle','yogurt','cheesecake'].map(kind=>{
  const icon=document.createElement('canvas');icon.width=icon.height=96;
  const c=icon.getContext('2d')!;
  c.strokeStyle='#233f41';c.lineWidth=4;c.lineJoin='round';
  if(kind==='bottle'){
   c.fillStyle='#73d7bd';c.beginPath();c.moveTo(37,12);c.lineTo(59,12);c.lineTo(59,29);c.quadraticCurveTo(72,35,72,48);c.lineTo(72,80);c.quadraticCurveTo(48,90,24,80);c.lineTo(24,48);c.quadraticCurveTo(24,35,37,29);c.closePath();c.fill();c.stroke();
   c.fillStyle='#f9de8e';c.fillRect(34,8,28,12);c.fillRect(27,50,42,16);
  }else if(kind==='yogurt'){
   c.fillStyle='#a5d6ef';c.beginPath();c.moveTo(19,30);c.lineTo(77,30);c.lineTo(66,81);c.quadraticCurveTo(48,88,30,81);c.closePath();c.fill();c.stroke();
   c.fillStyle='#fff5dc';c.beginPath();c.ellipse(48,30,32,12,0,0,7);c.fill();c.stroke();
   c.fillStyle='#8263a5';c.beginPath();c.arc(48,57,9,0,7);c.fill();
  }else{
   c.fillStyle='#fae1a1';c.beginPath();c.moveTo(11,51);c.lineTo(65,23);c.lineTo(85,36);c.lineTo(85,66);c.lineTo(11,81);c.closePath();c.fill();c.stroke();
   c.fillStyle='#bd7341';c.beginPath();c.moveTo(13,72);c.lineTo(83,58);c.lineTo(83,65);c.lineTo(13,79);c.fill();
   c.fillStyle='#d85e69';c.beginPath();c.arc(62,34,8,0,7);c.fill();
  }
  const map=new T.CanvasTexture(icon);map.colorSpace=T.SRGBColorSpace;return [kind,map];
 }));
 const pickupSprites=tokens.map(()=>{
  const sprite=new T.Sprite(new T.SpriteMaterial({transparent:true,alphaTest:.1}));
  sprite.scale.set(1.35,1.35,1);scene.add(sprite);return sprite;
 });
 const step=34;
 const grassBlade=new T.Shape();grassBlade.moveTo(-.22,0);grassBlade.quadraticCurveTo(-.30,.38,-.16,.60);grassBlade.quadraticCurveTo(-.10,.28,-.04,.04);grassBlade.quadraticCurveTo(.04,.62,.17,.81);grassBlade.quadraticCurveTo(.10,.30,.15,.02);grassBlade.quadraticCurveTo(.30,.38,.43,.43);grassBlade.quadraticCurveTo(.26,.12,.27,0);grassBlade.closePath();
 const reeds=new T.InstancedMesh(new T.ShapeGeometry(grassBlade,5),material('#6d9650'),900);reeds.frustumCulled=false;scene.add(reeds);
 let initialized=false, terrainFrame=0, visibleSceneDetected=false;
 trees.count=840;leaves.count=840;trunk.count=56;shades.count=56;brushwood.count=55;curls.count=50;
 function matrix(mesh:T.InstancedMesh,index:number,x:number,y:number,z:number,w:number,h:number,l:number,rx=0,ry=0) {
  dummy.position.set(x,y,z);dummy.scale.set(w,h,l);dummy.rotation.set(rx,ry,0);dummy.updateMatrix();mesh.setMatrixAt(index,dummy.matrix);
 }
 const sponsorMaterial=new T.MeshBasicMaterial({side:T.DoubleSide,depthTest:false,depthWrite:false,fog:false,toneMapped:false});
 const sponsorPanel=new T.Mesh(new T.PlaneGeometry(1,1),sponsorMaterial);
 sponsorPanel.visible=false;sponsorPanel.renderOrder=100;
 scene.add(sponsorPanel);
 let sponsorImage:HTMLImageElement|undefined;
 return {
  render(input:RiverView) {
   const {width,player:avatar,bend,offset,firstPerson}=input, unit=30/Math.max(500,width);
   const originHeight=riverElevation(offset-avatar.y);
   const Y=(y:number)=>riverElevation(offset-y)-originHeight;
   const reach=riverReach(offset-avatar.y);
   water.uniforms.clock.value=input.waterPhase*.061;
   const pivot=width*.5, half=(input.right-input.left)*unit/2;
   const X=(x:number,y:number)=>(x+bend(y)-pivot)*unit;
   const Z=(y:number)=>(y-avatar.y)*.083;
   const strips=[bed,...sand,...lawn,...banks];
   for(let i=0;i<rows;i++){
    const y=avatar.y+(i-43)*step,z=Z(y),center=bend(y)*unit, surface=Y(y);
    bed.data.set([center-half,surface,z,center+half,surface,z],i*6);
    for(let s=0;s<2;s++){
     const side=s?1:-1, edge=center+half*side, world=y-offset;
     const beach=2.2+Math.sin(world*.013+s*1.6)*.92+Math.cos(world*.031)*.28;
     const rise=2.1+Math.sin(world*.006+s*2)*1.25+Math.cos(world*.021+s)*.38;
     sand[s].data.set([edge,surface+.022,z,edge+side*beach,surface+.12,z],i*6);
     banks[s].data.set([edge+side*beach,surface+.12,z,edge+side*(beach+2.25),surface+rise,z],i*6);
     lawn[s].data.set([edge+side*(beach+2.25),surface+rise,z,edge+side*55,surface+rise+3.4+Math.sin(world*.009+s)*1.4,z],i*6);
    }
   }
   for(const {geo,uv} of strips){
    for(let i=0;i<rows;i++){
     const v=(i*step+avatar.y-offset)*.006;
     uv.set([0,v,1,v],i*4);
    }
    geo.attributes.position.needsUpdate=true;
    geo.attributes.uv.needsUpdate=true;
    if(geo!==bed.geo&&terrainFrame%6===0)geo.computeVertexNormals();
   }
   const firstGrassRow=Math.floor((avatar.y-offset)/36)-32;
   for(let i=0;i<900;i++){
    const row=firstGrassRow+Math.floor(i/15),key=row*97+i%15,side=i%2?1:-1,bankSide=side>0?1:0;
    const world=row*36+(Math.sin(key*4.13)*.5+.5)*32,y=offset+world;
    const beach=2.2+Math.sin(world*.013+bankSide*1.6)*.92+Math.cos(world*.031)*.28;
    const rise=2.1+Math.sin(world*.006+bankSide*2)*1.25+Math.cos(world*.021+bankSide)*.38;
    const distance=beach+2.3+(Math.sin(key*7.31)*.5+.5)*16;
    const elevation=Y(y)+rise+(distance-beach-2.25)/50*(3.4+Math.sin(world*.009+bankSide)*1.4);
    const size=.38+(Math.cos(key*2.39)*.5+.5)*.8;
    matrix(reeds,i,bend(y)*unit+side*(half+distance),elevation,Z(y),size,size,size,0,key*2.399);
    reeds.setColorAt(i,color.setHSL(.23+(Math.sin(key)*.5+.5)*.10,.32,.28+(Math.cos(key*3)*.5+.5)*.13));
   }
   reeds.instanceMatrix.needsUpdate=true;if(reeds.instanceColor)reeds.instanceColor.needsUpdate=true;
   terrainFrame++;
   const phase=offset%210;
   sponsorPanel.visible=false;
   if(sponsorImage!==input.treeAd?.image){
    sponsorMaterial.map?.dispose();
    sponsorImage=input.treeAd?.image;
    sponsorMaterial.map=sponsorImage?new T.Texture(sponsorImage):null;
    if(sponsorMaterial.map){sponsorMaterial.map.colorSpace=T.SRGBColorSpace;sponsorMaterial.map.needsUpdate=true;}
    sponsorMaterial.needsUpdate=true;
   }
   const firstTreeRow=Math.floor((avatar.y-offset)/91)-13;
   for(let i=0;i<56;i++){
    const side=i%2?1:-1,slot=i%4,row=firstTreeRow+Math.floor(i/4),key=row*137+slot;
    const y=offset+row*91+(slot>1?30:0);
    const x=bend(y)*unit+side*(half+4.8+(Math.sin(key*3.93+slot*.7)*.5+.5)*8.4);
    const z=Z(y), height=3.0+(Math.cos(key*2.83+slot)**2)*4.0;
    matrix(trunk,i,x,Y(y)+1.7,z,1,1,1);
    if(input.treeAd?.row===row&&slot===0){
     sponsorPanel.visible=true;
     sponsorPanel.position.set(bend(y)*unit,Y(y)+13,z);
     sponsorPanel.quaternion.copy(camera.quaternion);
     sponsorPanel.scale.set(6,6*input.treeAd.image.height/input.treeAd.image.width,1);
    }
    matrix(shades,i,x,Y(y)+1.05,z,6.4,6.4,1,-Math.PI/2,0);
    for(let j=0;j<15;j++){
     const n=i*15+j, spruce=Math.abs(key%5)<2;
     const tier=Math.floor(j/3),angle=j*2.399+key*.42;
     const taper=1-tier*.15,spread=height*.19*taper;
     const branchY=Y(y)+1.5+height*(.18+tier*.145);
     matrix(trees,n,x+Math.cos(angle)*spread,branchY,z+Math.sin(angle)*spread,
       spruce?height*.22*taper:0,spruce?height*.21:0,spruce?height*.22*taper:0,-.12,angle);
     const crown=height*(.15+(j%3)*.035);
     matrix(leaves,n,x+Math.cos(angle)*height*.23*taper,Y(y)+1.6+height*(.25+tier*.115),z+Math.sin(angle)*height*.23*taper,
       spruce?0:crown*1.4,spruce?0:crown*.78,spruce?0:crown,0,angle);
     trees.setColorAt(n,color.setHSL(.365+(key%5)*.008,.28,.18+tier*.035+(j%3)*.014));
     leaves.setColorAt(n,color.setHSL(.27+(key%5)*.018,.31,.23+tier*.036+(j%3)*.017));
    }
   }
   shades.instanceMatrix.needsUpdate=true;
   trunk.instanceMatrix.needsUpdate=true;trees.instanceMatrix.needsUpdate=true;
   if(trees.instanceColor)trees.instanceColor.needsUpdate=true;
   leaves.instanceMatrix.needsUpdate=true;
   if(leaves.instanceColor)leaves.instanceColor.needsUpdate=true;
   for(let i=0;i<55;i++){
    const side=i%2?1:-1;
    const y=avatar.y-1170+(Math.floor(i/2)*83+phase*1.2)%1250;
    const x=bend(y)*unit+side*(half+1.7+(i*37%15)*.29);
    const size=.21+(i%9)*.081;
    matrix(brushwood,i,x,Y(y)+.13+size*.37,Z(y),size*1.52,size*.65,size*.8,0,i);
    brushwood.setColorAt(i,color.setHSL(i%3?.26:.115,.26+i%7*.024,.35+i%8*.027));
   }
   brushwood.instanceMatrix.needsUpdate=true;
   if(brushwood.instanceColor)brushwood.instanceColor.needsUpdate=true;
   for(let i=0;i<50;i++){
    const y=avatar.y-1180+((i*91+input.waterPhase*1.12)%1250+1250)%1250;
    const x=bend(y)*unit+Math.sin(i*9.137)*half*.88;
    matrix(curls,i,x,Y(y)+.025,Z(y),.55+(i%5)*.21,1,1,-Math.PI/2+reach.flow*.05,Math.sin(i*7)*.17);
   }
   curls.instanceMatrix.needsUpdate=true;
   let wakeVertex=0;
   for(let i=1;i<input.wake.length;i++){
    const a=input.wake[i-1],b=input.wake[i];
    for(const side of [-1,1]){
     for(const [sample,outer] of [[a,0],[a,1],[b,0],[b,0],[a,1],[b,1]] as const){
      const age=Math.max(0,offset-sample.offset);
      const y=sample.y+age;
      const spread=.45+age*.007+sample.power*.12;
      const feather=.07+age*.0013;
      const x=X(sample.x,y)+side*(spread+outer*feather);
      const opacity=Math.max(0,1-age/205)*(.21+sample.power*.31)*(outer?.31:1);
      wakePositions.set([x,Y(y)+.039,Z(y)],wakeVertex*3);
      wakeColors.set([.68,.90,.82,opacity],wakeVertex*4);
      wakeVertex++;
     }
    }
   }
   wakeGeometry.setDrawRange(0,wakeVertex);
   wakeGeometry.attributes.position.needsUpdate=true;
   wakeGeometry.attributes.color.needsUpdate=true;
   const moving=offset*.016;
   const playerX=X(avatar.x,avatar.y), roll=input.lean;
   player.boat.position.set(playerX,.31+Math.sin(moving)*.07,0);
   boatShade.position.set(playerX,.018,0);
   player.boat.rotation.set(.02*Math.cos(moving),-roll*.52,roll*.22);
   player.passenger.visible=!firstPerson;
   player.oar.rotation.set(input.paddle*.48*Math.sin(moving*3),0,input.paddle*.21*Math.cos(moving*3));
   others.forEach((rig,i)=>{
    const other=input.canoes[i];rig.boat.visible=Boolean(other);
    if(!other)return;
    rig.boat.position.set(X(other.x,other.y),Y(other.y)+.3+Math.sin(moving+i)*.04,Z(other.y));
    rig.boat.rotation.y=Math.sin(i+other.y*.02)*.16;
    rig.paint.color.setHSL(other.hue/360,.42,.49);
   });
   rocks.forEach((mesh,i)=>{
    const rock=input.rocks[i];mesh.visible=Boolean(rock);
    if(!rock)return;
    mesh.position.set(X(rock.x,rock.y),Y(rock.y)+.12,Z(rock.y));mesh.rotation.set(.18,rock.tilt*6,.2);
    mesh.scale.set(rock.r*unit,rock.r*unit*.65,rock.r*.078);
   });
   tokens.forEach((mesh,i)=>{
    const item=input.treasures[i];const sprite=pickupSprites[i];
    sprite.visible=Boolean(item?.kind);mesh.visible=Boolean(item&&!item.kind);
    if(!item)return;
    mesh.position.set(X(item.x,item.y),Y(item.y)+.52+Math.sin(moving+i)*.13,Z(item.y));mesh.rotation.y=moving+i;
    if(item.kind){sprite.position.copy(mesh.position);sprite.material.map=pickupMaps[item.kind];sprite.material.needsUpdate=true;}
    mesh.material.color.set(item.rarity==='legendary'?'#ffcd72':item.rarity==='rare'?'#b6aae8':'#87d8d0');
   });
   eye.set(playerX,firstPerson?1.35:4.7,firstPerson?.24:7.25);
   if(!initialized||firstPerson){camera.position.copy(eye);initialized=true;}else if(Math.abs(camera.position.x-eye.x)>.55 || Math.abs(camera.position.z-eye.z)>.1) camera.position.lerp(eye,.36);
   target.set(playerX+(bend(avatar.y-138)-bend(avatar.y))*unit*.28+(input.impactSide ?? 0)*(input.impact ?? 0)*.18,Y(avatar.y-138)+(firstPerson?.70:.07),firstPerson?-13:-11);
   const shake=input.impact ?? 0;
   camera.position.x+=Math.sin(performance.now()*.085)*shake*.13;
   camera.position.y+=Math.cos(performance.now()*.071)*shake*.055;
   camera.lookAt(target);renderer.info.reset();renderer.render(scene,camera);
   // A clear-color-only frame must never hide the working 2D river renderer.
   if(renderer.info.render.calls===0)return false;
   visibleSceneDetected ||= hasVisibleScenePixels();
   return visibleSceneDetected;
  },
 };
}
