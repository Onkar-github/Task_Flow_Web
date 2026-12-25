import { createRoot } from 'react-dom/client';
import { CssBaseline, ThemeProvider, createTheme } from '@mui/material';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { lazy,Suspense,useEffect,useState } from 'react';
import { ApiError,useApi,type User } from './api';
import { Landing } from './landing';
const WorkspaceApp=lazy(()=>import('./workspace').then(module=>({default:module.WorkspaceApp})));
import { ErrorText } from './ui';
import './style.css';

const theme=createTheme({palette:{primary:{main:'#5143c7'},background:{default:'#f7f8fc'},text:{primary:'#192038',secondary:'#545d75'}},shape:{borderRadius:10},typography:{fontFamily:'"Segoe UI", system-ui, sans-serif',button:{textTransform:'none',fontWeight:650}},components:{MuiButton:{defaultProps:{disableElevation:true}}}});
const query=new QueryClient({defaultOptions:{queries:{retry:false,staleTime:1500}}});
function App(){
 const me=useApi<{user:User}>('/auth/me');
 const [current,setCurrent]=useState<User|null>();
 useEffect(()=>{const expire=()=>{query.clear();setCurrent(null)};window.addEventListener('taskflow:expired',expire);return ()=>window.removeEventListener('taskflow:expired',expire)},[]);
 const user=current===undefined?me.data?.user:current;
 if(me.isLoading&&!me.isFetched&&current===undefined)return <main className="loading" role="status">Opening AI Task Flow…</main>;
 return user?<Suspense fallback={<main className="loading">Opening workspace…</main>}><WorkspaceApp key={user.id} user={user} onLogout={()=>setCurrent(null)}/></Suspense>:<>
   {current===undefined&&me.error&&!(me.error instanceof ApiError&&me.error.status===401)&&<ErrorText error={me.error}/>}
   <Landing onLogin={setCurrent}/>
 </>;
}
createRoot(document.getElementById('root')!).render(<ThemeProvider theme={theme}><CssBaseline/><QueryClientProvider client={query}><App/></QueryClientProvider></ThemeProvider>);
