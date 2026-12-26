import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowRight, ChartNoAxesColumnIncreasing, Columns3, Eye, EyeOff, FileText, Layers3, Sparkles, Workflow } from 'lucide';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, IconButton, InputAdornment, TextField } from '@mui/material';
import { z } from 'zod';
import { api, type User } from './api';

export function Brand(){return <span className="brand"><span className="brand-icon"><Layers3 size={19}/></span>AI Task Flow</span>}

const cards = [
  { title:'To do', color:'violet', items:[['Outline onboarding','Medium','AM'],['Review release notes','Low','JD']] },
  { title:'In progress', color:'amber',items:[['Build the board overview','High','SL'],['Write the handoff notes','Medium','AM']] },
  { title:'Done', color:'mint',items:[['Publish the project brief','Low','JD'],['Set up team workspace','Low','SL']] },
];
const features = [
  [Columns3,'Organize work on boards','Move tasks between columns, set priorities and deadlines, and see who owns the next step.'],
  [FileText,'Keep notes in sync','Co-edit shared board notes and follow task changes and notifications as work moves forward.'],
  [ChartNoAxesColumnIncreasing,'See where work stands','Review overdue tasks, seven-day completion trends, and workload across active boards.'],
  [Sparkles,'Get a head start with AI','When enabled, draft a task, break down existing work, or summarize a board. Review suggestions before adding them.'],
] as const;

export function Landing({onLogin}:{onLogin:(user:User)=>void}){
  const [sample,setSample]=useState<{key:string;title:string;priority:string;column:string}>();
  const [register,setRegister]=useState(false);
  const [showPassword,setShowPassword]=useState(false);
  const [name,setName]=useState('');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault(); setError('');
    const fields = {email:email.trim(),password,name:register?name:undefined};
    const schema = z.object({email:z.email(),password:z.string().min(register?12:1).max(128),name:register?z.string().trim().min(2).max(100):z.undefined().optional()});
    const parsed = schema.safeParse(fields);
    if(!parsed.success){setError(register?'Enter your name, a valid email, and a password with at least 12 characters.':'Enter a valid email and password.');return}
    setBusy(true);
    try {
      if(register) await api('/auth/register','POST',parsed.data);
      const result = await api<{user:User}>('/auth/login','POST',{email:parsed.data.email,password:parsed.data.password});
      onLogin(result.user);
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  return <div className="landing">
    <header className="public-nav wrap"><a href="#" aria-label="AI Task Flow home"><Brand/></a><nav aria-label="Primary"><a href="#preview">Product preview</a><a href="#features">Features</a></nav><Button href="#signin" variant="outlined" size="small" endIcon={<ArrowRight size={15}/>}>Log in</Button></header>
    <main className="wrap">
      <section className="hero">
        <div className="hero-copy"><span className="eyebrow"><Workflow size={16}/> TEAM WORKSPACES & KANBAN</span>
        <h1>Make work<br/> <em>move.</em></h1>
        <p>A shared place to plan tasks, collaborate on notes, and see what’s getting done.</p>
        <a href="#preview" className="text-link">Explore the board <ArrowDown size={17}/></a></div>
        <section id="signin" className="auth-card"><div className="auth-icon"><Layers3 size={22}/></div>
          <h2>{register?'Create your account':'Welcome back'}</h2>
          <p>{register?'Set up your account to create a workspace.':'Log in to open your workspace.'}</p>
          <form onSubmit={submit}>
            {register&&<TextField label="Name" name="name" size="small" required autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/>}
            <TextField label="Email" name="email" type="email" size="small" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/>
            <TextField label="Password" name="password" type={showPassword?'text':'password'} size="small" required autoComplete={register?'new-password':'current-password'} helperText={register?'Use at least 12 characters.':undefined} value={password} onChange={e=>setPassword(e.target.value)}
              slotProps={{input:{endAdornment:<InputAdornment position="end"><IconButton size="small" aria-label={showPassword?'Hide password':'Show password'} onClick={()=>setShowPassword(v=>!v)} edge="end">{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</IconButton></InputAdornment>}}}/>
            {error&&<div className="error" role="alert">{error}</div>}
            <Button variant="contained" type="submit" disabled={busy} endIcon={<ArrowRight size={16}/>}>{busy?(register?'Creating account…':'Logging in…'):register?'Create account':'Log in'}</Button>
          </form>
          <div className="auth-switch">{register?'Already have an account?':'New to AI Task Flow?'} <button type="button" onClick={()=>{setRegister(!register);setShowPassword(false);setError('')}}>{register?'Log in':'Create account'}</button></div>
        </section>
      </section>
      <section id="preview" className="preview"><div className="preview-top"><div><span className="eyebrow">SAMPLE BOARD</span><h2>Product launch</h2></div><span className="preview-caption"><span/> Select a sample task</span></div>
        <div className="preview-columns">{cards.map((card,index)=><div className="preview-column" key={card.title}><div className="column-title"><i className={card.color}/><strong>{card.title}</strong><span>{card.items.length}</span></div>{card.items.map(([title,priority,initials],i)=><button type="button" className="preview-task" key={title} onClick={()=>setSample({key:"PL-"+(6-index*2-i),title,priority,column:card.title})}><span className="task-key">PL-{6-index*2-i}</span><strong>{title}</strong><div><small className={'priority '+priority.toLowerCase()}>{priority}</small><span className="avatar">{initials}</span></div></button>)}</div>)}</div>
        <p className="mobile-scroll-hint">Swipe horizontally to preview all columns →</p>
      </section>
      <Dialog open={!!sample} onClose={()=>setSample(undefined)} maxWidth="xs" fullWidth>
        <DialogTitle><span className="task-key">Sample task · {sample?.key}</span>{sample?.title}</DialogTitle>
        <DialogContent><p>{sample?.column} · {sample?.priority} priority</p></DialogContent>
        <DialogActions className="dialog-footer"><Button onClick={()=>setSample(undefined)}>Back to preview</Button></DialogActions>
      </Dialog>
      <section id="features" className="features"><div><span className="eyebrow">BUILT FOR SHARED WORK</span><h2>From planning to done</h2></div><div className="feature-grid">{features.map(([Icon,title,copy])=><article key={title}><span className="feature-icon"><Icon size={22}/></span><h3>{title}</h3><p>{copy}</p></article>)}</div></section>
    </main><footer className="wrap"><Brand/><a href="#signin">Back to log in <ArrowRight size={15}/></a></footer>
  </div>
}
