/* Portfolio illustration. It does not initialize Telegram or connect to MapLink data. */
(() => {
  const box = document.querySelector('.ml-globe-visual');
  const canvas = box?.querySelector('canvas');
  const controls = document.querySelector('.ml-globe-controls');
  if (!canvas || !controls) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const mask = new Image();
  mask.src = new URL('img/globe-land.png', document.currentScript.src).href;
  mask.onload = () => {
    const offscreen = document.createElement('canvas');
    const tw = offscreen.width = mask.width;
    const th = offscreen.height = mask.height;
    const sampler = offscreen.getContext('2d', {willReadFrequently:true});
    if (!sampler) return;
    sampler.drawImage(mask,0,0);
    const texture = sampler.getImageData(0,0,tw,th).data;
    const n = canvas.width, frame = ctx.createImageData(n,n), pixels = frame.data;
    const points = [];
    const rad = Math.PI / 180;
    let lon = 22, lat = 32, rendering = false, pointer = null;
    const wrap = v => ((v % 360) + 360) % 360;
    const nearLine = v => Math.abs(v / 30 - Math.round(v / 30)) < .021;
    const clampByte = v => Math.max(0, Math.min(255, v));
    const land = [208,166,141], ocean = [244,231,211];
    for (let j=0;j<n;j++) {
      for (let i=0;i<n;i++) {
        const x=(2*i+1-n)/n, y=(n-2*j-1)/n, s=x*x+y*y;
        if(s>=1) continue;
        const z=Math.sqrt(1-s);
        const light=19*z-12*x+8*y-21*(1-z);
        const off=(j*n+i)*4;
        pixels[off+3]=255*Math.min(1,(1-Math.sqrt(s))*n*.45);
        points.push({x,y,z,light,off});
      }
    }
    function draw() {
      rendering=false;
      const a=lat*rad, sine=Math.sin(a), cosine=Math.cos(a);
      for (const {x,y,z,light,off} of points) {
        const phi=Math.asin(Math.max(-1,Math.min(1,y*cosine+z*sine)))/rad;
        const lambda=lon+Math.atan2(x,z*cosine-y*sine)/rad;
        const tx=Math.min(tw-1,Math.floor(wrap(lambda+180)/360*tw));
        const ty=Math.max(0,Math.min(th-1,Math.floor((90-phi)/180*th)));
        const base=texture[(ty*tw+tx)*4]>127?land:ocean;
        const s=light-(nearLine(lambda)||nearLine(phi)?8:0);
        for(let c=0;c<3;c++) pixels[off+c]=clampByte(base[c]+s);
      }
      ctx.putImageData(frame,0,0);
    }
    function orient(dx,dy) {
      lon=wrap(lon+dx);
      lat=Math.max(-85,Math.min(85,lat+dy));
      if (!rendering) {
        rendering=true;
        requestAnimationFrame(draw);
      }
    }
    function step(action) {
      if(action==='west') orient(-30,0);
      else if(action==='east') orient(30,0);
      else if(action==='north') orient(0,20);
      else if(action==='south') orient(0,-20);
      else if(action==='reset') orient(22-lon,32-lat);
    }
    controls.addEventListener('click',e=>{
      const button=e.target.closest('button[data-turn]');
      if(button)step(button.dataset.turn);
    });
    canvas.addEventListener('keydown',e=>{
      const action={ArrowLeft:'west',ArrowRight:'east',ArrowUp:'north',ArrowDown:'south',Home:'reset'}[e.key];
      if(!action || e.altKey || e.ctrlKey || e.metaKey)return;
      e.preventDefault();step(action);
    });
    canvas.addEventListener('pointerdown',e=>{
      if(!e.isPrimary || e.button!==0) return;
      pointer={id:e.pointerId,x:e.clientX,y:e.clientY};
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('is-dragging');
    });
    canvas.addEventListener('pointermove',e=>{
      if(pointer?.id!==e.pointerId) return;
      orient((pointer.x-e.clientX)*.53,e.pointerType==='touch'?0:(e.clientY-pointer.y)*.45);
      pointer.x=e.clientX;pointer.y=e.clientY;
    });
    function end(e) {
      if(pointer?.id!==e.pointerId)return;
      pointer=null;canvas.classList.remove('is-dragging');
    }
    canvas.addEventListener('pointerup',end);
    canvas.addEventListener('pointercancel',end);
    canvas.addEventListener('lostpointercapture',end);
    draw();
    canvas.hidden=false;
    controls.hidden=false;
    document.querySelector('.ml-globe-tip').hidden=false;
    box.querySelector('img').hidden=true;
  };
})();
