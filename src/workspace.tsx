import { lazy,Suspense,useEffect,useState } from 'react';
import { Button, Chip, IconButton, MenuItem, Snackbar, Alert, TextField } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, ChartNoAxesColumnIncreasing, Columns3, FileText, History as HistoryIcon, LogOut, Plus, Settings, Archive, LayoutGrid, Users, Tags, ShieldCheck } from 'lucide';
import { io } from 'socket.io-client';
import { api,base,human,initials,useApi,type Board,type Label,type Member,type Page,type User,type Workspace } from './api';
import { WorkspaceDialog } from './WorkspaceDialog';
import { Brand } from './landing';
import { Kanban } from './kanban';
import { Insights, WorkspaceTaskResults } from './insights';
import { BoardSummaryButton } from './board-summary';
import { Standups } from './standups';
import { UsersRound } from 'lucide';
const Notes=lazy(()=>import('./notes').then(module=>({default:module.Notes})));
import { act,Confirm,Empty,ErrorText,FormDialog,History,type Event,type Field,type Run } from './ui';

type Tab='board'|'notes'|'analytics'|'activity'|'settings'|'workspace analytics'|'workspace tasks'|'notifications'|'archive'|'standups'|'board standup';
type Dialog={title:string;fields:Field[];save:(v:Record<string,string>)=>Promise<unknown>};
type Danger={title:string;detail:string;save:()=>Promise<unknown>};
import { Notifications, type Notice } from './notifications';
import './inbox-settings.css';
const roleNames=['ADMIN','MEMBER','VIEWER'];
const routes:{key:Tab;label:string;icon:typeof Columns3}[]=[
 {key:'board',label:'Board',icon:Columns3},{key:'notes',label:'Notes',icon:FileText},
 {key:'analytics',label:'Analytics',icon:ChartNoAxesColumnIncreasing},{key:'activity',label:'Activity',icon:HistoryIcon},
 {key:'board standup',label:'Standup',icon:UsersRound},
];
const wsRoute=(id:string)=>'/workspaces/'+id;
const boardRoute=(id:string,board:string)=>wsRoute(id)+'/boards/'+board;

export function WorkspaceApp({user,onLogout}:{user:User;onLogout:()=>void}){
 const cache=useQueryClient();
 const storage='taskflow:last:'+user.id;
 const [selection,setSelection]=useState(()=>{try {return JSON.parse(localStorage.getItem(storage)??'{}') as {workspace?:string;board?:string}}catch{return {}}});
 const [tab,setTab]=useState<Tab>('board');
 const [openMatch,setOpenMatch]=useState(false);
 const [filters,setFilters]=useState<Record<string,string>>({});
 const [analyticsLabel,setAnalyticsLabel]=useState('Tasks');
 const [error,setError]=useState('');
 const [dialog,setDialog]=useState<Dialog>();
 const [danger,setDanger]=useState<Danger>();
 const list=useApi<{workspaces:Workspace[]}>('/workspaces');
 const spaces=list.data?.workspaces??[];
 const workspace=spaces.find(x=>x.id===selection.workspace)??spaces[0];
 const ws=workspace?wsRoute(workspace.id):undefined;
 const boardsQuery=useApi<{boards:Board[]}>(ws&&ws+'/boards');
 const boards=boardsQuery.data?.boards??[];
 const board=boards.find(b=>b.id===selection.board);
 const path=workspace&&board?boardRoute(workspace.id,board.id):undefined;
 const members=useApi<{members:Member[]}>(ws&&ws+'/members');
 const labels=useApi<Label[]>(ws&&ws+'/labels');
 const unread=useApi<{unreadCount:number}>('/notifications/unread-count');
 const manager=workspace?.role==='OWNER'||workspace?.role==='ADMIN';
 const owner=workspace?.role==='OWNER';
 const run:Run=async <T,>(url:string,method:string,body?:unknown)=>{
   setError('');
   try{const result=await api<T>(url,method,body);await cache.invalidateQueries();return result}
   catch(e){setError((e as Error).message);throw e}
 };
 const [arrival,setArrival]=useState<{id:string;opened:()=>void}>();
 async function openSummaryTask(boardPath:string,id:string){
   await api(boardPath+'/tasks/'+id);
   setArrival({id,opened:()=>setArrival(undefined)});
   setOpenMatch(false);
   setFilters({});
   setTab('board');
 }
 function openNotice(n:Notice){
   if(n.type==='STANDUP_REMINDER'){
     select(n.workspaceId);
     setTab('standups');
     if(!n.isRead)act(run('/notifications/'+n.id+'/read','PATCH'));
     return;
   }
   const task=n.task!;
   select(n.workspaceId,task.boardId);
   setArrival({id:task.id,opened:()=>{
     setArrival(undefined);
     if(!n.isRead)act(run('/notifications/'+n.id+'/read','PATCH'));
   }});
 }
 function select(id?:string,b?:string){setArrival(undefined);const next={workspace:id,board:b};setSelection(next);localStorage.setItem(storage,JSON.stringify(next));setOpenMatch(false);setFilters({});setTab('board')}
 const wsId=workspace?.id;const boardId=board?.id;
 useEffect(()=>{
   const socket=io(base||location.origin,{withCredentials:true});
   const refresh=()=>{void cache.invalidateQueries()};
   socket.on('connect',()=>{
     if(wsId) socket.emit('workspace:join',{workspaceId:wsId});
     if(wsId&&boardId) socket.emit('board:join',{workspaceId:wsId,boardId});
     refresh();
   });
   socket.onAny(refresh);
   return ()=>{socket.disconnect()};
 },[cache,wsId,boardId]);
 async function logout(){await run('/auth/logout','POST');cache.clear();onLogout()}
 const [creating,setCreating]=useState(false);
 function newWorkspace(){setCreating(true)}
 function boardForm(current?:Board){
   if(!ws||!workspace)return;
   setDialog({title:current?'Edit board':'Create board',fields:[{key:'name',label:'Board name',required:true,value:current?.name,maxLength:80},{key:'description',label:'Description',multiline:true,value:current?.description,maxLength:500}],save:async v=>{
     const result=await run<{board:Board}>(ws+'/boards'+(current?'/'+current.id:''),current?'PATCH':'POST',v);select(workspace.id,result.board.id);
   }})
 }
 const currentTitle=tab==='workspace tasks'?'Workspace tasks':tab==='standups'?'Standups':tab==='notifications'?'Notifications':tab==='settings'?'Workspace settings':tab==='archive'?'Archived boards':tab==='workspace analytics'?'Workspace analytics':board?.name||'Boards';
 const currentSubtitle=tab==='workspace tasks'?'Matching tasks across active boards.':tab==='standups'?'Daily updates, completed work, blockers, and reviewed recaps.':tab==='notifications'?'Track assignments and updates across your workspaces.':tab==='settings'?'Manage workspace details, teammates, labels, and history.':tab==='archive'?'Restore archived boards or permanently remove them.':tab==='workspace analytics'?'Progress, workload, and estimation across active boards.':board?.description&&routes.some(r=>r.key===tab)?board.description:!board&&workspace&&tab==='board'?'Open a board to manage tasks, notes, and analytics.':undefined;
 return <div className="app-shell">
   <aside className="sidebar"><Brand/>
     <div className="workspace-switch"><label htmlFor="workspace-selector">WORKSPACE</label><TextField id="workspace-selector" size="small" select value={workspace?.id??''} onChange={e=>select(e.target.value)} slotProps={{select:{displayEmpty:true}}}>
       {!spaces.length&&<MenuItem value="">Select workspace</MenuItem>}{spaces.map(s=><MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>)}
     </TextField><Button startIcon={<Plus size={15}/>} onClick={newWorkspace}>New workspace</Button></div>
     {workspace&&<><div className="side-heading"><span>BOARDS</span>{manager&&<IconButton size="small" aria-label="Create board" onClick={()=>boardForm()}><Plus size={17}/></IconButton>}</div>
     <button className={'side-link '+(!board&&tab==='board'?'active':'')} aria-current={!board&&tab==='board'?'page':undefined} onClick={()=>select(workspace.id)}><LayoutGrid size={17}/> All boards</button>
     {boards.map(b=><button key={b.id} className={'side-link '+(board?.id===b.id&&routes.some(r=>r.key===tab)?'active':'')} aria-current={board?.id===b.id&&routes.some(r=>r.key===tab)?'page':undefined} onClick={()=>select(workspace.id,b.id)}><Columns3 size={17}/>{b.name}</button>)}
     <div className="side-heading separated">WORKSPACE TOOLS</div>
     <button className={'side-link '+(tab==='standups'?'active':'')} aria-current={tab==='standups'?'page':undefined} onClick={()=>setTab('standups')}><UsersRound size={17}/> Standups</button>
     <button className={'side-link '+(tab==='workspace analytics'||tab==='workspace tasks'?'active':'')} aria-current={tab==='workspace analytics'||tab==='workspace tasks'?'page':undefined} onClick={()=>setTab('workspace analytics')}><ChartNoAxesColumnIncreasing size={17}/> Analytics</button>
     <button className={'side-link '+(tab==='settings'?'active':'')} aria-current={tab==='settings'?'page':undefined} onClick={()=>setTab('settings')}><Settings size={17}/> Settings</button>
     {manager&&<button className={'side-link '+(tab==='archive'?'active':'')} aria-current={tab==='archive'?'page':undefined} onClick={()=>setTab('archive')}><Archive size={17}/> Archived boards</button>}</>}
     <div className="sidebar-user"><span className="avatar">{initials(user.name)}</span><div><strong>{user.name}</strong><small>{workspace?human(workspace.role):'Signed in'}</small></div><IconButton aria-label="Log out" onClick={()=>act(logout())}><LogOut size={17}/></IconButton></div>
   </aside>
   <Snackbar open={!!error} autoHideDuration={6000} anchorOrigin={{vertical:'bottom',horizontal:'right'}} onClose={()=>setError('')}><Alert severity="error" onClose={()=>setError('')}>{error}</Alert></Snackbar>
   <main className="app-main">
     <header className="app-top"><div className="breadcrumb" title={(workspace?.name??'AI Task Flow')+' / '+currentTitle}>{workspace?.name??'AI Task Flow'} <span>/</span> {currentTitle}</div><Button className="top-notify" aria-label={unread.data?.unreadCount?'Notifications ('+unread.data.unreadCount+' unread)':'Notifications'} startIcon={<Bell size={17}/>} onClick={()=>setTab('notifications')}>Notifications{unread.data?.unreadCount?<span key={unread.data.unreadCount} className="nav-badge">{unread.data.unreadCount}</span>:null}</Button></header>
     <div className="app-body"><ErrorText error={list.error||boardsQuery.error||members.error||labels.error}/>
     {list.isLoading?<p role="status">Loading workspaces…</p>:<>
       <div className="page-heading"><div><h1>{currentTitle}</h1>{currentSubtitle&&<p>{currentSubtitle}</p>}</div>
       {board&&path&&(tab==='board'||tab==='analytics')&&<div className="actions">
         <BoardSummaryButton key={path} path={path} onTask={id=>openSummaryTask(path,id)}/>
         {manager&&tab==='board'&&<>
           <Button size="small" variant="outlined" onClick={()=>boardForm(board)}>Edit board</Button>
           <Button size="small" variant="outlined" startIcon={<Archive size={15}/>} onClick={()=>setDanger({title:'Archive board?',detail:'The board will leave the active board list. You can restore it from Archived boards.',save:async()=>{await run(path+'/archive','PATCH');select(workspace.id)}})}>Archive</Button>
         </>}
       </div>}</div>
       {path&&routes.some(r=>r.key===tab)&&<nav className="tabs" aria-label="Board navigation">{routes.map(({key,label,icon:Icon})=><button key={key} className={tab===key?'selected':''} aria-current={tab===key?'true':undefined} onClick={()=>setTab(key)}><Icon size={17}/>{label}</button>)}</nav>}
       {tab==='notifications'?<Notifications onOpen={openNotice} run={run} unreadCount={unread.data?.unreadCount}/>:!workspace||!ws?
         <Empty title="Create your first workspace" icon={<LayoutGrid size={28}/>}><p>Bring your boards, tasks, and teammates together.</p><Button variant="contained" onClick={newWorkspace}>Create workspace</Button></Empty>:
         tab==='settings'?<SettingsPanel workspace={workspace} user={user} members={members.data?.members??[]} labels={labels.data??[]} run={run} setDialog={setDialog} setDanger={setDanger} onDeleted={()=>select()}/>:
         tab==='standups'||tab==='board standup'?<Standups key={ws+tab+boardId} path={ws} initialBoard={tab==='board standup'?boardId:undefined}
           userId={user.id} boards={boards} members={members.data?.members??[]} manage={manager} viewer={workspace.role==='VIEWER'}
           openTask={(target,id)=>{select(workspace.id,target);setArrival({id,opened:()=>setArrival(undefined)})}}/>:
         tab==='workspace analytics'?<Insights key={ws} path={ws} onBoard={id=>select(workspace.id,id)}
           onFilter={(next,_openSingle,label)=>{setFilters(next);setAnalyticsLabel(label??'Tasks');setTab('workspace tasks')}}/>:
         tab==='workspace tasks'?<WorkspaceTaskResults path={ws} boards={boards} filters={filters} label={analyticsLabel}
           onBack={()=>setTab('workspace analytics')}
           onBoard={id=>{select(workspace.id,id);setFilters(filters)}}
           onTask={(id,taskId)=>{select(workspace.id,id);setFilters(filters);setArrival({id:taskId,opened:()=>setArrival(undefined)})}}/>:
         tab==='archive'?<ArchivePanel key={ws} path={ws} owner={owner} run={run} setDanger={setDanger} onRestore={id=>select(workspace.id,id)}/>:
         !path?<div className="boards-overview">{boardsQuery.isLoading?<p role="status">Loading boards…</p>:boards.map(b=><button className="board-tile" key={b.id} onClick={()=>select(workspace.id,b.id)}><Columns3 size={22}/><h3>{b.name}</h3><p>{b.description||'Open Kanban board'}</p></button>)}
           {manager&&<button className="board-tile add-board" onClick={()=>boardForm()}><Plus size={23}/><h3>Create board</h3><p>Start organizing work</p></button>}
           {!manager&&!boards.length&&!boardsQuery.isLoading&&<Empty title="No active boards" icon={<Columns3 size={26}/>}><p>Ask a workspace Admin or Owner to create a board.</p></Empty>}</div>:
         tab==='notes'?<Suspense fallback={<p role="status">Loading notes…</p>}><Notes key={path} path={path}/></Suspense>:
         tab==='analytics'?<Insights key={path} path={path} board
           onFilter={(next,openSingle=false)=>{setOpenMatch(openSingle);setFilters(next);setTab('board')}}/>:
         tab==='activity'?<section className="panel"><h2>Board activity</h2><History key={path} path={path+'/activity-logs'}/></section>:
         <Kanban arrival={arrival} openMatch={openMatch} consumeMatch={()=>setOpenMatch(false)} key={path} path={path} workspacePath={ws} role={workspace.role} userId={user.id} members={members.data?.members??[]} labels={labels.data??[]} run={run} filters={filters} setFilters={setFilters}/>}
     </>}</div>
   </main>
   {creating&&<WorkspaceDialog onClose={()=>setCreating(false)} save={async values=>{
     const result=await run<{workspace:Workspace}>('/workspaces','POST',values);
     select(result.workspace.id);
   }}/>}
   {dialog&&<FormDialog title={dialog.title} fields={dialog.fields} onSave={dialog.save} onClose={()=>setDialog(undefined)}/>}
   {danger&&<Confirm title={danger.title} detail={danger.detail} onConfirm={danger.save} onClose={()=>setDanger(undefined)}/>}
 </div>
}
function SettingsPanel({workspace,user,members,labels,run,setDialog,setDanger,onDeleted}:{workspace:Workspace;user:User;members:Member[];labels:Label[];run:Run;setDialog:(d:Dialog)=>void;setDanger:(d:Danger)=>void;onDeleted:()=>void}){
 const path=wsRoute(workspace.id);
 const owner=workspace.role==='OWNER';const manager=owner||workspace.role==='ADMIN';
 const allowed:[string,string][]=roleNames.filter(r=>owner||r!=='ADMIN').map(r=>[r,human(r)]);
 function labelForm(label?:Label){
   setDialog({title:label?'Edit label':'Create label',fields:[{key:'name',label:'Label name',required:true,value:label?.name,maxLength:50},{key:'color',label:'Color',type:'color',value:label?.color??'#5345cd'}],save:v=>run(path+'/labels'+(label?'/'+label.id:''),label?'PATCH':'POST',v)})
 }
 return <div className="insights settings-view">
 <section className="panel space-profile">
 <span className="space-monogram">{initials(workspace.name)}</span>
 <div><h2>{workspace.name}</h2><div className="space-meta"><ShieldCheck size={16}/> {human(workspace.role)} <span>Task prefix · {workspace.taskPrefix}</span></div></div>
 {(manager||owner)&&<div className="actions panel-actions">{manager&&<Button variant="outlined" size="small" onClick={()=>setDialog({title:'Rename workspace',fields:[{key:'name',label:'Name',required:true,value:workspace.name,maxLength:80}],save:v=>run(path,'PATCH',v)})}>Rename workspace</Button>}
 {owner&&<Button color="error" variant="outlined" size="small" onClick={()=>setDanger({title:'Delete workspace?',detail:'This permanently removes boards, tasks, notes, and workspace history.',save:async()=>{await run(path,'DELETE');onDeleted()}})}>Delete workspace</Button>}</div>}</section>
 <section className="panel"><div className="panel-header"><h2><Users size={19}/>Members <span className="count-pill">{members.length}</span></h2>{manager&&<Button size="small" variant="contained" startIcon={<Plus size={15}/>} onClick={()=>setDialog({title:'Add a teammate',fields:[{key:'email',label:'Registered email',type:'email',required:true},{key:'role',label:'Role',options:allowed,value:'MEMBER'}],save:v=>run(path+'/members','POST',v)})}>Add member</Button>}</div>
 <ul className="rows">{members.map(m=>{
   const editable=manager&&m.user.id!==user.id&&m.role!=='OWNER'&&(owner||m.role!=='ADMIN');
   const memberPath=path+'/members/'+m.id;
   return <li key={m.id}><div className="member-info"><span className="avatar">{initials(m.user.name)}</span><div><strong>{m.user.name}</strong>{m.user.id===user.id&&<small className="count-pill">You</small>}<p>{m.user.email}</p></div></div><div className="actions">{editable?<TextField size="small" select label="Role" value={m.role} sx={{minWidth:112}} onChange={e=>act(run(memberPath+'/role','PATCH',{role:e.target.value}))}>{allowed.map(([id,label])=><MenuItem key={id} value={id}>{label}</MenuItem>)}</TextField>:<Chip label={human(m.role)} size="small"/>}
   {owner&&m.user.id!==user.id&&<Button size="small" onClick={()=>setDanger({title:'Transfer ownership?',detail:m.user.name+' will become the workspace Owner.',save:()=>run(path+'/ownership','PATCH',{memberId:m.id})})}>Transfer ownership</Button>}
   {editable&&<Button size="small" color="error" onClick={()=>setDanger({title:'Remove member?',detail:m.user.name+' will lose access to this workspace.',save:()=>run(memberPath,'DELETE')})}>Remove</Button>}</div></li>
 })}</ul></section>
 <section className="panel"><div className="panel-header"><h2><Tags size={19}/>Labels <span className="count-pill">{labels.length}</span></h2>{manager&&<Button size="small" variant="outlined" startIcon={<Plus size={15}/>} onClick={()=>labelForm()}>Create label</Button>}</div><ul className="rows">{labels.map(label=><li key={label.id}><span className="task-label"><i style={{background:label.color}}/>{label.name}</span>{manager&&<div className="actions"><Button size="small" onClick={()=>labelForm(label)}>Edit</Button><Button size="small" color="error" onClick={()=>setDanger({title:'Delete label?',detail:'Tasks will be kept and this label will be cleared from them.',save:()=>run(path+'/labels/'+label.id,'DELETE')})}>Delete</Button></div>}</li>)}</ul>{!labels.length&&<p className="muted">No labels yet. Create labels to categorize tasks across boards.</p>}</section>
 <section className="panel"><h2><HistoryIcon size={19}/> Workspace activity</h2><History key={path} path={path+'/activity-logs'}/></section>
 </div>
}
function ArchivePanel({path,owner,run,setDanger,onRestore}:{path:string;owner:boolean;run:Run;setDanger:(d:Danger)=>void;onRestore:(id:string)=>void}){
 const cache=useQueryClient();const active=useApi<{boards:Board[]}>(path+'/boards');
 const query=useApi<Page<Event>>(path+'/activity-logs?limit=100');
 const [older,setOlder]=useState<Event[]>([]);const [cursor,setCursor]=useState<string|null>();
 const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [acting,setActing]=useState('');
 const seen=new Set(active.data?.boards.map(b=>b.id));
 const archived:Board[]=[];
 for(const e of [...(query.data?.items??[]),...older]){
   if(!['BOARD_ARCHIVED','BOARD_RESTORED','BOARD_DELETED','BOARD_CREATED'].includes(e.action)||seen.has(e.entityId))continue;
   seen.add(e.entityId);
   if(e.action==='BOARD_ARCHIVED')archived.push({id:e.entityId,name:String(e.metadata?.name??'Archived board')})
 }
 const next=cursor===undefined?query.data?.pageInfo?.nextCursor:cursor;
 async function load(){if(!next)return;setBusy(true);setError('');try{const data=await api<Page<Event>>(path+'/activity-logs?limit=100&cursor='+encodeURIComponent(next));setOlder(xs=>[...xs,...data.items]);setCursor(data.pageInfo?.nextCursor??null)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <section className="panel"><ErrorText error={error||query.error||active.error}/>{query.isLoading?<p role="status" className="muted">Loading archive…</p>:!archived.length?<Empty title="No archived boards" icon={<Archive size={26}/>}><p>No archived boards were found in the loaded activity.</p>{next&&<Button size="small" variant="outlined" disabled={busy} onClick={()=>void load()}>{busy?'Searching…':'Look further back'}</Button>}</Empty>:<><ul className="rows">{archived.map(b=><li key={b.id}><strong>{b.name}</strong><div className="actions"><Button size="small" variant="outlined" disabled={!!acting} onClick={()=>{setActing(b.id);act(run(path+'/boards/'+b.id+'/restore','PATCH').then(()=>onRestore(b.id)).finally(()=>setActing('')))}}>Restore</Button>{owner&&<Button size="small" color="error" disabled={!!acting} onClick={()=>setDanger({title:'Permanently delete board?',detail:'Tasks and notes on this board will be permanently deleted.',save:async()=>{setActing(b.id);try{await run(path+'/boards/'+b.id,'DELETE');setOlder(xs=>xs.filter(e=>e.entityId!==b.id));void cache.invalidateQueries()}finally{setActing('')}}})}>Delete</Button>}</div></li>)}</ul>{next&&<Button size="small" disabled={busy} onClick={()=>void load()}>{busy?'Searching…':'Look further back'}</Button>}</>}</section>
}
