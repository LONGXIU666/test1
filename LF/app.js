
'use strict';
window.__lhStarted=true;
const notes=[
 ['好好吃饭','每次掀开锅盖','都有你爱吃的那道菜'],
 ['睡个好觉','今夜的梦里有海','醒来枕边有阳光'],
 ['一路有花','走过的每条小路','都有花为你开'],
 ['心想事成','随口说过的小愿望','后来都成了真'],
 ['自在如风','想出发就出发','想歇脚就歇脚'],
 ['有人懂你','说到一半的话','总有人笑着接住'],
 ['闪闪发光','你眼里的那束光','一直都在'],
 ['好运常在','赶得上落日','也赶得上末班车'],
 ['平安喜乐','每次出发都尽兴','每次回家都平安'],
 ['万事胜意','明天的好消息','比期待的多一点'],
 ['常有惊喜','在平常的星期三','也能收到一束花'],
 ['开怀大笑','笑到肚子痛的日子','再多一点']
]
const letters=[
[
 '有些话平时懒得说，',
 '今天借你生日，全给你补上。',
 '新的一岁，少熬几个通宵，',
 '愿你身体健康，万事如意。',
 '少说几句没事，多喊几次',
 '出来吃饭，我一定到。',
 '有难处，哥们儿替你分担。',
 '生日快乐，我的好哥们。',
],[
 '兄弟，平时各忙各的，',
 '真有事，你喊一声我就到。',
 '新的一岁，愿你少点硬撑，',
 '累了就歇，烦了就喊我出来。',
 '不用事事都自己扛着，',
 '在我这儿，你可以做回自己。',
 '愿你平安喜乐，心想事成。',
 '生日快乐，永远是好兄弟。',
],[
 '别的先不说，生日快乐，',
 '这四个字，今天得认真讲。',
 '作为你的好朋友兼好哥们，',
 '新的一岁，吃好喝好睡好，',
 '想做的事，尽管放手去做，',
 '真累了，就回头喊一声，',
 '有空常聚，别总自己扛，',
 '愿你身体健康，万事胜意。',
]
]
let letter=letters[0]
const PI=Math.PI, T=PI*2, {sin,cos,min,max,sqrt,pow,abs,floor}=Math
const clamp=x=>min(1,max(0,x)),smooth=x=>(x=clamp(x),x*x*(3-2*x)),out=x=>1-pow(1-clamp(x),3)
const rng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
function painter(canvas,assets,layer,reduced=false){
 const ctx=canvas.getContext('2d',{alpha:false}),R=rng(989)
 let c=ctx,W,H,U,X,Y,S,bg=null,ratio,mobile,clock=0,cache=new Map(),economy=false,scene=-1,P=1,footTop=0,letterBox=null
 function clearCache(){
  for(const l of cache.values()){l.width=1;l.height=1}
  cache.clear()
 }
 function cached(key,x,y,w,h,draw,q=U){
  if(q===U&&key!=='stationery'){x=Math.round(x*q)/q;y=Math.round(y*q)/q}
  let l=cache.get(key)
  if(!l){
   l=layer(Math.ceil(w*q),Math.ceil(h*q))
   const parent=c
   c=l.getContext('2d');c.setTransform(q,0,0,q,-x*q,-y*q);draw();c=parent
   cache.set(key,l)
  }
  c.drawImage(l,x,y,l.width/q,l.height/q)
 }
 const points=Array.from({length:540},()=>[R(),R(),R(),R(),R(),R()])
 const star='#ffe29e',cream='#fff4d4',snow='#fffaf0'
 function framePath(x,y,w,h,r){
  c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()
 }
 function panel(x,y,w,h,r,fill,stroke,lw=.7){
  framePath(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.lineWidth=lw;c.strokeStyle=stroke;c.stroke()}
 }
 function disk(x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,T);c.fill()}
 function path(pts,color,width=1){c.strokeStyle=color;c.lineWidth=width;c.beginPath();for(let i=0;i<pts.length;i+=2){i?c.lineTo(pts[i],pts[i+1]):c.moveTo(pts[i],pts[i+1])}c.stroke()}
 function grad(x,y,w,h,...colors){const g=c.createLinearGradient(x,y,x+w,y+h);colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));return g}
 const glows={}
 function glow(x,y,r,col='#ffb648',a=.5,q=1){
  if(a<=0||r<=0)return
  if(!glows[col]){
   const l=layer(128,128),p=l.getContext('2d'),g=p.createRadialGradient(64,64,0,64,64,64)
   for(const [pos,s] of [[0,'ff'],[.12,'bb'],[.32,'66'],[.6,'20'],[1,'00']])g.addColorStop(pos,col+s)
   p.fillStyle=g;p.fillRect(0,0,128,128);glows[col]=l
  }
  let b=c.globalAlpha;c.globalAlpha=b*clamp(a);c.drawImage(glows[col],x-r,y-r*q,r*2,r*2*q);c.globalAlpha=b
 }
 function spark(x,y,r,color=cream,d=.68){
  if(r<.05)return
  c.beginPath();c.moveTo(x,y-r);c.quadraticCurveTo(x+r*.088,y-r*.09,x+d*r,y);c.quadraticCurveTo(x+r*.088,y+r*.09,x,y+r);c.quadraticCurveTo(x-r*.088,y+r*.09,x-d*r,y);c.quadraticCurveTo(x-r*.088,y-r*.09,x,y-r);c.fillStyle=color;c.fill()
 }
 function mark(x,y,r,color,inner=.49){
  c.beginPath()
  for(let i=0;i<10;i++){let a=i*PI/5,b=i%2?r*inner:r;c.lineTo(x+sin(a)*b,y-cos(a)*b)}
  c.closePath();c.fillStyle=color;c.fill()
 }
 function txt(s,x,y,size,font='pen',color=cream,space=0,align='center'){
  c.fillStyle=color;c.font=size+'px '+font+', hand, vibes, serif';c.textAlign=align;c.textBaseline='alphabetic'
  if(!space){c.fillText(s,x,y);return}
  let w=size+space;x-=align==='center'?w*(s.length-1)*.5:0
  for(let ch of s){c.fillText(ch,x,y);x+=w}
 }
 function dash(x,y,w,dir=1){
  path([x,y,x+dir*w,y],grad(x,y,w*dir,0,'#ffdf8900','#ffe398'),.65)
  spark(x+dir*w,y,4.5,star);disk(x+dir*(w-8),y,1.15,star)
 }
 function script(s,y,sz){
  c.save();c.translate(X,y);c.rotate(-.045)
  c.font=sz+'px vibes'
  let w=c.measureText(s).width/2
  c.shadowColor='#ffab4759';c.shadowBlur=9*U
  txt(s,0,.26*sz,sz,'vibes',grad(0,-sz*.76,0,sz*1.25,'#fffbd8','#ffe2a2','#ffbf67'))
  const len=min(38,(W/2-w-16)*.75)
  if(len>7){dash(-w-len-13,0,len);dash(w+len+13,0,len,-1)}
  c.restore()
 }
 function title(y,w){
  c.save();c.shadowColor='#eaa95f60';c.shadowBlur=9*U
  c.drawImage(assets.title,X-w/2,y-w/6,w,w/3);c.restore()
 }
 function label(line,y,size=16){
  cached('label'+line,X-196,y-30,392,60,()=>{
  c.save();c.shadowColor='#020526';c.shadowBlur=6*U
  txt(line,X,y+size*.36,size,'pen',snow,1.6);c.restore()
  })
 }
 function heading(en,cn,y){
  cached('head'+cn,X-225,y-96,450,160,()=>{
  script(en,y-31,37)
  c.save();c.shadowColor='#ffb85865';c.shadowBlur=12*U
  txt(cn,X,y+31,39,'ink','#fff3d0',3);c.restore()
  })
 }
 function resize(w,h,dpr,light=false,foot=h){
  economy=light;clearCache();if(bg){bg.width=1;bg.height=1}
  U=dpr*min(w/390,h/755);W=w*dpr/U;H=h*dpr/U;X=W/2;Y=H/2;S=min(H,960)
  P=U/dpr;footTop=foot||h
  ratio=w/h;mobile=ratio<.87
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  bg=layer(canvas.width,canvas.height);c=bg.getContext('2d')
  c.scale(U,U);c.imageSmoothingQuality='medium'
  let pic=mobile?assets.night:assets.sea
  let bw=max(W,H*(mobile?.49:1.03)),bh=max(H,W/(mobile?.76:2.2))
  c.drawImage(pic,(W-bw)/2,(H-bh)*.57,bw,bh)
  c.fillStyle=grad(0,0,0,H,'#02092615','#1113452e','#15174a20','#03092a48');c.fillRect(0,0,W,H)
  c=ctx;c.setTransform(U,0,0,U,0,0)
  scene=-1
 }
 const constellation=(x,y,k,coords)=>{
  c.save();c.translate(x,y);c.scale(k,abs(k))
  path(coords,'#ffedc660',.5)
  for(let j=0;j<coords.length;j+=2){
   let e=2+1.4*sin(clock*1.7+j)
   glow(coords[j],coords[j+1],10,'#ffc464',e*.16)
   disk(coords[j],coords[j+1],j%4?1.15:1.75,cream)
   if(j%4===0)spark(coords[j],coords[j+1],e+3.6)
  }c.restore()
 }
 function sky(t,p){
  c.setTransform(1,0,0,1,0,0);c.drawImage(bg,0,0);c.setTransform(U,0,0,U,0,0)
  if(p>0&&p<4){
   c.fillStyle=['','#07052391','#200e4272','#060c3291'][p];c.fillRect(0,0,W,H)
   if(p===1){glow(X,H*.52,325,'#924b53',.29);glow(X,H*.64,245,'#cc6532',.23,.27)}
   if(p===2)glow(X,Y,360,'#e57caa',.25)
  }
  c.save();c.globalCompositeOperation='lighter'
  const n=min(points.length,(economy?48:89)+W*.081)
  for(let i=0;i<n;i++){
   const [a,b,r,s,d,h]=points[i];const x=a*W+sin(t*.24+12*b)*8,y=b*H*.91+5*cos(a*15+t*.43)
   let a1=.6+.4*sin(1.87*t+20*s)
   c.globalAlpha=a1*(r*.64+.36)
   if(i%7===0){glow(x,y,10*a1+3,'#ffbf63',.5);spark(x,y,(2+a1*5)*d+1)}
   else {c.fillStyle=d>.3?cream:'#9eedff';c.fillRect(x,y,.5+r,.6+r)}
  }
  for(let i=0;i<(economy?14:30)+W*.018;i++){
   let [a,b,r,s,f]=points[i],x=a*W+sin(t*.29+i)*10,y=H*(.7+.33*((b-t*(.012+.011*s)+1000)%1)),l=.54+.44*sin(t*2+f*60)
   c.globalAlpha=l*clamp((y/H-.7)*9);glow(x,y,5+r*9,'#ffae38',.8);disk(x,y,.46+r*1.13,cream)
  }
  c.globalAlpha=1
  for(let i=0;i<4;i++){
   let dt=(t+9-i*2.69+.65)%10.76
   if(dt>2.3)continue
   let f=i%2?-1:1
   let x=X+f*(W*(.43+.13*points[i][3])-dt*185),y=H*(.047+i*.072)+dt*85
   let a=smooth(dt/.28)*smooth((2.3-dt)/.97)
   c.globalAlpha=a*.85
   path([x,y,x+f*132,y-60.65],grad(x,y,f*132,-60.65,'#fff5df','#ffdea860','#ffe6b600'),1.25)
   glow(x,y,15,'#ffc36e',.58);spark(x,y,4)
   for(let j=0;j<15;j++){let [s,k,u]=points[j];disk(x+f*s*115,y-s*52.8+4*(k-.5),u*.87,star)}
  }
  c.restore()
  if(W>720){
   c.save();c.globalAlpha=.78
   constellation(X*.37,Y-S*.27,1.04,[0,50,28,31,65,35,89,0,105,50,136,67,154,102])
   constellation(W-X*.22,Y-S*.085,-1.11,[0,0,30,33,22,76,54,85,80,69,122,82,105,119,54,85])
   c.restore()
  }
 }
 function orbit(t,x,y,r,tilt,front=false,k=1){
  c.save();c.translate(x,y);c.rotate(tilt);c.globalCompositeOperation='lighter'
  const begin=front?0:PI,end=begin+PI
  for(let i=0;i<3;i++){
   c.globalAlpha=[.48,.29,.16][i]*k;c.beginPath();c.ellipse(0,0,r+5*i,r*(.24+i*.017),0,begin,end);c.lineWidth=.75;c.strokeStyle='#ffce74';c.stroke()
  }
  for(let i=0;i<(economy?165:355);i++){
   let [a,b,s,d,h]=points[i],v=((a+.039*t)%1)*T
   if(v<begin||v>end)continue
   let j=(s-.45)*(.8+22*h*h)
   let px=(r+j)*cos(v),py=(r*.24+j)*sin(v),z=.67+.32*cos(d*23+2*t)
   c.globalAlpha=(.27+.73*b)*z*k
   if(i%22===0){glow(px,py,12,'#ffb542',.66);spark(px,py,3+5*z)}
   else{let size=.26+d*d*1.52;c.fillStyle=b>.3?'#ffcb71':cream;c.fillRect(px,py,size,size)}
  }
  c.restore()
 }
 function intro(t,movie){
  let y=Y-S*.25,wide=W>600
  cached('cover',X-285,y-130,570,255,()=>{
  script('Happy Birthday',y-(wide?68:58),wide?52:43)
  title(y+11,wide?458:350)
  label(movie?'十一月二十三日，写给你的信':'有一封星光来信，等你开启',y+S*.098,16)
  })
  let b=Y+S*.055+sin(clock*1.48)*5,w=min(W*.93,S*.555)
  const o=w*.50
  glow(X,b,w*.73,'#e0c0ff',.32,.78)
  orbit(clock,X,b,o,-.315,false)
  c.save();c.translate(X,b);c.rotate(-.03+.025*sin(clock*.97))
  c.drawImage(assets.env,-w/2,-w/3,w,w/1.5)
  c.globalCompositeOperation='lighter'
  for(let i=0;i<6;i++){
   const [u,v]=[[-.057,.006],[.007,-.052],[.049,.059],[-.332,-.169],[.281,-.195],[-.278,.226]][i]
   let k=pow(.5+.5*cos(i*2.9+clock*2.25),6)
   glow(w*u,w*v,w*.075,'#ffd371',k*.85);spark(w*u,w*v,w*.046*k,snow)
  }c.restore()
  orbit(clock,X,b,o,-.315,true)
  for(let j=0;j<8;j++){
   const [a,s,h,f]=points[69+j],x=X+(j%2?1:-1)*w*(.27+.15*f)+sin(s*33+clock)*7,y=b+w*(j%3?1:-1)*(.17+.17*s)+8*sin(j*5+clock*1.13)
   c.save();c.translate(x,y);c.rotate(a*5+.28*cos(clock+j))
   glow(0,0,23,'#ffbf63',.55)
   mark(0,0,3.1+4*h,grad(0,-7,0,8,'#fffcd3','#ffdc85','#eb8a3c'));c.restore()
  }
 }

 const icing=rng(6521),cc=['#ffce82','#ffebc6','#ffffec','#ff8e84','#e80b16','#ff6880','#ffd350','#9de5bb','#ffc5b3','#ffc27d']
 let cloud=null,cakeMode=null,preparing=false,cloudData,used=0
 const colors=cc.map(col=>parseInt(col.slice(1),16))
 function grain(x,y,z,col,size,lit,delay,full=false){
  const rgb=colors[col],v=cloudData
  v[used++]=x;v[used++]=y;v[used++]=z;v[used++]=full?1:0
  v[used++]=size;v[used++]=lit;v[used++]=delay;v[used++]=icing()
  v[used++]=(rgb>>16)/255;v[used++]=((rgb>>8)&255)/255;v[used++]=(rgb&255)/255;v[used++]=icing()
 }
 function pauseStage(){
  return new Promise(resolve=> {
   if(window.requestIdleCallback)window.requestIdleCallback(resolve,{timeout:80})
   else requestAnimationFrame(()=>setTimeout(resolve,0))
  })
 }
 async function warmup(){
  if(preparing||economy||reduced||typeof window==='undefined')return
  preparing=true
  let surface=layer(720,672)
  try{
   let gl=surface.getContext('webgl',{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:true,failIfMajorPerformanceCaveat:true,powerPreference:'low-power'})
   if(!gl)return
   surface.addEventListener('webglcontextlost',()=>{cloud=null})
   await pauseStage()
   if(economy)return
   const prog=gl.createProgram()
   function shader(type,source){
    let sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);gl.attachShader(prog,sh);gl.deleteShader(sh)
   }
   shader(gl.VERTEX_SHADER,`
    attribute vec4 xyz,params,tint;
    uniform vec4 time;
    varying lowp vec4 color;
    varying mediump float radius;
    void main(){
      float progress=clamp((time.x-params.z)*1.94,0.0,1.0);
      if(progress<=0.0){gl_Position=vec4(3.,3.,0.,1.);gl_PointSize=1.;color=vec4(0.);radius=0.;return;}
      vec2 xz=mix(mat2(time.y,-time.z,time.z,time.y)*xyz.xz,xyz.xz,xyz.w);
      float q=1.0+xz.y*.00034;
      float wave=.78+.22*sin(params.w*35.+time.x*(1.6+tint.w*2.));
      float lum=progress*params.y*wave*(xz.y<0.0 && xyz.w<.5 ? .43 : 1.);
      float f=(1.-progress)*(1.-progress);
      vec2 pos=vec2(xz.x,-xyz.y*.95+time.w*xz.y)+(vec2(tint.w,params.w)-.5)*vec2(135.,156.)*f;
      gl_Position=vec4(pos*q/vec2(180.,-168.),0.,1.);
      radius=params.x*q*(.81+wave*.27+f);
      gl_PointSize=2.*radius+1.;
      color=vec4(tint.rgb*lum,lum);
    }
   `)
   shader(gl.FRAGMENT_SHADER,`
    precision mediump float;
    varying lowp vec4 color;
    varying mediump float radius;
    void main(){
      vec2 s=clamp((radius+.5)*(1.-2.*abs(gl_PointCoord-.5)),0.,1.);
      gl_FragColor=color*s.x*s.y;
    }
   `)
   gl.linkProgram(prog)
   cloudData=new Float32Array(48000*12)
   await makeCake()
   await pauseStage()
   if(economy||gl.isContextLost())return
   if(!gl.getProgramParameter(prog,gl.LINK_STATUS))return
   gl.useProgram(prog);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
   gl.bufferData(gl.ARRAY_BUFFER,cloudData.subarray(0,used),gl.STATIC_DRAW)
   for(const [i,name] of ['xyz','params','tint'].entries()){
    const loc=gl.getAttribLocation(prog,name)
    gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,4,gl.FLOAT,false,48,i*16)
   }
   gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE)
   const time=gl.getUniformLocation(prog,'time')
   cloud=(t,a,b,slope)=>{
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform4f(time,t,a,b,slope)
    gl.drawArrays(gl.POINTS,0,used/12)
    c.drawImage(surface,-180,-168,360,336)
   }
  } catch(e){cloud=null}finally{cloudData=null}
 }
 const regions=[[0,0,655,239,-164,28.5],[661,0,534,283,-133.5,-10],[0,289,526,264,-131.5,-41.5],[532,289,516,196,-130,-41.5],[1054,289,369,228,-92.5,-71],[0,559,361,208,-90.5,-96.5],[367,559,336,136,-85.5,-96.5],[709,559,102,104,-25.5,-135]]
 function baked(t){
  c.save()
  c.translate(0,sin(t*1.3)*1.8)
  for(let i=0;i<regions.length;i++){
   let k=smooth((t-i*.44)/.77)
   if(k<=0)break
   const [sx,sy,w,h,x,y]=regions[i]
   c.globalAlpha=k*(.95+.05*sin(t*2+i))
   c.drawImage(assets.atlas,sx,sy,w,h,x,y+10*(1-k),w/2,h/2)
  }
  c.restore()
 }


 function ring(rad,h,n,clr,sz,alpha,blur,delay){
  for(let i=0;i<n;i++){
   let a=T*icing(),r=rad+(icing()-.5)*blur
   grain(sin(a)*r,h+blur*(icing()-.5),cos(a)*r,clr,sz*(.42+icing()),alpha,delay+icing()*.16)
  }
 }
 async function tier(radius,bottom,top,t0,n){
  const rnd=icing
  for(let i=0;i<6800;i++){
   let a=T*rnd(),h=rnd(),b=bottom+(top-bottom)*h,r=radius+rnd()*.7
   let wave=(cos(n*a)+1)*.5
   const edge=top-8-13*wave
   grain(sin(a)*r,b,cos(a)*r,b>edge?1:h<.14?3:8,.35+rnd()*.71,b>edge?.72:.57,t0+h*.78+rnd()*.14)
  }
  await pauseStage()
  for(let i=0;i<1550;i++){
   let a=T*rnd(),r=radius*sqrt(rnd())
   grain(sin(a)*r,top+.2*rnd(),cos(a)*r,1,.4+rnd(),.59,t0+.9+rnd()*.17)
  }
  ring(radius,bottom,1050,0,1,.81,2,t0)
  ring(radius,top,1300,2,1.15,.91,2.7,t0+.84)
  ring(radius,top-5,460,1,1.3,.71,1.8,t0+.8)
  for(let i=0;i<1350;i++){
   const a=rnd()*T,r=radius+1,b=top-8-6.5*(1+cos(n*a))
   grain(sin(a)*r,b+1.8*rnd(),cos(a)*r,2,1+rnd()*.55,.85,t0+.86+rnd()*.1)
  }
  await pauseStage()
  for(let j=0;j<n*2;j++){
   let a=j*PI/n
   for(let i=0;i<85;i++){
    let f=rnd()*T,h=rnd()*2-1,r=sqrt(1-h*h)*4.5
    grain((radius-.5)*sin(a)+r*sin(f),bottom+4+h*4.5,(radius-.5)*cos(a)+r*cos(f),i%3?1:3,.94,.7,t0+.18+rnd()*.15)
   }
   for(let i=0;i<7;i++){
    let z=a+(i-3)*.25*PI/n
    grain((radius+1)*sin(z),top-30-3*cos(z*n*2),(radius+1)*cos(z),0,i===3?2.45:1.45,1,t0+.75)
   }
  }
  await pauseStage()
  for(let k=0;k<n*2;k++){
   let a=(k+.46)*PI/n,x=(radius-11)*sin(a),z=(radius-11)*cos(a)
   if(k%4===0){
    for(let j=0;j<350;j++){
     let h=rnd(),p=T*rnd(),r=10*pow(sin(PI*pow(h,.81)),.57),u=r*cos(p),v=r*sin(p)
     grain(x+u+h*4*sin(a),top+h*23,z+v+h*4*cos(a),j%12===0?0:j%6===0?5:4,.62+.74*rnd(),.84,t0+1+rnd()*.23)
    }
    for(let j=0;j<68;j++){
     let p=rnd()*T,h=rnd(),r=h*10
     grain(x+r*sin(p),top+3+h*(4+3*cos(6*p)),z+r*cos(p),7,1.35,.77,t0+1+rnd()*.15)
    }
   }else if(k%2){
    for(let j=0;j<175;j++){
     const h=rnd(),a1=rnd()*T,r=(1-pow(h,1.3))*(8.4+1.8*sin(a1*6-h*11))
     grain(x+sin(a1)*r+h*h*3,top+h*16,z+cos(a1)*r,2,.65+.57*rnd(),.76,t0+1+rnd()*.22)
    }
   }else{
    for(let j=0;j<55;j++)grain(x+6*(rnd()-.5),top+6*rnd(),z+6*(rnd()-.5),6,.95,.81,t0+.9+rnd()*.1)
   }
  }
 }
 async function makeCake(){
  await pauseStage()
  ring(162,-95,1400,0,1.1,.77,1.9,.03)
  ring(155,-97,880,3,.9,.69,1.2,.12)
  ring(142,-95,700,2,1,.73,2.5,.17)
  await pauseStage()
  await tier(129,-91,-16,.24,16)
  await pauseStage()
  await tier(88,-15,55,1.48,12)
  await pauseStage()
  for(let i=0;i<470;i++){
   let h=icing(),a=T*icing()
   grain(4*sin(a),55+45*h,4*cos(a),sin(a+17*h)>0?1:9,1.4,.83,2.72+h*.48,true)
  }
  for(let i=0;i<1350;i++){
   let k=floor(10*icing()),f=icing(),r=i%3?1:sqrt(icing()),a=k*PI/5,b=a+PI/5,j=(k%2?12.7:26),l=38.7-j
   grain(r*((1-f)*j*sin(a)+f*l*sin(b)),115+r*((1-f)*j*cos(a)+f*l*cos(b)),0, i%3===0?9:6,.9+icing()*.78,.88,3.14+icing()*.36,true)
  }
 }
 function cake(t,blow,movie){
  let b=Y+S*.017,scale=min(W/380,S/704),done=blow>=0,flame=clamp((t-3.49)*3)*(done?1-smooth(blow/.36):1)
  heading('Make a Wish',done?'愿你所愿，皆如愿':'许个愿吧，老范',Y-S*.303)
  if(done)label('这颗星星，替你保守秘密',b+S*.244)
  else label(t<3.52?'星光正在为你点亮蜡烛':movie?'闭上眼睛，悄悄许个愿':'默念一个心愿，再吹蜡烛许愿',b+S*.244)
  c.save();c.translate(X,b);c.scale(scale,scale)
  let ang=t*.145,cs=cos(ang),sn=sin(ang),tilt=.319+.022*sin(.71*t)
  glow(0,92,193,'#fe9470',.47,.42)
  glow(0,-17,173,'#ffad5b',.26)
  c.globalCompositeOperation='lighter'
  if(t<.9||cakeMode===null)cakeMode=!!cloud
  if(cakeMode&&cloud&&!economy)cloud(t,cs,sn,tilt);else baked(t)
  c.globalAlpha=1
  for(let i=0;i<40;i++){
   let [a,d,s,h,v]=points[20+i],p=a*T+ang
   let j=i%2,r=j?129:88,x=sin(p)*r,z=cos(p)*r,y=(j?16:-51)+tilt*z+6*(h-.5)
   let l=smooth((t-(j?1.1:2.36))/.55)*pow(.5+.5*sin(t*(2+v)+s*69),3)
   glow(x,y,l*21,'#ffac50',l*.71);spark(x,y,l*8)
  }
  if(t<.99)burst(0,68,t*2.35,192,95)
  if(t<3.69){
   let f=t/3.68,p=f*7*T-PI*.3,r=f<.41?132:f<.778?89:89*(1-f)/.222
   let x=sin(p)*r,y=98-212*f+cos(p)*r*tilt
   glow(x,y,43,'#ffaf42',.91);spark(x,y,17,snow)
   for(let i=0;i<140;i++){
    let [a,d,s,h]=points[i],u=p-a*2,px=sin(u)*r+(s-.5)*a*23,py=98-212*f+cos(u)*r*tilt+(d-.5)*a*20
    c.globalAlpha=1-a;disk(px,py,h*1.64,cream)
   }c.globalAlpha=1
  }
  let light=smooth((t-3.2)/.7)
  glow(0,-108,48,'#ffae27',.58*light);glow(0,-108,21,'#ffdc66',.76*light)
  if(flame>0){
   c.save();c.translate(0,-135);c.scale(flame,flame)
   glow(0,-10,62+sin(9*t)*4,'#ff9d29',.75);glow(0,-10,21,'#ffbd48',1)
   c.globalCompositeOperation='source-over'
   c.beginPath();c.moveTo(0,1);c.bezierCurveTo(-13,-1,-4,-14,sin(4*t)*3,-25+sin(t*8)*2);c.bezierCurveTo(1,-16,15,-4,0,1)
   c.fillStyle=grad(0,0,0,-21,'#ff9732','#fffed9','#ffbb3f');c.fill();glow(0,-7,10,'#fffcea',1);c.restore()
  }
  if(done)burst(0,-144,blow,163,89)
  c.restore()
 }
 function burst(x,y,t,r,num=89){
  if(t<0||t>2.5)return
  c.save();c.globalCompositeOperation='lighter'
  for(let i=0;i<num;i++){
   let [s,h,d,u,v]=points[i],a=s*T,l=r*out(t*.54)*(.24+.88*h)
   let xx=x+l*cos(a),yy=y+l*sin(a)+33*t*t
   c.globalAlpha=clamp(1-t*.47)*(.64+v*.36)
   if(i%6===0){glow(xx,yy,17,'#ffbc52',.8);spark(xx,yy,3+u*6)}else disk(xx,yy,.4+2*u,d>.46?cream:'#ffa589')
  }
  c.restore()
 }
 const paper=['#ffdadf','#fff1c6','#dedefe','#caeee7','#ffddc6','#dbecff']
 function heartPath(a){
  return [158*pow(sin(a),3),-10*(13*cos(a)-5*cos(2*a)-2*cos(3*a)-cos(4*a))-23]
 }
 const route=[[0,...heartPath(0)]]
 for(let i=1;i<=600;i++){
  let [n,x,y]=route[i-1],[a,b]=heartPath(i*T/600);route.push([n+Math.hypot(x-a,y-b),a,b])
 }
 const cards=Array.from({length:36},(_,i)=>route.find(([n])=>n>=route[600][0]*i/36))
 function heart(x,y,r,color){
  c.beginPath();c.moveTo(x,y+r*.88)
  c.bezierCurveTo(x-r*1.92,y-r*.53,x-r*.5,y-r*1.37,x,y-r*.55)
  c.bezierCurveTo(x+r*.5,y-r*1.37,x+r*1.92,y-r*.53,x,y+r*.88)
  c.fillStyle=color;c.fill()
 }
 function wishes(t,index,flip,movie){
  let b=Y-S*.017,scale=min(W/401,S/703)
  heading('With Love','一整颗心的祝福',Y-S*.302)
  if(!movie){c.save();c.globalAlpha=smooth((t-2.34)/.45);label('轻点卡片，抽一份祝福',Y+S*.259);c.restore()}
  else label('愿每个寻常日子，都有惊喜',Y+S*.259)
  c.save();c.translate(X,b);c.scale(scale,scale)
  glow(0,0,246,'#ff877c',.43)
  for(let j=0;j<cards.length;j++){
   let [d,x,y]=cards[j],a=clamp((t-j*.052)/.9)
   if(!a)continue
   let k=out(a),dx=x*k-265*(1-k),dy=y*k+sin(a*PI)*120+(1-k)*194
   c.save();c.translate(dx,dy+sin(clock*1.76+j)*2);c.rotate((1-k)*3+.24*sin(4.7*j));c.scale(.42+.58*k,.42+.58*k);c.globalAlpha=k
   cached('thumb'+(j%12),-40,-29,80,58,()=>{
   c.shadowColor='#23093280';c.shadowBlur=6*U;c.shadowOffsetY=2*U
   panel(-30,-19,60,38,4,grad(0,-19,0,38,'#fffefa',paper[j%6]),'#ffffff')
   c.shadowColor='transparent'
   heart(-21,-11,3.1,'#d8827c');disk(22,-11,1.24,'#d7a477');path([-17,11,17,11],'#a579635c',.65)
   txt(notes[j%12][0],0,5.3,10.6,'pen','#694660',.65)
   },min(3,U*1.4))
   c.restore()
  }
  const z=clamp((t-1.96)/.67)
  if(z>0){
   c.save()
   const amt=out(z)+sin(z*PI)*.085
   c.translate(0,-8+2*sin(t*2));c.scale(amt,amt);c.globalAlpha=z
   if(flip>=0&&flip<.48)c.scale(abs(cos(PI*flip/.48)),1)
   let id=(index+(flip>=0&&flip<.24?-1:0)+notes.length)%notes.length
   cached('center'+id,-120,-104,240,208,()=>{
   const [a,l,m]=notes[id]
   glow(0,0,137,'#ffbf9e',.7)
   panel(-85,-55,170,110,10,grad(-60,-55,30,116,'#fffff4',paper[(id+1)%6]),'#fffbe7',1.6)
   panel(-80,-50,160,100,7,null,'#bb8647b0')
   heart(0,-41,4,'#cb6060')
   txt(a,0,-11,24,'ink','#994258',2)
   txt(l,0,11,13.5,'pen','#54374b');txt(m,0,31,13.5,'pen','#54374b')
   },min(2.5,U*1.22))
   c.restore()
  }
  c.restore()
 }
 function moon(x,y,r){
  c.save();c.translate(x,y);c.rotate(-.42)
  c.beginPath();c.arc(0,0,r,-1.1,1.1,true);c.arc(r*.64,0,r*.91,1.776,T-1.776);c.closePath()
  c.fillStyle=grad(-r,-r,r,r*2,'#b97a28','#ffd880','#ae6826');c.fill()
  spark(r*.66,-r*.42,r*.51,'#ce8b35');spark(r*.1,-r*.95,r*.33,'#cb8732');c.restore()
 }
 function letterContent(t){
  cached('stationery',-207,-290,414,590,()=>{
  c.shadowColor='#10092a98';c.shadowBlur=22*U;c.shadowOffsetY=10*U
  c.save();c.rotate(-.048);panel(-162,-247,324,498,4,'#dee1ff');c.restore()
  panel(-166,-253,332,506,5,grad(-140,-250,220,530,'#fff4dc','#fffaf1','#f8e6ce'))
  c.shadowColor='transparent';c.shadowOffsetY=0
  panel(-156,-243,312,486,4,null,'#c2995b',.85)
  panel(-153,-240,306,480,4,null,'#c2995b80',.45)
  for(let x of [-151,151])for(let y of [-238,238]){
   disk(x,y,8,'#ffefd5');spark(x,y,9,'#c38532')
  }
  moon(0,-219,11)
  path([-68,-217,-22,-217],'#c18c47',.65);path([22,-217,68,-217],'#c18c47',.65)
  spark(-68,-217,3,'#c18c47');spark(68,-217,3,'#c18c47')
  txt('致亲爱的老范，',-130,-172,25,'ink','#78472a',1,'left')
  })
  for(let j=0;j<letter.length;j++){
   let y=-130+j*34+(j>1?10:0)+(j>4?10:0)
   path([-129,y+9,129,y+9],'#c8a46b73',.6)
   let text=letter[j],f=clamp((t-.7-j*.66)/.72),end=min(text.length,Math.ceil(f*text.length))
   txt(text.slice(0,end),-129,y,17.5,'letterface',j>=6?'#974b41':'#473740',.25,'left')
   if(f>0&&f<1)spark(-128+end*17.75,y-5,6,'#d4922a')
  }
  c.globalAlpha=smooth((t-6.13)/.85)
  txt('生日快乐呀！',-128,183,23,'ink','#994e31',.8,'left')
  txt('Happy Birthday',-129,216,18,'vibes','#995d2e',0,'left')
  txt('—— 宏伟',116,215,19,'letterface','#6d4027',0,'right')
 }
 function rimPoint(x,y,w,h,r,s){
  const flat=w-2*r,tall=h-2*r,arc=PI*r/2,per=2*flat+2*tall+4*arc
  s=((s%per)+per)%per
  if(s<flat)return [x+r+s,y];s-=flat
  if(s<arc){const a=-PI/2+s/r;return [x+w-r+cos(a)*r,y+r+sin(a)*r]}s-=arc
  if(s<tall)return [x+w,y+r+s];s-=tall
  if(s<arc){const a=s/r;return [x+w-r+cos(a)*r,y+h-r+sin(a)*r]}s-=arc
  if(s<flat)return [x+w-r-s,y+h];s-=flat
  if(s<arc){const a=PI/2+s/r;return [x+r+cos(a)*r,y+h-r+sin(a)*r]}s-=arc
  if(s<tall)return [x,y+h-r-s];s-=tall
  const a=PI+s/r;return [x+r+cos(a)*r,y+r+sin(a)*r]
 }
 function rimShine(v,hold){
  c.save();c.globalAlpha=clamp(v);c.lineCap='round';c.lineJoin='round'
  const pulse=.5+.5*sin(clock*1.9),energy=1+hold*.22
  const rims=[[-166,-253,332,506,5,1],[-156,-243,312,486,4,.6]]
  for(let ri=0;ri<rims.length;ri++){
   const [x,y,w,h,r,k]=rims[ri],flat=w-2*r,tall=h-2*r,L=2*flat+2*tall+T*r
   c.globalCompositeOperation='source-over'
   framePath(x,y,w,h,r)
   c.strokeStyle='rgba(255,224,146,'+((.16+.12*pulse)*k*energy).toFixed(3)+')'
   c.lineWidth=ri?.55:.85;c.stroke()
   c.globalCompositeOperation='lighter'
   const speeds=ri?[48]:[168,106,72],tails=ri?[68]:[92,66,44],phases=ri?[.24]:[.07,.41,.71],n=ri?1:(economy?2:3)
   for(let g=0;g<n;g++){
    const head=((clock*speeds[g%speeds.length]*(1+hold*.08)+phases[g%phases.length]*L)%L+L)%L
    const tail=tails[g%tails.length],segs=economy?6:12
    let prev=rimPoint(x,y,w,h,r,head-tail)
    for(let i=1;i<=segs;i++){
     const f=i/segs,p=rimPoint(x,y,w,h,r,head-tail+tail*f)
     c.strokeStyle='rgba(255,232,170,'+(f*f*(ri?.28:.55)*energy).toFixed(3)+')'
     c.lineWidth=ri?.45+.55*f*f:.6+1.05*f*f
     c.beginPath();c.moveTo(prev[0],prev[1]);c.lineTo(p[0],p[1]);c.stroke();prev=p
    }
    const hp=rimPoint(x,y,w,h,r,head)
    glow(hp[0],hp[1],ri?6:11,'#ffd27a',(ri?.22:.42)*energy)
    spark(hp[0],hp[1],(ri?1.8:2.9)+.8*pulse,'#fff7df')
   }
   const tw=ri?0:(economy?5:9)
   for(let i=0;i<tw;i++){
    const b=pow(.5+.5*sin(clock*2.2+i*2.17),5)
    if(b<.12)continue
    const p=rimPoint(x,y,w,h,r,L*((i+.3*sin(i*7.1))/tw))
    glow(p[0],p[1],5+3*b,'#ffd27a',.28*b*energy)
    spark(p[0],p[1],1.2+1.8*b,'#fff4d2')
   }
  }
  c.restore()
 }
 function message(t,state={}){
  const v=out(t/.96)
  let a=min(W/387,S/745)*LS
  const topPad=6/P,bottomPad=8/P,limit=footTop/P-bottomPad,maxA=(limit-topPad)/(2*262)
  if(maxA>0&&a>maxA)a=maxA
  const cy=min(Y-S*.035,limit-262*a)
  letterBox={x:X*P,y:(cy+(1-v)*174)*P,hw:176*a*P,hh:263*a*P}
  const ti=state.tilt||{},tx=clamp(ti.x||0,-1,1),ty=clamp(ti.y||0,-1,1),hold=clamp(ti.hold||0,0,1),lift=1+hold*.022
  c.save();c.translate(X,cy+(1-v)*174);c.rotate(.095*(1-v))
  c.transform((1-abs(tx)*.085)*lift,-tx*.078,ty*.078,(1-abs(ty)*.085)*lift,0,0)
  c.rotate((-tx+ty)*.032);c.scale(a,a);c.globalAlpha=v
  if(v>.95&&(hold>.001||abs(tx)>.001||abs(ty)>.001)){
   c.save();c.shadowColor='rgba(2,4,22,'+(.34+.24*hold).toFixed(2)+')';c.shadowBlur=(24+8*hold)*U
   c.shadowOffsetX=(-tx*16)*U;c.shadowOffsetY=(10-ty*10)*U;c.fillStyle='rgba(3,6,24,.32)'
   framePath(-164,-251,328,502,5);c.fill();c.restore()
  }
  if(t<7.1)letterContent(t)
  else cached('letterFullLocal',-240,-335,480,670,()=>letterContent(8))
  rimShine(v,hold)
  c.restore()
 }
 const hues=['#ffca72','#ff849d','#96baff','#fff2b4','#f3a6ff','#8dfaf7']
 function shell(x,y,size,t,seed,hue,kind){
  if(t<-.75||t>2.86)return
  const random=rng(359+seed*757),n=kind===2?(economy?88:154):(economy?56:92)
  c.save();c.globalCompositeOperation='lighter'
  if(t<0){
   let a=clamp(-t/.75),b=y+(H*.82-y)*a*a
   path([x,b,x+2,b+65],grad(x,b,0,65,'#ffefbd','#ffc65400'),1.8)
   glow(x,b,18,'#ffbc58',.9);spark(x,b,5)
   c.restore();return
  }
  glow(x,y,120*size,hue,.68*pow(1-clamp(t/.73),2))
  const now=1-Math.exp(-2.51*t)
  for(let i=0;i<n;i++){
   const a=T*(i+.98*random())/n,d=random(),h=random(),v=random(),seed1=random(),phase=random()*6
   const life=1.18+d*1.52
   if(t>=life)continue
   let l=kind===1?60+76*v:136*sqrt(1-v*v)
   let u=cos(a)*l,j=sin(a)*l
   if(kind===2){[u,j]=heartPath(a);u*=.79+h*.11;j*=.79+h*.11}
   const px=x+u*size*now,py=y+(j*now+t*t*20)*size
   let brightness=clamp((life-t)*1.83)*(.79+.21*cos(12*t+phase))
   c.globalAlpha=brightness
   let color=seed1>.87?cream:hue
   c.strokeStyle=color;c.lineWidth=.69+.59*h;c.beginPath();c.moveTo(px,py)
   for(let k=1;k<=(economy?1:2);k++){
    const b=max(t-k*(economy?.228:.124)*(.77+.84*v),0),s=1-Math.exp(-2.51*b)
    let tx=x+size*(u*s+.7*sin(phase+b*16)),ty=y+size*(j*s+b*b*20)
    c.lineTo(tx,ty);c.globalAlpha=brightness*(economy?.52:1-k*.369);c.stroke();c.beginPath();c.moveTo(tx,ty)
   }
   c.globalAlpha=brightness
   if(i%3===0)glow(px,py,10,hue,.89)
   disk(px,py,.46+.91*h,seed1>.55?snow:color)
   if(i%14===0)spark(px,py,3,color)
  }
  c.restore()
 }
 function show(t,more,movie){
  const y=Y+S*.021
  if(t<2.38)shell(X,H*.236,1,t+.35,47,hues[1],2)
  for(let i=max(0,floor((t-3.23)/.95));i<=floor((t+.48)/.95);i++){
   const k=i%6
   let a=[-.23,.24,0,-.32,.29,.02][k],v=[.27,.36,.225,.29,.21,.3][k]
   shell(X+min(780,W)*a,H*v,k===2?1.12:min(W/416,1.2)*(.8+.23*sin(i)),t-i*.95-.32,i,hues[[0,1,3,4,5,1][k]],k===2?2:i%2)
   if(W>765)shell(X-W*.39*(i%2?1:-1),H*(.55-v*.43),.77,t-i*.95-.8,i+78,hues[(k+1)%6],1)
  }
  for(let s of more)shell(s.x*W,s.y*H,.97,t-s.t,s.id,hues[s.id%6],s.id%4===1?2:0)
  glow(X,y+22,300,'#071854',.91,.55)
  cached('final',X-295,y-130,590,290,()=>{
  script('Happy Birthday',y-(W>600?64:51),W>600?49:41)
  title(y+22,W>600?451:346)
  label('愿你年年有今日的欢喜',y+S*.128,18)
  })
  if(!movie)label('轻点夜空，绽放烟花',Y+S*.264,15)
 }
 function trail(t,kind){
  c.save()
  c.globalCompositeOperation='lighter'
  const center=kind===1?Y+.017*S:Y-.017*S
  const big=kind===1?min(W/380,S/704):min(W/401,S/703)
  c.translate(X,center);c.scale(big,big)
  for(let i=0;i<(economy?32:64);i++){
   let [s,u,d,f]=points[i],k=i/64,a=T*(t*(kind===1?.25:.167)-k*.22)
   let x,y
   if(kind===1){
    x=157*sin(a);y=37+36*cos(a)-.22*x
   }else{
    ;[x,y]=heartPath(a);x*=1.12;y*=1.14
   }
   x+=(s-.5)*k*18;y+=(u-.5)*k*18
   c.globalAlpha=smooth((t-(kind===1?1.4:1.6))/.65)*(1-k)
   if(i===0){
    glow(x,y,24,'#ffab46',.82);spark(x,y,9,snow)
   }else disk(x,y,.32+1.22*d,kind===1?star:cream)
  }
  c.restore()
 }
 function surprise(dt){
  if(dt<0)return
  const y=Y+S*.064
  c.save();c.globalCompositeOperation='lighter'
  glow(X,y,140+dt*90,'#ffc364',.72*smooth(dt*2.5))
  c.restore()
  burst(X,y,dt*1.18,243,133)
  if(dt>.36)burst(X,y,(dt-.36)*1.4,170,87)
 }
 function confetti(t){
  if(t<0||t>3.3)return
  c.save()
  const count=economy?43:86
  for(let i=0;i<count;i++){
   const [s,u,v,f,h,k]=points[i+100],a=t-.21*k
   if(a<0)continue
   let x=X+(s-.5)*min(W*1.64,890)*out(a/1.62)+sin(a*3.4+f*11)*12
   let y=Y+.017*S-144-(70+u*404)*a+.5*315*a*a
   if(y>H||y<-8)continue
   c.save();c.globalAlpha=clamp((3.3-a)*1.27)
   c.translate(x,y);c.rotate(a*(4+v*4)+k*24);c.scale(.32+.65*abs(cos(a*5+f*3)),1)
   if(i%4===0)mark(0,0,3+h*4,star)
   else{c.fillStyle=hues[i%6];c.fillRect(-1.8,-4,3.6,7.4)}
   c.restore()
  }
  c.restore()
 }


 function render(p,t,globalTime,state={}){
  if(p!==scene){clearCache();cakeMode=null;scene=p;letterBox=null}
  clock=globalTime;c.save()
  sky(clock,p)
  if(p===0){intro(t,state.movie);surprise(state.open==null?-1:state.open)}
  if(p===1){cake(t,state.blow==null?-1:state.blow,state.auto);trail(t,1);confetti(state.blow==null?-1:state.blow)}
  if(p===2){wishes(t,state.index||0,state.flip==null?-1:state.flip,state.movie);trail(t,2)}
  if(p===3)message(t,state)
  if(p===4)show(t,state.more||[],state.movie)
  if(p===0&&state.movie)label('今晚，星星都来为你庆生',Y+.31*S,18)
  if(state.echo)burst(state.echo.x*W,state.echo.y*H,(globalTime-.58-state.echo.t)*2,69,23)
  if(state.flash>0){
   const k=clamp(state.flash)
   glow(X,Y,Math.hypot(W,H),cream,k);c.globalAlpha=pow(k,3);c.fillStyle=cream;c.fillRect(0,0,W,H)
  }
  c.restore()
 }
 return {resize,render,warmup,clear:clearCache,letterHit:(x,y)=>!!letterBox&&abs(x-letterBox.x)<=letterBox.hw&&abs(y-letterBox.y)<=letterBox.hh,mode:()=>economy?"light":cloud&&cakeMode!==false?"gpu":"atlas",geo:()=>({U,X,Y,W,H,S})}
}

const get=id=>document.getElementById(id)
const main=get('card'),canvas=get('scene'),button=get('action'),cap=get('caption'),icon=get('symbol'),music=get('bgm'),toggle=get('sound'),statusText=get('live'),nav=document.querySelector('nav')
const pages=['开启生日祝福','吹蜡烛许愿','读生日信','去看烟花','再看一次','收下祝福']
const chapters=['星光来信','星光蛋糕','祝福爱心','生日信','生日烟花']
const paths=[
 'M4 5h16q2 0 2 2v11q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM2.5 7l9.5 7 9.5-7M3 19l6.4-6.5M21 19l-6.4-6.5',
 'M8 11h8v10H8zM8 16l7-4M9 21l7-4M12 2C4 10 20 12 12 2z',
 'M12 7Q6 3 2 5v14q4-2 10 2 6-4 10-2V5q-4-2-10 2v14',
 'M12 2v5M12 17v5M2 12h5m10 0h5M5 5l3.5 3.5m7 7L19 19M5 19l3.5-3.5m7-7L19 5M12 10l2 2-2 2-2-2z',
 'M4 10a8.5 8.5 0 1 1 .6 6M4 4v6h6',
 'M12 21C-9 7 7-1 12 7 17-1 33 7 12 21Z'
]
const aria=['李朝，生日快乐。轻点开启生日祝福','许个愿吧，老范。轻点吹蜡烛许愿','点按抽取下一张祝福卡','致亲爱的老范，'+letter.join('')+'生日快乐呀！轻点显示整封信，按住信纸拖动可查看立体效果','李朝，愿你年年有今日的欢喜。轻点夜空绽放烟花']
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
let LS=1,light=navigator.deviceMemory<=2,balanced=light,fitID=0,drawNext=0,samples=0,slow=0,statPage=-1,render,page=0,age=0,elapsed=0,last=0,drawn=-1,transition=null,blowAt=null,note=0,flipped=null,more=[],serial=0,soundChoice=null,from=null,flash=0,shouldPlay=false
const letterTilt={x:0,y:0,tx:0,ty:0,hold:0,holdT:0}
const dots=chapters.map((label,i)=>{
 let b=document.createElement('button')
 b.setAttribute('aria-label','第'+(i+1)+'页，'+label)
 b.addEventListener('click',()=>go(i,true));nav.appendChild(b);return b
})
function sync(){
 const id=page===1&&blowAt!==null?5:page
 aria[3]='致亲爱的老范，'+letter.join('')+'生日快乐呀！轻点显示整封信，按住信纸拖动可查看立体效果'
 main.dataset.page=page
 setAuto(auto);gate()
 cap.textContent=pages[id];icon.innerHTML='<path d="'+paths[id]+'"/>'
 canvas.setAttribute('aria-label',id===5?'愿你所愿，皆如愿。收下祝福':aria[page])
 for(let i=0;i<dots.length;i++){if(i===page)dots[i].setAttribute('aria-current','step');else dots[i].removeAttribute('aria-current')}
 statusText.textContent=chapters[page]+'。'+(id===5?'愿你所愿，皆如愿':page===2?notes[note].join('，'):aria[page])
}
function setMusic(play,explicit=false){
 if(explicit)soundChoice=play
 if(play){
  music.volume=.67
  const promise=music.play()
  if(promise)promise.catch(()=>{soundIcon()})
 }else music.pause()
}
function soundIcon(){
 let on=!music.paused
 toggle.setAttribute('aria-pressed',String(on))
 toggle.setAttribute('aria-label',on?'暂停音乐':'播放音乐')
}
music.onplay=soundIcon;music.onpause=soundIcon
toggle.onclick=()=>setMusic(music.paused,true)
function startMusic(){if(soundChoice===null&&music.paused)setMusic(true)}
const flow=get('flow')
let auto=false,started=false,openedAt=-1,waiting=false,delayUntil=0,queuedBlow=false,flipStep=0,echo=null
function setAuto(on){
 auto=on
 flow.hidden=page===0||page===4
 flow.setAttribute('aria-label',on?'暂停连播':'开启连播')
 flow.setAttribute('aria-pressed',String(on))
 flow.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="'+(on?'M2 2h4v12H2zm8 0h4v12h-4z':'M3 1l11 7-11 7z')+'"/></svg>'+(on?'暂停连播':'开启连播')
}
flow.onclick=()=>{
 if(transition||!page||page===4)return
 setAuto(!auto)
 if(auto)delayUntil=Math.max(delayUntil,age+2.45)
}
function gate(){
 let lock=(page===0&&openedAt>=0)||(page===1&&(blowAt===null?age<3.85:age-blowAt<.84))||(page===2&&age<2.72)||(page===3&&age<6.83)
 if(waiting!==lock){
  waiting=lock
  button.classList.toggle('waiting',lock)
  button.disabled=lock
 }
}
function startShow(){
 if(openedAt>=0||transition)return
 started=true
 startMusic()
 if(!music.paused&&music.currentTime>1)music.currentTime=0
 openedAt=elapsed;drawNext=0;setAuto(false);gate()
}
function blow(){
 if(blowAt!==null)return
 if(age<3.85){queuedBlow=true;return}
 drawNext=0;blowAt=age;queuedBlow=false;sync()
}
function pick(){
 note=(note+1)%notes.length
 flipped=age;drawNext=0
 statusText.textContent=notes[note].join('，')
}
function advance(){
 if(transition)return
 gate()
 if(page===0&&openedAt>=0&&elapsed-openedAt>=1.37){go(1);return}
 if(page===1&&queuedBlow&&age>=4.74)blow()
 if(!auto)return
 if(page===1){
  if(age>=7.45&&blowAt===null)blow()
  if(blowAt!==null&&age>=max(delayUntil,blowAt+2.88))go(2)
 }
 if(page===2){
  if(flipStep<2&&age>=[4.85,7.76][flipStep]){flipStep++;pick()}
  if(age>=max(delayUntil,10.7))go(3)
 }
 if(page===3&&age>=max(delayUntil,14.2))go(4)
}
function go(to,manual=false){
 if(!render||transition||to<0||to>4||page===to)return
 if(manual)setAuto(false)
 if(to===3){letter=letters[(Math.random()*letters.length)|0];if(render.clear)render.clear()}
 started=true
 startMusic()
 drawNext=0;transition={to,when:elapsed+.23,switched:false}
}
function turn(){
 if(!render||transition)return
 if(page===0){startShow();return}
 startMusic()
 if(page===1&&blowAt===null){blow();return}
 if(waiting)return
 if(page===4){go(0,true);return}
 go((page+1)%5)
}
button.onclick=turn
function interact(px=.5,py=.33){
 if(!render||transition)return
 startMusic();drawNext=0
 if(page===0){startShow();return}
 echo={x:px,y:py,t:elapsed}
 if(page===2){
  if(age<2.48||flipped!==null&&age-flipped<.48)return
  flipStep=2;delayUntil=age+5.5;pick()
 }else if(page===3){
  if(age>1.5&&age<6.9)age=7.2
  delayUntil=age+8.5
 }else if(page===4){
  more=more.filter(s=>age-s.t<2.9).slice(light?-1:-2);more.push({x:px,y:py,t:age,id:serial++})
 }
}

canvas.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0)return
 const held=page===3&&!transition&&render&&render.letterHit&&render.letterHit(e.clientX,e.clientY)
 from={x:e.clientX,y:e.clientY,id:e.pointerId,tilt:held}
 if(held){letterTilt.holdT=1;main.classList.add('holding')}
 canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointermove',e=>{
 if(!from||e.pointerId!==from.id||!from.tilt)return
 const norm=min(innerWidth,innerHeight)*.22
 letterTilt.tx=clamp((e.clientX-from.x)/norm,-1,1)
 letterTilt.ty=clamp((e.clientY-from.y)/norm,-1,1)
})
function releaseTilt(){
 if(!from||!from.tilt)return
 letterTilt.tx=0;letterTilt.ty=0;letterTilt.holdT=0;main.classList.remove('holding')
}
canvas.addEventListener('pointercancel',()=>{releaseTilt();from=null})
canvas.addEventListener('pointerup',e=>{
 if(!from||e.pointerId!==from.id)return
 let dx=e.clientX-from.x,dy=e.clientY-from.y
 releaseTilt();from=null
 if(max(abs(dx),abs(dy))>12)return
 interact(e.clientX/innerWidth,e.clientY/innerHeight)
})
canvas.onclick=e=>{if(e.detail===0)interact()}
document.addEventListener('keydown',e=>{
 if(e.repeat||e.altKey||e.metaKey||e.ctrlKey)return
 if(e.key===' '||e.key==='Enter'){
  if(e.target.closest('button'))return
  if(e.target===canvas)interact();else turn()
 }else return
 e.preventDefault()
})
let prevKey=''
function fit(){
 if(!render)return
 const w=main.clientWidth,h=main.clientHeight
 if(!w||!h)return
 main.style.setProperty("--z",w>=530&&h>w?Math.min(w/390,h/755):1)
 LS=(w/h>1.35&&h<560)?1.12:1
 const d=Math.max(.85,Math.min(devicePixelRatio||1,light?1.5:2,Math.sqrt((light?800000:1350000)/(w*h))))
 const key=w+'/'+h+'/'+d+'/'+light
 if(key===prevKey)return
 prevKey=key
 const footer=document.querySelector('footer')
 render.resize(w,h,d,light,footer?footer.getBoundingClientRect().top:h);drawn=-1;drawNext=0
}
window.addEventListener('resize',()=>{
 cancelAnimationFrame(fitID);fitID=requestAnimationFrame(fit)
})
function assess(ms){
 if(light||transition||page===3||document.hidden||ms<=0)return
 if(statPage!==page){samples=0;slow=0;statPage=page;return}
 samples++
 if(ms>(balanced?48:27))slow++
 if(samples===24){
  if(slow>=13){if(balanced){light=true;fit()}else balanced=true}
  samples=0;slow=0
 }
}
document.addEventListener('visibilitychange',()=>{
 last=0;drawn=-1;drawNext=0
 if(document.hidden){shouldPlay=!music.paused;music.pause()}
 else if(shouldPlay){shouldPlay=false;setMusic(true)}
})
function tick(stamp){
 const delta=last?Math.min(.12,(stamp-last)/1000):0
 elapsed+=delta;age+=delta;last=stamp
 const te=delta?1-Math.exp(-delta*14):0
 letterTilt.x+=(letterTilt.tx-letterTilt.x)*te;letterTilt.y+=(letterTilt.ty-letterTilt.y)*te;letterTilt.hold+=(letterTilt.holdT-letterTilt.hold)*te
 if(transition){
  const k=elapsed-transition.when
  if(k>=0&&!transition.switched){
   page=transition.to;age=0
   flipStep=0;delayUntil=0;queuedBlow=false;openedAt=-1;echo=null
   if(page===0||page===4)auto=false
   if(page===0)started=false
   note=0;blowAt=null;flipped=null;more=[];sync()
   letterTilt.tx=letterTilt.ty=0;letterTilt.holdT=0;main.classList.remove('holding')
   transition.switched=true
  }
  flash=(reduce?.42:.86)*clamp(k<0?1+k/.23:1-k/.38)
  if(k>=.38)transition=null
 }
 advance()
 const still=reduce&&!started&&page===0&&!transition
 const interval=1000/(still?3:balanced?30:page===3&&letterTilt.hold<.02&&abs(letterTilt.x)<.02&&abs(letterTilt.y)<.02?30:60)
 if(!document.hidden&&(drawn<0||stamp+.75>=drawNext)){
  if(drawn>=0)assess(stamp-drawn)
  drawNext=drawNext&&stamp-drawNext<interval*.85?drawNext+interval:stamp+interval
  render.render(page,age,still?1.3:elapsed+.58,{open:openedAt<0?-1:elapsed-openedAt,echo,auto,index:note,flip:flipped===null?-1:age-flipped,blow:blowAt===null?-1:age-blowAt,more,flash,tilt:letterTilt})
  drawn=stamp
 }
 requestAnimationFrame(tick)
}
const images={
 atlas:'assets/atlas.png?v=20261228h',
 env:'assets/env.png?v=20261228h',
 title:'assets/title.png?v=20261228h',
 sea:'assets/sea.jpg?v=20261228h',
 night:'assets/night.jpg?v=20261228h'
}
const fontList=['vibes','pen','ink','letterface','hand']
async function begin(){
 if(window.__lhProgress)window.__lhProgress('正在加载素材…')
 const assets={}
 const cw=main.clientWidth||innerWidth,ch=main.clientHeight||innerHeight
 const portrait=cw/ch<.87
 const primary=portrait?'night':'sea',secondary=portrait?'sea':'night'
 let loaded=0,total=4
 const progress=()=>{if(window.__lhProgress)window.__lhProgress('正在加载素材 '+loaded+'/'+total+'…')}
 progress()
 function load(key,attempt=0){
  return new Promise((resolve,reject)=>{
   const img=new Image()
   let settled=false
   const timer=setTimeout(()=>finish(false),15000)
   function finish(ok){
    if(settled)return
    settled=true;clearTimeout(timer);img.onload=img.onerror=null
    if(ok){assets[key]=img;loaded++;progress();resolve(img);return}
    if(attempt<2){setTimeout(()=>{load(key,attempt+1).then(resolve,reject)},350*(attempt+1))}
    else reject(new Error('图片加载失败：'+key))
   }
   img.onload=()=>finish(true)
   img.onerror=()=>finish(false)
   img.src=images[key]+(attempt?'&retry='+attempt:'')
  })
 }
 const ready=['atlas','env','title',primary].map(k=>load(k,0))
 let fontLoads=[]
 if(document.fonts&&document.fonts.load){
  for(const key of fontList){
   const loading=document.fonts.load('30px '+key).catch(()=>{})
   fontLoads.push(loading)
   ready.push(Promise.race([loading,new Promise(resolve=>setTimeout(resolve,2600))]))
  }
 }
 await Promise.all(ready)
 render=painter(canvas,assets,(w,h)=>{let l=document.createElement('canvas');l.width=w;l.height=h;return l},false)
 if(fontLoads.length)Promise.all(fontLoads).then(()=>{if(render&&render.clear)render.clear();drawNext=0})
 assets[secondary]=assets[primary]
 fit();sync();tick(performance.now());main.classList.add('ready');setTimeout(()=>{
  const boot=get('boot');if(boot)boot.remove()
  if('requestIdleCallback' in window)requestIdleCallback(render.warmup,{timeout:750})
  else setTimeout(render.warmup,120)
  load(secondary,0).then(()=>{if(render){prevKey='';fit();drawNext=0}}).catch(()=>{})
 },355)
}
begin().catch(e=>{
 if(window.__lhFail)window.__lhFail('素材加载失败，请检查网络后点击重试')
 else{const boot=get('boot');if(boot)boot.innerHTML='<b>李朝，生日快乐</b><p>素材加载失败，请检查网络后刷新重试</p>'}
})
