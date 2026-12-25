import {useEffect,useRef,useState} from 'react';
import {Button,Tab,Tabs} from '@mui/material';
import {useInfiniteQuery,useQueryClient} from '@tanstack/react-query';
import {Bell,Eye,UserPlus,UserMinus} from 'lucide';
import {api,initials,type Board,type Page,type Task,type Workspace} from './api';
import {act,Empty,ErrorText,type Run} from './ui';

export type Notice={
  id:string;title:string;message:string;isRead:boolean;createdAt:string;type:string;
  actor?:{name:string};workspaceId:string;workspace:{name:string};entityType?:string;
  task?:Pick<Task,'id'|'taskKey'|'title'>&{boardId:string};
};

function relative(date:Date,now:number){
  const minutes=Math.max(0,Math.floor((now-date.getTime())/60000));
  if(!minutes)return 'Just now';
  const fmt=new Intl.RelativeTimeFormat('en',{numeric:'auto'});
  if(minutes<60)return fmt.format(-minutes,'minute');
  if(minutes<1440)return fmt.format(-Math.floor(minutes/60),'hour');
  return fmt.format(-Math.floor(minutes/1440),'day');
}

export function Notifications({run,unreadCount,onOpen}:{
  run:Run;unreadCount?:number;onOpen:(n:Notice)=>void
}){
  const cache=useQueryClient();
  const [unread,setUnread]=useState(false);
  const [opening,setOpening]=useState('');
  const [error,setError]=useState('');
  const [now,setNow]=useState(Date.now);
  const mounted=useRef(false);
  useEffect(()=>{
    mounted.current=true;
    const timer=setInterval(()=>setNow(Date.now()),60000);
    return ()=>{mounted.current=false;clearInterval(timer)};
  },[]);
  const feed=useInfiniteQuery({
    queryKey:['notifications',unread],initialPageParam:'',
    queryFn:({pageParam})=>{
      const params=new URLSearchParams();
      if(unread)params.set('isRead','false');
      if(pageParam)params.set('cursor',pageParam);
      return api<Page<Notice> & {totalCount?:number}>('/notifications?'+params);
    },
    getNextPageParam:p=>p.pageInfo?.nextCursor||undefined,
  });
  const total=feed.data?.pages[0]?.totalCount;
  const items=feed.data?.pages.flatMap(p=>p.items)??[];
  async function open(n:Notice){
    if(opening)return;
    const isStandup=n.type==='STANDUP_REMINDER';
    if(!isStandup&&!n.task)return;
    setOpening(n.id);setError('');
    const ws='/workspaces/'+n.workspaceId;
    // Recheck access before switching workspaces, even when this board is cached.
    const fresh=<T,>(path:string)=>cache.fetchQuery({queryKey:[path],queryFn:()=>api<T>(path),staleTime:0,retry:false});
    try{
      if(isStandup){
        const spaces=await fresh<{workspaces:Workspace[]}>('/workspaces');
        if(!spaces.workspaces.some(w=>w.id===n.workspaceId))throw Error('Unavailable');
        if(mounted.current)onOpen(n);
        return;
      }
      const board=ws+'/boards/'+n.task!.boardId;
      const [spaces,boards,tasks]=await Promise.all([
        fresh<{workspaces:Workspace[]}>('/workspaces'),fresh<{boards:Board[]}>(ws+'/boards'),fresh<Task[]>(board+'/tasks')
      ]);
      if(!spaces.workspaces.some(w=>w.id===n.workspaceId)||!boards.boards.some(b=>b.id===n.task?.boardId&&!b.archivedAt)||!tasks.some(t=>t.id===n.task?.id))
        throw Error('Unavailable');
      if(mounted.current)onOpen(n);
    }catch{
      setError(isStandup?'Could not open this standup. Check your connection or workspace access and try again.':'Could not open this task. Check your connection or workspace access and try again.');
    }finally{setOpening('')}
  }
  return <section className="panel inbox">
    <div className="panel-header">
      <Tabs value={unread?1:0} onChange={(_,i)=>{setUnread(i===1);setError('')}} aria-label="Notification filters">
        <Tab label={total==null?'All':'All ('+total+')'}/><Tab label={'Unread'+(unreadCount==null?'':' ('+unreadCount+')')}/>
      </Tabs>
      <Button size="small" variant="outlined" disabled={!unreadCount} onClick={()=>act(run('/notifications/read-all','PATCH'))}>Mark all read</Button>
    </div>
    <ErrorText error={error||feed.error}/>
    {feed.isLoading&&<p role="status">Loading notifications…</p>}
    {feed.isSuccess&&!items.length&&<Empty title={unread?'All caught up':'No notifications yet'} icon={<Bell size={26}/>}><p>{unread?'You have no unread notifications.':'Task assignments and updates will appear here.'}</p></Empty>}
    <ul className="rows">{items.map(n=>{
      const Icon=n.type==='TASK_ASSIGNED'?UserPlus:n.type==='TASK_UNASSIGNED'?UserMinus:n.type==='TASK_WATCHED_UPDATE'?Eye:Bell;
      const date=new Date(n.createdAt);
      const actor=n.actor?.name;
      const summary=n.type==='TASK_ASSIGNED'?'assigned you a task':n.type==='TASK_UNASSIGNED'?'unassigned you from a task':'';
      const body=<>
        <span className="avatar" aria-hidden>{initials(actor)}</span>
        <span className="notice-copy">
          <strong>{!n.isRead&&<i className="unread-dot" aria-label="Unread"/>}{actor&&summary?actor+' '+summary:[actor,n.title].filter(Boolean).join(' · ')}</strong>
          <span>{n.task?<><b>{n.task.taskKey}</b> · {n.task.title}</>:n.message}</span>
          <small><Icon size={14} aria-hidden/> {n.workspace.name} · <time dateTime={n.createdAt} title={date.toLocaleString()} aria-label={date.toLocaleString()}>{relative(date,now)}</time></small>
          {opening===n.id&&<small role="status">{n.type==='STANDUP_REMINDER'?'Opening standup…':'Opening task…'}</small>}
          {!n.task&&n.entityType==='TASK'&&<small>Task unavailable</small>}
        </span>
      </>;
      return <li key={n.id} className={n.isRead?'':'notice-unread'}>
        {n.type==='STANDUP_REMINDER'||n.task?<button type="button" className="notice-body" disabled={!!opening} onClick={()=>void open(n)}>{body}</button>:<div className="notice-body">{body}</div>}
        <div className="actions">
          {!n.isRead&&<Button size="small" onClick={()=>act(run('/notifications/'+n.id+'/read','PATCH'))}>Mark read</Button>}
          <Button size="small" onClick={()=>act(run('/notifications/'+n.id,'DELETE'))}>Dismiss</Button>
        </div>
      </li>
    })}</ul>
    {feed.hasNextPage&&<Button size="small" disabled={feed.isFetching} onClick={()=>void feed.fetchNextPage()}>{feed.isFetchingNextPage?'Loading…':'Load more'}</Button>}
  </section>
}
