// A small, deterministic woodcut. No web fonts, image servers, or trackers.
const Lake = (() => {
  "use strict";
  const ink = "#184a41", paper = "#fbf5e6", jade = "#347062", mist = "#b1c7b5", rust = "#c5613c";
  let seed = 1847;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const f = n => Math.round(n * 10) / 10;
  const r = (a,b) => f(a + rand()*(b-a));
  const path = (d,fill,stroke="none",width=1) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
  const line = (d,stroke=ink,width=.9) => path(d,"none",stroke,width);
  const arch = "M22 413V203a188 188 0 0 1 376 0v210Z";
  let picture = `<svg class="lake" viewBox="0 0 420 441" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <defs><clipPath id="arch"><path d="${arch}"/></clipPath>
    <pattern id="tide" width="6" height="3" patternUnits="userSpaceOnUse"><path d="M0 2h6" fill="none" stroke="${ink}" stroke-width=".42" opacity=".44"/></pattern>
    <pattern id="sun-stripe" width="6" height="4" patternUnits="userSpaceOnUse"><path d="M0 3.5h6" fill="none" stroke="${paper}" stroke-width=".85"/></pattern>
    <pattern id="cross" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M-1 5L5 -1M1 7L7 1" fill="none" stroke="${ink}" stroke-width=".52"/></pattern>
    </defs>
    <g clip-path="url(#arch)">
    <path d="${arch}" fill="#f8efdc"/>`;
  for(let i=0;i<52;i++) {
    const y=i*3.7;
    picture+=line(`M20 ${f(y)}h382`,"#d5cbb5",.55);
  }
  picture+=`<circle cx="263" cy="140" r="43" fill="${rust}"/><circle cx="263" cy="140" r="43" fill="url(#sun-stripe)"/>`;
  for (const [x,y,w] of [[45,95,102],[151,79,74],[255,115,110],[178,157,111],[270,169,94],[310,148,100]]) {
    picture+=line(`M${x} ${y}h${w} m-${w*.72} 3h${w*.45}`,paper,2);
  }
  // Birds and distant hills.
  for(const [x,y,s] of [[174,104,.88],[206,92,.54],[191,115,.38],[213,125,.28]]) {
    picture+=`<path transform="translate(${x} ${y}) scale(${s}) rotate(-12)" d="M-14 -4Q-4 -5 0 1Q4 -6 14 -5Q4 -3 0 4Q-5 -2 -14 -4" fill="${ink}"/>`;
  }
  function ridge(knots, color, texture, base=270) {
    let d="M0 "+knots[0][1];
    for(let k=1;k<knots.length;k++) {
      const [x,y] = knots[k-1], [x2,y2] = knots[k];
      for(let a=x+2;a<=x2;a+=2) d += `L${a} ${f(y+(y2-y)*(a-x)/(x2-x)+r(-1.4,1.4))}`;
    }
    d+=`V${base}H0Z`;
    return path(d,color)+path(d,texture,ink,.65);
  }
  picture+=ridge([[0,156],[46,138],[108,168],[150,151],[222,185],[286,155],[314,158],[388,119],[422,124]],"#dbdfc8","url(#tide)");
  picture+=ridge([[0,187],[92,160],[170,192],[196,194],[226,212],[288,184],[350,177],[422,139]],mist,"url(#cross)");
  picture+=ridge([[0,189],[86,193],[178,226],[216,222],[240,210],[286,213],[362,182],[422,180]],"#76a28b","url(#tide)");
  picture+=ridge([[0,193],[70,186],[110,196],[182,222],[206,236],[230,242],[242,248],[272,252],[422,260]],jade,"url(#cross)",258);
  picture+=ridge([[0,265],[118,265],[186,250],[256,227],[314,215],[352,215],[422,185]],ink,"url(#tide)",258);
  // The shore, cypresses and a village with a campanile.
  function cypress(x,y,h,w) {
    let d=`M${x} ${y-h}`, lit="";
    for(let i=0;i<=60;i++){
      const t=i/60;
      const a=x+Math.sin(t*Math.PI*2)*w*(.38+t*.62)*r(.55,1.12);
      const b=y-h+(1-Math.cos(t*Math.PI*2))*.47*h;
      d+=`L${f(a)} ${f(b)}`;
      if(i>31&&i%2===1) lit+=`M${f(a)} ${f(b)}l${r(.5,w/2)} -2`;
    }
    return line(`M${x} ${y}v-${h*.35}`,ink,Math.max(1,w*.25))+path(d+"Z",ink)+line(lit,"#94ac8a",.65);
  }
  for(let i=0;i<15;i++) picture+=cypress(r(242,395),243,r(21,50),r(2,5));
  function house(x,y,w,h,tower=false) {
    const roof=tower?24:w*.21;
    const t=y-h;
    return path(`M${x} ${t}h${w}v${h}h-${w}Z`,paper,ink,.9)+
      path(`M${x+w*.62} ${t}h${w*.38}v${h}h-${w*.38}Z`,"url(#cross)")+
      path(`M${x-2} ${t}l${w*.35} -${roof}h${tower? w*.2 : w*.56}L${x+w+2} ${t}Z`,tower?ink:rust,ink,.9)+
      [0,1,2].map(i=>line(`M${x+w*(.18+i*.30)} ${t+3}v${h*.31}`,ink,tower?1.6:2.2)).join("");
  }
  picture+=house(252,245,27,13)+house(286,242,14,37,true)+house(274,246,36,16)+house(316,238,23,17)+house(342,241,32,14);
  picture+=ridge([[0,241],[54,231],[112,245],[154,249],[196,253],[226,246],[254,241],[290,245],[324,234],[370,232],[422,211]],ink,"url(#cross)",256);
  // Still water and the sun's reflections.
  picture+=path("M0 255H420V420H0Z","#d9e1ce")+path("M0 255H420V420H0Z","url(#tide)");
  for(let i=0;i<520;i++) {
    const x=r(10,400),y=r(255,416),w=r(2,53);
    picture+=line(`M${x} ${y}h${w}`,rand()>.44?paper:jade,r(.45,1.6));
  }
  for(let i=0;i<75;i++) {
    const y=r(255,381),x=r(-22,22);
    picture+=line(`M${f(255+x)} ${y}h${r(3,30)}`,i%5===0?"#e09a6d":paper,1.6);
  }
  picture+=line("M16 255h384",ink,2);
  // Single sail.
  picture+=path("M165 319h65l-10 8h-44Z",ink)+line("M199 324v-65",ink,2)+
    path("M196 266l-34 48h34Z",paper,ink,1.2)+path("M203 272l24 42h-24Z",paper,ink,1)+
    path("M199 259l-14 4h14Z",rust)+line("M180 330h39m-45 4h26m-8 4h16m-24 4h11",ink,1.3);
  // Shore and large trees.
  picture+=path("M0 293q31-1 79 31l77 47q44 24 143 45H0Z",ink);
  for(let i=0;i<160;i++) {
    const x=r(0,200),y=310+x*.51+r(0,65);
    picture+=line(`M${x} ${f(y)}l${r(2,15)} ${r(-8,3)}`,i%4?jade:mist,.92);
  }
  picture+=cypress(97,338,185,22)+cypress(127,349,130,13)+cypress(144,360,92,10);
  // An old pine leans over the water. Clusters of needles are cut into its canopy.
  picture+=path("M30 348Q63 278 62 210T38 89L43 74Q81 139 76 211Q79 259 56 349Z",ink)+
    line("M41 339Q73 269 69 202Q66 130 47 103 M46 341Q62 304 69 246 M63 166L70 209",mist,1.5);
  for(const [x,y,w,h] of [[83,194,55,23],[24,160,45,30],[120,137,39,20],[77,120,45,28],[22,96,66,25],[91,69,63,24],[33,53,95,24]]){
    picture+=line(`M65 ${y+55}Q67 ${y+20} ${x} ${y}m0 0l-24 12m22 -8l26 3`,ink,4.3);
    for(let j=0;j<88;j++) {
      const a=r(0,6.28),l=Math.sqrt(rand()),px=f(x+Math.cos(a)*w*l),py=f(y+Math.sin(a)*h*l);
      picture+=path(`M${px-8} ${py}q${r(7,13)} -${r(6,16)} ${r(12,24)} 2l-11 3Z`,ink);
    }
    for(let j=0;j<100;j++) {
      const a=r(0,6.28),l=Math.sqrt(rand()),px=f(x+Math.cos(a)*w*l),py=f(y+Math.sin(a)*h*l);
      picture+=line(`M${px} ${py}l${r(-6,5)} ${r(-4,-.4)}`,j%5?"#477864":"#adc29f",r(.45,1.15));
    }
  }
  picture+=path("M18 373Q79 354 166 400L231 420H0ZM420 329Q356 334 326 366L247 413H420Z",ink);
  // Grasses, seed heads and reeds.
  for(let i=0;i<85;i++) {
    const x=r(265,412),y=f(415-(x-265)*.44+r(1,12)),h=r(22,82),dx=r(-34,36);
    const col=i%6===0?jade:ink;
    picture+=path(`M${x} ${y}q-2 -${h*.6} ${dx} -${h}q${f(-dx+6)} ${h*.5} ${f(4-dx)} ${h}Z`,col);
    if(i%5===0) picture+=line(`M${f(x+dx)} ${f(y-h)}l${r(-8,9)} -11`,col,4);
  }
  for(let i=0;i<130;i++) {
    const x=rand()>.5?r(0,185):r(305,419),y=f(405+r(-24,13));
    picture+=line(`M${x} ${y}l${r(-14,14)} ${r(-17,3)}`,i%4?jade:mist,.85);
  }
  picture+="</g>"+line(arch,ink,1.3)+line("M15 413V203a195 195 0 0 1 390 0v210M15 421h390",ink,.75);
  return picture+"</svg>";
})();
