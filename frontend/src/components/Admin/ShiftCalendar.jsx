import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { shiftsAPI, usersAPI, leavesAPI, availabilityAPI } from '../../services/api';
import CellModal, { DeleteShiftModal, MODAL_OVERLAY_STYLES as OV } from './ShiftModal';

// ══ Datum lokal formatieren (kein UTC-Shift) ══════════════
const fmtLocal = d => {
  const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,'0'), dd=String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${dd}`;
};
const normD = v => (v ? String(v).slice(0,10) : '');

// ══ NRW Feiertage ════════════════════════════════════════
const calcEaster = y => {
  const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25);
  const g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7;
  const m=Math.floor((a+11*h+22*l)/451),mo=Math.floor((h+l-7*m+114)/31),dy=((h+l-7*m+114)%31)+1;
  return new Date(y,mo-1,dy);
};
const addD=(d,n)=>{const r=new Date(d);r.setDate(r.getDate()+n);return r;};
const nrwH=y=>new Set([`${y}-01-01`,fmtLocal(addD(calcEaster(y),-2)),fmtLocal(addD(calcEaster(y),1)),
  `${y}-05-01`,fmtLocal(addD(calcEaster(y),39)),fmtLocal(addD(calcEaster(y),50)),
  fmtLocal(addD(calcEaster(y),60)),`${y}-10-03`,`${y}-11-01`,`${y}-12-25`,`${y}-12-26`]);

// ══ Konstanten ════════════════════════════════════════════
const CELL_W  = 58;
const BAR_H   = 22;
const START_H = 6, END_H = 21, SPAN_H = 15;
const timeToPx = t => ((t-START_H)/SPAN_H)*CELL_W;

const COLORS=['#3b82f6','#8b5cf6','#0ea5e9','#10b981','#f59e0b',
              '#ef4444','#ec4899','#84cc16','#14b8a6','#a855f7',
              '#6366f1','#f97316','#06b6d4','#22c55e','#e11d48'];
const DE_DOW=['So','Mo','Di','Mi','Do','Fr','Sa'];
const DE_MON=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const DOW_BG =['#f3f4f6','#eff6ff','#f5f3ff','#f0fdfa','#f0fdf4','#fffbeb','#fff7ed'];
const DOW_HDR=['#d1d5db','#bfdbfe','#ddd6fe','#99f6e4','#bbf7d0','#fde68a','#fed7aa'];
const DOW_TXT=['#6b7280','#1e40af','#5b21b6','#0f766e','#15803d','#b45309','#c2410c'];

const shiftH=s=>{
  const [sh,sm]=s.start_time.split(':').map(Number),[eh,em]=s.end_time.split(':').map(Number);
  const startMin = sh * 60 + sm;
  let endMin = eh * 60 + em;
  if (startMin === endMin) return 0;
  if (endMin < startMin) endMin += 1440; // Nachtschicht über Mitternacht
  return Math.max(0,(endMin - startMin - (s.break_minutes||0))/60);
};

// ══ EmployeeMonthPopup ════════════════════════════════════
function EmpMonthPopup({user,shifts,color,onClose}) {
  const total=shifts.reduce((s,sh)=>s+shiftH(sh),0);
  const DE=['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];
  return (
    <div style={OV.overlay} onClick={onClose}>
      <div style={{...OV.box,maxWidth:460,maxHeight:'80vh',overflowY:'auto',padding:24}} onClick={e=>e.stopPropagation()}>
        <div style={OV.head}>
          <div style={{display:'flex',alignItems:'center',gap:10}}>
            <div style={{width:14,height:14,borderRadius:'50%',background:color}}/>
            <div>
              <div style={{fontWeight:700,fontSize:16}}>{user.name}</div>
              <div style={{fontSize:12,color:'#6b7280'}}>{user.employment_type} · {user.weekly_hours}h/W</div>
            </div>
          </div>
          <button style={OV.close} onClick={onClose}>✕</button>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(2,1fr)',gap:8,marginBottom:16}}>
          {[{l:'Arbeitstage',v:shifts.length},{l:'Gesamt Std.',v:total.toFixed(1)+'h'}].map(x=>(
            <div key={x.l} style={{background:'#f0f9ff',borderRadius:10,padding:'10px',textAlign:'center'}}>
              <div style={{fontSize:22,fontWeight:800,color:'#1e40af'}}>{x.v}</div>
              <div style={{fontSize:11,color:'#94a3b8'}}>{x.l}</div>
            </div>
          ))}
        </div>
        <div style={{display:'flex',flexDirection:'column',gap:5}}>
          {shifts.sort((a,b)=>normD(a.shift_date).localeCompare(normD(b.shift_date))).map(s=>{
            const d=new Date(normD(s.shift_date)+'T12:00:00'),h=shiftH(s);
            return (
              <div key={s.id} style={{display:'flex',justifyContent:'space-between',alignItems:'center',
                padding:'9px 12px',background:'#fafafa',borderRadius:8,borderLeft:`3px solid ${color}`}}>
                <div>
                  <span style={{fontWeight:600,fontSize:13}}>{DE[d.getDay()]}</span>
                  <span style={{fontSize:12,color:'#6b7280',marginLeft:8}}>{d.getDate()}.{d.getMonth()+1}.{d.getFullYear()}</span>
                  {s.notes&&<span style={{fontSize:11,color:'#64748b',marginLeft:8,fontStyle:'italic'}}>"{s.notes}"</span>}
                </div>
                <div style={{textAlign:'right'}}>
                  <div style={{fontWeight:700,fontSize:14,color}}>{s.start_time.slice(0,5)}–{s.end_time.slice(0,5)}</div>
                  <div style={{fontSize:11,color:'#94a3b8'}}>{h.toFixed(1)}h</div>
                </div>
              </div>
            );
          })}
          {!shifts.length&&<p style={{color:'#94a3b8',textAlign:'center',padding:'20px 0'}}>Keine Schichten.</p>}
        </div>
      </div>
    </div>
  );
}

// ══ BalanceEditor ══════════════════════════════════════════
function BalEd({userId,value,onSave,onClose}) {
  const [v,setV]=useState(String(value));
  const save=()=>{onSave(userId,parseFloat(v)||0);onClose();};
  return (
    <span style={{display:'inline-flex',alignItems:'center',gap:3,background:'#eff6ff',border:'1px solid #93c5fd',borderRadius:6,padding:'1px 5px'}}>
      <input type="number" step="0.5" value={v} autoFocus
        onChange={e=>setV(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter')save();if(e.key==='Escape')onClose();}}
        style={{width:50,border:'none',outline:'none',fontSize:11,background:'transparent',textAlign:'center'}}/>
      <span style={{fontSize:10,color:'#6b7280'}}>h</span>
      <button onClick={save} style={{background:'none',border:'none',cursor:'pointer',color:'#2563eb',fontSize:13,padding:0}}>✓</button>
      <button onClick={onClose} style={{background:'none',border:'none',cursor:'pointer',color:'#94a3b8',fontSize:13,padding:0}}>✕</button>
    </span>
  );
}

// ══════════════════════════════════════════════════════════
//  HAUPTKOMPONENTE
// ══════════════════════════════════════════════════════════
export default function ShiftCalendar({users, year, month, summary=[], focusTrigger=0, onRefresh}) {
  const [shifts,  setShifts]  = useState([]);
  const [leaves,  setLeaves]  = useState([]);
  const [avails,  setAvails]  = useState([]);
  const [loading, setLoading] = useState(true);
  const tableWrapRef = useRef(null);
  const [cell,    setCell]    = useState(null);
  const [delShift,setDelShift]= useState(null);   // Löschen-Bestätigung
  const [empPop,  setEmpPop]  = useState(null);
  const [editBal, setEditBal] = useState(null);
  const [saving,  setSaving]  = useState(false);
  const [warnMsg, setWarnMsg] = useState('');
  const [order,   setOrder]   = useState(null);   // null = DB-Reihenfolge
  const [dragIdx, setDragIdx] = useState(null);
  const [dragOver,setDragOver]= useState(null);
  const [isMobile, setIsMobile]= useState(window.innerWidth<640);

  const holidays = nrwH(year);

  useEffect(()=>{
    const h=()=>setIsMobile(window.innerWidth<640);
    window.addEventListener('resize',h);
    return ()=>window.removeEventListener('resize',h);
  },[]);

  const NAME_W = isMobile ? 110 : 210;

  const uColor = uid => COLORS[users.findIndex(u=>u.id===uid)%COLORS.length];

  // Tage des Monats – LOKAL
  const daysInMonth = new Date(year, month, 0).getDate();
  const days = useMemo(()=>Array.from({length:daysInMonth},(_,i)=>{
    const d=new Date(year,month-1,i+1);
    return {n:i+1, date:fmtLocal(d), dow:d.getDay()};
  }),[year,month]);

  // Aktuelle Woche (Montag bis Sonntag) & Heute berechnen für Hervorhebung + Auto-Scroll
  const { todayStr, curWeekStart, curWeekEnd } = useMemo(() => {
    const now = new Date();
    const day = now.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    return { todayStr: fmtLocal(now), curWeekStart: fmtLocal(mon), curWeekEnd: fmtLocal(sun) };
  }, []);

  // Automatisch zur aktuellen Woche scrollen, wenn der laufende Monat angezeigt wird
  useEffect(() => {
    if (loading || !tableWrapRef.current) return;
    const idx = days.findIndex((d) => d.date >= curWeekStart && d.date <= curWeekEnd);
    if (idx >= 0) {
      const targetScrollLeft = Math.max(0, idx * CELL_W - 12);
      tableWrapRef.current.scrollTo({ left: targetScrollLeft, behavior: 'smooth' });
    }
  }, [loading, year, month, focusTrigger, days, curWeekStart, curWeekEnd]);

  // Schichten, genehmigte Abwesenheiten & Mitarbeiter-Verfügbarkeiten laden
  const loadShifts = useCallback(async()=>{
    setLoading(true);
    try {
      const [sRes, lRes, aRes] = await Promise.all([
        shiftsAPI.getByMonth(year,month),
        leavesAPI.getByMonth(year,month).catch(()=>({data:{leaves:[]}})),
        availabilityAPI.getByMonth(year,month).catch(()=>({data:{availabilities:[]}})),
      ]);
      setShifts((sRes.data.shifts||[]).map(s=>({...s,shift_date:normD(s.shift_date)})));
      setLeaves(lRes.data.leaves||[]);
      setAvails((aRes.data.availabilities||[]).map(a=>({...a,avail_date:normD(a.avail_date)})));
    } catch(e){console.error(e);}
    setLoading(false);
  },[year,month]);
  useEffect(()=>{loadShifts();},[loadShifts]);

  const sMap={};
  shifts.forEach(s=>{
    const key = `${s.shift_date}_${s.user_id}`;
    if (!sMap[key]) sMap[key] = [];
    sMap[key].push(s);
  });

  // Genehmigte Abwesenheiten pro Tag & Mitarbeiter indizieren
  const leaveMap={};
  leaves.forEach(l=>{
    const start=normD(l.start_date), end=normD(l.end_date);
    days.forEach(d=>{
      if(d.date>=start && d.date<=end) leaveMap[`${d.date}_${l.user_id}`]=l;
    });
  });

  // Verfügbarkeiten pro Tag & Mitarbeiter indizieren
  const availMap={};
  avails.forEach(a=>{ availMap[`${a.avail_date}_${a.user_id}`]=a; });

  const monthH={};
  shifts.forEach(s=>{monthH[s.user_id]=(monthH[s.user_id]||0)+shiftH(s);});

  // Mitarbeiter in Anzeigereihenfolge
  const activeUsers = users.filter(u=>u.role==='employee'&&u.is_active);
  const orderedUsers = useMemo(()=>{
    if(!order) return activeUsers;
    const m=new Map(activeUsers.map(u=>[u.id,u]));
    const res=order.filter(id=>m.has(id)).map(id=>m.get(id));
    activeUsers.forEach(u=>{if(!order.includes(u.id))res.push(u);});
    return res;
  },[order,activeUsers]);

  const isGray=d=>d.dow===0||holidays.has(d.date);
  const isHoliday=d=>holidays.has(d.date);

  // ── Drag-to-Reorder ───
  const handleDragStart=(e,ui)=>{setDragIdx(ui);e.dataTransfer.effectAllowed='move';};
  const handleDragOver=(e,ui)=>{e.preventDefault();setDragOver(ui);};
  const handleDrop=(e,ui)=>{
    e.preventDefault();
    if(dragIdx===null||dragIdx===ui){setDragIdx(null);setDragOver(null);return;}
    const arr=[...orderedUsers];
    const [moved]=arr.splice(dragIdx,1);
    arr.splice(ui,0,moved);
    const newOrder=arr.map(u=>u.id);
    setOrder(newOrder);
    setDragIdx(null);setDragOver(null);
    usersAPI.updateSortOrder(newOrder).catch(()=>{});
  };

  // ── Shift speichern (PUT bei Bearbeitung, POST bei Neuanlage, inkl. ArbZG-Override) ───
  const handleSave=async({start_time,end_time,break_minutes,notes,arbzg_override=false,override_reason=''})=>{
    setSaving(true);
    setWarnMsg('');
    try {
      const payload = {start_time,end_time,break_minutes,notes,arbzg_override,override_reason};
      const {data} = cell.existing
        ? await shiftsAPI.update(cell.existing.id, payload)
        : await shiftsAPI.create({user_id:cell.userId,shift_date:cell.date,...payload});
      if (data?.warning) setWarnMsg(data.warning);
      await loadShifts();
      onRefresh?.();
      return {warning:data?.warning||null, error:null, arbzgViolations:null};
    } catch(e){
      console.error(e);
      if (e.response?.status === 422 && e.response?.data?.code === 'ARBZG_WARNING') {
        return {
          warning: null,
          error: null,
          arbzgViolations: e.response.data.violations || [{ rule: 'ARBZG', message: e.response.data.message }],
        };
      }
      return {warning:null, error:e.response?.data?.message||'Fehler beim Speichern.', arbzgViolations:null};
    } finally {
      setSaving(false);
    }
  };

  // ── Shift löschen (nach Bestätigung) ───
  const confirmDelete=async()=>{
    if(!delShift) return;
    setSaving(true);
    await shiftsAPI.delete(delShift.id);
    setDelShift(null);setCell(null);
    await loadShifts();onRefresh?.();
    setSaving(false);
  };

  const saveBalance=async(userId,value)=>{
    await usersAPI.updateBalance(userId,value);onRefresh?.();
  };

  // Wochen-Summary Map: userId → worked/contract
  const wkMap={};
  summary.forEach(s=>{wkMap[s.user_id]=s;});

  return (
    <div style={{position:'relative'}}>
      {loading&&(
        <div style={{position:'absolute',inset:0,background:'rgba(255,255,255,0.82)',zIndex:50,
          display:'flex',alignItems:'center',justifyContent:'center',borderRadius:10}}>
          <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:10}}>
            <div style={{width:34,height:34,border:'3px solid #dbeafe',borderTopColor:'#2563eb',
              borderRadius:'50%',animation:'spin 0.7s linear infinite'}}/>
            <span style={{color:'#6b7280',fontSize:13}}>Wird geladen…</span>
          </div>
        </div>
      )}
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>

      {warnMsg&&(
        <div className="alert alert-warn" style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,marginBottom:10}}>
          <span>⚠️ {warnMsg}</span>
          <button onClick={()=>setWarnMsg('')} style={{background:'none',border:'none',cursor:'pointer',color:'#b45309',fontWeight:700,fontSize:14}}>✕</button>
        </div>
      )}

      {cell&&!delShift&&(
        <CellModal userId={cell.userId} userName={users.find(u=>u.id===cell.userId)?.name||''}
          date={cell.date} existing={cell.existing}
          availability={availMap[`${cell.date}_${cell.userId}`]||null}
          onSave={handleSave}
          onRequestDelete={()=>setDelShift(cell.existing)}
          onAddAnother={()=>setCell({userId:cell.userId,date:cell.date,existing:null})}
          onClose={()=>setCell(null)}/>
      )}

      {delShift&&(
        <DeleteShiftModal
          shift={delShift}
          userName={users.find(u=>u.id===delShift.user_id)?.name||''}
          onConfirm={confirmDelete}
          onCancel={()=>setDelShift(null)}/>
      )}

      {empPop&&(
        <EmpMonthPopup user={empPop}
          shifts={shifts.filter(s=>s.user_id===empPop.id)}
          color={uColor(empPop.id)} onClose={()=>setEmpPop(null)}/>
      )}

      {/* ══ TABELLE ══ */}
      <div ref={tableWrapRef} style={{overflowX:'auto',borderRadius:10,border:'2px solid #334155',
        boxShadow:'0 4px 16px rgba(0,0,0,0.1)'}}>
        <table style={{borderCollapse:'collapse',minWidth:NAME_W+daysInMonth*CELL_W,width:'100%'}}>
          <thead>
            <tr>
              {/* Ecke */}
              <th style={{...TH,width:NAME_W,minWidth:NAME_W,position:'sticky',left:0,zIndex:7,
                background:'linear-gradient(135deg,#1e3a8a,#2563eb)',color:'#fff',
                textAlign:'left',padding:'10px 10px',fontSize:isMobile?11:14,fontWeight:700,
                borderRight:'2px solid #334155'}}>
                {DE_MON[month-1]} {year}
              </th>
              {days.map(d=>{
                const isToday = d.date === todayStr;
                const inCurWeek = d.date >= curWeekStart && d.date <= curWeekEnd;
                const bg=isToday?'#2563eb':isGray(d)?'#d1d5db':d.dow===6?DOW_HDR[6]:DOW_HDR[d.dow];
                const col=isToday?'#ffffff':isHoliday(d)?'#dc2626':isGray(d)?'#64748b':DOW_TXT[d.dow];
                return (
                  <th key={d.n} style={{...TH,width:CELL_W,minWidth:CELL_W,background:bg,color:col,
                    borderLeft:'2px solid #334155',
                    borderTop:inCurWeek?'3px solid #2563eb':undefined,
                    padding:'3px 1px'}}>
                    <div style={{fontSize:9,fontWeight:600,opacity:isToday?1:0.8}}>{DE_DOW[d.dow]}</div>
                    <div style={{fontSize:13,fontWeight:800,lineHeight:1.2}}>{d.n}</div>
                    {isToday&&<div style={{fontSize:7,fontWeight:800,letterSpacing:0.3}}>HEUTE</div>}
                    {!isToday&&isHoliday(d)&&<div style={{fontSize:7,color:'#ef4444',fontWeight:700}}>★</div>}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {orderedUsers.map((user,ui)=>{
              const workedH   = monthH[user.id]||0;
              const weeks     = daysInMonth/7;
              const contractH = parseFloat(user.weekly_hours)*weeks;
              const diffH     = workedH-contractH;
              const storedBal = parseFloat(user.hour_balance||0);
              const wk        = wkMap[user.id];
              const color     = uColor(user.id);
              const rowBg     = ui%2===0?'#ffffff':'#f8fafc';
              const isDragOver= dragOver===ui;

              return (
                <tr key={user.id}
                  draggable
                  onDragStart={e=>handleDragStart(e,ui)}
                  onDragOver={e=>handleDragOver(e,ui)}
                  onDrop={e=>handleDrop(e,ui)}
                  onDragEnd={()=>{setDragIdx(null);setDragOver(null);}}
                  style={{
                    background:isDragOver?'#dbeafe':rowBg,
                    boxShadow:isDragOver?'0 0 0 2px #3b82f6 inset':'none',
                    opacity:dragIdx===ui?0.5:1,
                    transition:'background 0.1s',
                  }}
                >
                  {/* ── Namensspalte ── */}
                  <td style={{...TD,position:'sticky',left:0,zIndex:4,
                    background:isDragOver?'#dbeafe':rowBg,
                    borderRight:'2px solid #334155',
                    borderBottom:'2px solid #334155',
                    minWidth:NAME_W,maxWidth:NAME_W,padding:isMobile?'5px 6px':'7px 10px',
                    cursor:'grab'}}>

                    <div style={{display:'flex',alignItems:'center',gap:5,marginBottom:2}}>
                      {/* Drag-Handle */}
                      <span style={{color:'#cbd5e1',fontSize:14,userSelect:'none',flexShrink:0}}>⠿</span>
                      <div style={{width:9,height:9,borderRadius:'50%',background:color,flexShrink:0,boxShadow:`0 0 0 2px ${color}33`}}/>
                      <span onClick={()=>setEmpPop(user)}
                        style={{fontWeight:700,fontSize:isMobile?11:13,color:'#1e293b',cursor:'pointer',
                          textDecoration:'underline dotted',textUnderlineOffset:2,
                          overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                        {isMobile?user.name.split(' ')[0]:user.name}
                      </span>
                    </div>

                    {!isMobile&&(
                      <>
                        {/* Monatliche Stunden */}
                        <div style={{fontSize:10,color:'#475569',lineHeight:1.6,marginBottom:1}}>
                          <span style={{color:'#94a3b8'}}>Monat: </span>
                          <span style={{fontWeight:700,color:'#1e293b'}}>{workedH.toFixed(1)}h</span>
                          <span style={{color:'#94a3b8'}}>/{contractH.toFixed(0)}h</span>
                        </div>
                        {/* Wochenstunden aus Summary */}
                        {wk&&(
                          <div style={{fontSize:10,color:'#475569',lineHeight:1.4}}>
                            <span style={{color:'#94a3b8'}}>Woche: </span>
                            <span style={{fontWeight:600}}>{wk.worked_hours}h/{wk.contract_hours}h</span>
                          </div>
                        )}
                        {/* Balance */}
                        <div style={{display:'flex',alignItems:'center',gap:3,marginTop:2,flexWrap:'wrap'}}>
                          <span style={{fontSize:10,fontWeight:700,
                            color:diffH>=0?'#059669':'#dc2626',
                            background:diffH>=0?'#d1fae5':'#fee2e2',
                            borderRadius:4,padding:'0 5px'}}>
                            {diffH>=0?'+':''}{diffH.toFixed(1)}h
                          </span>
                          {storedBal!==0&&<span style={{fontSize:9,color:'#64748b'}}>🏦{storedBal>=0?'+':''}{storedBal}</span>}
                          {editBal===user.id
                            ?<BalEd userId={user.id} value={storedBal} onSave={saveBalance} onClose={()=>setEditBal(null)}/>
                            :<button onClick={()=>setEditBal(user.id)} style={{background:'none',border:'none',cursor:'pointer',color:'#94a3b8',fontSize:10,padding:0}}>✏️</button>
                          }
                        </div>
                      </>
                    )}
                    {isMobile&&(
                      <div style={{fontSize:9,color:diffH>=0?'#059669':'#dc2626',fontWeight:700}}>
                        {diffH>=0?'+':''}{diffH.toFixed(1)}h
                      </div>
                    )}
                  </td>

                  {/* ── Tageszellen ── */}
                  {days.map(day=>{
                    const gray  = isGray(day);
                    const cellShifts = sMap[`${day.date}_${user.id}`] || [];
                    const leave = leaveMap[`${day.date}_${user.id}`];
                    const avail = availMap[`${day.date}_${user.id}`];
                    const bg    = gray?(isHoliday(day)?'#fef2f2':DOW_BG[0]):leave?(leave.type==='krank'?'#fef2f2':'#fefce8'):day.dow===6?DOW_BG[6]:DOW_BG[day.dow];
                    const cellHeight = Math.max(BAR_H + 12, cellShifts.length * (BAR_H + 4) + 6);

                    return (
                      <td key={day.n}
                        onClick={()=>!gray&&setCell({userId:user.id,date:day.date,existing:cellShifts[0]||null})}
                        style={{...TD,padding:0,
                          borderLeft:'2px solid #334155',
                          borderBottom:'2px solid #334155',
                          background:bg,cursor:gray?'default':'pointer',position:'relative'}}>
                        <div style={{width:CELL_W,minHeight:cellHeight,display:'flex',
                          flexDirection:'column',justifyContent:'center',gap:2,padding:'3px 3px',position:'relative'}}>

                          {!gray && cellShifts.length === 0 && (
                            <div style={{position:'absolute',left:3,right:3,top:'50%',
                              transform:'translateY(-50%)',height:3,
                              background:'rgba(0,0,0,0.07)',borderRadius:2}}/>
                          )}

                          {cellShifts.map((shift) => {
                            const [sh,sm]=shift.start_time.split(':').map(Number),[eh,em]=shift.end_time.split(':').map(Number);
                            const st=sh+sm/60;
                            const isNight = eh*60+em < sh*60+sm;
                            const et=isNight ? END_H : eh+em/60;
                            const barLeft=timeToPx(Math.max(st,START_H));
                            const barW=Math.max(timeToPx(Math.min(et,END_H))-barLeft, 14);
                            return (
                              <div key={shift.id}
                                onClick={(e)=>{e.stopPropagation(); if(!gray) setCell({userId:user.id,date:day.date,existing:shift});}}
                                title={`${shift.start_time.slice(0,5)}–${shift.end_time.slice(0,5)}${isNight?' (Nachtschicht)':''}${shift.notes?' · '+shift.notes:''}`}
                                style={{
                                  position:'relative',
                                  marginLeft: Math.min(barLeft*(CELL_W-6)/CELL_W, CELL_W-18),
                                  width: Math.min(Math.max(barW*(CELL_W-6)/CELL_W, 14), CELL_W-6),
                                  height:BAR_H,background:color,
                                  borderRadius:4,zIndex:2,
                                  boxShadow:`0 2px 5px ${color}55`,
                                  display:'flex',alignItems:'center',justifyContent:'center',
                                  overflow:'hidden',cursor:'pointer',
                                }}>
                                <span style={{color:'#fff',fontSize:8,fontWeight:700,
                                  lineHeight:1.15,textAlign:'center',padding:'0 2px',
                                  overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',
                                  maxWidth:'100%'}}>
                                  {isNight ? '🌙 ' : ''}{shift.notes ? shift.notes : `${shift.start_time.slice(0,5)}–${shift.end_time.slice(0,5)}`}
                                </span>
                              </div>
                            );
                          })}

                          {cellShifts.length===0&&leave&&!gray&&(
                            <div
                              title={`${leave.type==='krank'?'Krankmeldung':leave.type==='sonderurlaub'?'Sonderurlaub':'Urlaub'}${leave.reason?': '+leave.reason:''}`}
                              style={{
                                position:'absolute',left:3,right:3,top:'50%',transform:'translateY(-50%)',
                                height:BAR_H,borderRadius:4,zIndex:2,
                                background:leave.type==='krank'?'#fecaca':'#fde68a',
                                color:leave.type==='krank'?'#991b1b':'#92400e',
                                display:'flex',alignItems:'center',justifyContent:'center',
                                fontSize:9,fontWeight:700,overflow:'hidden',
                              }}>
                              {leave.type==='krank'?'🤒 Krank':leave.type==='sonderurlaub'?'⭐ Frei':'🏖️ Url.'}
                            </div>
                          )}

                          {cellShifts.length===0&&!leave&&avail&&!gray&&(
                            <div
                              title={`${avail.status==='unavailable'?'Nicht verfügbar':avail.status==='limited'?`Eingeschränkt${avail.start_time&&avail.end_time?' ('+avail.start_time.slice(0,5)+'–'+avail.end_time.slice(0,5)+')':''}`:'Verfügbar'}${avail.note?' · '+avail.note:''}`}
                              style={{
                                position:'absolute',left:3,right:3,top:'50%',transform:'translateY(-50%)',
                                height:BAR_H-2,borderRadius:4,zIndex:2,
                                background:avail.status==='unavailable'?'#fee2e2':avail.status==='limited'?'#fef3c7':'#dcfce7',
                                border:`1px dashed ${avail.status==='unavailable'?'#ef4444':avail.status==='limited'?'#f59e0b':'#22c55e'}`,
                                color:avail.status==='unavailable'?'#b91c1c':avail.status==='limited'?'#92400e':'#15803d',
                                display:'flex',alignItems:'center',justifyContent:'center',
                                fontSize:8.5,fontWeight:700,overflow:'hidden',
                              }}>
                              {avail.status==='unavailable'?'🔴 N/V':avail.status==='limited'?(avail.start_time&&avail.end_time?`${avail.start_time.slice(0,2)}–${avail.end_time.slice(0,2)}`:'🟡 Beg.'):'🟢 Frei'}
                            </div>
                          )}

                          {cellShifts.length>0&&avail&&avail.status!=='available'&&!gray&&(
                            <span
                              title={avail.status==='unavailable'?`Achtung: Mitarbeiter gemeldet als Nicht verfügbar${avail.note?' ('+avail.note+')':''}`:`Eingeschränkt verfügbar${avail.start_time&&avail.end_time?' ('+avail.start_time.slice(0,5)+'–'+avail.end_time.slice(0,5)+')':''}`}
                              style={{position:'absolute',top:2,right:2,width:7,height:7,borderRadius:'50%',zIndex:4,
                                background:avail.status==='unavailable'?'#ef4444':'#f59e0b',
                                border:'1px solid #fff'}}
                            />
                          )}

                          {cellShifts.length===0&&!leave&&!avail&&!gray&&(
                            <div style={{position:'absolute',inset:0,display:'flex',
                              alignItems:'center',justifyContent:'center',
                              color:'#cbd5e1',fontSize:16,fontWeight:300,
                              opacity:0,transition:'opacity 0.12s'}} className="add-hint">+</div>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Legende */}
      <div style={{display:'flex',gap:12,marginTop:10,flexWrap:'wrap',fontSize:11,color:'#64748b',
        background:'#f8fafc',borderRadius:8,padding:'8px 12px'}}>
        <span>💡 <b>Klick</b> → Schicht eintragen</span>
        <span>📊 <b>Name</b> → Monatsübersicht</span>
        <span>⠿ <b>Ziehen</b> → Reihenfolge ändern</span>
        <span style={{display:'flex',alignItems:'center',gap:3}}>
          <span style={{width:12,height:8,background:'#d1d5db',borderRadius:2,display:'inline-block'}}/>So/Feiertag
        </span>
        <span style={{display:'flex',alignItems:'center',gap:3}}>
          <span style={{width:12,height:8,background:'#fed7aa',borderRadius:2,display:'inline-block'}}/>Samstag
        </span>
        <span style={{display:'flex',alignItems:'center',gap:3}}>
          <span style={{width:12,height:8,background:'#fde68a',borderRadius:2,display:'inline-block'}}/>🏖️ Urlaub
        </span>
        <span style={{display:'flex',alignItems:'center',gap:3}}>
          <span style={{width:12,height:8,background:'#fecaca',borderRadius:2,display:'inline-block'}}/>🤒 Krank
        </span>
        <span style={{display:'flex',alignItems:'center',gap:3}}>
          <span style={{width:12,height:8,background:'#dcfce7',border:'1px dashed #22c55e',borderRadius:2,display:'inline-block'}}/>🟢 Verfügbar
        </span>
        <span style={{display:'flex',alignItems:'center',gap:3}}>
          <span style={{width:12,height:8,background:'#fee2e2',border:'1px dashed #ef4444',borderRadius:2,display:'inline-block'}}/>🔴 N/V
        </span>
      </div>
      <style>{`tbody td:hover .add-hint{opacity:1!important}`}</style>
    </div>
  );
}

const TH={padding:'4px 2px',textAlign:'center',whiteSpace:'nowrap',top:0,zIndex:3,position:'sticky'};
const TD={verticalAlign:'middle',whiteSpace:'nowrap'};
