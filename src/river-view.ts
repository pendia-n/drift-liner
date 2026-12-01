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
 const rows=38;
 function strip(mat:T.Material) {
  const geo=new T.BufferGeometry(), data=new Float32Array(rows*6);
  const corners=[];
  for(let i=1;i<rows;i++){const j=i*2;corners.push(j-2,j-1,j,j-1,j+1,j);}
  geo.setAttribute('position',new T.BufferAttribute(data,3));geo.setIndex(corners);
  const mesh=new T.Mesh(geo,mat);mesh.frustumCulled=false;scene.add(mesh);
  return {geo,data};
 }
 const bed=strip(material('#367981',.31));
 const sand=[strip(material('#c4ac72')),strip(material('#c4ac72'))];
 const lawn=[strip(material('#406d53')),strip(material('#406d53'))];
 const banks=[strip(material('#b18253')),strip(material('#b18253'))];
 const wood=material('#663f2c'), leather=material('#372942'), skin=material('#dca26f');
 const glossy=new T.MeshStandardMaterial({color:'#e4b26a',roughness:.48});
 function canoe() {
  const boat=new T.Group();
  const paint=material('#b45336',.56), inner=material('#edbb76',.65);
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
  for(const z of [-.65,.42]){const seat=new T.Mesh(new T.BoxGeometry(.83,.065,.24),wood);seat.position.set(0,.22,z);boat.add(seat);}
  const passenger=new T.Group();passenger.position.set(0,.18,.26);boat.add(passenger);
  const coat=new T.Mesh(new T.CapsuleGeometry(.22,.34,4,10),leather);coat.position.y=.30;passenger.add(coat);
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
 const rockMaterial=material('#746d71'), rockGeometry=new T.IcosahedronGeometry(1,1);
 const rocks=Array.from({length:12},()=>{
  const mesh=new T.Mesh(rockGeometry,rockMaterial);scene.add(mesh);return mesh;
 });
 const pine=new T.ConeGeometry(1,1,7);
 const trees=new T.InstancedMesh(pine,material('#ffffff'),168);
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
 const step=49;
 let initialized=false;
 function matrix(mesh:T.InstancedMesh,index:number,x:number,y:number,z:number,w:number,h:number,l:number,rx=0,ry=0) {
  dummy.position.set(x,y,z);dummy.scale.set(w,h,l);dummy.rotation.set(rx,ry,0);dummy.updateMatrix();mesh.setMatrixAt(index,dummy.matrix);
 }
 return {
  render(input:RiverView) {
   const {width,player:avatar,bend,offset,firstPerson}=input, unit=30/Math.max(500,width);
   const pivot=width*.5, half=(input.right-input.left)*unit/2;
   const X=(x:number,y:number)=>(x+bend(y)-pivot)*unit;
   const Z=(y:number)=>(y-avatar.y)*.083;
   const strips=[bed,...sand,...lawn,...banks];
   for(let i=0;i<rows;i++){
    const y=avatar.y+(i-30)*step,z=Z(y),center=bend(y)*unit;
    bed.data.set([center-half,.0,z,center+half,.0,z],i*6);
    for(let s=0;s<2;s++){
     const side=s?1:-1, edge=center+half*side;
     sand[s].data.set([edge,.02,z,edge+side*2.7,.1,z],i*6);
     banks[s].data.set([edge+side*2.7,.1,z,edge+side*4.8,1.05,z],i*6);
     lawn[s].data.set([edge+side*4.8,1.05,z,edge+side*55,1.48+Math.sin(y*.001)*.3,z],i*6);
    }
   }
   for(const {geo} of strips){geo.attributes.position.needsUpdate=true;geo.computeVertexNormals();}
   const phase=offset%210, base=Math.floor(offset/210);
   for(let i=0;i<56;i++){
    const side=i%2?1:-1, key=base*137+Math.floor(i/2);
    const y=avatar.y-1170+Math.floor(i/4)*91+phase*.433+(i%4>1?30:0);
    const x=bend(y)*unit+side*(half+4.8+(Math.sin(key*3.93+i*.7)*.5+.5)*8.4);
    const z=Z(y), height=3.0+(Math.cos(key*2.83+i)**2)*4.0;
    matrix(trunk,i,x,1.7,z,1,1,1);
    for(let j=0;j<3;j++){
     const n=i*3+j, wide=height*(.35-j*.073);
     matrix(trees,n,x,1.3+height*(.27+j*.22),z,wide,height*.49,wide,0,key*.42);
     trees.setColorAt(n,color.setHSL(.32+(key%5)*.021,.39,.33+j*.046));
    }
   }
   trunk.instanceMatrix.needsUpdate=true;trees.instanceMatrix.needsUpdate=true;
   if(trees.instanceColor)trees.instanceColor.needsUpdate=true;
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
   eye.set(playerX,firstPerson?1.31:5.7,firstPerson?.13:8.1);
   if(!initialized){camera.position.copy(eye);initialized=true;}else camera.position.lerp(eye,.27);
   target.set(playerX+(bend(avatar.y-138)-bend(avatar.y))*unit*.28,firstPerson?.70:.07,firstPerson?-13:-11);
   camera.lookAt(target);renderer.render(scene,camera);
  },
 };
}
