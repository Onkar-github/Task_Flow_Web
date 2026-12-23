import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from '@mui/material';
import { ErrorText } from './ui';

function suggestPrefix(name:string){
  const words=name.toUpperCase().match(/[A-Z0-9]+/g)??[];
  const base=words.length>1?words.map(word=>word[0]).join(''):words[0]?.slice(0,3)??'';
  return (/^[A-Z]/.test(base)?base:'WS'+base).slice(0,8);
}

type Props={onClose:()=>void;save:(values:{name:string;taskPrefix:string})=>Promise<void>};
export function WorkspaceDialog({onClose,save}:Props){
  const [name,setName]=useState('');
  const [custom,setCustom]=useState<string>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const taskPrefix=custom??(name.trim()?suggestPrefix(name):'');
  const valid=/^[A-Z][A-Z0-9]{0,9}$/.test(taskPrefix);
  return <Dialog open fullWidth maxWidth="sm" onClose={busy?undefined:onClose}>
    <form onSubmit={async event=>{
      event.preventDefault();
      if(!valid||!name.trim()||busy)return;
      setBusy(true);setError('');
      try{await save({name:name.trim(),taskPrefix});onClose()}
      catch(e){setError((e as Error).message);setBusy(false)}
    }}>
      <DialogTitle>Create workspace</DialogTitle>
      <DialogContent className="form-stack">
        <TextField autoFocus required label="Workspace name" value={name} disabled={busy}
          slotProps={{htmlInput:{maxLength:80}}} onChange={e=>setName(e.target.value)}/>
        <TextField required label="Task prefix" value={taskPrefix} disabled={busy}
          slotProps={{htmlInput:{maxLength:10},inputLabel:{shrink:true}}}
          onChange={e=>{setCustom(e.target.value.toUpperCase());setError('')}}
          error={custom!==undefined&&!valid}
          helperText={valid?'First task: '+taskPrefix+'-1. The prefix is permanent.':'Use 1–10 letters or numbers, starting with a letter.'}/>
        <ErrorText error={error}/>
      </DialogContent>
      <DialogActions className="dialog-footer">
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
        <Button variant="contained" type="submit" disabled={busy||!valid}>{busy?'Saving…':'Save'}</Button>
      </DialogActions>
    </form>
  </Dialog>
}
