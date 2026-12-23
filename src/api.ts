import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

export const base = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '');
let csrf: string | undefined;
const envelope = z.object({ success:z.boolean(), data:z.unknown().optional(), message:z.string().optional() });
export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const write = method !== 'GET';
  if (write && !csrf && !['/auth/login','/auth/register'].includes(path)) await api('/auth/csrf-token');
  const response = await fetch(base + '/api/v1' + path, {
    method, credentials:'include',
    headers:{ ...(body !== undefined ? {'Content-Type':'application/json'} : {}), ...(write && csrf ? {'X-CSRF-Token':csrf} : {}) },
    body:body === undefined ? undefined : JSON.stringify(body),
  });
  const result = envelope.safeParse(await response.json().catch(() => null));
  if (!response.ok || !result.success || !result.data.success) {
    if (response.status === 401) {
      csrf = undefined;
      if (!path.startsWith('/auth/')) window.dispatchEvent(new Event('taskflow:expired'));
    }
    throw new ApiError(result.success && result.data.message || 'Could not reach AI Task Flow. Try again.',response.status);
  }
  const token = z.object({ csrfToken:z.string() }).safeParse(result.data.data);
  if (token.success) csrf = token.data.csrfToken;
  if (path === '/auth/logout') csrf = undefined;
  return result.data.data as T;
}
export function useApi<T>(path?: string) {
  return useQuery({queryKey:[path], queryFn:()=>api<T>(path!),enabled:!!path});
}
export type Role = 'OWNER'|'ADMIN'|'MEMBER'|'VIEWER';
export type Named = {id:string;name:string};
export type User = Named & {email:string};
export type Workspace = Named & {taskPrefix:string;role:Role};
export type Board = Named & {description?:string;archivedAt?:string|null};
export type Column = Named & {category:'TODO'|'IN_PROGRESS'|'DONE';position:number};
export type Member = {id:string;role:Role;user:User};
export type Label = Named & {color:string};
export type Task = {id:string;taskKey:string;title:string;description:string|null;priority:string;columnId:string;position:number;assigneeId:string|null;assignee?:User;dueDate:string|null;estimatedHours:number|null;labelId:string|null;label?:Label};
export type Page<T> = {items:T[];pageInfo?:{nextCursor?:string}};
export const human = (value:string) => value.toLowerCase().replaceAll('_',' ').replace(/^./, s=>s.toUpperCase());
export const initials = (name?:string) => name?.trim().split(/\s+/).filter(Boolean).slice(0,2).map(s=>s[0]).join('').toUpperCase()||'–';
