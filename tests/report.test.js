const el={innerHTML:'',textContent:'',prepend(){},hidden:true,checked:false,value:''};
let last='', vals={}, toasts=[], calls=[];
global.document={addEventListener(){},querySelector:s=>s==='#view'?{set innerHTML(v){last=v}}:s==='#toasts'?{prepend(){}}:({...el,value:vals[s]??'',checked:vals[s]===true}),createElement:()=>({...el,remove(){}})};
global.window={tcStore:{use:async()=>null,invoke:async(fn,b)=>{calls.push(b);return {ok:true}}}};
global.FileReader=class{readAsDataURL(b){this.result='data:text/csv;base64,QUJD';setTimeout(()=>this.onload(),0)}};
global.location={hash:''};global.localStorage={getItem:()=>null,setItem(){}};global.scrollTo=()=>{};global.setInterval=()=>0;
let src=require('fs').readFileSync('chk.js','utf8').replace(/\nboot\(\);\s*$/,'\n');
src+=`
S.config={storeName:'다잡아 식당', tax:{email:'tax@example.com',auto:true}};
const sched=Array.from({length:7},(_,i)=>({on:i>=1&&i<=5,start:'09:00',end:'18:00',brk:60}));
S.staff=[
 {id:'a',name:'정직원',payType:'month',monthly:2500000,wage:0,hireDate:'2022-10-02',deduct:'ins',sched,active:true},
 {id:'b',name:'중도입사',payType:'month',monthly:3100000,wage:0,hireDate:'2026-10-17',deduct:'ins',sched,active:true,rrn:'900101-1234567'},
 {id:'c',name:'알바',wage:12000,hireDate:'2026-10-01',deduct:'none',sched,active:true,rrn:'000101-3234567'},
 {id:'d',name:'예시',wage:12000,hireDate:'2026-10-01',deduct:'none',sched,active:true,sample:true}];
const oct=new Map();
for(let d=1;d<=31;d++){const ds='2026-10-'+String(d).padStart(2,'0');const w=parseDate(ds).getDay();if(w>=1&&w<=5){oct.set('c_'+ds,{id:'c_'+ds,staffId:'c',date:ds,kind:'work',in:at(ds,'09:00'),out:at(ds,'18:00'),sched:{start:'09:00',end:'18:00',brk:60},lateMin:0});}}
S.months['2026-10']=oct;S.months['2026-11']=new Map();S.months['2026-09']=new Map();S.monthLoaded['2026-10']=S.monthLoaded['2026-11']=S.monthLoaded['2026-09']=true;S.ready.staff=true;S.ready.reports=true;S.ready.contracts=true;
const docs={};
S.db={doc:p=>({get:async()=>({exists:!!docs[p],data:()=>docs[p]}),set:async d=>{docs[p]=d;if(p.startsWith('reports/'))S.reports[p.slice(8)]=d;}}),collection:c=>({doc:id=>({}),onSnapshot:()=>()=>{}})};
toast=(a,b)=>toasts.push(a+(b?' / '+b:''));
const NL=String.fromCharCode(10), CRLF=String.fromCharCode(13,10);
(async()=>{
  const rows=reportRows('2026-10');
  console.log(rows.map(r=>[r.st.name,r.ins,r.amount,r.newHire,r.withRrn].join(':')).join(' | '));
  console.log('----'+NL+reportText('2026-10'));
  console.log('---- masked preview has full rrn?', reportText('2026-10',rows,true).includes('1234567'));
  console.log(reportCSV('2026-10').split(CRLF).slice(0,3).join(NL));
  // payroll view render
  S.mode='owner';S.unlocked=true;S.tab='work';S.recSub='tax';S.month='2026-10';render(true);console.log('payroll has panel', /세무사 전달용 급여 내역/.test(last), /월 2,500,000/.test(last));
  // edit amounts
  S.editing='report:2026-10'; render(true); console.log('edit form', /rp-amt-a/.test(last));
  vals={'#rp-amt-a':'2800000','#rp-amt-b':String(rows[1].amount),'#rp-amt-c':String(rows[2].amount),'#rp-rrn-b':true,'#rp-rrn-c':false,'#rp-note':'정직원 상여 30만 포함'};
  await ACT.rpSave({ym:'2026-10'}); console.log('saved', JSON.stringify(S.reports['2026-10']));
  console.log(reportText('2026-10').split(NL).filter(l=>/급여|참고|900101|000101/.test(l)).join(' / '));
  // manual mail
  await ACT.rpMail({ym:'2026-10'}); const sn=S.reports['2026-10'].snap; console.log('mail via server', calls.length, calls[0].sendReport, sn.subject, sn.file, sn.n, sn.total);
  if(!(calls[0].sendReport==='2026-10' && sn.csv.includes('찍힌 시간') && sn.text.includes('900101-1234567'))) throw new Error('서버로 보내기 + 보낼 내용 저장');
  // reminder
  S.mode='owner'; S.reports={}; S.tab='now'; render(true); console.log('reminder', /을 아직 세무사에게/.test(last));
  // monthly summary & costs
  const a=S.staff[0], b=S.staff[1]; const oa=monthSummary(a,'2026-10'), ob=monthSummary(b,'2026-10');
  console.log('monthly full', oa.gross, oa.holiday, 'prorated', ob.gross, Math.floor(3100000*15/31));
  const nov=monthSummary(a,'2026-11'); console.log('nov so far', nov.gross, 'proj', nov.projGross);
  // v54 달마다 다른 시급: 11월부터 13,000 → 10월은 12,000 그대로
  const al=S.staff[2]; Object.assign(al, payHistSet(al,"wage","2026-11",13000));
  if(!(al.wage===13000 && payAt(al,"2026-10").wage===12000 && payAt(al,"2026-11").wage===13000 && payAt(al,"2026-12").wage===13000)) throw new Error("시급 그 달부터");
  const octG=monthSummary(al,"2026-10").gross; Object.assign(al, payHistSet(al,"wage","2026-10",12500));
  if(!(payAt(al,"2026-09").wage===12000 && payAt(al,"2026-10").wage===12500 && payAt(al,"2026-11").wage===13000 && al.wage===13000 && monthSummary(al,"2026-10").gross>octG)) throw new Error("지난달만 고치기");
  al.wage=14000; if(!(payAt(al,"2026-12").wage===14000 && payAt(al,"2026-10").wage===12500)) throw new Error("직원 설정 시급 = 마지막 기간");
  S.tab="work"; S.recSub="close"; S.month="2026-10"; render(true); if(!/data-pay="wage"/.test(last) || !/value="12500"/.test(last)) throw new Error("월 마감 시급 칸");
  const oo=monthSummary(al,"2026-10"), pure=Math.floor(oo.paid*12500/60);
  if(!(pureOf(oo)===pure && pure<oo.gross && last.includes(num(pure)+"원") && /시급 × 급여 시간/.test(last))) throw new Error("월 마감 = 시급 × 급여 시간");
  S.reports["2026-10"]={...(S.reports["2026-10"]||{}), adv:{c:300000}}; render(true);
  if(!(advOf("2026-10","c")===300000 && last.includes(num(pure-300000)+"원") && /data-adv="c"/.test(last))) throw new Error("선지급 반영");
  console.log("시급 달별 통과");
  console.log(toasts.join(' | '));
})();
`;eval(src);
