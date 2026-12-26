import { useState } from 'react';
import { Button, TextField } from '@mui/material';
import { useQueries } from '@tanstack/react-query';
import { Sparkles, ChartNoAxesColumn, Clock3, CircleCheck, CircleDashed, ListChecks, CalendarClock, UserRoundMinus, AlarmClock, Users, Columns3, Flag, LayoutGrid, ArrowUpRight } from 'lucide';
import { api, human, initials, useApi, type Board, type Task } from './api';
import './dashboard.css';
import { Empty, ErrorText } from './ui';

type Preview={task:Partial<Task>;acceptanceCriteria:string[]};
type AiResult={provider:string;task?:Partial<Task>;acceptanceCriteria?:string[];suggestions?:Preview[]};
export function AiPanel({path,mode,onPick}:{path:string;mode:'draft'|'breakdown';onPick?:(task:Partial<Task>)=>void}){
 const [prompt,setPrompt]=useState('');const [data,setData]=useState<AiResult>();const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 async function submit(){setBusy(true);setError('');setData(undefined);try{setData(await api(path,'POST',mode==='draft'?{prompt:prompt.trim()}:{}))}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const suggestions=data?.suggestions??(data?.task?[{task:data.task,acceptanceCriteria:data.acceptanceCriteria??[]}]:[]);
 return <section className={mode==='breakdown'?'section-block ai-panel':'ai-panel'}>
   {mode==='breakdown'&&<h3>Break down with AI</h3>}
   {mode==='draft'&&<div className="ai-form"><TextField fullWidth multiline minRows={3} value={prompt} label="Describe the work" placeholder="e.g. Audit onboarding flow and improve mobile error states" onChange={e=>setPrompt(e.target.value)} slotProps={{htmlInput:{maxLength:2000}}}/></div>}
   <Button aria-busy={busy} variant="contained" size="small" startIcon={<Sparkles size={15}/>} disabled={busy||(mode==='draft'&&prompt.trim().length<2)} onClick={()=>void submit()}>{busy?'Generating…':mode==='draft'?'Generate draft':'Suggest smaller tasks'}</Button>
   <ErrorText error={error}/>
   {data&&<div className="ai-results">{data.provider==='stub'&&<small className="ai-badge">Offline sample suggestion</small>}
     {suggestions.map((item,i)=><article key={i}><strong>{item.task.title}</strong>{(item.task.priority||item.task.estimatedHours!=null)&&<div className="ai-meta">{item.task.priority&&<span className={'priority '+item.task.priority.toLowerCase()}>{human(item.task.priority)}</span>}{item.task.estimatedHours!=null&&<small className="muted">{item.task.estimatedHours} h estimate</small>}</div>}<p className="task-description">{item.task.description}</p>{item.acceptanceCriteria.length>0&&<><h4>Acceptance criteria</h4><ul>{item.acceptanceCriteria.map((c,j)=><li key={j}>{c}</li>)}</ul></>}<Button size="small" variant="outlined" onClick={()=>onPick?.(item.task)}>Review and create task</Button></article>)}</div>}
 </section>
}

type Summary={totalTasks:number;openTasks:number;completedTasks:number;completionPercentage:number;overdueTasks:number;upcomingTasks:number;unassignedTasks:number;totalEstimatedHours?:number;remainingEstimatedHours?:number;unestimatedTasks?:number};
type Load={userId:string;name:string;totalTasks:number;overdueTasks:number;openTasks:number;remainingEstimatedHours:number;unestimatedTasks:number};
type Analytics={summary:Summary;asOf:string;activeBoardCount?:number;assigneeWorkload:Load[];unassignedWorkload?:Omit<Load,'userId'|'name'>;estimation?:{totalEstimatedHours:number;remainingEstimatedHours:number;unestimatedTasks:number};boards?:Array<Summary & {boardId:string;boardName:string}>;columns?:{columnId:string;name:string;category:string;taskCount:number}[];priority?:Record<string,number>};
type Trend={days:{date:string;completionEvents:number;incompleteHistory:boolean}[]};
export function Insights({path,board,onFilter,onBoard}:{path:string;board?:boolean;onFilter?:(filter:Record<string,string>,openSingle?:boolean,label?:string)=>void;onBoard?:(id:string)=>void}){
 const report=useApi<Analytics>(path+'/analytics');const trend=useApi<Trend>(board?path+'/analytics/completion-trends':undefined);
 if(!report.data)return <><ErrorText error={report.error}/>{report.isLoading&&<p role="status">Loading analytics…</p>}</>;
 const data=report.data;const summary=data.summary;const days=trend.data?.days??[];const max=Math.max(1,...days.map(d=>d.completionEvents));
 const estimate=data.estimation??summary;
 const metrics:[string,number,Record<string,string>,typeof Clock3,string][]=[
   ['Total tasks',summary.totalTasks,{},ListChecks,'purple'],
   ['Completed',summary.completedTasks,{category:'DONE'},CircleCheck,'mint'],
   ['Open',summary.openTasks,{category:'TODO,IN_PROGRESS'},CircleDashed,'blue'],
   ['Overdue',summary.overdueTasks,{due:'OVERDUE'},AlarmClock,'rose'],
   ['Upcoming',summary.upcomingTasks,{due:'UPCOMING'},CalendarClock,'amber'],
   ['Unassigned',summary.unassignedTasks,{unassigned:'true'},UserRoundMinus,'slate'],
 ];
 const pct=summary.completionPercentage;
 const rows=[...data.assigneeWorkload,...(data.unassignedWorkload?[{...data.unassignedWorkload,name:'Unassigned',userId:''}]:[])]
   .filter(person=>person.totalTasks>0).sort((a,b)=>b.openTasks-a.openTasks);
 const priorities=Object.entries(data.priority??{}).reverse();
 const count=days.reduce((sum,d)=>sum+d.completionEvents,0);
 const share=(n:number)=>100*n/Math.max(summary.totalTasks,1)+'%';
 return <div className="dashboard">
   <section className="overview">
     <div className="dial">
       <svg viewBox="0 0 120 120" aria-hidden="true">
         <circle cx="60" cy="60" r="53"/>
         <circle cx="60" cy="60" r="53" pathLength="100" strokeDasharray={pct+' 100'} strokeLinecap={pct?'round':'butt'}/>
       </svg>
       <strong>{pct}%</strong>
     </div>
     <div className="progress-text">
       <span>{board?'Board progress':'Workspace progress'}</span>
       <h2>{summary.completedTasks} of {summary.totalTasks} tasks complete</h2>
       <small>{board?'All columns':data.activeBoardCount+' active '+(data.activeBoardCount===1?'board':'boards')} · Updated {new Date(data.asOf).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})}</small>
     </div>
     <div className="effort"><span><Clock3 size={16}/> Remaining estimate</span>
       <strong>{estimate.remainingEstimatedHours??0} h</strong>
       <small>{estimate.totalEstimatedHours??0} h estimated · {estimate.unestimatedTasks??0} without estimate</small>
     </div>
   </section>
   <div className="totals">{metrics.map(([label,value,filter,Icon,color])=>
     <button type="button" key={label} className={'stat '+color+(value>0?' populated':'')} disabled={!onFilter} title={onFilter?'View '+label.toLowerCase():undefined} onClick={()=>onFilter?.(filter,false,label)}>
       <Icon size={18} aria-hidden/><span>{label}</span><strong>{value}</strong>{onFilter&&<ArrowUpRight size={14} aria-hidden/>}
     </button>)}
   </div>
   <div className="report-grid">
     {board&&<section className="report">
       <h2><ChartNoAxesColumn/>Completion events · Last 7 days</h2>
       <ErrorText error={trend.error}/>
       {trend.isLoading&&<p role="status">Loading trends…</p>}
       {!!days.length&&<>
         <p className="trend-note">{count} {count===1?'completion':'completions'} · Repeat completions count · UTC</p>
         <div className="chart" aria-label="Seven-day completion trends">{days.map(d=>
           <div key={d.date} title={d.date+(d.incompleteHistory?' · Partial history':'')}>
             <strong>{d.completionEvents}</strong>
             <span className={'chart-bar'+(d.completionEvents===0?' zero':'')} style={{height:(d.completionEvents===0?4:Math.max(8,d.completionEvents/max*105))+'px'}}/>
             <small>{new Date(d.date).toLocaleDateString('en',{weekday:'short',timeZone:'UTC'})}{d.incompleteHistory?'*':''}</small>
           </div>)}</div>
         {days.some(d=>d.incompleteHistory)&&<p>* Some older events on these days are missing workflow data.</p>}
       </>}
     </section>}
     {data.boards&&<section className="report">
       <h2><LayoutGrid/>Progress by board</h2>
       {!data.boards.length&&<Empty title="No active boards"/>}
       {data.boards.map(b=><button type="button" key={b.boardId} className="board-bar" onClick={()=>onBoard?.(b.boardId)}>
         <span><b>{b.boardName} <ArrowUpRight size={14}/></b><strong>{b.completionPercentage}%</strong></span>
         <Track width={b.completionPercentage+'%'}/>
         <span>{b.completedTasks} / {b.totalTasks} completed <small className={b.overdueTasks?'text-danger':''}>{b.overdueTasks} overdue</small></span>
       </button>)}
     </section>}
     {data.columns&&<section className="report">
       <h2><Columns3/>Task distribution</h2>
       {data.columns.map(c=><button type="button" key={c.columnId} disabled={!onFilter} className={'distribution '+c.category} onClick={()=>onFilter?.({columnId:c.columnId})}>
         <span>{c.name}</span><Track width={share(c.taskCount)}/><b>{c.taskCount}</b>
       </button>)}
       <h3><Flag size={15}/>Priority</h3>
       <div className="priority-list">{priorities.map(([p,n])=><button type="button" key={p} disabled={!onFilter} onClick={()=>onFilter?.({priority:p})}><i className={'priority-dot '+p.toLowerCase()}/>{human(p)} <b>{n}</b></button>)}</div>
     </section>}
     <section className={'report workload'+(board?' wide':'')}>
       <h2><Users/>Workload</h2>
       <p className="workload-guide">Open includes To Do and In Progress. No estimate includes completed tasks.{onFilter?' Select a highlighted value to view matching tasks.':''}</p>
       {!rows.length?<p>No open workload yet.</p>:<>
       <div className="person headings"><span>Assignee</span><span>Open</span><span>Overdue</span><span>Remaining</span><span>No estimate</span></div>
       <div className={'workload-rows'+(rows.length>10?' scrollable':'')} tabIndex={rows.length>10?0:undefined} aria-label={rows.length>10?'Scrollable workload':undefined}>
       {rows.map(p=>{
         const owner:Record<string,string>=p.userId?{assigneeId:p.userId}:{unassigned:'true'};
         const open={...owner,category:'TODO,IN_PROGRESS'};
         function value(n:number,label:string,filter:Record<string,string>,unit=''){
           const content=<>{n}{unit}<small> {label}</small></>;
           const tone=label==='overdue'&&n?'text-danger':'';
           if(!onFilter||!n)return <span className={tone}>{content}</span>;
           const hint='View '+p.name+' · '+n+unit+' '+label;
           return <button type="button" className={'workload-value '+tone} aria-label={hint} title={hint} onClick={()=>onFilter?.(filter,true,p.name+' · '+label)}>{content}</button>
         }
         return <div className="person" key={p.userId}>
           <button type="button" disabled={!onFilter} onClick={()=>onFilter?.(open,false,p.name+' · Open tasks')}>
             <span className={'avatar'+(!p.userId?' unassigned':'')}>{initials(p.userId?p.name:undefined)}</span>{p.name}
           </button>
           {value(p.openTasks,'open',open)}
           {value(p.overdueTasks,'overdue',{...owner,due:'OVERDUE'})}
           {value(p.remainingEstimatedHours,'remaining',{...open,estimate:'SET'},' h')}
           {value(p.unestimatedTasks,'without estimate',{...owner,estimate:'MISSING'})}
         </div>
       })}</div></>}
     </section>
   </div>
 </div>
}

function Track({width}:{width:string}){
 return <span className="progress-track" aria-hidden="true"><span className="progress-fill" style={{width}}/></span>
}

export function WorkspaceTaskResults({path,boards,filters,label,onBack,onBoard,onTask}:{
 path:string;boards:Board[];filters:Record<string,string>;label:string;onBack:()=>void;
 onBoard:(id:string)=>void;onTask:(boardId:string,taskId:string)=>void;
}){
 const query=new URLSearchParams(filters).toString();
 const results=useQueries({queries:boards.map(board=>{
   const url=path+'/boards/'+board.id+'/tasks'+(query?'?'+query:'');
   return {queryKey:[url],queryFn:()=>api<Task[]>(url)};
 })});
 const loading=results.some(result=>result.isPending);
 const error=results.find(result=>result.error)?.error;
 const count=results.reduce((sum,result)=>sum+(result.data?.length??0),0);
 return <div className="workspace-task-results">
   <div className="actions">
     <Button variant="outlined" onClick={onBack}>Back to analytics</Button>
     <span className="muted">{loading?'Loading tasks…':count+' matching '+(count===1?'task':'tasks')} · {label}</span>
   </div>
   <ErrorText error={error}/>
   {!loading&&!error&&!count&&<Empty title="No matching tasks"/>}
   {boards.map((board,index)=>{
     const tasks=results[index]?.data??[];
     if(!tasks.length)return null;
     return <section className="panel workspace-task-group" key={board.id}>
       <div className="actions"><h2>{board.name} · {tasks.length}</h2><Button size="small" onClick={()=>onBoard(board.id)}>View filtered board</Button></div>
       {tasks.map(task=><button type="button" className="workspace-task-result" key={task.id} onClick={()=>onTask(board.id,task.id)}>
         <span className="task-key">{task.taskKey}</span><strong>{task.title}</strong>
         <span className={'priority '+task.priority.toLowerCase()}>{human(task.priority)}</span>
         <small>{task.assignee?.name??'Unassigned'}</small>
         {task.dueDate&&<small>Due {new Date(task.dueDate).toLocaleDateString()}</small>}
         <ArrowUpRight size={15} aria-hidden/>
       </button>)}
     </section>;
   })}
 </div>;
}
