const $=i=>document.getElementById(i),KEY='sickbus';
const get=k=>{try{return localStorage.getItem(k)}catch{return null}},put=(k,v)=>{try{localStorage.setItem(k,v);return true}catch{return false}};
const json=(k,d)=>{try{return JSON.parse(get(k))??d}catch{return d}};
let data=[];
const fmt=m=>String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
const setsOf=(line,dir)=>data.filter(x=>x.line===line&&(dir===undefined||x.dir===dir));
const current=()=>setsOf($('line').value,$('set').value).find(x=>x.day===$('day').value);
// linee di altre aziende: il nome comincia già con l'azienda
const lineName=l=>/^(Arriva|Locatelli|SAI) |^[A-Z]?[a-z]{3}/.test(l)?l:'Linea '+l;
// la giornata di servizio finisce alle 3 di notte
const today=()=>{const d=new Date;if(d.getHours()<3)d.setDate(d.getDate()-1);return d};
// vacanze scolastiche 2026/27 scritte negli orari di Arriva e Locatelli, oltre a Natale e all'estate
const CLOSED_DAYS=[[20261207,20261207],[20270208,20270209],[20270325,20270330]];
const schoolClosed=line=>{
  const d=today(),md=(d.getMonth()+1)*100+d.getDate(),ymd=d.getFullYear()*10000+md;
  return md>=1223||md<=106||md>=609&&md<=911||CLOSED_DAYS.some(([a,b])=>ymd>=a&&ymd<=b)||ymd===20270331&&/^T\d/.test(line); // la TEB segna vacanza anche il 31 marzo
};
// giorno di oggi nel PDF, oppure undefined se oggi la linea non è prevista
function todayDay(days,line){
  const d=today(),md=(d.getMonth()+1)*100+d.getDate(),hol=[101,106,425,501,602,815,826,1101,1208,1225,1226].includes(md)||d.getFullYear()*10000+md===20270329;
  if(hol||d.getDay()===0)return days.find(x=>/domenica|festiv/i.test(x));
  const closed=schoolClosed(line),skip=closed?/\(giorni di scuola\)|^luned.*venerd[^(]* scolastico$/i:/\(vacanze scolastiche\)/,find=re=>days.find(x=>re.test(x)&&!skip.test(x));
  if(d.getDay()===6)return find(/sabato/i)||find(/^feriale/i);
  // ATB nelle vacanze scolastiche: orario del sabato senza le corse per le scuole
  return closed&&find(/feriale non scolastico/i)||find(/luned/i)||find(/^feriale/i)||(closed&&operator(line)==='ATB'?find(/sabato/i):undefined);
}
// il 25 dicembre vale come un festivo qualsiasi e senza avviso: lo ha chiesto chi usa l'app
const noNotice=()=>today().getMonth()===11&&today().getDate()===25;
// se oggi non c'è servizio si mostra comunque un orario: il primo
const shownDay=(days,line)=>todayDay(days,line)||days[0];
// dove finisce una corsa, in quali giorni della settimana circola e la sua nota
const WEEK=['','lunedì','martedì','mercoledì','giovedì','venerdì'];
const endOf=(set,code)=>{const m=(set.ends[code]||'').match(/^(.*?)(?: \[(\d+)\])?(?: \{(.*)\})?$/);return{name:m[1],wd:m[2]||'',only:m[2]?'solo '+[...m[2]].map(n=>WEEK[n]).join(', '):'',note:m[3]||''}};
// "SOSPESA dal 23 Dicembre al 5 Gennaio" nella nota: in quei giorni la corsa non c'è
const suspended=note=>{
  const m=note.match(/sospes[ao] dal (\d+) ([a-z]+) al (\d+) ([a-z]+)/i);if(!m)return false;
  const n=(d,k)=>(MONTHS.indexOf(k.toLowerCase())+1)*100+ +d,a=n(m[1],m[2]),b=n(m[3],m[4]),t=(today().getMonth()+1)*100+today().getDate();
  return a<=b?t>=a&&t<=b:t>=a||t<=b;
};
const runsToday=(set,x)=>{if(x.s&&schoolClosed(set.line))return false;if(!x.end)return true;const k=endOf(set,x.end);return(!k.wd||k.wd.includes(today().getDay()))&&!suspended(k.note)};
const uniq=a=>[...new Set(a)];
const fill=(sel,names,want,label=n=>n)=>{sel.replaceChildren(...names.map(n=>new Option(label(n),n)));sel.value=names.includes(want)?want:names[0]};
let mem=null;
const favs=()=>{if(mem)return mem;try{const a=JSON.parse(get(KEY+'-fav'));return mem=Array.isArray(a)?a:[]}catch{return mem=[]}};
const saveFavs=a=>{mem=a;put(KEY+'-fav',JSON.stringify(a))};
const same=(a,line,d,s)=>(a[2]||'e-BRT')===line&&a[0]===d&&a[1]===s;
const clock=()=>{const d=new Date,m=d.getHours()*60+d.getMinutes();return m<180?m+1440:m};
// dopo mezzanotte: se la notte non ha altre corse, si guarda al mattino
const nowFor=times=>{const n=clock();return n>=1440&&!times.some(x=>x.t>=n)?n-1440:n};
function drawFavs(){
  const list=favs().flatMap(([dir,name,l])=>{
    const line=l||'e-BRT',sets=setsOf(line,dir);if(!sets.some(x=>x.stops.some(y=>y.name===name)))return[];
    const names=sets.map(x=>x.day),off=!todayDay(names,line),day=shownDay(names,line),set=sets.find(x=>x.day===day),st=set&&set.stops.find(x=>x.name===name),now=st&&nowFor(st.times),n=st&&st.times.find(x=>x.t>=now&&(off||runsToday(set,x)));
    const row=el('div','','fav'),open=el('button','','favgo'),del=el('button','✕'),what=el('span','');
    what.append(el('strong',lineName(line)+' · '+dir),el('small',name+(n&&n.s?' · solo scuola':'')+(off&&!noNotice()?' · oggi servizio non previsto':'')));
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
  $('line').value=line;pick=null;openPicker(false);$('pickname').textContent=lineName(line);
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
function show(){
  const set=current(),st=set.stops.find(x=>x.name===$('stop').value),now=nowFor(st.times),day=todayDay(setsOf(set.line,set.dir).map(x=>x.day),set.line),off=!day,main=set.dir.replace(/^Verso /,'').replace(/ \((andata|ritorno)\)$/,'');
  // T = la corsa finisce proprio a questa fermata
  const here=x=>{const t=set.cols&&set.trips.get(x.trip);return(t?t[t.length-1].name:x.end?endOf(set,x.end).name:main)===st.name};
  const mark=x=>{const k=endOf(set,x.end),h=here(x);return(x.s?'S':'')+(h?'T':'')+(x.end&&(!h&&k.name!==main||k.only||k.note)?x.end:'')};
  const up=st.times.filter(x=>x.t>=now&&(set.day!==day||runsToday(set,x))).slice(0,3);
  $('info').textContent=lineName(set.line)+(set.info?' · '+set.info:'');
  $('next').replaceChildren(...(off&&!noNotice()?[el('p',(operator(set.line)==='Addabus'?'Attenzione: il PDF caricato non ha corse per oggi.':'Attenzione: oggi non è previsto servizio.')+' Queste sono le corse dell’orario «'+set.day+'».')]:[]),...(up.length?up.map(x=>{
    const r=el('button','','next'),w=el('span','','where'),d=x.t-now,k=endOf(set,x.end),e=x.end?k.name:main;
    w.append(el('span',d===0?'adesso':d<60?'tra '+d+' min':'tra '+Math.floor(d/60)+' h '+d%60+' min'),el('small',(here(x)?'termina qui':e?'fino a '+e:'')+(x.s?' · solo nei giorni di scuola':'')+(k.only?' · '+k.only:'')+(k.note?' · '+k.note:'')));
    r.dataset.trip=st.times.indexOf(x);r.append(el('b',fmt(x.t)),w);return r}):[el('p','Nessun’altra corsa più tardi in questo orario.')]));
  $('all').replaceChildren(...st.times.map(x=>{const s=el('button',fmt(x.t),x.t<now?'past':'');s.dataset.trip=st.times.indexOf(x);if(mark(x))s.append(el('sup',mark(x)));return s}));
  const codes=uniq(st.times.filter(x=>x.end&&mark(x).endsWith(x.end)).map(x=>x.end)).sort();
  $('legend').replaceChildren(...(st.times.some(x=>x.s)?[el('p','S = solo nei giorni di scuola')]:[]),...(st.times.some(here)?[el('p','T = termina qui')]:[]),
    ...codes.map(c=>{const k=endOf(set,c);return el('p',c+' = '+[k.name!==main&&st.times.some(x=>x.end===c&&!here(x))?'termina a '+k.name:'',k.only,k.note].filter(Boolean).join('; '))}));
  const on=favs().some(a=>same(a,set.line,set.dir,st.name));
  $('star').textContent=on?'★ Togli dai preferiti':'☆ Aggiungi ai preferiti';
  drawFavs();drawRoute();drawDirs();
  $('pickname').textContent=lineName(set.line);$('stopname').textContent=st.name;$('dayname').textContent=set.day;
  const one=$('day').options.length<2;$('daypick').disabled=one;$('daypick').lastElementChild.hidden=one;
  $('daysum').textContent='Quando parti?'+(set.day===day?' (oggi)':day?' (non è oggi)':'');
  put(KEY+'-sel',JSON.stringify([set.dir,st.name,set.line]));
}
// Percorso: le fermate di una sola corsa, da quella scelta in poi
let pick=null;
const pickKey=()=>[$('line').value,$('set').value,$('day').value,$('stop').value].join('|');
function drawRoute(){
  if(pick&&pick.key!==pickKey())pick=null;
  $('route').hidden=!pick;$('hint').hidden=!!pick;
  if(!pick){$('route').dataset.sig='';return}
  const set=current(),name=$('stop').value,sig=pick.key+'|'+pick.trip+'|'+pick.t;
  if($('route').dataset.sig===sig)return;$('route').dataset.sig=sig;
  const box=$('trip');
  if(!set.cols){
    box.replaceChildren(el('p','Per questa linea il percorso non è disponibile: controlla il testo degli orari caricati a mano.'));return;
  }
  const all=set.trips.get(pick.trip),i=all.findIndex(x=>x.name===name),k=endOf(set,pick.end),row=x=>{const r=el('div','','step');r.append(el('b',fmt(x.t)),el('span',x.name));return r};
  const head=el('p','Corsa delle '+fmt(pick.t)+' da '+name+(pick.s?' · solo nei giorni di scuola':'')+(k.only?' · '+k.only:'')+(k.note?' · '+k.note:'')),list=el('div','','steps');
  list.append(...all.slice(i).map(row));if(i===all.length-1)list.append(el('p','Questa corsa termina qui.'));
  box.replaceChildren(head,list);
  // le fermate già passate stanno sopra, nell'ordine del viaggio
  if(i>0){const d=el('details','','before');d.append(el('summary','Fermate precedenti ('+i+')'),...all.slice(0,i).map(row));list.before(d)}
}
for(const id of['next','all'])$(id).onclick=e=>{
  const b=e.target.closest('[data-trip]');if(!b)return;
  const x=current().stops.find(x=>x.name===$('stop').value).times[+b.dataset.trip];
  pick={key:pickKey(),trip:x.trip,t:x.t,s:x.s,end:x.end};drawRoute();$('route').scrollIntoView({behavior:'smooth',block:'start'});
};
$('close').onclick=()=>{pick=null;drawRoute()};
function stops(want){openStops(false);openDays(false);fill($('stop'),current().stops.map(x=>x.name),want??$('stop').value);show()}
function days(want){const l=setsOf($('line').value,$('set').value).map(x=>x.day);fill($('day'),l,l.includes(want)?want:shownDay(l,$('line').value))}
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
const load=()=>{data=parse(get(KEY+'-own')||'')};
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
    }catch(e){p.textContent='Non riesco a leggere '+f.name+': '+e.message}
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
  scrollTo(0,0);
}
for(const b of document.querySelectorAll('nav button'))b.onclick=()=>tab(b.dataset.t);

$('src').value=get(KEY+'-own')||'';load();drawLines();
const last=json(KEY+'-sel',[]);fillLines(last[2]);choose($('line').value,last[0],undefined,last[1]);drawFavs();
setInterval(()=>{if($('line').value)show()},15000);
tab($('favs').children.length?'fav':'orari');
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
