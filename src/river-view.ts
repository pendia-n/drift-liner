import * as T from 'three';
type Position = { x: number; y: number };
type RiverView = {
 width: number; height: number; left: number; right: number; offset: number; lean: number; paddle: number;
 player: Position; bend: (y: number) => number; firstPerson: boolean;
 rocks: (Position & { r: number; tilt: number })[];
 canoes: (Position & { hue: number })[];
 treasures: (Position & { rarity: string })[];
};

export function createRiverView(canvas: HTMLCanvasElement) {
 const renderer = new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(1.35,window.devicePixelRatio || 1));
 renderer.toneMapping=T.ACESFilmicToneMapping;
 renderer.toneMappingExposure=1.38;
 const scene = new T.Scene();
 scene.background=new T.Color('#a9cab7');
 scene.fog=new T.FogExp2('#a9cab7',.024);
 scene.add(new T.HemisphereLight('#fdf4d0','#395653',2.4));
 const sun=new T.DirectionalLight('#fff0c1',2.9);sun.position.set(-14,28,-33);scene.add(sun);
 const camera = new T.PerspectiveCamera(54,1,.09,151);
 const target=new T.Vector3(),eye=new T.Vector3();
 const resize=new ResizeObserver(()=>{
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
 });
 resize.observe(canvas);
 const material=(color:string,roughness=.85)=>new T.MeshStandardMaterial({color,roughness,flatShading:true,side:T.DoubleSide});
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
      vec2 p=vec2(vSurface.x,vSurface.z+clock*.79);
      float a=sin(dot(p,vec2(1.05,.72))+clock*.27);
      float b=sin(dot(p,vec2(-.43,1.97))+clock*.69);
      float c=sin(dot(p,vec2(3.21,-.37))+clock*1.14);
      vec3 N=normalize(vec3(a*.095+b*.032+c*.017,1.0,b*.095+c*.04));
      vec3 sight=normalize(cameraPosition-vSurface);
      float grazing=pow(1.0-clamp(dot(N,sight),0.0,1.0),2.7);
      float nearBank=pow(abs(vEdge.x-.5)*2.0,5.5);
      float cloth=sin(p.x*.62+sin(p.y*.38)*1.3)*sin(p.y*.58+cos(p.x*.43));
      vec3 water=mix(vec3(.045,.195,.211),vec3(.18,.37,.31),nearBank*.87);
      vec3 sky=mix(vec3(.37,.56,.47),vec3(.63,.65,.49),clamp(.65+a*.22+b*.15,0.,1.));
      vec3 reflection=reflect(-sight,N);
      float sun=pow(max(0.0,dot(reflection,normalize(vec3(-.32,.42,-.85)))),34.0);
      float ripples=pow(.5+.5*sin(p.y*4.8+a*.81+p.x*.15),10.0);
      float foam=smoothstep(.78,.97,nearBank+cloth*.18+c*.08)*ripples;
      float shoal=pow(max(0.,cloth),2.)*nearBank*(1.-grazing)*.18;
      vec3 surface=mix(water,sky,grazing*.78)+vec3(.89,.71,.36)*sun*.57+vec3(.42,.55,.44)*(foam*.20+shoal)+ripples*.029;
      surface=mix(surface,vec3(.52,.67,.54),smoothstep(20.,91.,distance(cameraPosition,vSurface))*.86);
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
  const sides=14;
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
  const head=new T.Mesh(new T.SphereGeometry(.18,12,8),skin);head.position.y=.65;passenger.add(head);
  const hat=new T.Mesh(new T.CylinderGeometry(.13,.21,.11,10),wood);hat.position.y=.78;passenger.add(hat);
  const oar=new T.Group();oar.position.y=.43;
  const shaft=new T.Mesh(new T.CylinderGeometry(.037,.037,2.1,8),wood);shaft.rotation.z=Math.PI/2;oar.add(shaft);
  for(const side of [-1,1]){
   const blade=new T.Mesh(new T.SphereGeometry(1,10,7),glossy);blade.scale.set(.29,.045,.15);blade.position.x=side*1.12;oar.add(blade);
  }
  boat.add(oar);scene.add(boat);
  return {boat,paint,passenger,oar};
 }
 const player=canoe();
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
 rockMaterial.vertexColors=true;
 const rocks=Array.from({length:12},()=>{
  const mesh=new T.Mesh(rockGeometry,rockMaterial);scene.add(mesh);return mesh;
 });
 const pine=new T.ConeGeometry(1,1,7);
 const trees=new T.InstancedMesh(pine,material('#ffffff'),168);
 const leaves=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),material('#ffffff'),168);
 leaves.frustumCulled=false;scene.add(leaves);
 const brushwood=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),material('#ffffff'),110);
 brushwood.frustumCulled=false;scene.add(brushwood);
 trees.frustumCulled=false;scene.add(trees);
 const trunk=new T.InstancedMesh(new T.CylinderGeometry(.12,.2,1.3,6),wood,56);
 trunk.frustumCulled=false;scene.add(trunk);
 const dummy=new T.Object3D(), color=new T.Color();
 const curls=new T.InstancedMesh(new T.PlaneGeometry(1,.052),new T.MeshBasicMaterial({color:'#b8e4d1',transparent:true,opacity:.47,side:T.DoubleSide}),100);
 curls.frustumCulled=false;scene.add(curls);
 const tokenGeometry=new T.OctahedronGeometry(.28);
 const tokens=Array.from({length:16},()=>{
  const gem=new T.Mesh(tokenGeometry,new T.MeshStandardMaterial({color:'#88d7e5',metalness:.27,roughness:.26,emissive:'#103d47'}));scene.add(gem);return gem;
 });
 const step=34;
 let initialized=false;
 function matrix(mesh:T.InstancedMesh,index:number,x:number,y:number,z:number,w:number,h:number,l:number,rx=0,ry=0) {
  dummy.position.set(x,y,z);dummy.scale.set(w,h,l);dummy.rotation.set(rx,ry,0);dummy.updateMatrix();mesh.setMatrixAt(index,dummy.matrix);
 }
 return {
  render(input:RiverView) {
   const {width,player:avatar,bend,offset,firstPerson}=input, unit=30/Math.max(500,width);
   water.uniforms.clock.value=offset*.061;
   const pivot=width*.5, half=(input.right-input.left)*unit/2;
   const X=(x:number,y:number)=>(x+bend(y)-pivot)*unit;
   const Z=(y:number)=>(y-avatar.y)*.083;
   const strips=[bed,...sand,...lawn,...banks];
   for(let i=0;i<rows;i++){
    const y=avatar.y+(i-43)*step,z=Z(y),center=bend(y)*unit;
    bed.data.set([center-half,.0,z,center+half,.0,z],i*6);
    for(let s=0;s<2;s++){
     const side=s?1:-1, edge=center+half*side, world=y-offset;
     const beach=2.2+Math.sin(world*.013+s*1.6)*.92+Math.cos(world*.031)*.28;
     const rise=.8+Math.sin(world*.006+s*2)*.49;
     sand[s].data.set([edge,.022,z,edge+side*beach,.12,z],i*6);
     banks[s].data.set([edge+side*beach,.12,z,edge+side*(beach+2.25),rise,z],i*6);
     lawn[s].data.set([edge+side*(beach+2.25),rise,z,edge+side*55,rise+.9,z],i*6);
    }
   }
   for(const {geo,uv} of strips){
    for(let i=0;i<rows;i++){
     const v=(i*step+avatar.y-offset)*.006;
     uv.set([0,v,1,v],i*4);
    }
    geo.attributes.position.needsUpdate=true;
    geo.attributes.uv.needsUpdate=true;
    if(geo!==bed.geo)geo.computeVertexNormals();
   }
   const phase=offset%210, base=Math.floor(offset/210);
   for(let i=0;i<56;i++){
    const side=i%2?1:-1, key=base*137+Math.floor(i/2);
    const y=avatar.y-1170+Math.floor(i/4)*91+phase*.433+(i%4>1?30:0);
    const x=bend(y)*unit+side*(half+4.8+(Math.sin(key*3.93+i*.7)*.5+.5)*8.4);
    const z=Z(y), height=3.0+(Math.cos(key*2.83+i)**2)*4.0;
    matrix(trunk,i,x,1.7,z,1,1,1);
    for(let j=0;j<3;j++){
     const n=i*3+j, wide=height*(.35-j*.073);
     const spruce=i%5<2;
     matrix(trees,n,x,1.3+height*(.27+j*.22),z,spruce?wide:0,spruce?height*.49:0,spruce?wide:0,0,key*.42);
     const branchY=1.6+height*(.28+j*.15);
     const crown=height*(.31-j*.037);
     matrix(leaves,n,x+Math.cos(i+j*2)*.72,branchY,z+Math.sin(i+j*2)*.8,spruce?0:crown,spruce?0:crown*.77,spruce?0:crown*.88,0,key*.27);
     trees.setColorAt(n,color.setHSL(.33+(key%5)*.021,.37,.28+j*.048));
     leaves.setColorAt(n,color.setHSL(.248+(key%5)*.027,.43,.32+j*.065));
    }
   }
   trunk.instanceMatrix.needsUpdate=true;trees.instanceMatrix.needsUpdate=true;
   if(trees.instanceColor)trees.instanceColor.needsUpdate=true;
   leaves.instanceMatrix.needsUpdate=true;
   if(leaves.instanceColor)leaves.instanceColor.needsUpdate=true;
   for(let i=0;i<110;i++){
    const side=i%2?1:-1;
    const y=avatar.y-1170+(Math.floor(i/2)*83+phase*1.2)%1250;
    const x=bend(y)*unit+side*(half+1.7+(i*37%15)*.29);
    const size=.21+(i%9)*.081;
    matrix(brushwood,i,x,.13+size*.37,Z(y),size*1.52,size*.65,size*.8,0,i);
    brushwood.setColorAt(i,color.setHSL(i%3?.26:.115,.26+i%7*.024,.35+i%8*.027));
   }
   brushwood.instanceMatrix.needsUpdate=true;
   if(brushwood.instanceColor)brushwood.instanceColor.needsUpdate=true;
   for(let i=0;i<100;i++){
    const y=avatar.y-1180+(i*91+offset*1.12)%1250;
    const x=bend(y)*unit+Math.sin(i*9.137)*half*.88;
    matrix(curls,i,x,.025,Z(y),.55+(i%5)*.21,1,1,-Math.PI/2,Math.sin(i*7)*.17);
   }
   curls.instanceMatrix.needsUpdate=true;
   const moving=offset*.016;
   const playerX=X(avatar.x,avatar.y), roll=input.lean;
   player.boat.position.set(playerX,.31+Math.sin(moving)*.07,0);
   player.boat.rotation.set(.02*Math.cos(moving),-roll*.52,roll*.22);
   player.passenger.visible=!firstPerson;
   player.oar.rotation.set(input.paddle*.48*Math.sin(moving*3),0,input.paddle*.21*Math.cos(moving*3));
   others.forEach((rig,i)=>{
    const other=input.canoes[i];rig.boat.visible=Boolean(other);
    if(!other)return;
    rig.boat.position.set(X(other.x,other.y),.3+Math.sin(moving+i)*.04,Z(other.y));
    rig.boat.rotation.y=Math.sin(i+other.y*.02)*.16;
    rig.paint.color.setHSL(other.hue/360,.42,.49);
   });
   rocks.forEach((mesh,i)=>{
    const rock=input.rocks[i];mesh.visible=Boolean(rock);
    if(!rock)return;
    mesh.position.set(X(rock.x,rock.y),.12,Z(rock.y));mesh.rotation.set(.18,rock.tilt*6,.2);
    mesh.scale.set(rock.r*unit,rock.r*unit*.65,rock.r*.078);
   });
   tokens.forEach((mesh,i)=>{
    const item=input.treasures[i];mesh.visible=Boolean(item);
    if(!item)return;
    mesh.position.set(X(item.x,item.y),.52+Math.sin(moving+i)*.13,Z(item.y));mesh.rotation.y=moving+i;
    mesh.material.color.set(item.rarity==='legendary'?'#ffcd72':item.rarity==='rare'?'#b6aae8':'#87d8d0');
   });
   eye.set(playerX,firstPerson?1.35:4.7,firstPerson?.24:7.25);
   if(!initialized){camera.position.copy(eye);initialized=true;}else camera.position.lerp(eye,.27);
   target.set(playerX+(bend(avatar.y-138)-bend(avatar.y))*unit*.28,firstPerson?.70:.07,firstPerson?-13:-11);
   camera.lookAt(target);renderer.render(scene,camera);
  },
 };
}
