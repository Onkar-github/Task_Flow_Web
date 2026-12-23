import { useState, type ReactNode } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import { api } from './api';

export type Run = <T = unknown>(url:string,method:string,body?:unknown)=>Promise<T>;
export function useActions(){
  const query=useQueryClient();
  const [error,setError]=useState('');
  const [pending,setPending]=useState(0);
  const run:Run=async <T,>(url:string,method:string,body?:unknown)=>{
    setError('');setPending(n=>n+1);
    try { return await api<T>(url,method,body) }
    catch(e){setError((e as Error).message);throw e}
    finally{setPending(n=>n-1);void query.invalidateQueries()}
  };
  return {run,error,setError,pending};
}
export function act(promise:Promise<unknown>){void promise.catch(()=>{})}
export function ErrorText({error}:{error?:unknown}){return error ? <Alert severity="error" role="alert">{error instanceof Error?error.message:String(error)}</Alert>:null}
export function Empty({title,icon,children}:{title:string;icon?:ReactNode;children?:ReactNode}){return <section className="empty">{icon&&<span className="empty-icon" aria-hidden="true">{icon}</span>}<h2>{title}</h2>{children}</section>}
export type Field={key:string;label:string;value?:string;type?:string;required?:boolean;options?:[string,string][];multiline?:boolean;min?:number;maxLength?:number};
export function FormDialog({title,fields,onSave,onClose,submit='Save'}:{title:string;fields:Field[];onSave:(values:Record<string,string>)=>Promise<unknown>;onClose:()=>void;submit?:string}){
  const [error,setError]=useState('');const [busy,setBusy]=useState(false);
  return <Dialog open onClose={busy?undefined:onClose} fullWidth maxWidth="sm"><form onSubmit={async e=>{
    e.preventDefault();setBusy(true);setError('');
    const data=Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>;
    try{await onSave(data);onClose()}catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }}><DialogTitle>{title}</DialogTitle><DialogContent className="form-stack">
    {fields.map(f=><TextField key={f.key} label={f.label} name={f.key} defaultValue={f.value??''}
      required={f.required} select={!!f.options} type={f.type} multiline={f.multiline}
      minRows={f.multiline?3:undefined} autoFocus={f===fields[0]} fullWidth
      slotProps={{inputLabel:{shrink:true},select:f.options?{displayEmpty:true}:undefined,htmlInput:{min:f.min,maxLength:f.maxLength,step:f.type==='number'?'0.25':undefined}}}>
      {f.options?.map(([id,label])=><MenuItem value={id} key={id}>{label}</MenuItem>)}</TextField>)}
    <ErrorText error={error}/>
  </DialogContent><DialogActions className="dialog-footer"><Button onClick={onClose} disabled={busy}>Cancel</Button><Button disabled={busy} variant="contained" type="submit">{busy?'Saving…':submit}</Button></DialogActions></form></Dialog>
}
export function Confirm({title,detail,onClose,onConfirm}:{title:string;detail:string;onClose:()=>void;onConfirm:()=>Promise<unknown>}){
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  return <Dialog open onClose={busy?undefined:onClose} fullWidth maxWidth="xs"><DialogTitle>{title}</DialogTitle><DialogContent><p>{detail}</p><ErrorText error={error}/></DialogContent><DialogActions className="dialog-footer"><Button onClick={onClose} disabled={busy}>Cancel</Button><Button color="error" variant="contained" disabled={busy} onClick={async()=>{setBusy(true);try{await onConfirm();onClose()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}>{busy?'Working…':'Confirm'}</Button></DialogActions></Dialog>
}
export { History, type Event } from './activity';
