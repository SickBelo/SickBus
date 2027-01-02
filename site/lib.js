// Lettura dei PDF e del testo degli orari: usato sia dalla pagina sia da update.mjs
/* Formato del testo:
   ## linea | validità | pdf AAAA-MM-GG
   # direzione | giorno
   @a fermata           corse con la lettera "a": terminano a quella fermata, non al capolinea della direzione
   @b fermata [13] {nota}      in più: circolano solo in quei giorni (1 = lunedì) e hanno una nota
   Nome fermata 06:00 06:30S 07:00a      S = solo nei giorni di scuola
   Se la riga ## finisce con "| corse", gli orari sono in colonna: ogni colonna è una corsa, "·" è una colonna vuota
   e "·3" tre colonne vuote di fila. Così si può seguire una corsa da una fermata all'altra */
const MONTHS=['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'];
// "valido dal 14 settembre 2026 all’8 giugno 2027": davanti a 8 e 11 ci vuole l'apostrofo
const span=(a,b)=>{const at=(w,d)=>/^(8|11) /.test(d)?w+'l’'+d:w+' '+d;return'valido '+at('dal',a)+' '+at('al',b)};
const dayMonth=(d,m,y)=>+d+' '+MONTHS[m-1]+' '+y;
// Linee lette male fino alla versione 28 (le SAI fino alla 29): quelle lette bene hanno «| 2» nel titolo.
// Arriva: coincidenze dentro le corse, corse dirette tagliate, note di un'altra riga; ATB 1 e 26: corse di certi giorni segnate come «solo scuola»;
// SAI: corse di agosto segnate come sospese. Fino alla 31: ATB 8 (corse tagliate dal foglio date per finite a Porta Nuova), SAI Groppello (note mancanti)
const REREAD=new Set(['1','8','26',...['B','B00a','B00b','B00e','B10a','C','C40a','C40bcd','D','E20a','E20b','E20d','S','S40a','S40b','S40c','S50bce','S60a','S60b','S60c','S60d','S70a'].map(x=>'Arriva '+x),'SAI Groppello - Caravaggio','SAI Q','SAI T','SAI T30']);
function parse(text){
  const sets=[];let set,line='e-BRT',info='',cols=false,stale=false;
  for(const raw of text.split('\n')){
    const row=raw.trim();if(!row)continue;
    if(row.startsWith('##')){const p=row.slice(2).split('|').map(x=>x.trim());line=p[0]||'Altra linea';info=p[1]||'';cols=p[3]==='corse';stale=REREAD.has(line)&&p[4]!=='2';set=null;continue}
    if(row.startsWith('#')){
      const[dir,day]=row.slice(1).split('|').map(x=>x.trim());
      set={line,info,stale,dir:dir||'Orario',day:day||'Tutti i giorni',ends:{},stops:new Map,cols,widths:new Set,trips:new Map};sets.push(set);continue;
    }
    if(!set)continue;
    const end=row.match(/^@([a-z]+)\s+(.+)/);if(end){set.ends[end[1]]=end[2];continue}
    const times=[...row.matchAll(/(?<!\d)([01]?\d|2[0-3])[:.]([0-5]\d)(S?)([a-z]*)(?!\d)|·(\d*)/g)];
    if(!times.some(x=>x[1]))continue;
    const name=row.slice(0,times[0].index).replace(/[\s:;,\-–]+$/,'').trim();if(!name)continue;
    const list=set.stops.get(name)||new Map;
    let n=0;
    for(const x of times){
      if(!x[1]){n+=+x[5]||1;continue}
      const m=+x[1]*60+ +x[2],t=m<180?m+1440:m,trip=n++;
      set.trips.set(trip,[...(set.trips.get(trip)||[]),{name,t}]);
      list.set(t+x[3]+x[4]+(cols?'|'+trip:''),{t,s:!!x[3],end:x[4],trip});
    }
    set.widths.add(n);
    set.stops.set(name,list);
  }
  oneName(sets);
  return sets.filter(x=>x.stops.size).map(x=>{
    // se le righe non hanno tutte lo stesso numero di colonne (testo cambiato a mano) non si sa più quale corsa è quale
    const cols=x.cols&&x.widths.size===1;
    if(cols)for(const l of x.trips.values())l.sort((a,b)=>a.t-b.t);
    const same=(name,a,b)=>{const p=k=>{const l=x.trips.get(k),i=l.findIndex(q=>q.name===name);return l.slice(i).map(q=>q.name+q.t).join()};return p(a)===p(b)};
    return{...x,cols,stops:[...x.stops].map(([name,l])=>{
      const times=[];
      for(const q of[...l.values()].sort((a,b)=>a.t-b.t))if(!times.some(o=>o.t===q.t&&o.s===q.s&&o.end===q.end&&(!cols||same(name,o.trip,q.trip))))times.push(q);
      return{name,times};
    })};
  });
}
// La stessa fermata a volte è scritta in due modi nella stessa direzione ("VALBONDIONE Via Torre" e "VALBONDIONE - Via Torre",
// "Cimitero" e "Cimitero fermata 579"): resta il nome usato da più orari. Se una corsa passa da tutte e due sono fermate diverse;
// se cambia solo il numero devono anche venire tutte e due dopo la stessa fermata
function oneName(sets){
  const dirs=new Map;for(const x of sets){const k=x.line+'|'+x.dir;dirs.set(k,[...(dirs.get(k)||[]),x])}
  for(const list of dirs.values()){
    const uses=new Map,same=new Map,put=(k,n)=>same.set(k,(same.get(k)||new Set).add(n));
    for(const x of list)for(const[n,l]of x.stops)uses.set(n,(uses.get(n)||0)+l.size);
    const flat=n=>n.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g,''),bare=n=>n.replace(/ (?:fermata|fr\.) ?\d+(?= \(|$)/,'');
    for(const n of uses.keys()){put(flat(n),n);if(bare(n)!==n&&uses.has(bare(n)))for(const x of[bare(n),n])put('#'+bare(n),x)}
    // "Mazzini", "Mazzini fermata 3" e "Mazzini fermata 4": non si sa di quale delle due si parla
    for(const[k,names]of same){
      if(names.size!==2)continue;
      const[a,b]=[...names].sort((a,b)=>uses.get(b)-uses.get(a));
      const before=n=>new Set(list.flatMap(x=>x.cols?[...x.trips.values()].flatMap(t=>{const l=[...t].sort((a,b)=>a.t-b.t),i=l.findIndex(q=>q.name===n);return i>0?[l[i-1].name]:[]}):[])),from=before(a);
      if(k[0]==='#'&&![...before(b)].some(n=>from.has(n)))continue;
      if(list.some(x=>x.cols?[...x.trips.values()].some(t=>t.some(q=>q.name===a)&&t.some(q=>q.name===b)):x.stops.has(a)&&x.stops.has(b)))continue;
      for(const x of list){
        (x.alias||(x.alias=new Map)).set(b,a);
        for(const c in x.ends)if(x.ends[c]===b||x.ends[c].startsWith(b+' [')||x.ends[c].startsWith(b+' {'))x.ends[c]=a+x.ends[c].slice(b.length);
        for(const t of x.trips.values())for(const q of t)if(q.name===b)q.name=a;
        if(!x.stops.has(b))continue;
        const all=new Map([...x.stops.get(a)||[],...x.stops.get(b)]),out=[...x.stops].flatMap(([n,l])=>n===a||n===b?(n===(x.stops.has(a)?a:b)?[[a,all]]:[]):[[n,l]]);
        x.stops=new Map(out);
      }
    }
  }
}
// una direzione può avere più capolinea (il 51 va al Cimitero oppure a Gandhi): si scrivono tutti
const HUB=/^(Stazione|Porta Nuova|Tiraboschi|Papa Giovanni|Camozzi|Mattioli|Monte Gleno|Berenson)\b/;
function dirLabel(sets){
  const dir=sets[0].dir,main=dir.replace(/^Verso /,'').replace(/ \((andata|ritorno)\)$/,''),bare=n=>n.replace(/ \(\d° passaggio\)$/,''),town=n=>n.split(' ')[0].toLowerCase();
  if(!dir.startsWith('Verso ')||!sets[0].cols)return dir;
  const trips=sets.flatMap(x=>[...x.trips.values()].map(t=>t.map(q=>bare(q.name)))),count=new Map,names=[main];
  for(const t of trips)if(t.length>1)count.set(t[t.length-1],(count.get(t[t.length-1])||0)+1);
  // non sono capolinea le corse che si fermano prima, in centro o a una fermata dove le altre proseguono
  for(const[end,n]of[...count].sort((a,b)=>b[1]-a[1])){
    const pass=trips.filter(t=>{const i=t.indexOf(end);return i>=0&&i<t.length-1}).length;
    if(n>=Math.max(2,trips.length*.04)&&pass<n&&!HUB.test(end)&&!names.some(x=>town(x)===town(end)))names.push(end);
  }
  if(names.length===1)return dir;
  // con tanti nomi si lascia fuori il numero della fermata, per non fare un pulsante enorme
  const short=names.length>2?names.map(x=>x.replace(/ (?:fermata |fr\. ?)\d+\w*$/,'')):names;
  return'Verso '+short.slice(0,-1).join(', ')+' o '+short[short.length-1];
}
// linee di provincia: i paesi dove finiscono le corse di una direzione, per primo quello del suo nome
// (la A10 verso Ponte S.Pietro prosegue spesso fino a Bergamo); non contano le fermate di passaggio e i giri di poche corse
const townOf=n=>{const w=[];for(const x of n.split(' ')){if(/[a-zà-ù]/.test(x)||/^[-(]/.test(x))break;w.push(x.replace(/,.*$/,''));if(/,/.test(x))break}return w.join(' ')};
function lastTowns(sets){
  const main=sets[0].dir.replace(/^Verso /,'').replace(/ \((?:andata|ritorno|da .*)\)$/,''),names=[townOf(main)],trips=sets.flatMap(x=>x.cols?[...x.trips.values()].map(t=>t.map(q=>townOf(q.name))):[]),n=f=>trips.filter(f).length;
  if(!names[0])return names;
  const extra=[...new Set(trips.map(t=>t[t.length-1]))].filter(x=>x&&x!==names[0]).map(x=>({x,end:n(t=>t[t.length-1]===x),pass:n(t=>{const i=t.lastIndexOf(x);return i>=0&&i<t.length-1})}));
  return names.concat(extra.filter(e=>e.end>=trips.length*.15&&e.pass<e.end*.2).sort((a,b)=>b.end-a.end).slice(0,2).map(e=>e.x));
}
// nome della fermata senza il numero del passaggio
const base=x=>x.replace(/\t\d+$/,'').replace(/ \(\d° passaggio\)$/,'');
// Schema della linea: tutte le fermate di una direzione in tutti i giorni, con i rami
function lineGraph(sets){
  // percorsi diversi e quante corse li fanno; se una corsa passa due volte dalla stessa fermata sono due punti
  const paths=new Map,next=new Map,count=new Map;
  for(const s of sets)if(s.cols)for(const t of s.trips.values()){
    const n={},p=t.map(x=>{const i=n[x.name]=(n[x.name]||0)+1;return i>1?x.name+'\t'+i:x.name}),k=p.join('\n'),e=paths.get(k)||{p,n:0};
    e.n++;paths.set(k,e);for(const x of p)count.set(x,(count.get(x)||0)+1);
  }
  const reach=(a,b,skip)=>{const seen=new Set([a]),st=[a];while(st.length){const x=st.pop();for(const y of next.get(x)||[]){if(skip&&x===a&&y===b)continue;if(y===b)return true;if(!seen.has(y)){seen.add(y);st.push(y)}}}return false};
  // ordine diverso davvero: due fermate, toccate una volta sola, che in un'altra corsa sono al contrario
  const pairs=new Set;let lost=false,clash=false;
  for(const{p}of paths.values()){
    const n={},b=p.map(base);for(const x of b)n[x]=(n[x]||0)+1;const one=b.filter(x=>n[x]===1);
    one.forEach((x,i)=>{for(const y of one.slice(i+1)){if(pairs.has(y+'\n'+x))lost=true;pairs.add(x+'\n'+y)}});
  }
  // si parte dai percorsi più lunghi e più frequenti; un ordine contrario a quello già scritto non entra nel disegno
  for(const{p}of[...paths.values()].sort((a,b)=>b.p.length*b.n-a.p.length*a.n)){
    // stessa fermata, altro passaggio: se l'ordine non torna con il primo si prova con il secondo, e viceversa
    p.forEach((x,i)=>{
      if(!i||!next.has(x)||!reach(x,p[i-1]))return;
      const y=[...next.keys()].find(y=>y!==x&&base(y)===base(x)&&!p.includes(y)&&!(next.has(p[i-1])&&reach(y,p[i-1]))&&!(next.has(p[i+1])&&reach(p[i+1],y)));if(y)p[i]=y});
    for(const x of p)if(!next.has(x))next.set(x,new Set);
    for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i];if(next.get(a).has(b))continue;if(reach(b,a))clash=true;else next.get(a).add(b)}
  }
  // una corsa che salta delle fermate non è un ramo
  for(const[a,s]of next)for(const b of[...s])if(reach(a,b,true))s.delete(b);
  const prev=new Map([...next.keys()].map(x=>[x,[]]));for(const[a,s]of next)for(const b of s)prev.get(b).push(a);
  // percorso principale: quello con più passaggi
  const best=new Map,score=x=>{if(!best.has(x)){let m=0,to;for(const y of next.get(x)){const v=score(y);if(v>m){m=v;to=y}}best.set(x,{v:m+count.get(x),to})}return best.get(x).v};
  let at,top=0;for(const x of next.keys())if(score(x)>top){top=score(x);at=x}
  const main=[];while(at!==undefined){main.push(at);at=best.get(at).to}
  // ordine delle righe: i rami che si uniscono stanno prima del punto di incontro, quelli che finiscono altrove subito dopo il bivio
  const rows=[],done=new Set,isMain=new Set(main),joins=x=>[...next.get(x)].some(y=>isMain.has(y)||joins(y));
  const put=x=>{if(done.has(x))return;for(const y of prev.get(x))put(y);if(done.has(x))return;done.add(x);rows.push(x);for(const y of next.get(x))if(!isMain.has(y)&&!joins(y))put(y)};
  main.forEach(put);[...next.keys()].forEach(put);
  // corsie: la 0 è il percorso principale, ogni ramo prende la prima libera
  const row=new Map(rows.map((x,i)=>[x,i])),lane=new Map(main.map(x=>[x,0])),busy=[],links=[],used=new Set;
  const link=(a,b,l)=>{used.add(a+'\n'+b);links.push({a,b,lane:l})};
  main.slice(1).forEach((x,i)=>link(main[i],x,0));
  const free=(from,to)=>{for(let l=1;;l++){busy[l]??=[];if(!busy[l].some(([a,b])=>from<b&&to>a)){busy[l].push([from,to]);return l}}};
  for(const a of rows){
    const go=(start,path)=>{ // segue il ramo finché incontra una fermata già disegnata
      let x=path[path.length-1];
      while(!lane.has(x)){const y=[...next.get(x)].find(y=>!used.has(x+'\n'+y)&&!path.includes(y));if(y===undefined)break;path.push(y);x=y}
      const l=free(row.get(start??path[0])-(start===undefined?.5:0),row.get(x)+(lane.has(x)?0:.5));
      for(const n of path)if(!lane.has(n))lane.set(n,l);
      (start===undefined?path:[start,...path]).reduce((p,n)=>(link(p,n,l),n));
    };
    if(!lane.has(a))go(undefined,[a]);
    for(const b of next.get(a))if(!used.has(a+'\n'+b))go(a,[b]);
  }
  return{rows,row,lane,links,lost:lost&&clash,lanes:Math.max(...links.map(x=>x.lane),0)+1,ends:new Set(rows.filter(x=>!next.get(x).size||!prev.get(x).length))};
}
// divide il testo nei blocchi delle linee, per sostituirne una senza toccare le altre
const blocks=text=>new Map(text.split(/^(?=##(?!#))/m).filter(b=>b.trim()).map(b=>{const m=b.match(/^##\s*([^|\n]*)/);return[m?m[1].trim():'e-BRT',(m?'':'## e-BRT\n')+b.trim()]}));
const joinBlocks=m=>[...m].sort((a,b)=>(b[0]==='e-BRT')-(a[0]==='e-BRT')||a[0].localeCompare(b[0],'it',{numeric:true})).map(x=>x[1]).join('\n\n');

// inizio della nota di una corsa che il PDF non riporta per intero
const CUT='nel PDF la corsa è tagliata dopo ';
const TIME=/^([01]?\d|2[0-3])[:.][0-5]\d$/,DAY=/luned|sabato|domenica|festiv|feriale/i;
const mins=s=>{const[h,m]=s.split(/[:.]/).map(Number);return h<3?h*60+m+1440:h*60+m};
// Legge una pagina ({s,x,y}) e la accoda a "lines", l'elenco di intestazioni e fermate di tutto il documento.
// Le pagine sono ritagli di un unico foglio: una tabella può continuare nella pagina dopo, e le righe a cavallo del taglio
// (anche quelle nascoste fuori dal ritaglio) compaiono in tutte e due. Si tengono una volta sola.
function readPage(items,lines,section){
  items=items.map(i=>({...i,s:i.s.trim()}));
  const times=items.filter(i=>TIME.test(i.s));if(!times.length)return;
  const left=Math.min(...times.map(i=>i.x)),marks=items.filter(i=>i.x>left-20&&!TIME.test(i.s)&&i.s.length===1),page=[];
  for(const i of items){
    if(DAY.test(i.s)&&i.x>left-20&&!times.some(t=>Math.abs(t.y-i.y)<1.5)){
      const label={s:i.s.replace(/\s*-\s*/g,' - '),x:i.x},h=page.find(l=>l.labels&&Math.abs(l.y-i.y)<3);
      if(h)h.labels.push(label);else page.push({y:i.y,section,labels:[label]});
    }else if(i.x<left-20&&/[a-z]{3}/i.test(i.s)&&!/gruppo/i.test(i.s)){
      const cells=times.filter(t=>Math.abs(t.y-i.y)<2.5).sort((a,b)=>a.x-b.x).map(t=>({x:t.x,t:t.s,mark:marks.find(m=>Math.abs(m.y-t.y)<2.5&&m.x<t.x&&t.x-m.x<14)?.s||''}));
      // un nome può essere spezzato in più pezzi sulla stessa riga
      const row=page.find(l=>l.parts&&Math.abs(l.y-i.y)<1.5);
      if(row)row.parts.push(i);else if(cells.length)page.push({y:i.y,parts:[i],cells});
    }
  }
  page.sort((a,b)=>b.y-a.y);
  for(const l of page)if(l.labels)l.labels.sort((a,b)=>a.x-b.x);else l.name=l.parts.sort((a,b)=>a.x-b.x).map(p=>p.s).join(' ').replace(/\s+/g,' ');
  const sig=l=>l.labels?l.labels.map(x=>x.s).join('|'):l.name+' '+l.cells.map(c=>c.t).join(' ');
  let k=Math.min(lines.length,page.length);
  while(k&&!page.slice(0,k).every((l,i)=>sig(l)===sig(lines[lines.length-k+i])))k--;
  // se questa pagina ripete le ultime righe di quella prima, la tabella continua; altrimenti una tabella che arriva
  // proprio sul bordo del foglio può essere tagliata, e il resto delle sue corse non c'è
  if(k)lines[lines.length-1].cut=false;
  lines.push(...page.slice(k));
  const[a,b]=page.slice(-2);if(b&&b.cells&&a.cells&&page.length>k)b.cut=b.y<(a.y-b.y)*.8;
}
// in qualche PDF la stessa pagina è disegnata due volte, spostata di poco: se ne tiene una
function oneLayer(items){
  const t=items.filter(i=>TIME.test(i.s)),same=t.filter((a,n)=>t.slice(0,n).some(b=>Math.abs(a.x-b.x)<3&&Math.abs(a.y-b.y)<3&&a.s!==b.s));
  if(same.length<5)return items;
  let y=Infinity,cut=-1;items.forEach((i,n)=>{if(/^gruppo/i.test(i.s)){if(i.y>y&&cut<0)cut=n;y=i.y}});
  return cut<0?items:cut>=items.length-cut?items.slice(0,cut):items.slice(cut);
}
// Segni accanto agli orari ATB: S = solo nei giorni di scuola; per gli altri la legenda dice i giorni
// ("/ = Corsa effettuata al lunedì e al venerdì", "* = CORSA EFFETTUATA SOLO AL SABATO"): qui il segno porta ai giorni, 1 = lunedì
function markDays(pages){
  const out=new Map;
  for(const p of pages)for(const k of p.filter(i=>/^[^\w\s=](?:\s*=|$)/.test(i.s)&&!out.has(i.s[0]))){
    const text=p.filter(i=>i.x>=k.x&&Math.abs(i.y-k.y)<2).sort((a,b)=>a.x-b.x).map(i=>i.s).join(' ').replace(/^\S\s*/,'');if(!/^=/.test(text))continue;
    const own=text.slice(1).split(/\S\s*=/)[0];if(/scolastico|feriale/i.test(own))continue;
    const d=['luned','marted','mercoled','gioved','venerd','sabato'].flatMap((w,i)=>new RegExp(w,'i').test(own)?[i+1]:[]).join('');
    if(d)out.set(k.s[0],d);
  }
  return out;
}
function linesToTables(lines,signs=new Map){
  const tables=[];
  for(const l of lines)if(l.labels)tables.push({section:l.section,labels:l.labels,rows:[]});else if(tables.length)tables[tables.length-1].rows.push(l);
  for(const t of tables){
    // il trattino verticale sotto un segno vuol dire che il segno vale ancora
    const last=[];
    for(const row of t.rows)for(const c of row.cells){
      const k=last.find(k=>Math.abs(k.x-c.x)<4);
      if(c.mark==='S'||signs.has(c.mark)){if(k)k.mark=c.mark;else last.push({x:c.x,mark:c.mark})}else if(c.mark)c.mark=k&&k.mark||'S';
      c.s=!!c.mark&&!signs.has(c.mark);if(signs.has(c.mark))c.only=signs.get(c.mark);
    }
  }
  return tables.filter(t=>t.rows.length);
}
const count=(m,k)=>m.set(k,(m.get(k)||0)+1);
const most=m=>[...m].sort((a,b)=>b[1]-a[1])[0][0];
const pad=t=>t.replace('.',':').padStart(5,'0');
const letters=n=>(n>25?letters(Math.floor(n/26)-1):'')+String.fromCharCode(97+n%26);
// tabelle di una linea -> testo, con una sezione per direzione e giorno
function tablesToText(tables){
  const groups=new Map;
  tables.forEach(t=>{const k=t.section||'→'+t.rows[t.rows.length-1].name;groups.set(k,[...(groups.get(k)||[]),t])});
  const used=new Set,out=[];
  for(const[section,list]of groups){
    // una fermata ripetuta è un secondo passaggio solo se la stessa corsa ci passa due volte
    const twice=new Set;
    for(const t of list)t.rows.forEach((r,i)=>t.rows.slice(0,i).forEach(q=>{if(q.name===r.name&&r.cells.some(c=>q.cells.some(d=>Math.abs(c.x-d.x)<4)))twice.add(r.name)}));
    const days=new Map,ends=new Map;
    for(const t of list){
      const seen=new Map,cols=[];
      for(const r of t.rows){
        count(seen,r.name);r.id=r.name+(twice.has(r.name)&&seen.get(r.name)>1?' ('+seen.get(r.name)+'° passaggio)':'');
        for(const c of r.cells){
          let col=cols.find(q=>Math.abs(q.x-c.x)<4);if(!col)cols.push(col={x:c.x,n:list.indexOf(t)});
          (col.all||(col.all=[])).push({m:mins(c.t),id:r.id});c.col=col;
        }
      }
      for(const c of cols){
        // il capolinea è la fermata con l'orario più tardi, tranne un refuso del PDF: un'ora esatta di troppo rispetto alle fermate vicine
        const a=c.all.filter((x,n,l)=>{const p=l[n-1],q=l[n+1];return!(p&&q&&q.m>=p.m&&q.m-p.m<=10&&x.m-60>=p.m&&x.m-60<=q.m)}),last=Math.max(...a.map(x=>x.m));
        c.end=a.findLast(x=>x.m===last).id;count(ends,c.end);
      }
      // tabella tagliata dal bordo del foglio, a una fermata dove le altre tabelle proseguono: la corsa non finisce lì
      const tail=t.rows[t.rows.length-1];
      if(tail.cut&&list.length>1&&!list.some(u=>u!==t&&u.rows[u.rows.length-1].name===tail.name))for(const r of t.rows)for(const c of r.cells)if(c.col.end===tail.id)c.note=CUT+tail.id;
      // tabelle ATB: il giorno è scritto sopra un gruppo di colonne
      if(t.labels)t.labels.forEach((label,n)=>{
        const from=n?label.x-6:-Infinity,to=n+1<t.labels.length?t.labels[n+1].x-6:Infinity;
        for(const r of t.rows)for(const c of r.cells)if(c.x>=from&&c.x<to)c.days=[label.s];
      });
      for(const day of t.labels?t.labels.map(l=>l.s):DAYS){
        const stops=days.get(day)||[];let at=-1;
        for(const r of t.rows){
          const cells=r.cells.filter(c=>c.days&&c.days.includes(day));if(!cells.length)continue;
          let i=stops.findIndex(s=>s.id===r.id);if(i<0){i=at+1;stops.splice(i,0,{id:r.id,cells:[]})}
          stops[i].cells.push(...cells);at=i;
        }
        if(stops.length)days.set(day,stops);
      }
    }
    const dest=most(ends);let dir='Verso '+dest.replace(/ \(\d° passaggio\)$/,'');
    if(used.has(dir))dir+=' ('+(list[0].title||section.replace('→',''))+')';for(let n=2,d=dir;used.has(dir);n++)dir=d+' '+n;used.add(dir);
    const sorted=[...days].sort((a,b)=>DAYS.indexOf(a[0])-DAYS.indexOf(b[0]));
    for(const[day,stops]of sorted){
      const codes=new Map;
      const code=c=>{
        const wd=c.only||/^Lun/.test(day)&&c.wd||'',e=c.col.end===dest&&!wd&&!c.note?'':c.col.end+(wd?' ['+wd+']':'')+(c.note?' {'+c.note+'}':'');
        if(!e)return'';if(!codes.has(e))codes.set(e,letters(codes.size));return codes.get(e)};
      const trips=[...new Set(stops.flatMap(s=>s.cells.map(c=>c.col)))].sort((a,b)=>a.n-b.n||a.x-b.x);
      const rows=stops.map(s=>{
        const at=new Map(s.cells.map(c=>[c.col,pad(c.t)+(c.s?'S':'')+code(c)])),out=[];let gap=0;
        const close=()=>{if(gap)out.push('·'+(gap>1?gap:''));gap=0};
        for(const c of trips)if(at.has(c)){close();out.push(at.get(c))}else gap++;
        close();return s.id+' '+out.join(' ');
      });
      out.push(['# '+dir+' | '+day,...[...codes].map(([e,c])=>'@'+c+' '+e),...rows].join('\n'));
    }
  }
  return out.join('\n\n');
}

/* ---- Arriva (Bergamo Trasporti) e Locatelli: ogni colonna è una corsa, con i suoi giorni scritti in alto ---- */
const SCHOOL=' (giorni di scuola)',CLOSED=' (vacanze scolastiche)';
const DAYS=['Lunedì - Venerdì','Lunedì - Venerdì'+SCHOOL,'Lunedì - Venerdì'+CLOSED,'Sabato','Sabato'+SCHOOL,'Sabato'+CLOSED,'Domenica e Festivi'];
// divide "08:00 08:30" in due pezzi, ognuno con il suo centro
const pieces=(items,re)=>items.flatMap(i=>[...i.s.matchAll(re)].map(m=>({s:m[0],y:i.y,f:i.f,c:i.x+i.w*(m.index+m[0].length/2)/i.s.length})));
const nearest=(cols,c,max)=>{let b=null;for(const q of cols)if(Math.abs(q.c-c)<max&&(!b||Math.abs(q.c-c)<Math.abs(b.c-c)))b=q;return b};
function columnRows(items,cols,left,right,top,bottom){
  cols.sort((a,b)=>a.c-b.c);
  const gap=cols.length>1?Math.min(...cols.slice(1).map((c,i)=>c.c-cols[i].c)):40,first=cols[0].c,rows=[];
  const band=items.filter(i=>i.y<top&&i.y>bottom&&i.x>=left-6&&i.x<right&&!i.rot),max=Math.max(8,gap*.6);
  const times=pieces(band.filter(i=>i.x+i.w>first-max),/(?:[01]?\d|2[0-3])[:.][0-5]\d\*?/g);
  const star=items.find(i=>/^\*?\s*ferma allo stallo/i.test(i.s)),mark=star?star.s.replace(/^\*\s*/,'').split(/\s+-\s+/)[0]:'';
  for(const n of band.filter(i=>i.x<first-max&&i.x+i.w/2<first&&/[a-zà-ù]{2}/i.test(i.s)).sort((a,b)=>b.y-a.y||a.x-b.x)){
    const row=rows.find(q=>Math.abs(q.y-n.y)<2);if(row)row.name+=' '+n.s;else rows.push({y:n.y,x:n.x,name:n.s});
  }
  // sotto un titolo «LINEA/LINE …» ci sono coincidenze con altre linee: non fanno parte della corsa.
  // Quasi sempre le righe sono rientrate; se non lo sono contano solo se i loro orari hanno un carattere tutto loro (corsivo).
  // In mezzo può passare anche una corsa vera, scritta con il carattere del resto della tabella: quella resta
  rows.sort((a,b)=>b.y-a.y);
  const at=q=>times.filter(t=>Math.abs(t.y-q.y)<3),flush=q=>Math.abs(q.x-left)<6,other=new Map,spot=q=>q.name.toLowerCase().replace(/[^a-z]/g,'');
  const most=l=>{const n={};for(const t of l)n[t.f]=(n[t.f]||0)+1;return Object.keys(n).sort((a,b)=>n[b]-n[a])[0]};
  rows.forEach((h,i)=>{
    if(!/^LINE[AE]\s*\/\s*LINES?\b/i.test(h.name))return;
    const next=rows.slice(i+1).filter(q=>at(q).length);if(!next.length)return;
    const f=most(at(next[0])),has=next.map(q=>at(q).some(t=>t.f===f));let end=0;
    if(!flush(next[0])){while(next[end+1]&&!flush(next[end+1]))end++}
    else{
      while(has.slice(end+1,end+4).includes(true))end+=1+has.slice(end+1).indexOf(true);
      if(has.slice(end+1).includes(true)||rows.slice(0,i).some(q=>!other.has(q)&&at(q).some(t=>t.f===f))){
        // stesso carattere (S50bce): le coincidenze finiscono, o cominciano, con la fermata dove si cambia, che la corsa ripete subito
        const n=next.map(spot),turn=n.findIndex((x,k)=>n.includes(x,k+1));
        if(turn>=0)end=turn;else if(rows.slice(0,i).some(q=>spot(q)===n[0]))end=next.length-1;else return;
      }
    }
    for(const q of next.slice(0,end+1))other.set(q,f);
  });
  // fermate rientrate con davanti la sigla di un'altra linea, che passa di lì: «S30d CENE Centro» è una fermata vera
  const via=/^[A-Z]\d{0,2}[a-z]?\s+(?=[A-Z]{3})/;
  return rows.filter(q=>flush(q)||other.has(q)||via.test(q.name)).map(q=>({name:(flush(q)?q.name:q.name.replace(via,'')).replace(/\s*\[[^\]]*\]/g,'').replace(/\s*\|\s*/g,' / ').replace(/\s+/g,' ').replace(/\s+Arr:\s*$/,'').trim().replace(/\([^)]*$/,'$&)'),
    cells:at(q).filter(t=>t.f!==other.get(q)).flatMap(t=>{const c=nearest(cols,t.c,max);return c?[{x:c.x,t:t.s.replace('*',''),s:false,days:c.days,wd:c.wd,note:[c.note,t.s.endsWith('*')&&mark].filter(Boolean).join('; ')}]:[]})})).filter(q=>q.cells.length);
}
const weekdays=d=>{const w=[...d].filter(x=>x<'6').sort().join('');return w==='12345'?'':w};
function daysOf(season,d){
  if(season==='FEST'||d==='7')return[DAYS[6]];
  const v=season==='SCO'?[1]:season==='VSCO'?[2]:season==='FER'?[1,2]:[0],out=[];
  if(/[1-5]/.test(d))out.push(...v.map(i=>DAYS[i]));if(/6/.test(d))out.push(...v.map(i=>DAYS[3+i]));if(/7/.test(d))out.push(DAYS[6]);
  return out;
}
// Nota di una lettera nella legenda di Arriva. Le righe sono vicinissime: vale quella all'altezza della lettera;
// se la nota è su due righe (italiano sopra, inglese sotto) la lettera sta in mezzo e vale quella sopra
function legendNote(items,letter,top){
  const keys=items.filter(i=>/^[A-Z]$/.test(i.s)&&i.y<top);
  for(const q of keys.filter(i=>i.s===letter)){
    const near=items.filter(i=>i.y<top&&i.x>q.x+q.w&&i.x<q.x+45&&i.s.length>3&&!/^hh.mm$/i.test(i.s)&&Math.abs(i.y-q.y)<9).sort((a,b)=>b.y-a.y||a.x-b.x),level=near.filter(i=>Math.abs(i.y-q.y)<1.5);
    const text=level[0]||near.find(i=>!keys.some(k=>Math.abs(k.x-q.x)<5&&Math.abs(k.y-i.y)<Math.abs(q.y-i.y)));if(!text)continue;
    let to=text.x+text.w,s=text.s;
    for(const i of items.filter(i=>i.x>text.x&&Math.abs(i.y-text.y)<2).sort((a,b)=>a.x-b.x)){if(i.x>to+12)break;s+=' '+i.s;to=i.x+i.w}
    return s.replace(/\s+/g,' ').trim();
  }
  return'';
}
// le note sono scritte in italiano e in inglese: resta solo l'italiano
const italian=s=>s.replace(/^suspended from dec\w+ (\d+)\w* to jan\w+ (\d+).*/i,'SOSPESA dal $1 Dicembre al $2 Gennaio')
  .replace(/\b(per|da|anziché|diretta)\s*\/?\s*(?:comes from|continues (?:to|as line \S+ to)|runs via|instead of|direct bus|bus coming from|at .*? connection to)\s+/gi,'$1 ')
  .split(/\s*(?:\s-\s|\/)\s*(?=(?:On|At|Runs|From|The|Stops|Departs|Comes|Continues|During|Connection|Bus|BUS|Direct|DIRECT|DOESN'T)\b)/)[0].trim();
// Scritte in piedi dentro la tabella ("Prosegue per PRESEZZO", "TRANSITA DA LURANO"), anche su più righe: sono note della corsa in quella colonna
function standing(items,cols,top,bottom,max){
  const groups=[],mid=i=>i.y+i.w/2;
  for(const i of items.filter(i=>i.rot&&mid(i)<top&&mid(i)>bottom).sort((a,b)=>Math.abs(a.x-b.x)<1?a.y-b.y:a.x-b.x)){
    const g=!/^(prosegue|proviene|transita|parte)/i.test(i.s)&&groups.findLast(g=>i.x-g.x<i.h*1.9&&i.y<g.to+25&&i.y+i.w>g.from);
    if(g){g.s+=' '+i.s;g.x=i.x;g.from=Math.min(g.from,i.y);g.to=Math.max(g.to,i.y+i.w)}else groups.push({s:i.s,x0:i.x,x:i.x,h:i.h,from:i.y,to:i.y+i.w});
  }
  for(const g of groups){
    const c=nearest(cols,(g.x0+g.x)/2-g.h*.35,max);if(!c||!/^(prosegue|proviene|transita|parte|\d)/i.test(g.s))continue;
    const s=italian(g.s.replace(/\s+/g,' ')).replace(/[{}|@#]/g,'').replace(/^(TRANSITA|PROVIENE|PARTE)\b/,capital).replace(/ e\/and /,' e ').replace(/^(\S+) (DA|PER) /,(m,a,b)=>a+' '+b.toLowerCase()+' ').replace(/ ORE (?=\d)/,' alle ').replace(/(\d)[:.,](\d\d)/g,'$1.$2').replace(/ (\(linea \w+\)) (.+)$/,' $2 $1');
    c.note=[c.note,s].filter(Boolean).join('; ');
  }
}
// la C40a ha la lettera A in tutte e due le pagine ma la spiega solo nella prima: se manca vale quella dell'altra pagina
const elsewhere=(pages,letter)=>{const l=[...new Set(pages.map(p=>legendNote(p,letter,Math.max(0,...p.filter(i=>/^simbologia/i.test(i.s)).map(i=>i.y))+2)).filter(Boolean))];return l.length===1?l[0]:''};
function readArriva(items,line,tables,pages){
  const starts=items.filter(i=>/^stagional/i.test(i.s)),names=items.map(i=>i.s.toLowerCase());
  if(!starts.length)return;
  const lab=[...new Set(names.filter(s=>/^(andata|ritorno)\b/.test(s)).map(s=>s.slice(0,6)))],end=items.filter(i=>/^simbologia/i.test(i.s));
  const title=items.filter(i=>i.y>starts[0].y&&/\S\s+-\s+\S/.test(i.s)&&!/orario|timetable|edizione|contact|numero|linea|andata|ritorno|direzione/i.test(i.s)).sort((a,b)=>b.h-a.h)[0];
  for(const s of starts){
    const right=Math.min(Infinity,...starts.filter(o=>Math.abs(o.y-s.y)<4&&o.x>s.x+20).map(o=>o.x-6));
    const bottom=Math.max(-Infinity,...[...starts,...end].filter(o=>o.y<s.y-10&&(/^sim/i.test(o.s)||o.x<right&&o.x>s.x-20)).map(o=>o.y));
    const inBlock=items.filter(i=>i.x>=s.x-6&&i.x<right&&i.y<=s.y+4&&i.y>bottom);
    const cols=pieces(inBlock.filter(i=>Math.abs(i.y-s.y)<4),/\b(?:VSCO|SCO|FER|FEST)\b/g).map(p=>({c:p.c,x:p.c,season:p.s,d:''}));
    const g=inBlock.find(i=>/^giorni di eff/i.test(i.s)),note=inBlock.find(i=>/^note/i.test(i.s));if(!cols.length||!g)continue;
    for(const p of pieces(inBlock.filter(i=>Math.abs(i.y-g.y)<4),/\b[1-7]{1,7}\b/g)){const c=nearest(cols,p.c,14);if(c)c.d+=p.s}
    if(note)for(const p of pieces(inBlock.filter(i=>Math.abs(i.y-note.y)<4&&i!==note),/\b[A-Z]\b/g)){
      const c=nearest(cols,p.c,14),n=c&&(legendNote(items,p.s,bottom+2)||elsewhere(pages,p.s));
      // le note sulle altre linee in coincidenza non riguardano questa corsa
      if(n&&!/^\(line/i.test(n))c.note=[c.note,italian(n).replace(/[{}|@#]/g,'').replace(/(\d)[:.](\d\d)/g,'$1.$2')].filter(Boolean).join('; ');
    }
    standing(inBlock,cols,s.y,bottom,14);
    // senza giorni scritti (o con un codice sconosciuto) la corsa vale tutti i giorni della sua stagione
    for(const c of cols){if(!c.d&&c.season!=='FEST')c.d='123456';c.days=daysOf(c.season,c.d);c.wd=c.season==='FEST'?'':weekdays(c.d)}
    const rows=columnRows(items,cols,s.x,right,(note||g).y-2,bottom);
    if(rows.length)tables.push({line,title:title?title.s.replace(/\s+/g,' '):'',lab:lab.length===1?lab[0]:'',rows});
  }
}
const ranges=s=>(s.match(/\d\d\/\d\d(?:\/\d+)?(?:-\d\d\/\d\d)?/g)||[]).map(x=>x.replace(/(\d\d\/\d\d)\/\d+/,'$1').replace(/-(\d\d\/\d\d).*/,'-$1'));
function readLocatelli(items,line,tables){
  const f=items.find(i=>/^fermata$/i.test(i.s)),day=items.find(i=>/^(luned|sabato|festiv|domenic)/i.test(i.s)&&/\|/.test(i.s));if(!f||!day)return;
  const cols=pieces(items.filter(i=>i.y<f.y-6&&i.y>f.y-15),/\b[1-7]{1,7}\b/g).map(p=>({c:p.c,x:p.c,d:p.s}));if(!cols.length)return;
  const vac=items.map(i=>i.s.match(/vacanza scolastica:(.*)/i)).find(Boolean),closed=vac?ranges(vac[1]):[];
  const valid=items.filter(i=>i.y>f.y-20&&i.y<day.y&&i.x>cols[0].c&&ranges(i.s).length&&!/dal|al\b/i.test(i.s)).flatMap(i=>ranges(i.s));
  const season=!closed.length||!valid.length?'':valid.every(v=>closed.includes(v))?'VSCO':'SCO';
  for(const c of cols){c.days=daysOf(season,c.d);c.wd=weekdays(c.d)}
  const end=items.find(i=>/^display$/i.test(i.s)&&i.y<f.y),left=Math.min(...items.filter(i=>i.y<f.y-15&&i.x<f.x&&/^[A-Z]{3}/.test(i.s)&&(!end||i.y>end.y)).map(i=>i.x));
  const rows=columnRows(items,cols,left,Infinity,f.y-14,end?end.y+2:-Infinity),title=items.find(i=>Math.abs(i.y-f.y)<26&&i.y>f.y&&/\s-\s/.test(i.s));
  if(rows.length)tables.push({line,title:title?title.s:'',lab:'',rows});
}
// mette insieme le tabelle con le stesse fermate nello stesso ordine: sono la stessa direzione
function setSections(tables){
  const groups=[];
  for(const t of tables){
    const names=t.rows.map(r=>r.name);
    let g=groups.find(g=>{
      if(g.title!==t.title&&!names.every(n=>g.names.includes(n))||g.lab&&t.lab&&g.lab!==t.lab)return false;
      const p=names.map(n=>g.names.indexOf(n)).filter(i=>i>=0);let up=0;p.slice(1).forEach((v,i)=>up+=Math.sign(v-p[i]));
      return p.length>1?up>0:g.lab&&g.lab===t.lab;
    });
    if(!g)groups.push(g={title:t.title,lab:t.lab,names:[],id:'d'+groups.length});
    g.lab=g.lab||t.lab;names.forEach(n=>g.names.includes(n)||g.names.push(n));t.section=g.id;
  }
}
// giorni di scuola e vacanze uguali: basta una voce sola
function mergeSeasons(text){
  const list=text.split('\n\n').map(b=>{const n=b.indexOf('\n');return{h:b.slice(0,n),b:b.slice(n)}});
  return list.flatMap(x=>{
    if(x.h.endsWith(SCHOOL)){const o=list.find(y=>y.h===x.h.replace(SCHOOL,CLOSED));if(o&&o.b===x.b){o.skip=true;return[x.h.replace(SCHOOL,'')+x.b]}}
    return x.skip?[]:[x.h+x.b];
  }).join('\n\n');
}
function provinceBlocks(pages,fileName,created){
  const all=pages.flat(),locatelli=all.some(i=>/autoservizilocatelli|^fermata$/i.test(i.s))&&all.some(i=>/^display$/i.test(i.s));
  if(!locatelli&&!all.some(i=>/^stagional/i.test(i.s)))return null;
  const arriva=all.some(i=>/arriva\.it/i.test(i.s)),tables=[];let line='';
  const byName=(fileName.match(/linea[-_ ]*([a-z]{0,3}\d{0,3}[a-z]{0,3})(?![a-z0-9])/i)||[])[1]||'';
  for(const p of pages){
    if(locatelli){
      const f=p.find(i=>/^fermata$/i.test(i.s)),l=f&&p.find(i=>i.y>f.y+8&&i.y<f.y+32&&/^[A-Z]{0,2}\d{0,3}[A-Za-z]?$/.test(i.s)&&i.x<f.x+140);
      line=l?l.s:line;readLocatelli(p,'Locatelli '+(line||byName),tables);
    }else{
      const l=p.map(i=>i.s.match(/^linea\s+"?([A-Z]\w{0,6})"?$/i)).find(Boolean),fun=p.some(i=>/^funivia\b/i.test(i.s)&&i.x<260);
      line=l?l[1]:fun?'Funivia Albino - Selvino':byName.toUpperCase();readArriva(p,(arriva?'Arriva ':'')+(line||'senza nome'),tables,pages);
    }
  }
  const text=all.map(i=>i.s).join('\n'),m=(created||'').match(/(\d{4})(\d\d)(\d\d)/);
  let from='',v=text.match(/in vigore dal (\d+ \S+ \d{4}) al (\d+) (\S+ \d{4})/i);
  if(v)from=span(v[1].toLowerCase(),v[2]+' '+v[3].toLowerCase());
  else if(v=text.match(/from (\d\d)\/(\d\d)\/(\d{4})[\s\S]*?to (\d\d)\/(\d\d)\/(\d{4})/i))from=span(dayMonth(...v.slice(1,4)),dayMonth(...v.slice(4,7)));
  if(/sospeso il 25 dicembre/i.test(text))from+=(from?', ':'')+'servizio sospeso il 25 dicembre';
  return[...new Set(tables.map(t=>t.line))].map(line=>{
    const list=tables.filter(t=>t.line===line);setSections(list);
    const pdf=m?m.slice(1).join('-'):v&&v.length>5?v[3]+'-'+v[2]+'-'+v[1]:'';
    return{line,from,pdf,text:'## '+line+' | '+from+' | pdf '+pdf+' | corse'+(REREAD.has(line)?' | 2':'')+'\n'+mergeSeasons(tablesToText(list))};
  });
}
/* ---- TEB (tram): sopra ogni colonna una sigla dice in quali giorni passa la corsa; righe di treni e autobus sopra e sotto ---- */
// lun-ven di scuola, lun-ven di vacanza, sabato di scuola, sabato di vacanza
const TEB_DAYS={'':[1,2,4,5],SCO6:[1,4],'SCO6/':[1,4],'SCO6#':[1,4],SCO5:[1],SCOS:[4],VS:[2,5],FER5:[1,2],'1':[1,2,5],'2':[2,4,5]};
const capital=s=>s.toLowerCase().replace(/(^|[\s.'-])(\p{L})/gu,(m,a,b)=>a+b.toUpperCase()).replace(/\b(Bg|Fs)\b/g,x=>x.toUpperCase());
function tebBlocks(pages,created){
  const tables=[];
  for(const p of pages){
    const f=p.find(i=>/^fermate teb$/i.test(i.s));if(!f)continue;
    const top=p.filter(i=>i.y>f.y),l=top.map(i=>i.s.match(/^linea\s+(T\d+)$/i)).find(Boolean),arrow=top.find(i=>/[›>]/.test(i.s)),way=arrow&&top.filter(i=>Math.abs(i.y-arrow.y)<1&&Math.abs(i.x-arrow.x)<60&&!/^linea|^luned|^festiv/i.test(i.s)).sort((a,b)=>a.x-b.x).map(i=>i.s).join(' '),day=top.find(i=>/^(luned|festiv)/i.test(i.s));
    if(!l||!way||!day)return[];
    const bottom=Math.max(-Infinity,...p.filter(i=>i.y<f.y-3&&/^(bus|treno)\b/i.test(i.s)).map(i=>i.y)),band=p.filter(i=>i.y<f.y-3&&i.y>bottom+3);
    const times=pieces(band,/(?:[01]?\d|2[0-3])[:.][0-5]\d/g),cols=[];
    for(const t of times)if(!nearest(cols,t.c,3))cols.push({c:t.c,code:''});
    const fest=/^festiv/i.test(day.s);
    for(const k of pieces(p.filter(i=>Math.abs(i.y-f.y)<3&&i.x>f.x+f.w),/\S+/g)){const c=nearest(cols,k.c,6);if(c)c.code+=k.s.toUpperCase()}
    // una sigla mai vista: meglio niente che giorni sbagliati
    if(cols.some(c=>fest?c.code:!TEB_DAYS[c.code]))return[];
    const first=Math.min(...cols.map(c=>c.c)),rows=[];
    for(const n of band.filter(i=>i.x+i.w<first&&/[a-z]{2}/i.test(i.s)).sort((a,b)=>b.y-a.y||a.x-b.x)){const q=rows.find(q=>Math.abs(q.y-n.y)<2);if(q)q.name+=' '+n.s;else rows.push({y:n.y,name:n.s})}
    const at=re=>rows.findIndex(r=>re.test(r.name)),boldone=at(/^torre boldone$/i),ranica=at(/^ranica$/i);
    if(cols.some(c=>/[/#]/.test(c.code))&&(boldone<0||ranica<0))return[];
    tables.push({line:l[1].toUpperCase(),section:way,title:way,rows:rows.map((r,n)=>({name:capital(r.name.replace(/\s+/g,' ')),cells:times.filter(t=>Math.abs(t.y-r.y)<3).flatMap(t=>{
      const c=nearest(cols,t.c,3),cell=(x,d)=>({x,t:t.s,s:false,days:d.map(i=>DAYS[i]),wd:'',note:''});if(!c)return[];
      const x=c.c*10,d=fest?[6]:TEB_DAYS[c.code];
      // SCO6/ e SCO6#: il sabato di scuola la corsa è più corta, quindi diventa una corsa a parte
      if(/[/#]/.test(c.code))return[cell(x,[1]),...((c.code.endsWith('/')?n<=boldone:n>=ranica)?[cell(x+5,[4])]:[])];
      return[cell(x,d)]})})).filter(r=>r.cells.length)});
  }
  const text=pages.flat().map(i=>i.s).join(' ').replace(/\s+/g,' '),v=text.match(/in vigore dal (\d+) ([a-z]+) (20\d\d)/i),m=(created||'').match(/(\d{4})(\d\d)(\d\d)/),pdf=m?m.slice(1).join('-'):'';
  const from=(v?'in vigore dal '+v[1]+' '+v[2].toLowerCase()+' '+v[3]:'')+(/25 dicembre( 20\d\d)? ?: ?servizio sospeso/i.test(text)?(v?', ':'')+'servizio sospeso il 25 dicembre':'');
  return[...new Set(tables.map(t=>t.line))].map(line=>({line,from,pdf,text:'## '+line+' | '+from+' | pdf '+pdf+' | corse\n'+mergeSeasons(tablesToText(tables.filter(t=>t.line===line)))}));
}
/* ---- Addabus: un PDF per ogni periodo (feriale, sabato, scolastico o no), con il giorno scritto sopra la tabella ---- */
// "Periodo non scolastico LUNEDÌ–VENERDÌ", "SABATO INVERNALE Scolastico"; un periodo mai visto dà undefined
const addaDay=s=>{
  const d=s.replace(/[`’'\s]/g,'').replace(/ì/gi,'i').replace(/[–—]/g,'-').toLowerCase().match(/^(?:periodo)?(non)?(scolastico)?(lunedi-venerdi|sabato)(?:invernale)?(non)?(scolastico)?$/);
  return d&&!!d[2]!==!!d[5]?(d[3]==='sabato'?'Sabato':'Lunedì - Venerdì')+(d[1]||d[4]?CLOSED:SCHOOL):undefined};
// mette insieme i PDF della stessa linea: i giorni già caricati restano, quelli del PDF nuovo si sostituiscono
function mergeParts(old,text){
  const cut=t=>t.split('\n\n').map((b,i)=>{const l=b.split('\n'),n=l.findIndex(x=>x.startsWith('# ')),h=l[n].slice(2).split(' | ');return{top:l.slice(0,n).join('\n'),b:l.slice(n).join('\n'),dir:h[0],day:h[1]}});
  const a=cut(old),b=cut(text),dirs=[...new Set(a.map(x=>x.dir))];
  // un altro tipo di PDF (per esempio quello della V10a di Bergamo Trasporti, con tutti i giorni) si sostituisce tutto
  if(!/\| parti$/m.test(a[0].top))return text;
  for(const x of b)if(!dirs.includes(x.dir))dirs.push(x.dir);
  const all=[...a.filter(x=>!b.some(y=>y.day===x.day)),...b].sort((x,y)=>dirs.indexOf(x.dir)-dirs.indexOf(y.dir)||DAYS.indexOf(x.day)-DAYS.indexOf(y.day));
  return b[0].top+'\n'+all.map(x=>x.b).join('\n\n');
}
// V10a: due tabelle nella pagina, "Linea V10a" e il giorno in testa a ognuna
function addabusTables(pages,created){
  const tables=[];let line='';
  // qualche orario è scritto una cifra alla volta ("1" "6" "." "00"): si riattaccano i pezzi vicini
  for(const p of pages.map(p=>{const out=[];for(const i of p){const q=out[out.length-1];if(q&&Math.abs(q.y-i.y)<.5&&/^[\d.]+$/.test(q.s+i.s)&&Math.abs(q.x+q.w-i.x)<1){q.s+=i.s;q.w=i.x+i.w-q.x}else out.push({...i})}return out})){
    const heads=p.filter(i=>/^(luned|sabato|domenic|festiv|feriale)/i.test(i.s)).sort((a,b)=>b.y-a.y);
    for(const[n,h]of heads.entries()){
      const day=addaDay(h.s),l=p.filter(i=>i.y>h.y&&/^linea\s+\S+$/i.test(i.s)).sort((a,b)=>a.y-b.y)[0],title=l&&p.find(i=>Math.abs(i.y-l.y)<4&&/\s-\s/.test(i.s));if(!day||!title)return[];
      line=l.s.replace(/^linea\s+/i,'');
      const band=p.filter(i=>i.y<h.y-3&&i.y>(heads[n+1]?heads[n+1].y+3:-Infinity)),times=pieces(band,/(?:[01]?\d|2[0-3])[:.][0-5]\d/g),cols=[],rows=[];
      for(const t of times)if(!nearest(cols,t.c,6))cols.push({c:t.c});
      const left=Math.min(...cols.map(c=>c.c))-12;
      for(const t of[...times].sort((a,b)=>b.y-a.y)){let r=rows.find(r=>Math.abs(r.y-t.y)<4);if(!r)rows.push(r={y:t.y,cells:[]});r.cells.push({x:nearest(cols,t.c,6).c,t:t.s,s:false,days:[day],wd:'',note:''})}
      for(const r of rows)r.name=band.filter(i=>Math.abs(i.y-r.y)<4&&i.x+i.w/2<left&&/[a-z]/i.test(i.s)).sort((a,b)=>a.x-b.x).map(i=>i.s).join(' ').replace(/\s+/g,' ');
      if(rows.some(r=>!r.name)||band.some(i=>i.x>left&&/\d/.test(i.s)&&!TIME.test(i.s)))return[];
      tables.push({section:title.s,title:title.s,rows});
    }
  }
  if(!tables.length)return[];
  const v=pages.flat().map(i=>i.s).join(' ').match(/valido\s+dal\s+(\d\d)\s*\/\s*(\d\d)\s*\/\s*(\d{4})/i),from=v?'valido dal '+ +v[1]+' '+MONTHS[v[2]-1]+' '+v[3]:'',m=(created||'').match(/(\d{4})(\d\d)(\d\d)/),pdf=m?m.slice(1).join('-'):'';
  return[{line,from,pdf,part:true,text:'## '+line+' | '+from+' | pdf '+pdf+' | corse | parti\n'+tablesToText(tables)}];
}
function addabusBlocks(pages,created){
  const tables=[];let line='',from='';
  for(const p of pages){
    const head=p.find(i=>/^periodo\s/i.test(i.s));if(!head)continue;
    const day=addaDay(head.s);
    const code=p.find(i=>i.y>head.y&&/^[A-Z]{1,2}\d{1,3}[a-z]?$/.test(i.s)),title=code&&p.find(i=>Math.abs(i.y-code.y)<2&&/\s-\s/.test(i.s));
    // un periodo mai visto: meglio niente che orari nel giorno sbagliato
    if(!day||!title)return[];
    line=code.s;
    const v=p.map(i=>i.s.match(/^dal (\d\d)-(\d\d)-(\d{4})/i)).find(Boolean),a=p.map(i=>i.s.match(/^al (\d\d)-(\d\d)-(\d{4})/i)).find(Boolean);
    // l'orario di agosto vale solo in quel mese: non è quello di tutte le vacanze
    if(v&&v[2]==='08')throw Error('vale solo in agosto, e l’app non sa ancora usare un orario di un mese solo.');
    if(v&&a)from=span(dayMonth(...v.slice(1)),dayMonth(...a.slice(1)));
    const times=p.filter(i=>i.y<head.y&&TIME.test(i.s)),left=Math.min(...times.map(i=>i.x)),cols=[],rows=[];
    for(const t of times)if(!cols.some(c=>Math.abs(c-t.x)<4))cols.push(t.x);
    for(const t of[...times].sort((a,b)=>b.y-a.y))if(!rows.some(r=>Math.abs(r.y-t.y)<3))rows.push({y:t.y});
    tables.push({section:title.s,title:title.s,rows:rows.map(r=>({
      name:p.filter(i=>Math.abs(i.y-r.y)<3&&i.x<left-5&&/[a-z]{3}/i.test(i.s)&&!/^\{/.test(i.s)).sort((a,b)=>a.x-b.x).map(i=>i.s).join(' ').replace(/\s+/g,' '),
      cells:times.filter(t=>Math.abs(t.y-r.y)<3).map(t=>({x:cols.find(c=>Math.abs(c-t.x)<4),t:t.s,s:false,days:[day],wd:'',note:''}))})).filter(r=>r.name)});
  }
  if(!tables.length)return[];
  const m=(created||'').match(/(\d{4})(\d\d)(\d\d)/),pdf=m?m.slice(1).join('-'):'';
  return[{line,from,pdf,part:true,text:'## '+line+' | '+from+' | pdf '+pdf+' | corse | parti\n'+tablesToText(tables)}];
}
/* ---- SAI Treviglio: una pagina ruotata con più tabelle, sopra ogni colonna i giorni (S6, NS5, F6, SSab...) ---- */
const SAI_DAYS=/^(NS|S|F) ?([56]|SAB)$/i;
// una sigla può arrivare spezzata ("A" e "GO"): si riuniscono i pezzi attaccati sulla stessa riga
const glued=list=>list.sort((a,b)=>Math.abs(a.y-b.y)<1?a.x-b.x:b.y-a.y).reduce((out,i)=>{
  const p=out[out.length-1];if(p&&Math.abs(p.y-i.y)<1&&Math.abs(i.x-p.x-p.w)<p.h*.12)out[out.length-1]={...p,s:p.s+i.s,w:i.x+i.w-p.x};else out.push(i);return out},[]);
function saiBlocks(pages,created){
  const tables=[];let line='';
  // il foglio è disegnato in verticale: si gira, e restano segnate come ruotate le scritte in piedi
  const sheet=pages.flatMap(p=>p.filter(i=>i.rot).length>p.length/2?p.map(i=>({...i,x:i.y,y:-i.x,rot:!i.rot})):p),all=sheet.filter(i=>!i.rot);
  const l=all.map(i=>i.s.match(/^LINEA\s+"?(?:[A-Z]\s*\/\s*)?([A-Z]\s?\d{0,3})"?\s*(?:-|$)/)).find(Boolean);
  // il servizio per le scuole non ha una sigla: si chiama con i due capolinea
  const u=all.map(i=>i.s.match(/^servizio scolastico\s+(.+?)\s+-\s.*\s-\s+(.+)$/i)).find(Boolean);if(!l&&!u)return[];
  line='SAI '+(l?l[1].replace(/\s/g,''):capital(u[1])+' - '+capital(u[2]));
  const heads=all.filter(i=>/^(periodicit|codice corsa|fermate$)/i.test(i.s)).sort((a,b)=>a.x-b.x);
  for(const h of heads){
    const next=heads.find(o=>o.x>h.x+150),right=next?next.x:Infinity;
    h.right=right;h.cols=all.filter(i=>Math.abs(i.y-h.y)<(SAI_DAYS.test(i.s)?7:4)&&i.x>h.x+h.w&&i.x<right&&/^\S{1,3} ?\S{0,3}$/.test(i.s)).map(i=>({c:i.x+i.w/2,x:i.x+i.w/2,code:i.s.match(SAI_DAYS),note:''}));
    h.cols.sort((a,b)=>a.c-b.c);
    // più a destra, dopo uno spazio vuoto, ci sono le rivendite e non altre corse
    const stop=h.cols.findIndex((c,i)=>i&&c.c-h.cols[i-1].c>80);if(stop>0)h.cols.splice(stop);
    // una sigla mai vista: meglio niente che giorni sbagliati
    if(!h.cols.length||h.cols.some(c=>!c.code))return[];
    h.left=Math.max(-Infinity,...heads.filter(o=>o.cols&&o.x<h.x-150).map(o=>o.cols[o.cols.length-1].c+15));
    h.bottom=Math.max(-Infinity,...heads.filter(o=>o.y<h.y-10&&Math.abs(o.x-h.x)<150).map(o=>o.y+3),...all.filter(i=>/^PUOI ACQUISTARE/i.test(i.s)&&i.y<h.y&&i.x<h.cols[h.cols.length-1].c&&!heads.some(o=>o.y<i.y&&o===h)).map(i=>i.y));
  }
  const low=Math.min(...heads.map(h=>h.y)),legend=k=>{
    const q=all.find(i=>i.y<low&&i.s.replace(/\s*[:=].*/,'').trim()===k&&(/[:=]/.test(i.s)||all.some(o=>Math.abs(o.y-i.y)<2&&o.x>i.x&&o.x<i.x+25&&/^[:=]/.test(o.s))));if(!q)return'';
    const own=q.s.replace(/^[^:=]*[:=]?\s*/,''),n=own||all.filter(o=>Math.abs(o.y-q.y)<2&&o.x>q.x&&o.x<q.x+25).sort((a,b)=>a.x-b.x).map(o=>o.s).join(' ');
    return n.replace(/^[\s:=]+/,'').replace(/[{}|@#]/g,'').replace(/\s+/g,' ').trim()};
  for(const h of heads){
    const cols=h.cols,gap=cols.length>1?Math.min(...cols.slice(1).map((c,i)=>c.c-cols[i].c)):40,notes=new Map(cols.map(c=>[c,[]]));
    const over=glued(all.filter(i=>i.y>h.y+4&&i.y<h.y+16&&i.x>h.x+h.w)),labels=all.some(i=>/^note di corsa/i.test(i.s)&&i.y>h.y&&i.y<h.y+16&&Math.abs(i.x-h.x)<60);
    for(const i of over){const c=nearest(cols,i.x+i.w/2,gap*.6);if(c)notes.get(c).push(...i.s.split(/\s*-\s*/).filter(Boolean))}
    for(const c of cols){
      const s=c.code[1].toUpperCase(),d=c.code[2].toUpperCase(),n=notes.get(c);
      c.days=daysOf(s==='S'?'SCO':s==='NS'?'VSCO':'FER',d==='5'?'12345':d==='6'?'123456':'6');
      // le corse senza AGO non si fanno in agosto
      c.note=[...n.filter(k=>k!=='AGO').map(legend),labels&&s!=='S'&&!n.includes('AGO')?'SOSPESA dal 1 Agosto al 31 Agosto':''].filter(Boolean).join('; ');
    }
    standing(sheet.filter(i=>i.x>h.left&&i.x<h.right),cols,h.y,h.bottom,gap*.6);
    const band=all.filter(i=>i.y<h.y-2&&i.y>h.bottom&&i.x>h.left),rows=[];
    // note scritte dritte dentro una colonna, anche su più righe ("proviene da / Ovest", "transita da / Fara e / Badalasco")
    for(const c of cols){
      let g=null;const list=[];
      for(const i of band.filter(i=>/[a-zà-ù]{2}/i.test(i.s)&&i.x+i.w/2>cols[0].c-gap/2&&Math.abs(i.x+i.w/2-c.c)<gap*.6).sort((a,b)=>b.y-a.y)){
        if(/^(prosegue|proviene|transita|parte)/i.test(i.s))list.push(g={s:i.s,y:i.y});else if(g&&g.y-i.y<i.h*2.2){g.s+=' '+i.s;g.y=i.y}else g=null;
      }
      c.note=[c.note,...list.map(g=>g.s.replace(/\s+/g,' ').replace(/[{}|@#]/g,'').replace(/^./,x=>x.toUpperCase()))].filter(Boolean).join('; ');
    }
    for(const n of band.filter(i=>i.x+i.w/2<cols[0].c-gap/2&&/[a-zà-ù]{2}/i.test(i.s)).sort((a,b)=>b.y-a.y||a.x-b.x)){
      const q=rows.find(q=>Math.abs(q.y-n.y)<1.5);if(q)q.name+=' '+n.s;else rows.push({y:n.y,name:n.s,cells:[]});
    }
    for(const t of pieces(band.filter(i=>i.x+i.w/2>cols[0].c-gap/2),/(?:[01]?\d|2[0-3])[:.][0-5]\d/g)){
      const c=nearest(cols,t.c,gap*.6),r=rows.reduce((b,q)=>!b||Math.abs(q.y-t.y)<Math.abs(b.y-t.y)?q:b,null);
      // un orario che non sta in nessuna colonna: la tabella non è come la conosco
      if(t.c<h.right&&t.c<cols[cols.length-1].c+gap*1.5&&!(c&&r&&Math.abs(r.y-t.y)<4))return[];
      if(c&&r&&Math.abs(r.y-t.y)<4)r.cells.push({x:c.x,t:t.s,s:false,days:c.days,wd:'',note:c.note});
    }
    const list=rows.filter(r=>r.cells.length).map(r=>({cells:r.cells,name:r.name.replace(/\s+/g,' ').replace(/\s*,\s*/g,', ').trim()}));if(!list.length)continue;
    tables.push({line,section:'t'+tables.length,title:'da '+list[0].name,rows:list,at:-h.y+h.x*10});
  }
  tables.sort((a,b)=>a.at-b.at);
  const v=all.map(i=>i.s.match(/in vigore dal (\d+) ([a-z]+) (20\d\d)/i)).find(Boolean),from=v?'in vigore dal '+v[1]+' '+v[2].toLowerCase()+' '+v[3]:'',m=(created||'').match(/(\d{4})(\d\d)(\d\d)/),pdf=m?m.slice(1).join('-'):'';
  return tables.length?[{line,from,pdf,text:'## '+line+' | '+from+' | pdf '+pdf+' | corse'+(REREAD.has(line)?' | 2':'')+'\n'+mergeSeasons(tablesToText(tables))}]:[];
}
function pdfInfo(pages,fileName,created){
  let line='',from='',best=0,m;
  if(/e-?brt/i.test(fileName))line='e-BRT';
  else if(/funicolar/i.test(fileName))line='Funicolari';
  else if(m=fileName.match(/linea[-_ ]*(\d{1,3}[a-z]?|[a-z]{1,2}\d?)(?![a-z0-9])/i))line=m[1].toUpperCase();
  for(const p of pages){
    if(!line)for(const i of p)if(m=i.s.trim().match(/^linea\s+(\S+)$/i))line=m[1];
    if(p.some(i=>/in vigore/i.test(i.s)))for(const i of p)if(m=i.s.match(/(\d{1,2})°?\s+([a-z]+)\s+(20\d\d)/i)){
      const k=MONTHS.indexOf(m[2].toLowerCase()),v=+m[3]*400+k*31+ +m[1];if(k>=0&&v>best){best=v;from='in vigore dal '+m[1]+' '+MONTHS[k]+' '+m[3]}
    }
  }
  if(!line&&pages[0]){const n=pages[0].filter(i=>/^\d{1,3}[A-Z]?$/.test(i.s.trim())).sort((a,b)=>b.h-a.h)[0];if(n)line=n.s.trim()}
  m=(created||'').match(/(\d{4})(\d\d)(\d\d)/);
  return{line:line||fileName.replace(/( ?\(\d+\))?\.pdf$/i,'').replace(/[|#_-]+/g,' ').replace(/\s+/g,' ').trim().replace(/^./,c=>c.toUpperCase()),from:from||(m?'PDF del '+ +m[3]+' '+MONTHS[m[2]-1]+' '+m[1]:''),pdf:m?m.slice(1).join('-'):''};
}
// un PDF può contenere più linee: un blocco per ognuna
function pagesToBlocks(pages,fileName,created){
  pages=pages.map(p=>p.map(i=>({...i,s:i.s.trim()})));
  if(pages.some(p=>p.some(i=>/^fermate teb$/i.test(i.s))))return tebBlocks(pages,created);
  if(pages.some(p=>p.some(i=>/^addabus/i.test(i.s)))&&pages.some(p=>p.some(i=>/^periodo\s/i.test(i.s))))return addabusBlocks(pages,created);
  if(pages.some(p=>p.some(i=>/^periodicit/i.test(i.s))&&p.some(i=>/^(premunirsi|puoi acquistare)/i.test(i.s))))return saiBlocks(pages,created);
  if(pages.some(p=>p.some(i=>/^linea\s+V10a$/i.test(i.s))&&p.some(i=>/^(luned|sabato).*scolastico$/i.test(i.s))))return addabusTables(pages,created);
  const other=provinceBlocks(pages,fileName,created);if(other)return other;
  const lines=[];let section='';
  for(let p of pages){
    p=oneLayer(p);
    const timed=p.some(i=>TIME.test(i.s)),s=[...new Set(p.map(i=>i.s).filter(s=>timed?s==='Andata'||s==='Ritorno':/^(andata|ritorno)$/i.test(s)).map(s=>s.toLowerCase()))];
    if(s.length===1)section=s[0];
    readPage(p,lines,section);
  }
  const info=pdfInfo(pages,fileName,created),tables=linesToTables(lines,markDays(pages));
  // nelle linee corte andata e ritorno stanno nella stessa pagina: se le fermate sono in ordine contrario è l'altra direzione
  tables.forEach((t,n)=>{
    if(!t.section)return;
    const against=u=>{const m=u.rows.map(r=>r.name),p=t.rows.map(r=>m.indexOf(r.name)).filter(i=>i>=0);let up=0;p.slice(1).forEach((v,i)=>up+=Math.sign(v-p[i]));return p.length>1&&up<=0};
    const first=tables.slice(0,n).find(u=>u.section===t.section);if(first&&against(first))t.section+=' 2';
  });
  // sopra ogni tabella ci deve essere un giorno: altrimenti è un tipo di orario che non conosco, e meglio niente che orari sbagliati
  if(!tables.every(t=>t.labels.every(l=>/^(luned|sabato|domenica|festiv|feriale)/i.test(l.s))))return[];
  const body=tablesToText(tables);
  return body?[{...info,text:'## '+info.line+' | '+info.from+' | pdf '+info.pdf+' | corse'+(REREAD.has(info.line)?' | 2':'')+'\n'+body}]:[];
}
// pezzi di testo di una pagina di pdf.js, con posizione e dimensioni
const pageItems=content=>content.items.filter(i=>i.str.trim()).map(i=>({s:i.str,x:i.transform[4],y:i.transform[5],w:i.width,f:i.fontName,rot:Math.abs(i.transform[1])>.1,h:Math.hypot(i.transform[2],i.transform[3])}));
