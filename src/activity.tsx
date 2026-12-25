import { useInfiniteQuery } from '@tanstack/react-query';
import { Button } from '@mui/material';
import { ArrowRight, CheckCircle2, Eye, Pencil, Plus, RotateCcw, Trash2, UserRound, Archive } from 'lucide';
import { api, human, type Page } from './api';
import { ErrorText } from './ui';

export type Event={id:string;action:string;entityId:string;boardId?:string;createdAt:string;actor?:{name:string};metadata?:Record<string,unknown>};
const text=(value:unknown)=>typeof value==='string'?value:'';
const quote=(value:string)=>value?'“'+value+'”':'';
const record=(v:unknown):Record<string,unknown>=>v && typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
function display(field:string,value:unknown){
  if(value==null||value==='')return 'None';
  if(field==='estimatedHours')return String(value)+' h';
  if(field==='dueDate')return new Date(String(value)).toLocaleString();
  if(field==='priority'||field==='category')return human(String(value));
  return String(value);
}
function describe(e:Event,local:boolean):[typeof Pencil,string,string?]{
  const m=e.metadata??{};
  const changes=record(m.changes);
  const rename=record(changes.name);
  const name=quote(text(m.name)||text(rename.new));
  const title=text(m.taskTitle)||text(m.title);
  const task=local?"this task":[text(m.taskKey),quote(title)].filter(Boolean).join(' ')||'task '+e.entityId.slice(0,8);
  const member=text(m.memberName)||'a member';
  const watcher=text(m.watcherName)||'a teammate';
  const from=text(m.previousColumnName),to=text(m.newColumnName);
  const route=from&&to?from+' → '+to:to?'To '+to:'';
  const details=Object.entries(changes).flatMap(([field,change])=>{
    if(field.endsWith('Id')||(field==='name'&&rename.old!=null&&rename.new!=null))return [];
    const pair=record(change);
    if(field==='description')return [pair.new==null?'Cleared description':'Updated description'];
    const label=field==='estimatedHours'?'Estimate':field==='dueDate'?'Due date':human(field);
    return [label+' · '+display(field,pair.old)+' → '+display(field,pair.new)];
  }).join(' · ');
  const role=human(text(m.role));
  switch(e.action){
    case 'WORKSPACE_UPDATED':return [Pencil,m.oldName&&m.newName?'renamed the workspace from '+quote(text(m.oldName))+' to '+quote(text(m.newName)):'updated the workspace'];
    case 'MEMBER_ADDED':return [UserRound,'added '+member+(role?' as '+role:'')];
    case 'MEMBER_REMOVED':return [UserRound,'removed '+member+' from the workspace'];
    case 'MEMBER_ROLE_CHANGED':return [UserRound,'changed the role of '+member,[m.oldRole,m.newRole].filter(Boolean).map(v=>human(String(v))).join(' → ')];
    case 'TASK_CREATED':return [Plus,'created '+task,to?'In '+to:''];
    case 'TASK_UPDATED':return [Pencil,'updated '+task,details];
    case 'TASK_DELETED':return [Trash2,'deleted '+task];
    case 'TASK_MOVED':
      if(m.transition==='COMPLETED')return [CheckCircle2,'completed '+task,route];
      if(m.transition==='REOPENED')return [RotateCcw,'reopened '+task,route];
      return [ArrowRight,'moved '+task,route];
    case 'WATCHER_ADDED':return [Eye,'added '+watcher+' as a watcher on '+task];
    case 'WATCHER_REMOVED':return [Eye,'removed '+watcher+' as a watcher from '+task];
    case 'TASK_ASSIGNED':return [UserRound,'assigned '+task+' to '+(text(m.newAssigneeName)||'a teammate'),m.previousAssigneeName?'Previously assigned to '+text(m.previousAssigneeName):''];
    case 'TASK_UNASSIGNED':return [UserRound,'unassigned '+task+(m.previousAssigneeName?' from '+text(m.previousAssigneeName):''),human(text(m.reason))];
    case 'BOARD_ARCHIVED':return [Archive,'archived board '+name];
    case 'BOARD_RESTORED':return [RotateCcw,'restored board '+name];
    default:{
      const entity=e.action.startsWith('COLUMN')?'column':e.action.startsWith('BOARD')?'board':human(e.action.split('_')[0]||'item').toLowerCase();
      if(e.action.endsWith('_CREATED'))return [Plus,'created '+entity+' '+name];
      if(e.action.endsWith('_DELETED'))return [Trash2,'deleted '+entity+' '+name];
      if(rename.old&&rename.new)return [Pencil,'renamed '+entity+' from '+quote(text(rename.old))+' to '+name,details];
      return [Pencil,'updated '+entity+' '+name,details];
    }
  }
}
function Entry({event,local}:{event:Event;local:boolean}){
  const [Icon,message,detail]=describe(event,local);
  return <li>
    <span className={'event-icon '+text(event.metadata?.transition)}><Icon size={16} aria-hidden/></span>
    <div><strong>{text(event.metadata?.actorName)||event.actor?.name||'Unknown user'}</strong> {message}
      {detail&&<p>{detail}</p>}
    </div>
    <time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'})}</time>
  </li>
}
export function History({path,local=false}:{path:string;local?:boolean}){
  const feed=useInfiniteQuery({
    queryKey:['activity',path],
    initialPageParam:'',
    queryFn:({pageParam})=>api<Page<Event>>(path+'?limit=20'+(pageParam?'&cursor='+encodeURIComponent(pageParam):'')),
    getNextPageParam:page=>page.pageInfo?.nextCursor||undefined,
  });
  const items=feed.data?.pages.flatMap(page=>page.items)??[];
  return <div className="history-block">
    <ErrorText error={feed.error}/>
    {feed.isLoading&&<p role="status">Loading activity…</p>}
    {feed.isSuccess&&!items.length&&<p>No activity yet.</p>}
    <ul className="timeline">{items.map(event=><Entry local={local} key={event.id} event={event}/>)}</ul>
    {feed.hasNextPage&&<Button size="small" disabled={feed.isFetching} onClick={()=>void feed.fetchNextPage()}>{feed.isFetchingNextPage?'Loading…':'Load earlier activity'}</Button>}
  </div>
}
