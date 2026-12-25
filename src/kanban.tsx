import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { DndContext, DragOverlay, PointerSensor, pointerWithin, type CollisionDetection, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { Button, Drawer, IconButton, InputAdornment, MenuItem, TextField } from '@mui/material';
import { Check, Copy, Clock3, CalendarDays, GripVertical, Plus, Search, SlidersHorizontal, Sparkles, X } from 'lucide';
import { human, initials, useApi, type Column, type Label, type Member, type Named, type Role, type Task } from './api';
import { act, Confirm, Empty, ErrorText, FormDialog, History, type Field, type Run } from './ui';
import { AiPanel } from './insights';

const priorities=['LOW','MEDIUM','HIGH','URGENT'];
const categories=['TODO','IN_PROGRESS','DONE'];
const choices=(ids:string[]):[string,string][]=>ids.map(id=>[id,human(id)]);
const items=(list:Named[]):[string,string][]=>list.map(x=>[x.id,x.name]);
const opt=(label:string,list:[string,string][]):[string,string][]=>[['',label],...list];

// Each card represents the slot above it. The lane represents the final slot.
const insertionSlot:CollisionDetection=args=>{
  const pointer=args.pointerCoordinates;
  if(!pointer)return [];
  const lane=pointerWithin(args).find(hit=>hit.data?.droppableContainer.data.current?.lane);
  if(!lane)return [];
  const cards=args.droppableContainers.filter(c=>c.data.current?.columnId===lane.id);
  cards.sort((a,b)=>(args.droppableRects.get(a.id)?.top??0)-(args.droppableRects.get(b.id)?.top??0));
  const next=cards.find(c=>{
    const rect=args.droppableRects.get(c.id);
    return rect && pointer.y<rect.top+rect.height/2;
  });
  return next?[{id:next.id}]:[lane];
};

function TaskMeta({task,done}:{task:Task;done:boolean}){
  const overdue=!done&&!!task.dueDate&&new Date(task.dueDate).getTime()<Date.now();
  return <>
    {task.label&&<small className="task-label"><i style={{background:task.label.color}}/>{task.label.name}</small>}
    <div className="task-meta"><span className={'priority '+task.priority.toLowerCase()}>{human(task.priority)}</span>
    {task.dueDate&&<span className={overdue?'due-overdue':undefined}><CalendarDays size={13}/> {new Date(task.dueDate).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span>}
    {task.estimatedHours!=null&&<span title="Estimated hours"><Clock3 size={13}/>{task.estimatedHours}h</span>}
    <span className={'avatar'+(!task.assignee?' unassigned':'')} title={task.assignee?.name||'Unassigned'}>{initials(task.assignee?.name)}</span></div>
  </>
}

function CopyKey({value}:{value:string}){
  const [status,setStatus]=useState('');
  useEffect(()=>{
    if(!status)return;
    const timer=setTimeout(()=>setStatus(''),2200);
    return ()=>clearTimeout(timer);
  },[status]);
  return <div className="key-row">
    <span className="task-key">{value}</span>
    <IconButton size="small" aria-label={'Copy '+value} title="Copy task ID" onClick={async()=>{
      try{await navigator.clipboard.writeText(value);setStatus('Copied')}
      catch{setStatus('Select the ID to copy it manually')}
    }}>{status==='Copied'?<Check size={15}/>:<Copy size={15}/>}</IconButton>
    <small role="status">{status}</small>
  </div>
}

function TaskCard({task,done,edit,open,busy}:{task:Task;done:boolean;edit:boolean;open:()=>void;busy:boolean}){
  const drag=useDraggable({id:task.id,disabled:!edit||busy});
  const drop=useDroppable({id:task.id,data:{columnId:task.columnId}});
  return <article data-task={task.id} ref={node=>{drag.setNodeRef(node);drop.setNodeRef(node)}}
    onPointerDown={event=>{
      // Keep touch scrolling available outside the grip.
      if(event.pointerType!=='touch'||(event.target as Element).closest('.task-grip'))drag.listeners?.onPointerDown(event);
    }}
    className={'task-card'+(edit&&!busy?' movable':'')+(drop.isOver&&!drag.isDragging?' insert-before':'')+(drag.isDragging?' dragging':'')}>
    <span className="task-key">{task.taskKey}</span>
    <div className="task-title">{edit&&<IconButton className="task-grip" ref={drag.setActivatorNodeRef}
      aria-label={'Drag '+task.title} title="Drag to move or click for task details" size="small" disabled={busy}
      onClick={open} {...drag.attributes}><GripVertical size={17}/></IconButton>}
      <button className="task-open" onClick={open}>{task.title}</button></div>
    <TaskMeta task={task} done={done}/>
  </article>
}
function Lane({column,tasks,busy,edit,manage,open,add,settings}:{column:Column;tasks:Task[];busy:boolean;edit:boolean;manage:boolean;open:(task:Task)=>void;add:()=>void;settings:()=>void}){
  const {setNodeRef,isOver}=useDroppable({id:column.id,data:{lane:true}});
  return <section aria-label={column.name+' column'} ref={setNodeRef} className={'lane'+(isOver?' drop-target':'')}>
    <div className="column-title"><i className={column.category==='DONE'?'mint':column.category==='IN_PROGRESS'?'amber':'violet'}/><strong title={column.name}>{column.name}</strong><span>{tasks.length}</span>{manage&&<IconButton className="column-manage" aria-haspopup="dialog" size="small" aria-label={'Manage '+column.name} title={'Manage '+column.name} onClick={settings}><SlidersHorizontal size={15}/></IconButton>}</div>
    {tasks.map(task=><TaskCard key={task.id} task={task} busy={busy} done={column.category==='DONE'} edit={edit} open={()=>open(task)}/>)}
    {isOver&&<div className="insert-end"/>}
    {edit&&<Button className="lane-add" startIcon={<Plus size={16}/>} onClick={add}>Add task</Button>}
    {!edit&&!tasks.length&&<p className="muted">No tasks here</p>}
  </section>
}

type Props={arrival?:{id:string;opened:()=>void};openMatch:boolean;consumeMatch:()=>void;path:string;workspacePath:string;role:Role;userId:string;members:Member[];labels:Label[];run:Run;filters:Record<string,string>;setFilters:(filters:Record<string,string>)=>void};
export function Kanban({arrival,openMatch,consumeMatch,path,role,run,filters,setFilters,members,labels,userId}:Props){
  const columnsQuery=useApi<Column[]>(path+'/columns');
  const all=useApi<Task[]>(path+'/tasks');
  const query=new URLSearchParams(Object.entries({...filters,search:filters.search?.trim()??''}).filter(([,v])=>v)).toString();
  const filtered=useApi<Task[]>(query?path+'/tasks?'+query:undefined);
  const tasks=all.data??[];const visible=query?filtered.data??[]:tasks;const columns=columnsQuery.data??[];
  const edit=role!=='VIEWER';const manage=role==='OWNER'||role==='ADMIN';
  const [filtersOpen,setFiltersOpen]=useState(()=>Object.entries(filters).some(([key,value])=>key!=='search'&&value));
  const filterCount=Object.entries(filters).filter(([key,value])=>key!=='search'&&value).length;
  const [selected,setSelected]=useState(arrival?.id??'');
  // Only auto-open on arrival from a workload value, never on a later refetch.
  const initialQuery=useRef(query);
  useEffect(()=>{
    if(!openMatch)return;
    if(initialQuery.current!==query||all.isError||filtered.isError){consumeMatch();return}
    if(!all.data||!filtered.data||filtered.isFetching)return;
    if(filtered.data.length===1)setSelected(filtered.data[0].id);
    consumeMatch();
  },[openMatch,consumeMatch,query,all.data,all.isError,filtered.data,filtered.isFetching,filtered.isError]);
  const [modal,setModal]=useState<{title:string;fields:Field[];save:(v:Record<string,string>)=>Promise<unknown>}>();
  const [confirm,setConfirm]=useState<{title:string;detail:string;save:()=>Promise<unknown>}>();
  const [columnSettings,setColumnSettings]=useState<Column>();
  const [ai,setAi]=useState(false);
  const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:7}}));
  const task=tasks.find(t=>t.id===selected);
  useEffect(()=>{
    if(!arrival||!all.data?.some(task=>task.id===arrival.id))return;
    setSelected(arrival.id);
    arrival.opened();
  },[arrival,all.data]);
  const peers=task?tasks.filter(t=>t.columnId===task.columnId):[];
  const taskIndex=peers.findIndex(t=>t.id===selected);
  const taskPath=(id:string)=>path+'/tasks/'+id;
  const lanes=useRef<HTMLDivElement>(null);
  const positions=useRef(new Map<string,number>());
  const [completed,setCompleted]=useState('');
  useEffect(()=>{
    if(!completed)return;
    const timer=setTimeout(()=>setCompleted(''),1800);
    return ()=>clearTimeout(timer);
  },[completed]);
  const [dragId,setDragId]=useState('');
  const [pending,setPending]=useState<{id:string;column:string;position:number}>();
  useLayoutEffect(()=>{
    if(!pending)return;
    // Animate only neighbours after drop. The active card follows the pointer directly.
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      lanes.current?.querySelectorAll<HTMLElement>('[data-task]').forEach(card=>{
        const before=positions.current.get(card.dataset.task!);
        if(before===undefined)return;
        const delta=before-card.offsetTop;
        if(delta)card.animate([{translate:'0 '+delta+'px'},{translate:'0 0'}],{duration:170,easing:'ease-out'});
      });
    }
    positions.current.clear();
  },[pending]);
  const active=tasks.find(t=>t.id===dragId);
  // Project only the pending move over live query data so a failed move
  // cannot overwrite changes received from teammates.
  function laneTasks(column:string){
    const rows=visible.filter(t=>t.columnId===column&&t.id!==pending?.id);
    if(pending?.column===column){
      const moving=visible.find(t=>t.id===pending.id);
      if(moving){
        const siblings=tasks.filter(t=>t.columnId===column&&t.id!==moving.id);
        const preceding=new Set(siblings.slice(0,pending.position).map(t=>t.id));
        const index=rows.filter(t=>preceding.has(t.id)).length;
        rows.splice(index,0,{...moving,columnId:column});
      }
    }
    return rows;
  }
  async function move(t:Task,column:string,target?:Task){
    if(!edit||pending||target?.id===t.id)return;
    const siblings=tasks.filter(row=>row.columnId===column&&row.id!==t.id);
    const position=target?siblings.findIndex(row=>row.id===target.id):siblings.length;
    const currentIndex=tasks.filter(row=>row.columnId===column).findIndex(row=>row.id===t.id);
    if(position<0||(column===t.columnId&&position===currentIndex))return;
    setCompleted('');
    lanes.current?.querySelectorAll<HTMLElement>('[data-task]').forEach(card=>{
      if(card.dataset.task!==t.id)positions.current.set(card.dataset.task!,card.offsetTop);
    });
    setPending({id:t.id,column,position});
    try{
      await run(taskPath(t.id)+'/move','PATCH',{targetColumnId:column,position});
      const done=(id:string)=>columns.some(c=>c.id===id&&c.category==='DONE');
      if(!done(t.columnId)&&done(column))setCompleted(t.taskKey);
    }finally{positions.current.clear();setPending(undefined)}
  }
  function drop(event:DragEndEvent){
    setDragId('');
    if(!event.over)return;
    const task=tasks.find(t=>t.id===event.active.id);
    const target=tasks.find(t=>t.id===event.over?.id);
    const column=target?.columnId??event.over.id;
    if(task&&typeof column==='string'&&columns.some(c=>c.id===column))act(move(task,column,target));
  }
  function openForm(columnId:string,t?:Task,seed?:Partial<Task>){
    const data=t??seed;const fields:Field[]=[
      {key:'title',label:'Title',required:true,value:data?.title,maxLength:150},
      {key:'description',label:'Description',multiline:true,value:data?.description??'',maxLength:5000},
      {key:'priority',label:'Priority',options:choices(priorities),value:data?.priority??'MEDIUM'},
      {key:'assigneeId',label:'Assignee',options:opt('Unassigned',items(members.filter(m=>m.role!=='VIEWER').map(m=>m.user))),value:data?.assigneeId??''},
      {key:'labelId',label:'Label',options:opt('None',items(labels)),value:data?.labelId??''},
      {key:'estimatedHours',label:'Estimated hours',type:'number',min:0.25,value:data?.estimatedHours?.toString()},
      {key:'dueDate',label:'Due date',type:'datetime-local',value:data?.dueDate?localDate(data.dueDate):''},
    ];
    if(!t)fields.splice(1,0,{key:'columnId',label:'Column',value:seed?.columnId||columnId,options:items(columns)});
    setModal({title:t?'Edit task':'New task',fields,save:async v=>{
      if(v.title.trim().length<2)throw new Error('Enter at least two characters for the title.');
      const estimate=v.estimatedHours?Number(v.estimatedHours):null;
      if(estimate!==null&&(!Number.isFinite(estimate)||estimate<0.25))throw new Error('Enter an estimate of at least 0.25 hours.');
      const body={title:v.title.trim(),description:v.description.trim()||null,priority:v.priority,assigneeId:v.assigneeId||null,labelId:v.labelId||null,estimatedHours:estimate,dueDate:v.dueDate?new Date(v.dueDate).toISOString():null};
      return t?run(taskPath(t.id),'PATCH',body):run(path+'/tasks','POST',{...body,columnId:v.columnId})
    }});
  }
  function columnForm(c?:Column){
    setColumnSettings(undefined);
    setModal({title:c?'Edit column':'New column',fields:[{key:'name',label:'Name',required:true,value:c?.name,maxLength:50},{key:'category',label:'Category',value:c?.category??'TODO',options:choices(categories)}],save:v=>run(path+'/columns'+(c?'/'+c.id:''),c?'PATCH':'POST',v)});
  }
  function reorder(c:Column,delta:number){
    const ids=columns.map(x=>x.id);const i=ids.indexOf(c.id);[ids[i],ids[i+delta]]=[ids[i+delta],ids[i]];
    act(run(path+'/columns/reorder','PATCH',{columnIds:ids}));setColumnSettings(undefined)
  }
  const filter=(key:string,value:string)=>setFilters({...filters,[key]:value});
  return <>
    <div className="board-toolbar">
      <div className="board-top-row">
      <TextField className="board-search" size="small" label="Search tasks" value={filters.search??''} onChange={e=>filter('search',e.target.value)}
        slotProps={{input:{startAdornment:<InputAdornment position="start"><Search size={15} color="#7a829c"/></InputAdornment>,endAdornment:filters.search?<InputAdornment position="end"><IconButton size="small" aria-label="Clear search" onClick={()=>filter('search','')}><X size={14}/></IconButton></InputAdornment>:undefined}}} />
      <Button variant="outlined" startIcon={<SlidersHorizontal size={16}/>} aria-expanded={filtersOpen}
        onClick={()=>setFiltersOpen(!filtersOpen)}>Filters{filterCount?' ('+filterCount+')':''}</Button>
      {query&&<Button onClick={()=>setFilters({})}>Clear filters</Button>}
      <div className="actions board-actions">
      {manage&&<Button onClick={()=>columnForm()}>Add column</Button>}
      {edit&&columns.length>0&&<><Button startIcon={<Sparkles size={16}/>} onClick={()=>setAi(true)}>AI draft</Button><Button variant="contained" startIcon={<Plus size={17}/>} onClick={()=>openForm(columns[0].id)}>New task</Button></>}
      </div>
      </div>
      {filtersOpen&&<div className="board-filters">
      <Filter label="Priority" value={filters.priority} options={choices(priorities)} change={v=>filter('priority',v)}/>
      <Filter label="Due" value={filters.due} options={choices(['OVERDUE','TODAY','UPCOMING','NO_DUE_DATE'])} change={v=>filter('due',v)}/>
      <Filter label="Assignee" value={filters.unassigned?'unassigned':filters.assigneeId} options={[['unassigned','Unassigned'],...items(members.map(m=>m.user))]} change={v=>setFilters({...filters,assigneeId:v==='unassigned'?'':v,unassigned:v==='unassigned'?'true':''})}/>
      <Filter label="Label" value={filters.labelId} options={items(labels)} change={v=>filter('labelId',v)}/>
      <Filter label="Category" value={filters.category} options={[['TODO,IN_PROGRESS','Open'],...choices(categories)]} change={v=>filter('category',v)}/>
      <Filter label="Estimate" value={filters.estimate} options={[['SET','Estimated'],['MISSING','No estimate']]} change={v=>filter('estimate',v)}/>
      <Filter label="Column" value={filters.columnId} options={items(columns)} change={v=>filter('columnId',v)}/>
      <details className={'date-filter'+(filters.dueFrom||filters.dueTo?' active':'')}><summary><CalendarDays size={15}/>{filters.dueFrom||filters.dueTo?'Date range active':'Due date range'}</summary><div className="date-filter-panel">
        <TextField size="small" label="From" type="date" value={filters.dueFrom?.slice(0,10)??''} slotProps={{inputLabel:{shrink:true}}}
          onChange={e=>filter('dueFrom',e.target.value?e.target.value+'T00:00:00.000Z':'')}/>
        <TextField size="small" label="Through" type="date" value={filters.dueTo?.slice(0,10)??''} slotProps={{inputLabel:{shrink:true}}}
          onChange={e=>filter('dueTo',e.target.value?e.target.value+'T23:59:59.999Z':'')}/>
      </div></details>
      </div>}
    </div>
    <ErrorText error={columnsQuery.error||all.error||filtered.error}/>
    {columnsQuery.isLoading||all.isLoading?<p role="status">Loading board…</p>:!columns.length?<Empty title="This board has no columns"/>:
    <DndContext sensors={sensors} collisionDetection={insertionSlot}
      onDragStart={event=>setDragId(String(event.active.id))} onDragCancel={()=>setDragId('')} onDragEnd={drop}>
      <div className="board-summary">
        <span>{query?(filtered.isLoading?'Filtering…':visible.length+' of '+tasks.length+' '+(tasks.length===1?'task':'tasks')):tasks.length+' '+(tasks.length===1?'task':'tasks')}</span>
        {edit&&<span role="status">{pending?'Saving move…':completed&&!active?<span className="completion-confirm"><Check size={16}/>{completed} completed</span>:active?'Drop at the line · Esc to cancel':'Drag cards to reorder or move between columns'}</span>}
      </div>
      <div ref={lanes} className="lanes">{columns.map(c=><Lane key={c.id} column={c} tasks={laneTasks(c.id)} busy={!!pending}
        edit={edit} manage={manage} open={t=>setSelected(t.id)} add={()=>openForm(c.id)} settings={()=>setColumnSettings(c)}/>)}</div>
      <DragOverlay dropAnimation={null}>{active&&<div className="task-card floating-card" aria-hidden="true">
        <span className="task-key">{active.taskKey}</span>
        <div className="task-title"><GripVertical size={17}/><strong>{active.title}</strong></div>
        <TaskMeta task={active} done={columns.some(c=>c.id===active.columnId&&c.category==='DONE')}/>
      </div>}</DragOverlay>
    </DndContext>}
    <Drawer open={!!task} onClose={()=>setSelected('')} anchor="right"><div className="drawer">{task&&<>
      <div className="drawer-header"><div><span className="eyebrow">TASK DETAILS</span><CopyKey key={task.id} value={task.taskKey}/><h2>{task.title}</h2></div><IconButton aria-label="Close task" onClick={()=>setSelected('')}><X size={20}/></IconButton></div>
      <p className="task-description">{task.description||'No description yet.'}</p>
      <dl className="details"><dt>Priority</dt><dd><span className={'priority '+task.priority.toLowerCase()}>{human(task.priority)}</span></dd><dt>Assignee</dt><dd>{task.assignee?.name||'Unassigned'}</dd><dt>Due date</dt><dd>{task.dueDate?<span className={!columns.some(c=>c.id===task.columnId&&c.category==='DONE')&&new Date(task.dueDate).getTime()<Date.now()?'due-overdue':undefined}>{new Date(task.dueDate).toLocaleString()}</span>:'None'}</dd><dt>Estimate</dt><dd>{task.estimatedHours==null?'None':task.estimatedHours+' hours'}</dd><dt>Label</dt><dd>{task.label?<span className="task-label"><i style={{background:task.label.color}}/>{task.label.name}</span>:'None'}</dd></dl>
      {edit&&<div className="drawer-actions"><div className="actions"><TextField size="small" select disabled={!!pending} label="Move to" value={task.columnId} sx={{minWidth:150}} onChange={e=>act(move(task,e.target.value))}>{columns.map(c=><MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}</TextField>{peers.length>1&&<><Button size="small" variant="outlined" disabled={!!pending||taskIndex===0} onClick={()=>act(move(task,task.columnId,peers[taskIndex-1]))}>Move up</Button><Button size="small" variant="outlined" disabled={!!pending||taskIndex===peers.length-1} onClick={()=>act(move(task,task.columnId,peers[taskIndex+2]))}>Move down</Button></>}</div><div className="actions"><Button variant="outlined" size="small" onClick={()=>openForm(task.columnId,task)}>Edit task</Button><Button size="small" color="error" onClick={()=>setConfirm({title:'Delete task?',detail:'The task will be permanently removed from this board.',save:async()=>{await run(taskPath(task.id),'DELETE');setSelected('')}})}>Delete</Button></div></div>}
      <Watchers path={taskPath(task.id)} members={members} userId={userId} role={role} run={run}/>
      <section className="section-block"><h3>Task history</h3><History local key={task.id} path={taskPath(task.id)+'/activity-logs'}/></section>
      {edit&&<AiPanel mode="breakdown" key={task.id} path={taskPath(task.id)+'/ai/breakdown'} onPick={seed=>openForm(task.columnId,undefined,seed)}/>}
    </>}</div></Drawer>
    <Drawer open={!!columnSettings} anchor="right" onClose={()=>setColumnSettings(undefined)}>{columnSettings&&<div role="dialog" aria-label="Column settings" className="drawer"><div className="drawer-header"><div><span className="eyebrow">COLUMN SETTINGS</span><h2>{columnSettings.name}</h2></div><IconButton aria-label="Close column settings" onClick={()=>setColumnSettings(undefined)}><X size={20}/></IconButton></div><div className="actions"><Button onClick={()=>columnForm(columnSettings)}>Edit column</Button><Button disabled={columns[0]?.id===columnSettings.id} onClick={()=>reorder(columnSettings,-1)}>Move left</Button><Button disabled={columns.at(-1)?.id===columnSettings.id} onClick={()=>reorder(columnSettings,1)}>Move right</Button><Button color="error" onClick={()=>setConfirm({title:'Delete column?',detail:'Move its tasks first. The board must keep a column in each category.',save:async()=>{await run(path+'/columns/'+columnSettings.id,'DELETE');setColumnSettings(undefined)}})}>Delete column</Button></div></div>}</Drawer>
    {ai&&<Drawer open anchor="right" onClose={()=>setAi(false)}><div className="drawer"><div className="drawer-header"><h2>Draft with AI</h2><IconButton aria-label="Close AI draft" onClick={()=>setAi(false)}><X size={20}/></IconButton></div><AiPanel mode="draft" path={path+'/ai/task-draft'} onPick={seed=>{setAi(false);openForm(columns[0]?.id??'',undefined,seed)}}/></div></Drawer>}
    {modal&&<FormDialog title={modal.title} fields={modal.fields} onSave={modal.save} onClose={()=>setModal(undefined)}/>}
    {confirm&&<Confirm title={confirm.title} detail={confirm.detail} onConfirm={confirm.save} onClose={()=>setConfirm(undefined)}/>}
  </>
}
function Filter({label,value,options,change}:{label:string;value?:string;options:[string,string][];change:(value:string)=>void}){
  return <TextField label={label} size="small" select value={value??''} onChange={e=>change(e.target.value)} slotProps={{inputLabel:{shrink:true},select:{displayEmpty:true}}}>{opt('Any',options).map(([id,label])=><MenuItem key={id} value={id}>{label}</MenuItem>)}</TextField>
}
function localDate(iso:string){const d=new Date(iso);return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
function Watchers({path,members,userId,role,run}:{path:string;members:Member[];userId:string;role:Role;run:Run}){
 const watchers=useApi<Named[]>(path+'/watchers');const [choice,setChoice]=useState('');
 const list=watchers.data??[];const watching=list.some(x=>x.id===userId);
 const change=(id:string,method:string)=>act(run(path+'/watchers/'+id,method));
 return <section className="section-block"><h3>Watchers</h3><ErrorText error={watchers.error}/><div className="actions"><Button disabled={!watchers.data} onClick={()=>change(userId,watching?'DELETE':'PUT')}>{watching?'Stop watching':'Watch task'}</Button>{role!=='VIEWER'&&<><TextField select size="small" label="Add watcher" value={choice} onChange={e=>setChoice(e.target.value)} sx={{minWidth:130}}><MenuItem value="">Select teammate</MenuItem>{members.filter(m=>!list.some(w=>w.id===m.user.id)).map(m=><MenuItem value={m.user.id} key={m.id}>{m.user.name}</MenuItem>)}</TextField><Button disabled={!choice} onClick={()=>{change(choice,'PUT');setChoice('')}}>Add</Button></>}</div>
 <ul className="rows">{list.map(item=><li key={item.id}><span className="watcher-item"><span className="avatar">{initials(item.name)}</span>{item.name}</span>{(role==='OWNER'||role==='ADMIN')&&item.id!==userId&&<Button size="small" onClick={()=>change(item.id,'DELETE')}>Remove</Button>}</li>)}</ul></section>
}
