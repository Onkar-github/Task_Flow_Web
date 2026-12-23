import { useEffect, useState, type ReactNode } from 'react';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Collaboration from '@tiptap/extension-collaboration';
import { Button } from '@mui/material';
import { Bold, Heading2, Italic, List, ListOrdered } from 'lucide';
import { base,useApi } from './api';
import { ErrorText } from './ui';

type Access={permissions:{canView:boolean;canEdit:boolean};collaboration:{websocketPath:string;documentName:string}};
export function Notes({path}:{path:string}){
 const data=useApi<Access>(path+'/note/permissions');
 return <section className="panel"><ErrorText error={data.error}/>{data.isLoading&&<><div className="notes-header"><h2>Shared notes</h2></div><p role="status">Loading notes…</p></>}{data.data&&<Connection key={data.data.collaboration.documentName+data.data.permissions.canEdit} access={data.data}/>}</section>
}
function Connection({access}:{access:Access}){
 const [provider,setProvider]=useState<HocuspocusProvider>();const [state,setState]=useState('Connecting…');const [tone,setTone]=useState<'syncing'|'connected'|'error'>('syncing');const [ready,setReady]=useState(false);
 const {documentName,websocketPath}=access.collaboration;
 useEffect(()=>{
   const url=new URL(websocketPath,base||location.origin);url.protocol=url.protocol==='https:'?'wss:':'ws:';
   const connection=new HocuspocusProvider({url:url.href,name:documentName,
     onStatus:({status})=>{setState(status==='connected'?'Synchronizing…':status==='disconnected'?'Disconnected. Reconnecting…':'Connecting…');setTone(status==='disconnected'?'error':'syncing');if(status!=='connected')setReady(false)},
     onSynced:({state})=>{setReady(state);if(state){setState('Connected');setTone('connected')}},
     onAuthenticationFailed:()=>{setReady(false);setTone('error');setState('Access denied. Reopen notes after checking your permissions.')},
   });
   setProvider(connection);
   return ()=>connection.destroy();
 },[documentName,websocketPath]);
 return <><div className="notes-header"><h2>Shared notes</h2><span role="status" className={'status-pill '+tone}><i aria-hidden="true"/>{state}{access.permissions.canEdit?'':' · Read-only'}</span></div>{provider&&<NoteEditor provider={provider} editable={access.permissions.canEdit&&ready}/>}</>
}
function NoteEditor({provider,editable}:{provider:HocuspocusProvider;editable:boolean}){
 const [,setTick]=useState(0);
 const editor=useEditor({extensions:[StarterKit.configure({undoRedo:false}),Collaboration.configure({document:provider.document})],editable:false,
   onTransaction:()=>setTick(n=>n+1),
   editorProps:{attributes:{'aria-label':'Shared board note',class:'note-document'}}},[provider]);
 useEffect(()=>{
   if(!editor)return;
   editor.setEditable(editable);
   editor.setOptions({editorProps:{attributes:{'aria-label':'Shared board note',class:editable?'note-document has-toolbar':'note-document'}}});
 },[editor,editable]);
 const btn=(label:string,active:boolean,icon:ReactNode,run:()=>void)=>
   <Button size="small" variant={active?'contained':'outlined'} startIcon={icon} aria-pressed={active} onClick={run}>{label}</Button>;
 return <>{editable&&<div className="notes-toolbar" role="toolbar" aria-label="Formatting">
   {btn('Bold',!!editor?.isActive('bold'),<Bold size={15}/>,()=>editor?.chain().focus().toggleBold().run())}
   {btn('Italic',!!editor?.isActive('italic'),<Italic size={15}/>,()=>editor?.chain().focus().toggleItalic().run())}
   {btn('Heading',!!editor?.isActive('heading',{level:2}),<Heading2 size={15}/>,()=>editor?.chain().focus().toggleHeading({level:2}).run())}
   {btn('List',!!editor?.isActive('bulletList'),<List size={15}/>,()=>editor?.chain().focus().toggleBulletList().run())}
   {btn('Numbered',!!editor?.isActive('orderedList'),<ListOrdered size={15}/>,()=>editor?.chain().focus().toggleOrderedList().run())}
 </div>}<EditorContent editor={editor}/>
 <p className="notes-footer">{editable?'Edits sync live with teammates who have access to this board.':'You have read-only access to this board note.'}</p></>
}
