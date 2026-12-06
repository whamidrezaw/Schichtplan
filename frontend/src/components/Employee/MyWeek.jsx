import { parseISO, format, addDays, isToday } from 'date-fns';
import { de } from 'date-fns/locale';

const DE_DAYS_FULL = ['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];

// ← WICHTIG: Datum immer lokal parsen (kein UTC-Shift)
const parseLocal = (s) => {
  if (!s) return null;
  const str = String(s).slice(0,10);          // "2026-05-26"
  const [y,m,d] = str.split('-').map(Number);
  return new Date(y, m-1, d);                 // local midnight, kein UTC
};

const fmtLocal = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const dd = String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${dd}`;
};

const buildWeek = (weekStart) => {
  const base = parseLocal(weekStart);
  return Array.from({length:7}, (_,i)=>{
    const d = new Date(base); d.setDate(base.getDate()+i);
    return {
      date:  fmtLocal(d),
      label: DE_DAYS_FULL[d.getDay()],
      short: `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()}`,
      dow:   d.getDay(),
      today: isToday(d),
    };
  });
};

const calcH = (s) => {
  const [sh,sm]=s.start_time.split(':').map(Number);
  const [eh,em]=s.end_time.split(':').map(Number);
  const startMin = sh * 60 + sm;
  let endMin = eh * 60 + em;
  if (startMin === endMin) return 0;
  if (endMin < startMin) endMin += 1440;
  return Math.max(0,(endMin - startMin - (s.break_minutes||0))/60);
};

const ShiftBar = ({shift}) => {
  const [sh,sm]=shift.start_time.split(':').map(Number);
  const [eh,em]=shift.end_time.split(':').map(Number);
  const st=sh+sm/60, et=eh+em/60;
  const l=Math.max(0,(st-6)/15*100), w=Math.min(100-l,(et-st)/15*100);
  return (
    <div style={{marginTop:6}}>
      <div style={{position:'relative',height:8,background:'#dbeafe',borderRadius:99,overflow:'hidden'}}>
        <div style={{position:'absolute',left:`${l}%`,width:`${w}%`,height:'100%',
          background:'#2563eb',borderRadius:99}}/>
      </div>
      <div style={{display:'flex',justifyContent:'space-between',fontSize:10,color:'#94a3b8',marginTop:1}}>
        <span>06</span><span>10</span><span>14</span><span>18</span><span>21</span>
      </div>
    </div>
  );
};

export default function MyWeek({ shifts, weekStart, weekEnd }) {
  if (!weekStart) return null;

  // shift_date normieren: MySQL gibt "2026-05-26" zurück → slice(0,10) für Sicherheit
  const normShifts = shifts.map(s=>({...s, shift_date: String(s.shift_date).slice(0,10)}));

  const days = buildWeek(weekStart);
  const totalH = normShifts.reduce((s,sh)=>s+calcH(sh), 0).toFixed(1);

  const fmtRange = (d) => {
    const p = parseLocal(d);
    return `${String(p.getDate()).padStart(2,'0')}.${String(p.getMonth()+1).padStart(2,'0')}.${p.getFullYear()}`;
  };

  return (
    <div className="card">
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',
        marginBottom:16,flexWrap:'wrap',gap:8}}>
        <div>
          <h3 style={{fontSize:16,fontWeight:700,marginBottom:2}}>Wochenplan</h3>
          <div style={{fontSize:13,color:'#64748b',fontWeight:500}}>
            📅 {fmtRange(weekStart)} – {fmtRange(weekEnd)}
          </div>
        </div>
        {normShifts.length>0&&(
          <span className="badge badge-blue" style={{fontSize:13,padding:'4px 12px'}}>
            {totalH} Std. diese Woche
          </span>
        )}
      </div>

      <div style={{display:'flex',flexDirection:'column',gap:7}}>
        {days.map(day=>{
          // ← Alle Schichten des Tages (unterstützt auch 2+ Schichten am selben Tag)
          const dayShifts = normShifts
            .filter(s => s.shift_date === day.date)
            .sort((a, b) => a.start_time.localeCompare(b.start_time));
          const hasShifts = dayShifts.length > 0;
          const isSun = day.dow===0;

          return (
            <div key={day.date} style={{
              borderRadius:12,
              border:`1px solid ${day.today?'#3b82f6':isSun?'#e2e8f0':'#f1f5f9'}`,
              background: isSun&&!hasShifts ? '#fafafa'
                        : day.today        ? '#eff6ff'
                        : hasShifts        ? '#ffffff'
                                           : '#fafafa',
              padding:'11px 14px',
              opacity: isSun&&!hasShifts ? 0.55 : 1,
              transition:'box-shadow 0.15s',
            }}>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:10}}>
                <div>
                  <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:2}}>
                    <span style={{fontSize:14,fontWeight:700,
                      color: isSun?'#94a3b8':day.today?'#2563eb':'#1e293b'}}>
                      {day.label}
                    </span>
                    {day.today&&(
                      <span style={{fontSize:11,background:'#2563eb',color:'#fff',
                        padding:'1px 8px',borderRadius:99,fontWeight:600}}>Heute</span>
                    )}
                    {isSun&&!hasShifts&&(
                      <span style={{fontSize:11,color:'#94a3b8',fontStyle:'italic'}}>freier Tag</span>
                    )}
                  </div>
                  <div style={{fontSize:12,color:'#94a3b8'}}>{day.short}</div>
                </div>

                {!hasShifts && !isSun && (
                  <span style={{fontSize:13,color:'#cbd5e1',fontStyle:'italic'}}>kein Dienst</span>
                )}
              </div>

              {dayShifts.map((shift, idx) => {
                const isNight = shift.end_time.slice(0,5) < shift.start_time.slice(0,5);
                return (
                  <div key={shift.id} style={{marginTop: idx === 0 ? 8 : 10, paddingTop: idx > 0 ? 8 : 0, borderTop: idx > 0 ? '1px dashed #e2e8f0' : 'none'}}>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',flexWrap:'wrap',gap:6}}>
                      <div style={{fontSize:17,fontWeight:800,color:'#2563eb',lineHeight:1}}>
                        {isNight ? '🌙 ' : ''}{shift.start_time.slice(0,5)} – {shift.end_time.slice(0,5)}
                      </div>
                      <div style={{fontSize:12,color:'#64748b'}}>
                        {calcH(shift).toFixed(1)} Std.
                        {shift.break_minutes>0?` · ${shift.break_minutes} Min. Pause`:''}
                      </div>
                    </div>
                    {!isNight && <ShiftBar shift={shift}/>}
                    {shift.notes&&(
                      <div style={{marginTop:6,fontSize:12,color:'#64748b',
                        background:'#f8fafc',padding:'5px 10px',borderRadius:6}}>
                        📝 {shift.notes}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
