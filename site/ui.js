const $=i=>document.getElementById(i),KEY='sickbus';
const get=k=>{try{return localStorage.getItem(k)}catch{return null}},put=(k,v)=>{try{localStorage.setItem(k,v);return true}catch{return false}};
const json=(k,d)=>{try{return JSON.parse(get(k))??d}catch{return d}};
let data=[];
const fmt=m=>String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
const setsOf=(line,dir)=>data.filter(x=>x.line===line&&(dir===undefined||x.dir===dir));
const current=()=>setsOf($('line').value,$('set').value).find(x=>x.day===$('day').value);
// linee di altre aziende: il nome comincia già con l'azienda
const lineName=l=>/^(Arriva|Locatelli|SAI) |^[A-Z]?[a-z]{3}/.test(l)?l.replace(/ via [a-z]/,c=>' via '+c[5].toUpperCase()):'Linea '+l;
// di notte, fino alle 3, vale ancora la giornata di ieri finché la linea ha altre corse; poi comincia quella nuova
const nightLeft=line=>{const d=new Date,m=d.getHours()*60+d.getMinutes()+1440;return setsOf(line).some(x=>x.stops.some(y=>y.times.some(z=>z.t>=m)))};
const today=line=>{const d=new Date;if(d.getHours()<3&&nightLeft(line))d.setDate(d.getDate()-1);return d};
// vacanze scolastiche 2026/27 scritte negli orari di Arriva e Locatelli, oltre a Natale e all'estate
const CLOSED_DAYS=[[20261207,20261207],[20270208,20270209],[20270325,20270330]];
const schoolClosed=line=>{
  const d=today(line),md=(d.getMonth()+1)*100+d.getDate(),ymd=d.getFullYear()*10000+md;
  return md>=1223||md<=106||md>=609&&md<=911||CLOSED_DAYS.some(([a,b])=>ymd>=a&&ymd<=b)||ymd===20270331&&/^T\d/.test(line); // la TEB segna vacanza anche il 31 marzo
};
// feste nazionali (dal 2026 anche il 4 ottobre), il lunedì di Pasqua e il 26 agosto, patrono di Bergamo
const holiday=d=>{
  const y=d.getFullYear(),a=y%19,b=Math.floor(y/100),c=y%100,h=(19*a+b-(b>>2)-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30,l=(32+2*(b%4)+2*(c>>2)-h-c%4)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114,easter=new Date(y,Math.floor(n/31)-1,n%31+2);
  return[101,106,425,501,602,815,826,1004,1101,1208,1225,1226].includes((d.getMonth()+1)*100+d.getDate())||d.toDateString()===easter.toDateString();
};
const festive=days=>days.find(x=>/domenica|festiv/i.test(x));
// Locatelli: "servizio sospeso nei giorni 25/12, 01/01, 01/05" (il 25 dicembre vale come un festivo, vedi sotto)
const suspendedToday=line=>{const d=today(line),md=(d.getMonth()+1)*100+d.getDate();return operator(line)==='Locatelli'&&(md===101||md===501)};
// giorno di oggi nel PDF, oppure undefined se oggi la linea non è prevista. Conta solo quello che c'è scritto nei PDF, non gli avvisi sui siti
function todayDay(days,line){
  const d=today(line);if(suspendedToday(line))return;
  if(holiday(d)||d.getDay()===0)return festive(days);
  const closed=schoolClosed(line),skip=closed?/\(giorni di scuola\)|^luned.*venerd[^(]* scolastico$/i:/\(vacanze scolastiche\)/,find=re=>days.find(x=>re.test(x)&&!skip.test(x));
  if(d.getDay()===6)return find(/sabato/i)||find(/^feriale/i);
  // ATB nelle vacanze scolastiche: orario del sabato senza le corse per le scuole
  return closed&&find(/feriale non scolastico/i)||find(/luned/i)||find(/^feriale/i)||(closed&&operator(line)==='ATB'?find(/sabato/i):undefined);
}
// il 25 dicembre vale come un festivo qualsiasi e senza avviso: lo ha chiesto chi usa l'app
const noNotice=line=>{const d=today(line);return d.getMonth()===11&&d.getDate()===25};
// se oggi non c'è servizio si mostra comunque un orario: il primo, o quello festivo se è una festa
const shownDay=(days,line)=>todayDay(days,line)||suspendedToday(line)&&festive(days)||days[0];
// dove finisce una corsa, in quali giorni della settimana circola e la sua nota
const WEEK=['','lunedì','martedì','mercoledì','giovedì','venerdì','sabato'];
const endOf=(set,code)=>{const m=(set.ends[code]||'').match(/^(.*?)(?: \[(\d+)\])?(?: \{(.*)\})?$/);return{name:m[1],wd:m[2]||'',only:m[2]?'solo '+[...m[2]].map(n=>WEEK[n]).join(', '):'',note:m[3]||''}};
// "SOSPESA dal 23 Dicembre al 5 Gennaio" nella nota: in quei giorni la corsa non c'è
const suspended=(note,line)=>{
  const m=note.match(/sospes[ao] dal (\d+) ([a-z]+) al (\d+) ([a-z]+)/i);if(!m)return false;
  const n=(d,k)=>(MONTHS.indexOf(k.toLowerCase())+1)*100+ +d,a=n(m[1],m[2]),b=n(m[3],m[4]),t=(today(line).getMonth()+1)*100+today(line).getDate();
  return a<=b?t>=a&&t<=b:t>=a||t<=b;
};
const runsToday=(set,x)=>{if(x.s&&schoolClosed(set.line))return false;if(!x.end)return true;const k=endOf(set,x.end);return(!k.wd||k.wd.includes(today(set.line).getDay()))&&!suspended(k.note,set.line)};
// una corsa di cui il PDF non dice dove finisce: la tabella è tagliata, oppure è scritta una fermata sola
const openEnd=(set,x)=>{
  const n=endOf(set,x.end).note,t=set.cols&&set.trips.get(x.trip);
  return n.startsWith(CUT)?n:t&&t.length===1?'nel PDF c’è solo questa fermata':'';
};
const uniq=a=>[...new Set(a)];
const fill=(sel,names,want,label=n=>n)=>{sel.replaceChildren(...names.map(n=>new Option(label(n),n)));sel.value=names.includes(want)?want:names[0]};
let mem=null;
const favs=()=>{if(mem)return mem;try{const a=JSON.parse(get(KEY+'-fav'));return mem=Array.isArray(a)?a:[]}catch{return mem=[]}};
const saveFavs=a=>{mem=a;put(KEY+'-fav',JSON.stringify(a))};
const same=(a,line,d,s)=>(a[2]||'e-BRT')===line&&a[0]===d&&a[1]===s;
// minuti dalla mezzanotte; di notte continuano dopo le 24 finché vale la giornata di ieri
const nowFor=line=>{const d=new Date,m=d.getHours()*60+d.getMinutes();return m<180&&nightLeft(line)?m+1440:m};
function drawFavs(){
  const list=favs().flatMap(([dir,name,l])=>{
    const line=l||'e-BRT',sets=setsOf(line,dir);if(!sets.some(x=>x.stops.some(y=>y.name===name)))return[];
    const names=sets.map(x=>x.day),off=!todayDay(names,line),day=shownDay(names,line),set=sets.find(x=>x.day===day),st=set&&set.stops.find(x=>x.name===name),now=nowFor(line),n=st&&st.times.find(x=>x.t>=now&&(off||runsToday(set,x)));
    const row=el('div','','fav'),open=el('button','','favgo'),del=el('button','✕'),what=el('span','');
    what.append(el('strong',lineName(line)+' · '+dir),el('small',name+(n&&n.s?' · solo scuola':'')+(off&&!noNotice(line)?' · oggi servizio non previsto':'')));
    open.append(el('b',n?fmt(n.t):'–'),what);
    open.onclick=()=>{openPicker(false);$('line').value=line;choose(line,dir,undefined,name);tab('orari')};
    del.setAttribute('aria-label','Togli dai preferiti: '+line+' '+name+' '+dir);
    del.onclick=()=>{saveFavs(favs().filter(a=>!same(a,line,dir,name)));show()};
    row.append(open,del);return[row];
  });
  $('nofav').hidden=!!list.length;
  // ridisegna solo se cambia qualcosa, per non perdere il tocco
  const sig=list.map(r=>r.textContent).join('|');
  if($('favs').dataset.sig!==sig){$('favs').dataset.sig=sig;$('favs').replaceChildren(...list)}
}
// Scelta della linea: pulsanti per numero, oppure ricerca per linea, paese o fermata
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const short=l=>l.replace(/^(Arriva|Locatelli|SAI) /,'');
function openPicker(open){
  $('picker').hidden=!open;$('pick').setAttribute('aria-expanded',open);$('body').classList.toggle('away',open);
  if(open){$('q').value='';drawResults()}
}
function take(line,stop){
  $('line').value=line;pick=null;openPicker(false);$('pickname').textContent=lineName(line).replace('-','‑');
  choose(line,undefined,undefined,stop);
}
const plus=()=>{const b=el('button','+ Aggiungi linee da PDF');b.onclick=()=>$('pdf').click();return b};
function drawResults(){
  const q=norm($('q').value.trim()),lines=allLines();
  if(!q){
    $('results').replaceChildren(...GROUPS.flatMap(g=>{
      const list=lines.filter(l=>operator(l)===g).sort(byName);if(!list.length)return[];
      const box=el('div','','chips');
      box.append(...list.map(l=>{const b=el('button',short(l));b.title=lineName(l);b.onclick=()=>take(l);return b}));
      return[el('h3',g),box]}),plus());
    return;
  }
  const found=lines.sort(byName).flatMap(l=>{
    const sets=setsOf(l),dest=uniq(sets.map(x=>x.dir.replace(/^Verso /,'').replace(/ \((andata|ritorno)\)$/,'')));
    const byLine=norm(lineName(l)).includes(q),to=dest.find(d=>norm(d).includes(q)),stop=uniq(sets.flatMap(x=>x.stops.map(y=>y.name))).find(s=>norm(s).includes(q));
    return byLine||to||stop?[{l,dest,stop:byLine||to?undefined:stop,rank:norm(short(l))===q?0:byLine?1:to?2:3}]:[];
  }).sort((a,b)=>a.rank-b.rank);
  $('results').replaceChildren(...(found.length?found.map(f=>{
    const b=el('button','','hit');
    b.append(el('b',lineName(f.l)),el('small',f.stop?'ferma a '+f.stop:f.dest.slice(0,2).join(' · ')));
    b.onclick=()=>take(f.l,f.stop);return b}):[el('p','Non trovo niente con questo nome.')]));
}
$('pick').onclick=()=>openPicker($('picker').hidden);
$('q').oninput=drawResults;
// Scelta della fermata: elenco nell'ordine del menu, che si restringe mentre si scrive
const words=s=>norm(s).split(/[^a-z0-9]+/).filter(Boolean);
function openStops(open){
  $('stopbox').hidden=!open;$('stoppick').setAttribute('aria-expanded',open);if(!open)return;
  $('sq').value='';drawStops();
  const on=$('stoplist').querySelector('[aria-pressed=true]');if(on)$('stoplist').scrollTop=on.offsetTop-60;
  // sul telefono la tastiera coprirebbe l'elenco: si apre solo toccando la ricerca
  if(matchMedia('(hover:hover)').matches)$('sq').focus({preventScroll:true});
}
// la fermata cercata può esserci solo in altri giorni o nell'altra direzione
function noStop(hit){
  const has=l=>l.some(x=>x.stops.some(y=>hit(y.name))),line=$('line').value,dir=$('set').value;
  return has(setsOf(line,dir))?'Nell’orario «'+$('day').value+'» nessuna corsa ferma qui. Prova a cambiare «Quando parti?».':has(setsOf(line))?'Questa fermata è in un’altra direzione. Prova a cambiare «Dove vai?».':'Nessuna fermata con questo nome su questa linea.';
}
function drawStops(){
  const q=words($('sq').value),hit=n=>{const w=words(n).join(' ');return q.every(x=>w.includes(x))},found=[...$('stop').options].map(o=>o.value).filter(hit);
  $('stoplist').replaceChildren(...(found.length?found.map(n=>{
    const b=el('button',n);b.setAttribute('aria-pressed',n===$('stop').value);
    b.onclick=()=>{$('stop').value=n;openStops(false);show();$('stoppick').focus({preventScroll:true})};return b}):[el('p',noStop(hit))]));
  $('stoplist').scrollTop=0;
}
$('stoppick').onclick=()=>{const open=$('stopbox').hidden;openDays(false);openStops(open)};
$('sq').oninput=drawStops;
$('sq').onkeydown=e=>{
  if(e.key==='Escape'){openStops(false);$('stoppick').focus()}
  else if(e.key==='Enter'&&words($('sq').value).length)$('stoplist').querySelector('button')?.click();
};
// Scelta del giorno: stesso menu delle fermate, senza ricerca perché i giorni sono pochi
function openDays(open){
  $('daylist').hidden=!open;$('daypick').setAttribute('aria-expanded',open);if(!open)return;
  const all=[...$('day').options].map(o=>o.value),now=todayDay(all,$('line').value);
  $('daylist').replaceChildren(...all.map(d=>{
    const b=el('button',d+(d===now?' (oggi)':''));b.setAttribute('aria-pressed',d===$('day').value);
    b.onclick=()=>{$('day').value=d;$('day').onchange();$('daypick').focus({preventScroll:true})};return b}));
}
$('daypick').onclick=()=>{const open=$('daylist').hidden;openStops(false);openDays(open)};
$('daylist').onkeydown=e=>{if(e.key==='Escape'){openDays(false);$('daypick').focus()}};
// le direzioni sono pulsanti; se sono tante resta il menu a tendina
function drawDirs(){
  const all=[...$('set').options].map(o=>o.value),few=all.length<=8;
  $('set').hidden=few;
  $('dirs').replaceChildren(...(few?all.map(d=>{
    const b=el('button',dirName($('line').value,d));b.setAttribute('aria-pressed',d===$('set').value);
    b.onclick=()=>{$('set').value=d;$('set').onchange()};return b}):[]));
}
// PDF letti prima della versione 28: dentro la linea C c'erano corse della BS1, dentro la BS2 anche i treni (le altre linee: REREAD in lib.js)
const STALE={'Arriva C':/^EDOLO/,'Arriva BS2':/^BRESCIA/};
$('stale').querySelector('button').onclick=()=>$('pdf').click();
function show(){
  const set=current(),st=set.stops.find(x=>x.name===$('stop').value),now=nowFor(set.line),day=todayDay(setsOf(set.line,set.dir).map(x=>x.day),set.line),off=!day,main=set.dir.replace(/^Verso /,'').replace(/ \((andata|ritorno)\)$/,'');
  // T = la corsa finisce proprio a questa fermata
  const here=x=>{const t=set.cols&&set.trips.get(x.trip);return!openEnd(set,x)&&(t?t[t.length-1].name:x.end?endOf(set,x.end).name:main)===st.name};
  const mark=x=>{const k=endOf(set,x.end),h=here(x);return(x.s?'S':'')+(h?'T':'')+(x.end&&(!h&&k.name!==main||k.only||k.note)?x.end:'')};
  const up=st.times.filter(x=>x.t>=now&&(set.day!==day||runsToday(set,x))).slice(0,3);
  $('stale').hidden=!set.stale&&(!STALE[set.line]||!setsOf(set.line).some(s=>s.stops.some(x=>STALE[set.line].test(x.name))));
  $('info').textContent=lineName(set.line)+(set.info?' · '+set.info:'');
  $('next').replaceChildren(...(off&&!noNotice(set.line)?[el('p',(operator(set.line)==='Addabus'?'Attenzione: il PDF caricato non ha corse per oggi.':'Attenzione: oggi non è previsto servizio.')+' Queste sono le corse dell’orario «'+set.day+'».')]:[]),...(up.length?up.map(x=>{
    const r=el('button','','next'),w=el('span','','where'),d=x.t-now,k=endOf(set,x.end),e=x.end?k.name:main,o=openEnd(set,x);
    if(set.day===day)w.append(el('span',d===0?'adesso':d<60?'tra '+d+' min':'tra '+Math.floor(d/60)+' h'+(d%60?' '+d%60+' min':'')));w.append(el('small',(here(x)?'termina qui':o||(e?'fino a '+e:''))+(x.s?' · solo nei giorni di scuola':'')+(k.only?' · '+k.only:'')+(k.note&&k.note!==o?' · '+k.note:'')));
    r.dataset.trip=st.times.indexOf(x);r.append(el('b',fmt(x.t)),w);return r}):[el('p','Nessun’altra corsa più tardi in questo orario.')]));
  $('all').replaceChildren(...st.times.map(x=>{const s=el('button',fmt(x.t),set.day===day&&x.t<now?'past':'');s.dataset.trip=st.times.indexOf(x);if(mark(x))s.append(el('sup',mark(x)));return s}));
  const codes=uniq(st.times.filter(x=>x.end&&mark(x).endsWith(x.end)).map(x=>x.end)).sort();
  $('legend').replaceChildren(...(st.times.some(x=>x.s)?[el('p','S = solo nei giorni di scuola')]:[]),...(st.times.some(here)?[el('p','T = termina qui')]:[]),
    ...codes.map(c=>{const k=endOf(set,c),l=st.times.filter(x=>x.end===c&&!here(x)),o=l.map(x=>openEnd(set,x)),all=o.length&&o.every(Boolean)?o[0]:'';return el('p',c+' = '+[all||(k.name!==main&&l.length?'termina a '+k.name:''),k.only,k.note!==all&&k.note].filter(Boolean).join('; '))}));
  const on=favs().some(a=>same(a,set.line,set.dir,st.name));
  $('star').textContent=on?'★ Togli dai preferiti':'☆ Aggiungi ai preferiti';
  if(pick&&pick.key!==pickKey())pick=null;
  drawFavs();drawDirs();drawScheme();
  $('pickname').textContent=lineName(set.line).replace('-','‑');$('stopname').textContent=st.name;$('dayname').textContent=set.day;
  const one=$('day').options.length<2;$('daypick').disabled=one;$('daypick').lastElementChild.hidden=one;
  $('daysum').textContent='Quando parti?'+(set.day===day?' (oggi)':day?' (non è oggi)':'');
  put(KEY+'-sel',JSON.stringify([set.dir,st.name,set.line]));
}
// corsa scelta toccando un orario: lo schema mostra solo quella
let pick=null;
const pickKey=()=>[$('line').value,$('set').value,$('day').value,$('stop').value].join('|');
// ogni corsia accanto alla principale ha il suo colore, scelto perché si distingua anche con il daltonismo
const tint=l=>l?' side l'+((l-1)%6+1):'';
// Filtro dello schema: i percorsi si dividono per capolinea; "on" vuoto vuol dire tutti, "more" mostra anche i capolinea meno frequenti
let only={key:'',on:new Set,more:false};
function routeGroups(sets){
  const trips=sets.flatMap(x=>x.cols?[...x.trips.values()]:[]),by=f=>{const m=new Map;for(const t of trips){const k=base(f(t).name);m.set(k,[...(m.get(k)||[]),t])}return[...m].sort((a,b)=>b[1].length-a[1].length)};
  const ends=by(t=>t[t.length-1]),start=ends.length<2;
  return{start,list:(start?by(t=>t[0]):ends).map(([name,trips])=>({name,trips}))};
}
const graphOf=trips=>lineGraph([{cols:true,trips:new Map(trips.map((t,i)=>[i,t]))}]);
const pen=document.createElement('canvas').getContext('2d');
function drawScheme(){
  const line=$('line').value,dir=$('set').value,box=$('scheme'),name=$('stop').value,w=Math.floor(box.clientWidth);
  if(!$('schemebox').open||!w)return;
  // toccando un orario lo schema mostra solo quella corsa, con i suoi orari
  const run=pick&&pick.key===pickKey()?pick:null,sig=[line,dir,name,w,run?pick.key+pick.trip+'/'+pick.t:'',...only.key===line+'|'+dir?[only.more,...only.on]:[]].join('|');if(box.dataset.sig===sig)return;box.dataset.sig=sig;
  if(only.key!==line+'|'+dir)only={key:line+'|'+dir,on:new Set,more:false};
  const set=current(),trip=run&&set.cols?set.trips.get(run.trip):null,full=trip?null:lineGraph(setsOf(line,dir)),groups=full&&full.lanes>2?routeGroups(setsOf(line,dir)):null;
  const g=trip?graphOf([trip]):only.on.size&&groups?graphOf(groups.list.filter(x=>only.on.has(x.name)).flatMap(x=>x.trips)):full,mine=trip?trip.findIndex(x=>x.name===name&&x.t===run.t):-1;
  if(!g.rows.length){box.replaceChildren(el('p','Per questa linea lo schema non è disponibile.'));return}
  const NS='http://www.w3.org/2000/svg',mk=(tag,at,cls)=>{const e=document.createElementNS(NS,tag);for(const k in at)e.setAttribute(k,at[k]);if(cls)e.setAttribute('class',cls);return e};
  const gap=Math.min(20,w*.3/g.lanes),X=l=>12+l*gap,start=X(g.lanes-1)+20,left=start+(trip?52:0),font=getComputedStyle(document.body).fontFamily;
  // nomi su più righe se non ci stanno
  let y=0;const Y=[],text=[];
  for(const[i,x]of g.rows.entries()){
    const on=trip?i===mine:x.split('\t')[0]===name,strong=on||g.ends.has(x),lines=[''];pen.font=(strong?'700 ':'')+'15px '+font;
    // si va a capo dopo uno spazio, una virgola, una barra o un trattino
    for(const t of(x.split('\t')[0]+(x.includes('\t')?' ('+x.split('\t')[1]+'° passaggio)':'')).match(/[^ ,/-]*(?:[ ,/-]+|$)/g).flatMap(t=>pen.measureText(t.trim()).width>w-left-4?t.match(/[^.]+\.*|\.+/g):t)){const s=lines[lines.length-1];if(s&&pen.measureText((s+t).trim()).width>w-left-4)lines.push(t);else lines[lines.length-1]=s+t}
    const h=14+lines.length*19;Y.push(y+h/2);text.push({lines,strong,on});y+=h;
  }
  const svg=mk('svg',{class:g.lanes>3?'thin':'',viewBox:'0 0 '+w+' '+y,width:w,height:y,role:'img','aria-label':'Schema delle fermate: '+g.rows.map((x,i)=>(trip?fmt(trip[i].t)+' ':'')+x.split('\t')[0]).join(', ')});
  for(const k of[...g.links].sort((a,b)=>b.lane-a.lane)){
    const x1=X(g.lane.get(k.a)),x2=X(g.lane.get(k.b)),xm=X(k.lane),y1=Y[g.row.get(k.a)],y2=Y[g.row.get(k.b)];
    // le curve cominciano un po' sotto il trattino e finiscono un po' sopra, per non coprirlo
    const o=x1===xm?0:6,q=x2===xm?0:6,a=y1+o,z=y2-q,r=Math.min(12,(z-a)/2);
    svg.append(mk('path',{d:`M${x1} ${y1}V${a}`+(o?`C${x1} ${a+r} ${xm} ${a} ${xm} ${a+r}`:'')+`V${q?z-r:z}`+(q?`C${xm} ${z} ${x2} ${z-r} ${x2} ${z}V${y2}`:'')},k.lane?tint(k.lane).trim():'trunk'));
  }
  g.rows.forEach((x,i)=>{
    const{lines,strong,on}=text[i],l=g.lane.get(x),gone=i<mine?' gone':'';
    if(l<g.lanes-1&&g.lanes>1)svg.append(mk('line',{x1:X(l)+(on?14:Math.min(15,gap+2)),x2:start-6,y1:Y[i],y2:Y[i]},'lead'));
    if(on){ // la fermata scelta è un piccolo autobus visto di fronte
      const b=mk('g',{transform:`translate(${X(l)-11} ${Y[i]-11})`},'bus'+tint(l));
      b.append(mk('rect',{x:0,y:0,width:22,height:22,rx:6},'box'),mk('path',{d:'M7 4.5h8a2 2 0 0 1 2 2v9a1 1 0 0 1-1 1v1.5h-2v-1.5h-6v1.5h-2v-1.5a1 1 0 0 1-1-1v-9a2 2 0 0 1 2-2z'},'body'),mk('rect',{x:6.7,y:7,width:8.6,height:4.6,rx:.8},'glass'),mk('circle',{cx:7.7,cy:14,r:1.1},'glass'),mk('circle',{cx:14.3,cy:14,r:1.1},'glass'));
      svg.append(b);
    }else { // trattino verso il nome; ai capolinea attraversa la linea
      const end=g.ends.has(x),k=Math.min(11,gap-3);svg.append(mk('line',{x1:X(l)-(end?Math.min(9,k):0),x2:X(l)+(end?Math.min(9,k):k),y1:Y[i],y2:Y[i]},'tick'+tint(l)));
    }
    const t=mk('text',{x:left,y:Y[i]-(lines.length-1)*9.5+5},(strong?'strong':'')+gone);
    lines.forEach((s,j)=>{const p=mk('tspan',{x:left,dy:j?19:0});p.textContent=s;t.append(p)});svg.append(t);
    if(trip){const h=mk('text',{x:start,y:Y[i]+5},'time'+gone);h.textContent=fmt(trip[i].t);svg.append(h)}
  });
  $('schemebox').firstElementChild.textContent=run?'Percorso della corsa':'Tutte le fermate della linea';
  if(run){
    const k=endOf(set,run.end),o=openEnd(set,run),all=el('button','Tutta la linea'),back=el('button','Agli orari'),bar=el('div','','two');
    all.onclick=()=>{pick=null;drawScheme();$('schemebox').scrollIntoView({block:'start'})};
    back.onclick=()=>$('next').previousElementSibling.scrollIntoView({behavior:'smooth',block:'start'});
    bar.append(all,back);
    box.replaceChildren(el('p',trip?'Corsa delle '+fmt(run.t)+' da '+name+(run.s?' · solo nei giorni di scuola':'')+(k.only?' · '+k.only:'')+(k.note&&k.note!==o?' · '+k.note:'')+(o?' · '+o:mine===trip.length-1?' · termina qui':''):'Per questa linea il percorso della corsa non è disponibile.'),bar,svg);
    return;
  }
  const branch=g.lanes>1,chips=[];
  if(groups&&groups.list.length>1){
    const tap=(id,name,on,f)=>{const b=el('button','','pill'+(id===null?'':tint(g.lane.get(id)||0)));b.dataset.id=id;if(g.lane.has(id)&&(on||!only.on.size))b.append(el('i',''));b.append(name);b.setAttribute('aria-pressed',on);
      b.onclick=()=>{f();drawScheme();[...box.querySelectorAll('.pill')].find(x=>x.dataset.id===String(id))?.focus({preventScroll:true})};return b};
    const tot=groups.list.length,few=tot>4?groups.list.slice(0,tot===5?3:4):groups.list,show=only.more?groups.list:groups.list.filter(x=>few.includes(x)||only.on.has(x.name)),bar=el('div','','pills');bar.append(tap(null,'Tutti',!only.on.size,()=>only.on.clear()),...show.map(x=>tap(x.name,x.name,only.on.has(x.name),()=>{if(!only.on.delete(x.name))only.on.add(x.name)})));
    if(few.length<tot&&(only.more||show.length<tot)){
      const b=tap('\n',only.more?'Mostra meno ▴':tot-show.length===1?'1 altro capolinea ▾':'Altri '+(tot-show.length)+' capolinea ▾',false,()=>{only.more=!only.more});
      b.removeAttribute('aria-pressed');b.setAttribute('aria-expanded',only.more);bar.append(b);
    }
    chips.push(el('p','Tocca '+(groups.start?'una partenza':'un capolinea')+' per vedere solo quel percorso.'),bar);
  }
  const seen=g.rows.some(x=>x.split('\t')[0]===name);
  // sopra solo quello che serve subito, la spiegazione sta sotto lo schema
  if(!seen)chips.push(el('p','La fermata scelta non è su questo percorso.'));
  // le parole tra asterischi vanno in grassetto
  const note=el('p','');
  for(const[i,t]of((seen?'L’*autobus* segna la fermata scelta. ':'')+(branch?'La *linea verde a sinistra* è il percorso principale; le *altre linee accanto* sono le fermate che fanno *solo alcune corse*. ':'')+(g.lanes>2?'I *colori* servono solo a seguirle meglio. ':'')+(g.lost?'Alcune corse fanno le fermate in un *ordine diverso*. ':'')+'È uno *schema, non una mappa*: ci sono solo le fermate scritte nel PDF degli orari.').split('*').entries())note.append(i%2?el('strong',t):t);
  box.replaceChildren(...chips,svg,note);
}
$('schemebox').ontoggle=drawScheme;addEventListener('resize',drawScheme);
for(const id of['next','all'])$(id).onclick=e=>{
  const b=e.target.closest('[data-trip]');if(!b)return;
  const x=current().stops.find(x=>x.name===$('stop').value).times[+b.dataset.trip];
  pick={key:pickKey(),trip:x.trip,t:x.t,s:x.s,end:x.end};$('schemebox').open=true;drawScheme();$('schemebox').scrollIntoView({behavior:'smooth',block:'start'});
};
function stops(want){openStops(false);openDays(false);fill($('stop'),current().stops.map(x=>x.name),want??$('stop').value);show()}
let dayAt='';
function days(want){dayAt=today($('line').value).toDateString();const l=setsOf($('line').value,$('set').value).map(x=>x.day);fill($('day'),l,l.includes(want)?want:shownDay(l,$('line').value))}
// una direzione può avere più capolinea: si scrivono tutti (vedi lib.js); cambia il nome mostrato, non quello salvato nei preferiti
const dirName=(line,d)=>operator(line)==='ATB'?dirLabel(setsOf(line,d)):provinceLabel(line,d);
function provinceLabel(line,d){
  const l=ends=>'Verso '+ends.slice(0,-1).join(', ')+' o '+ends[ends.length-1],ends=lastTowns(setsOf(line,d));
  if(ends.length<2)return d;
  // due direzioni con gli stessi paesi sembrerebbero uguali: allora resta il nome intero
  return uniq(setsOf(line).map(x=>x.dir)).some(o=>o!==d&&lastTowns(setsOf(line,o)).join()===ends.join())?d:l(ends);
}
function dirs(want){const l=$('line').value;fill($('set'),uniq(setsOf(l).map(x=>x.dir)),want,d=>dirName(l,d))}
// L'app parte vuota: le linee arrivano solo dai PDF caricati, e restano su questo dispositivo
const own=()=>blocks(get(KEY+'-own')||'');
const load=()=>{
  data=parse(get(KEY+'-own')||'');
  // un preferito salvato con l'altro nome della stessa fermata (vedi oneName in lib.js) passa al nome che si usa adesso
  const name=([d,s,l])=>setsOf(l||'e-BRT',d)[0]?.alias?.get(s),old=favs();if(old.some(name))saveFavs(old.map(a=>name(a)?[a[0],name(a),a[2]]:a));
};
const allLines=()=>uniq(data.map(x=>x.line));
const GROUPS=['ATB','TEB','Arriva','Locatelli','SAI','Addabus'];
const operator=l=>/^Arriva /.test(l)?'Arriva':/^Locatelli /.test(l)?'Locatelli':/^T\d/.test(l)?'TEB':/^SAI /.test(l)?'SAI':/^(R\d|V10a|D18\d)/i.test(l)?'Addabus':'ATB';
const byName=(a,b)=>(b==='e-BRT')-(a==='e-BRT')||a.localeCompare(b,'it',{numeric:true});
function fillLines(want){
  const lines=allLines();
  $('line').replaceChildren(...GROUPS.flatMap(g=>{
    const list=lines.filter(l=>operator(l)===g).sort(byName);if(!list.length)return[];
    const o=document.createElement('optgroup');o.label=g;o.append(...list.map(l=>new Option(lineName(l),l)));return[o]}));
  $('line').value=lines.includes(want)?want:lines.includes('e-BRT')?'e-BRT':$('line').options[0]?.value||'';
}
function choose(line,dir,day,stop){
  $('view').hidden=!line;$('empty').hidden=!!line;if(!line){openPicker(false);return}
  handDay=day||'';dirs(dir);days(day);stops(stop||'');
}
// conferma prima di cancellare una linea
function ask(line,yes){
  $('askname').textContent='Vuoi cancellare '+(/^Linea /.test(lineName(line))?'la '+lineName(line).replace('Linea','linea'):lineName(line))+'?';
  $('yes').onclick=()=>{$('ask').close();yes()};$('no').onclick=()=>$('ask').close();
  $('ask').showModal();
}
function drawLines(){
  const lines=allLines();$('mine').hidden=!lines.length;
  $('lines').replaceChildren(...GROUPS.flatMap(g=>{
    const list=lines.filter(l=>operator(l)===g).sort(byName);if(!list.length)return[];
    return[el('h3',g),...list.map(l=>{
      const r=el('div','','mine'),b=el('button','✕'),i=setsOf(l)[0].info;
      b.setAttribute('aria-label','Togli '+lineName(l));
      b.onclick=()=>ask(l,()=>{const m=own();m.delete(l);setOwn(m);redraw()});
      const w=el('span',lineName(l));if(i)w.append(el('small',i));r.append(w,b);return r})];
  }));
}
function redraw(want){
  const line=want||$('line').value,same=line===$('line').value;
  load();drawLines();fillLines(line);
  same&&$('line').value===line?choose(line,$('set').value,handDay||undefined,$('stop').value):choose($('line').value);
  drawFavs();
}
$('star').onclick=()=>{
  const l=$('line').value,d=$('set').value,s=$('stop').value,a=favs(),rest=a.filter(x=>!same(x,l,d,s));
  saveFavs(rest.length<a.length?rest:[...a,[d,s,l]]);show();
};
$('line').onchange=()=>choose($('line').value);
// cambiando direzione resta il giorno scelto a mano; altrimenti si torna all'orario di oggi
let handDay='';
$('set').onchange=()=>{days(handDay||undefined);stops()};$('day').onchange=()=>{handDay=$('day').value;stops()};$('stop').onchange=show;
const report=(b,ok)=>{const s=uniq(parse(b.text).map(x=>x.dir));return'✓ '+lineName(b.line)+(b.from?', '+b.from:'')+': '+(s.length>4?s.length+' direzioni':s.join(' · '))+(ok?'':'. Attenzione: questo browser non permette di salvare.')};
function setOwn(map){const text=joinBlocks(map);$('src').value=text;return put(KEY+'-own',text)}
function addLine(b){const m=own();m.set(b.line,b.part&&m.has(b.line)?mergeParts(m.get(b.line),b.text):b.text);const ok=setOwn(m);redraw(b.line);return ok}
$('save').onclick=()=>{
  const ok=setOwn(blocks($('src').value));redraw();
  $('msg').textContent=ok?'Salvato su questo dispositivo.':'Questo browser non permette di salvare.';
};
$('pdf').onchange=async()=>{
  const files=[...$('pdf').files];if(!files.length)return;
  $('msg').textContent='';tab('ed');let good=0;
  for(const f of files){
    const p=el('p','Leggo '+f.name+'…');$('msg').append(p);
    try{
      const found=await readFile(f);
      if(!found.length){p.textContent='In '+f.name+' non ho trovato orari che so leggere: forse è una scansione o un tipo di tabella che non conosco.';continue}
      p.remove();
      for(const b of found){
        $('msg').append(el('p',report(b,addLine(b))));good++;
      }
    }catch(e){p.textContent='Non riesco a leggere '+f.name+': '+({InvalidPDFException:'non è un PDF, oppure è rovinato. Prova a scaricarlo di nuovo dal sito dell’azienda.',PasswordException:'è protetto da una password.'}[e.name]||e.message)}
  }
  if(good){const go=el('button','Vedi gli orari','main');go.onclick=()=>tab('orari');$('msg').append(el('p','Confronta un paio di corse con il PDF.'),go)}
  $('pdf').value='';
};
// Un file TXT può essere un PDF salvato col nome sbagliato, oppure un testo nel formato dell'app (vedi lib.js)
async function readFile(file){
  const start=new TextDecoder('latin1').decode(await file.slice(0,1024).arrayBuffer());
  if(start.includes('%PDF-')||!/\.txt$/i.test(file.name)&&file.type!=='text/plain')return readPdf(file);
  const bytes=await file.arrayBuffer();let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{text=new TextDecoder('windows-1252').decode(bytes)}
  text=text.replace(/\r\n?/g,'\n');const at=text.search(/^##(?!#)\s*[^\s|]/m);
  const found=at<0?[]:[...blocks(text.slice(at))].filter(([,t])=>parse(t).length).map(([line,t])=>({line,text:t}));
  if(!found.length)throw Error('è un testo senza gli orari nel formato dell’app. Carica il PDF dell’azienda.');
  return found;
}
async function readPdf(file){
  pdfjsLib.GlobalWorkerOptions.workerSrc='vendor/pdf.worker.min.js';
  const doc=await pdfjsLib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise,pages=[];
  for(let p=1;p<=doc.numPages;p++)pages.push(pageItems(await(await doc.getPage(p)).getTextContent()));
  const meta=await doc.getMetadata().catch(()=>null);
  return pagesToBlocks(pages,file.name,meta&&meta.info&&meta.info.CreationDate);
}
// Guida a passi: si apre dalla schermata vuota e dalle impostazioni
const steps=[...document.querySelectorAll('#guide article')];
let step=0;
function goStep(n){
  step=n;steps.forEach((s,i)=>s.hidden=i!==n);
  $('gn').textContent='Passo '+(n+1)+' di '+steps.length;
  $('gb').disabled=!n;$('gf').textContent=n===steps.length-1?'Ho capito':'Avanti';
  $('guide').scrollTop=0;steps[n].querySelector('h2').focus();
}
// gli stessi link della schermata iniziale
$('glinks').append(...[...document.querySelectorAll('#empty a')].flatMap((a,i)=>i?[', ',a.cloneNode(true)]:[a.cloneNode(true)]));
for(const b of document.querySelectorAll('[data-guide]'))b.onclick=()=>{$('guide').showModal();goStep(0)};
$('gb').onclick=()=>goStep(step-1);
$('gf').onclick=()=>step===steps.length-1?$('guide').close():goStep(step+1);
$('gx').onclick=()=>$('guide').close();
function tab(t){
  document.body.dataset.tab=t;if(t==='ed')$('ed').open=true;
  for(const b of document.querySelectorAll('nav button'))b.toggleAttribute('aria-current',b.dataset.t===t);
  scrollTo(0,0);if($('line').value)drawScheme();
}
let copied;
$('copy').onclick=async()=>{
  let ok=true;
  try{await navigator.clipboard.writeText('https://sickbelo.github.io/SickBus/')}
  // se il telefono non lo permette, si copia, o almeno si seleziona, il testo sullo schermo
  catch{getSelection().selectAllChildren($('site'));ok=document.execCommand('copy')}
  $('copy').textContent=ok?'Copiato ✓':'Non copiato';
  clearTimeout(copied);copied=setTimeout(()=>$('copy').textContent='Copia',2500);
};
for(const b of document.querySelectorAll('nav button'))b.onclick=()=>tab(b.dataset.t);

$('src').value=get(KEY+'-own')||'';load();drawLines();
const last=json(KEY+'-sel',[]);fillLines(last[2]);choose($('line').value,last[0],undefined,last[1]);drawFavs();
// l'app può restare aperta per giorni: quando comincia una giornata nuova si torna all'orario di oggi
function tick(){
  const line=$('line').value;if(!line)return;
  if(today(line).toDateString()===dayAt)return show();
  handDay='';days();stops();
}
setInterval(tick,15000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick()});
tab($('favs').children.length?'fav':'orari');
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
