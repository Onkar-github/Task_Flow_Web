import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Dialog, DialogTitle, DialogContent } from '@mui/material';
import { Plus, Sparkles, ChevronDown, Pencil, Trash2, Target, CircleCheck, CircleAlert, ClipboardList } from 'lucide';
import { api, ApiError, initials, type Board, type Member, type Task } from './api';
import { ErrorText } from './ui';
import './standups.css';

type Props = {
  path: string;
  initialBoard?: string;
  boards: Board[];
  members: Member[];
  userId: string;
  manage: boolean;
  viewer: boolean;
  openTask: (board: string, id: string) => void;
};
type Group = {
  id: string;
  name: string;
  time: string;
  zone: string;
  participants: string[];
  boards: string[];
  active: boolean;
  days: number[];
  reminders: boolean;
  meetings: { day: string; cutoff: string }[];
};
type Item = { boardId: string; progress: string; plan: string; blocker: string };
type Update = {
  userId: string;
  items: Item[];
  history: { revisedAt: string; items: Item[] }[];
  privateNote?: string;
  submittedAt: string;
  revisedAt: string;
};
type Ref = { id: string; boardId: string; title: string; taskKey: string };
type Work = Ref & { assigneeId: string | null; minutes: number | null; rework: boolean; at: string };
type Session = {
  id: string;
  groupId: string;
  name: string;
  day: string;
  start: string;
  cutoff: string;
  participants: string[];
  boards: string[];
  boardNames?: Record<string, string>;
  updates: Update[];
  completed: Work[];
  later: Work[];
};
type Recap = {
  id: string;
  summary: string;
  notes: string;
  authorId: string;
  revision: number;
  createdAt: string;
};
type Report = {
  groups: Group[];
  sessions: Session[];
  boardIds: string[];
  memberNames?: Record<string, string>;
  recaps: Recap[];
  tasks: (Task & Ref & { column: { category: string }; estimatedMinutes: number | null })[];
  handoffs: {
    id: string;
    groupId: string;
    authorId: string;
    task?: Ref & { assigneeId: string | null };
    prerequisite?: Ref;
    reason: string;
    ready: boolean;
  }[];
};
const dateString = (date: Date) => new Intl.DateTimeFormat('sv-SE').format(date);
const stamp = (s: string) =>
  new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const taskName = (task: Ref) => [task.taskKey, task.title].filter(Boolean).join(' · ');
const unique = (events: Work[]) => Array.from(new Map(events.map((e) => [e.id, e])).values());
const formatMinutes = (minutes: number) => Number((minutes / 60).toFixed(2)) + 'h';
function hours(events: Work[]) {
  const minutes = unique(events.filter((e) => !e.rework)).reduce((n, e) => n + (e.minutes ?? 0), 0);
  return formatMinutes(minutes);
}
function groupDate(group: Group) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: group.zone }).format(new Date());
  return (
    group.meetings.find((m) => m.day === today)?.day ??
    group.meetings.filter((m) => m.day > today).at(-1)?.day ??
    today
  );
}

export function Standups(props: Props) {
  const { path, boards, members, userId, manage, viewer, initialBoard, openTask } = props;
  const [day, setDay] = useState(dateString(new Date()));
  const [groupId, setGroup] = useState('');
  const [boardId, setBoard] = useState(initialBoard ?? '');
  const [modal, setModal] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scope = { day, ...(groupId ? { groupId } : {}), ...(boardId ? { boardId } : {}) };
  const url = path + '/standups';
  const cache = useQueryClient();
  const report = useQuery({
    queryKey: [url, userId, manage, scope],
    queryFn: () => api<Report>(url + '?' + new URLSearchParams(scope)),
    refetchInterval: 20000,
  });
  const data = report.data;
  const member = (id: string) =>
    members.find((m) => m.user.id === id)?.user.name ?? data?.memberNames?.[id] ?? 'Former member';
  const board = (id: string) =>
    boards.find((b) => b.id === id)?.name ??
    data?.sessions.find((s) => s.boardNames?.[id])?.boardNames?.[id] ??
    'Former board';
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2500);
    return () => clearTimeout(timer);
  }, [notice]);
  function show(id: string) {
    setModal(id);
    setError('');
    setNotice('');
  }
  async function save(route: string, method: string, body: unknown, after?: (value: any) => void) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api(url + route, method, body);
      await cache.invalidateQueries({queryKey:[url]});
      show('');
      after?.(result);
      if (route !== '/recaps') setNotice('Saved');
    } catch (e) {
      if (route === '/recaps') {
        if (e instanceof ApiError && e.status === 409) await cache.invalidateQueries({queryKey:[url]});
        throw e;
      }
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return report.error ? <ErrorText error={report.error} /> : <p role="status">Loading standups…</p>;
  const group = data.groups.find((g) => g.id === groupId);
  const sessions = data.sessions;
  const activeSessions = sessions.filter((s) =>
    data.groups.some((g) => g.id === s.groupId && g.active),
  );
  const mine = activeSessions.filter((s) => s.participants.includes(userId));
  const submitted = sessions.reduce((n, s) => n + s.updates.length, 0);
  const expected = sessions.reduce((n, s) => n + s.participants.length, 0);
  const events = sessions.flatMap((s) => s.completed);
  function link(t: Ref) {
    return data?.tasks.some((x) => x.id === t.id) ? (
      <button type="button" className="su-link" onClick={() => openTask(t.boardId, t.id)}>
        {taskName(t)}
      </button>
    ) : (
      taskName(t)
    );
  }
  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    const days = form.getAll('days').map(Number);
    const selectedBoards = form.getAll('boards');
    const participants = form.getAll('participants');
    if (!name) {
      setError('Enter a group name.');
      return;
    }
    if (!days.length || !selectedBoards.length || !participants.length) {
      setError('Select at least one meeting day, one board, and one participant.');
      return;
    }
    const editing = modal === 'edit' && group;
    void save(
      editing ? '/groups/' + editing.id : '/groups',
      editing ? 'PUT' : 'POST',
      {
        name,
        time: form.get('time'),
        zone: String(form.get('zone') ?? '').trim(),
        participants,
        boards: selectedBoards,
        days,
        reminders: form.has('reminders'),
      },
      (g) => {
        setGroup(g.id);
        setBoard('');
        if (!editing) setDay(new Intl.DateTimeFormat('sv-SE', { timeZone: g.zone }).format(new Date()));
      },
    );
  }
  const edit = activeSessions.find((s) => s.id === modal);
  const later = unique(sessions.flatMap((s) => s.later));
  return (
    <div className="su">
      <div className="su-tools">
        <select
          aria-label="Standup group"
          value={groupId}
          onChange={(e) => {
            const next = data.groups.find((g) => g.id === e.target.value);
            setGroup(e.target.value);
            setBoard('');
            setError('');
            setNotice('');
            if (next) setDay(groupDate(next));
          }}
        >
          <option value="">All groups</option>
          {data.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
              {g.active ? '' : ' (paused)'}
            </option>
          ))}
        </select>
        <select
          aria-label="Standup board"
          value={boardId}
          onChange={(e) => {
            setBoard(e.target.value);
            setError('');
            setNotice('');
          }}
        >
          <option value="">All boards</option>
          {boards
            .filter((b) => !group || group.boards.includes(b.id))
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
        </select>
        <input
          type="date"
          aria-label="Standup date"
          value={day}
          onChange={(e) => {
            if (e.target.value) {
              setDay(e.target.value);
              setError('');
              setNotice('');
            }
          }}
        />
        {manage && (
          <Button variant="outlined" startIcon={<Plus size={15} />} onClick={() => show('new')}>
            New group
          </Button>
        )}
        {group && manage && (
          <><Button
            disabled={busy}
            onClick={() => save('/groups/' + group.id, 'PATCH', { active: !group.active })}
          >
            {group.active ? 'Pause' : 'Resume'}
          </Button>
          <Button variant="outlined" startIcon={<Pencil size={15}/>} disabled={busy} onClick={()=>show('edit')}>Edit group</Button>
          <Button color="error" startIcon={<Trash2 size={15}/>} disabled={busy} onClick={()=>show('delete')}>Delete group</Button></>
        )}
      </div>
      {group && (
        <p className="muted">
          {group.time} · {group.zone} · {group.participants.length} participants
        </p>
      )}
      {!modal && <ErrorText error={error || report.error} />}
      {notice && (
        <span className="su-notice" role="status">
          {notice}
        </span>
      )}
      {!sessions.length ? (
        <section className="panel">
          <h2>{data.groups.length ? 'No standup scheduled for this selection' : 'No standup groups yet'}</h2>
          {data.groups.length ? (
            data.groups.map((g) => (
              <Button
                key={g.id}
                onClick={() => {
                  setGroup(g.id);
                  setDay(groupDate(g));
                  setBoard('');
                }}
              >
                {g.name} · {groupDate(g)}
              </Button>
            ))
          ) : (
            <p>Owners and admins can create a group to schedule team updates.</p>
          )}
        </section>
      ) : (
        <>
          <div className="su-tools">
            <div>
              <h2>Team updates</h2>
              <p className="muted">
                {submitted} of {expected} submitted · {hours(events)} estimated work completed
              </p>
            </div>
            {!viewer &&
              mine.map((s) => {
                const locked = Date.parse(s.start) > Date.now();
                return (
                  <span key={s.id} title={locked ? 'Opens ' + stamp(s.start) : undefined}>
                    <Button variant="contained" disabled={locked} onClick={() => show(s.id)}>
                      {s.updates.some((u) => u.userId === userId) ? 'Edit update' : 'My update'} · {s.name}
                    </Button>
                  </span>
                );
              })}
            {!viewer && (manage ? activeSessions.length > 0 : mine.length > 0) && (
              <Button variant="outlined" onClick={() => show('block')}>
                Report blocker
              </Button>
            )}
          </div>
          {sessions.map((s) => (
            <small key={s.id}>
              {s.name} · {stamp(s.start)} – {stamp(s.cutoff)}
            </small>
          ))}
          <Roster key={JSON.stringify(scope)} data={data} board={board} member={member} link={link} />
          {data.handoffs.length > 0 && (
            <section className="panel">
              <h2>Blockers and handoffs</h2>
              {data.handoffs.map((h) => (
                <div className="su-handoff" key={h.id}>
                  <strong>{h.ready ? 'Ready to verify' : 'Blocked'}</strong> ·{' '}
                  {h.task ? link(h.task) : 'Task unavailable'}
                  {h.prerequisite && <> · Waiting on {link(h.prerequisite)}</>}
                  <p>
                    {h.reason} · {member(h.authorId)}
                  </p>
                  {!viewer &&
                    (manage ||
                      data.groups.some((g) => g.id === h.groupId && g.participants.includes(userId))) && (
                      <Button
                        disabled={busy}
                        onClick={() => save('/blockers/' + h.id + '/resolve', 'PATCH', {})}
                      >
                        Confirm resolved
                      </Button>
                    )}
                </div>
              ))}
            </section>
          )}
          {later.length > 0 && (
            <section className="panel">
              <h2>Completed since standup</h2>
              {later.map((t) => (
                <div key={t.id}>
                  {link(t)} · {stamp(t.at)}
                </div>
              ))}
            </section>
          )}
          <Review
            tasks={data.tasks}
            openTask={openTask}
            boardNames={data.boardIds.map(board)}
            key={JSON.stringify(scope)}
            recaps={data.recaps}
            member={member}
            manage={manage}
            url={url}
            scope={scope}
            busy={busy}
            save={save}
          />
        </>
      )}
      <Dialog open={!!modal} onClose={busy ? undefined : () => show('')} fullWidth maxWidth="sm">
        <DialogTitle>
          {modal === 'new'
            ? 'New standup group'
            : modal === 'edit' ? 'Edit standup group'
            : modal === 'delete' ? 'Delete standup group?'
            : modal === 'block'
              ? 'Report blocker'
              : 'Review your update'}
        </DialogTitle>
        <DialogContent>
          <div className="su">
            <ErrorText error={error} />
            {(modal === 'new' || (modal === 'edit' && group)) && (
              <form key={modal === 'edit' ? groupId : 'new'} onSubmit={create}>
                {modal === 'edit' && <p className="muted">Changes apply to upcoming meetings without submissions or recaps. Existing meeting history is kept.</p>}
                <label>
                  Group name
                  <input required name="name" maxLength={80} defaultValue={modal === 'edit' ? group?.name : ''} />
                </label>
                <label>
                  Meeting time
                  <input type="time" required name="time" defaultValue={modal === 'edit' ? group?.time : '10:00'} />
                </label>
                <label>
                  Time zone
                  <input
                    required
                    name="zone"
                    defaultValue={modal === 'edit' ? group?.zone : Intl.DateTimeFormat().resolvedOptions().timeZone}
                  />
                </label>
                <fieldset>
                  <legend>Meeting days</legend>
                  <label>
                    <input type="checkbox" name="reminders" defaultChecked={modal === 'edit' ? group?.reminders : true} />
                    Remind pending participants at standup time
                  </label>
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
                    <label key={d}>
                      <input type="checkbox" name="days" value={i} defaultChecked={modal === 'edit' ? group?.days.includes(i) : i > 0 && i < 6} />
                      {d}
                    </label>
                  ))}
                </fieldset>
                <fieldset>
                  <legend>Boards</legend>
                  {boards.length ? (
                    boards.map((b) => (
                      <label key={b.id}>
                        <input type="checkbox" name="boards" value={b.id} defaultChecked={modal === 'edit' ? group?.boards.includes(b.id) : boardId === b.id} />
                        {b.name}
                      </label>
                    ))
                  ) : (
                    <small>Create an active board first.</small>
                  )}
                </fieldset>
                <fieldset>
                  <legend>Participants</legend>
                  {members.filter((m) => m.role !== 'VIEWER').length ? (
                    members
                      .filter((m) => m.role !== 'VIEWER')
                      .map((m) => (
                        <label key={m.id}>
                          <input type="checkbox" name="participants" value={m.user.id} defaultChecked={modal === 'edit' && group?.participants.includes(m.user.id)} />
                          {m.user.name}
                        </label>
                      ))
                  ) : (
                    <small>No eligible workspace members yet.</small>
                  )}
                </fieldset>
                <div className="su-dialog-actions">
                  <Button disabled={busy} onClick={() => show('')}>
                    Cancel
                  </Button>
                  <Button disabled={busy || !boards.length || !members.some(m=>m.role!=='VIEWER')} type="submit" variant="contained">
                    {busy ? 'Saving…' : modal === 'edit' ? 'Save changes' : 'Create group'}
                  </Button>
                </div>
              </form>
            )}
            {modal === 'delete' && group && <>
              <p>Delete <strong>{group.name}</strong> and its meetings, submissions, blockers and group-specific recaps permanently?</p>
              <p className="muted">Tasks, boards and published workspace-wide recaps are kept.</p>
              <div className="su-dialog-actions">
                <Button disabled={busy} onClick={()=>show('')}>Cancel</Button>
                <Button color="error" variant="contained" disabled={busy} onClick={()=>save('/groups/'+group.id,'DELETE',undefined,()=>{setGroup('');setBoard('');})}>{busy?'Deleting…':'Delete permanently'}</Button>
              </div>
            </>}
            {edit && (
              <Personal
                session={edit}
                userId={userId}
                data={data}
                board={board}
                busy={busy}
                save={save}
                onCancel={() => show('')}
              />
            )}
            {modal === 'block' && (
              <Blocker
                sessions={manage ? activeSessions : mine}
                data={data}
                board={board}
                busy={busy}
                save={save}
                onCancel={() => show('')}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type Save = (route: string, method: string, body: unknown, after?: (value: any) => void) => Promise<void>;
type FormProps = { data: Report; board: (id: string) => string; save: Save; busy: boolean };

function Personal({
  session: s,
  userId,
  data,
  board,
  save,
  busy,
  onCancel,
}: FormProps & { session: Session; userId: string; onCancel: () => void }) {
  const [update] = useState(() => s.updates.find((u) => u.userId === userId));
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const items = s.boards.map((boardId) => ({
      boardId,
      progress: field(boardId + 'progress'),
      plan: field(boardId + 'plan'),
      blocker: field(boardId + 'blocker'),
    }));
    void save('/meetings/' + s.id, 'PUT', {
      items,
      privateNote: field('private'),
      version: update?.revisedAt ?? null,
    });
  }
  return (
    <form onSubmit={submit}>
      <p>
        {s.name} · {stamp(s.cutoff)}
      </p>
      {s.boards.map((id) => {
        const entry = update?.items.find((i) => i.boardId === id);
        const completed = s.completed.filter((t) => t.boardId === id && t.assigneeId === userId);
        const open = data.tasks.filter(
          (t) => t.boardId === id && t.assigneeId === userId && t.column.category !== 'DONE',
        );
        const suggested = completed.map((t) => taskName(t) + (t.rework ? ' (rework)' : '')).join('\n');
        return (
          <div key={id} className="su-edit">
            <h3>
              {board(id)} · {hours(completed)} completed estimates
            </h3>
            {completed.map((t, index) => (
              <small key={index}>
                {taskName(t)} ·{' '}
                {t.rework ? 'Rework' : t.minutes === null ? 'Missing estimate' : formatMinutes(t.minutes)}
              </small>
            ))}
            {open.map((t) => (
              <small key={t.id}>
                {taskName(t)} · {t.column.category === 'TODO' ? 'To do' : 'In progress'} · {t.priority}
                {t.estimatedMinutes == null ? ' · Missing estimate' : ''}
                {t.dueDate && Date.parse(t.dueDate) < Date.now() ? ' · Overdue' : ''}
              </small>
            ))}
            <label>
              Since last standup
              <textarea
                name={id + 'progress'}
                maxLength={1500}
                defaultValue={entry?.progress ?? suggested.slice(0, 1500)}
                placeholder="Include work outside the board"
              />
            </label>
            <label>
              Today's plan
              <textarea
                name={id + 'plan'}
                maxLength={1500}
                defaultValue={
                  entry?.plan ??
                  open
                    .filter((t) => t.column.category === 'IN_PROGRESS')
                    .map(taskName)
                    .join('\n')
                    .slice(0, 1500)
                }
              />
            </label>
            <label>
              Blocker notes
              <textarea
                name={id + 'blocker'}
                maxLength={1500}
                defaultValue={entry?.blocker}
                placeholder="Use Report blocker to link tasks across boards."
              />
            </label>
          </div>
        );
      })}
      <label>
        Private context · only you, owners and admins
        <textarea name="private" maxLength={1500} defaultValue={update?.privateNote} />
      </label>
      <div className="su-dialog-actions">
        <Button disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={busy}>
          {busy ? 'Saving…' : update ? 'Save revision' : 'Submit update'}
        </Button>
      </div>
    </form>
  );
}

function Blocker({
  sessions,
  data,
  board,
  save,
  busy,
  onCancel,
}: FormProps & { sessions: Session[]; onCancel: () => void }) {
  const [group, setGroup] = useState(sessions[0]?.groupId ?? '');
  const boards = sessions.find((s) => s.groupId === group)?.boards ?? [];
  const openTasks = data.tasks.filter((t) => boards.includes(t.boardId) && t.column.category !== 'DONE');
  const [taskId, setTaskId] = useState(openTasks[0]?.id ?? '');
  const selectedTaskId = openTasks.some((t) => t.id === taskId) ? taskId : (openTasks[0]?.id ?? '');
  const [prerequisiteId, setPrerequisiteId] = useState('');
  const validPrerequisite = prerequisiteId && prerequisiteId !== selectedTaskId ? prerequisiteId : '';
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!selectedTaskId) return;
        const form = new FormData(e.currentTarget);
        void save('/blockers', 'POST', {
          groupId: group,
          taskId: selectedTaskId,
          prerequisiteId: validPrerequisite || null,
          reason: form.get('reason'),
        });
      }}
    >
      <label>
        Group
        <select
          value={group}
          onChange={(e) => {
            setGroup(e.target.value);
            setTaskId('');
            setPrerequisiteId('');
          }}
        >
          {sessions.map((s) => (
            <option value={s.groupId} key={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Blocked task
        <select
          name="task"
          required
          value={selectedTaskId}
          disabled={!openTasks.length}
          onChange={(e) => {
            setTaskId(e.target.value);
            if (prerequisiteId === e.target.value) setPrerequisiteId('');
          }}
        >
          {openTasks.length ? (
            openTasks.map((t) => (
              <option key={t.id} value={t.id}>
                {taskName(t)}
              </option>
            ))
          ) : (
            <option value="">No open tasks on this group's boards</option>
          )}
        </select>
      </label>
      <label>
        Waiting on
        <select
          name="needs"
          value={validPrerequisite}
          onChange={(e) => setPrerequisiteId(e.target.value)}
        >
          <option value="">External or no linked task</option>
          {data.tasks
            .filter((t) => t.id !== selectedTaskId)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {board(t.boardId)} · {taskName(t)}
              </option>
            ))}
        </select>
      </label>
      <label>
        Reason
        <textarea name="reason" maxLength={1500} required />
      </label>
      <div className="su-dialog-actions">
        <Button disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={busy || !selectedTaskId}>
          {busy ? 'Saving…' : 'Report blocker'}
        </Button>
      </div>
    </form>
  );
}

function Roster({
  data,
  board,
  member,
  link,
}: {
  data: Report;
  board: (id: string) => string;
  member: (id: string) => string;
  link: (t: Ref) => React.ReactNode;
}) {
  const [filter, setFilter] = useState(data.boardIds[0] ?? 'All');
  const [search, setSearch] = useState('');
  const rows = data.sessions.flatMap((s) =>
    s.participants.flatMap((id) => {
      const update = s.updates.find((u) => u.userId === id);
      return s.boards.flatMap((boardId) => {
        const item = update?.items.find((i) => i.boardId === boardId);
        const done = s.completed.filter((t) => t.assigneeId === id && t.boardId === boardId);
        const open = data.tasks.filter(
          (t) => t.assigneeId === id && t.boardId === boardId && t.column.category !== 'DONE',
        );
        const blockers = data.handoffs.filter(
          (b) => b.task?.boardId === boardId && (b.task.assigneeId === id || b.authorId === id),
        );
        const status =
          blockers.some((b) => !b.ready) || item?.blocker
            ? 'Blocked'
            : blockers.length
              ? 'Ready to verify'
              : !update
                ? 'Missing'
                : Date.parse(update.submittedAt) > Date.parse(s.cutoff)
                  ? 'Late'
                  : 'Submitted';
        if (
          s.boards.length > 1 &&
          !done.length &&
          !open.length &&
          !blockers.length &&
          !item?.progress &&
          !item?.plan &&
          !item?.blocker
        )
          return [];
        return [{ s, id, boardId, update, item, done, open, status, blockers }];
      });
    }),
  );
  const missing = data.sessions.flatMap((s) =>
    s.participants
      .filter((id) => !s.updates.some((u) => u.userId === id))
      .map((id) => ({s,id})),
  );
  // Participants without assigned or completed work still belong in the missing filter.
  const missingRows = missing.filter(({s,id})=>!rows.some(row=>row.s.id===s.id&&row.id===id));
  for (const {s,id} of missingRows) {
    rows.push({s,id,boardId:'',update:undefined,item:undefined,done:[],open:[],status:'Missing',blockers:[]});
  }
  const visible = rows
    .filter(
      (r) =>
        filter === 'All' ||
        filter === r.boardId ||
        filter === r.status ||
        (filter === 'Missing' && !r.update),
    )
    .filter((r) =>
      [
        member(r.id),
        r.item?.progress,
        r.item?.plan,
        r.item?.blocker,
        ...r.done.map(taskName),
        ...r.open.map(taskName),
      ]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  const unattributed = unique(
    data.sessions.flatMap((s) =>
      s.completed.filter((t) => !t.assigneeId || !s.participants.includes(t.assigneeId)),
    ),
  );
  function choose(value: string) {
    setFilter(value);
    setSearch('');
  }
  return (
    <>
      <div className="su-tiles">
        {data.boardIds.map((id) => {
          const list = rows.filter((r) => r.boardId === id);
          const done = data.sessions.flatMap((s) => s.completed.filter((t) => t.boardId === id));
          const submitted = list.filter((r) => r.update).length;
          const blocked = list.filter((r) => r.status === 'Blocked').length;
          const ready = list.filter((r) => r.status === 'Ready to verify').length;
          return (
            <button type="button" key={id} aria-pressed={filter === id} onClick={() => choose(id)}>
              <strong>
                <span className="avatar">{initials(board(id))}</span>
                {board(id)}
              </strong>
              <small>
                {submitted}/{list.length} submitted · {hours(done)} est.
              </small>
              <progress value={submitted} max={list.length || 1} />
              <small>
                {blocked} blocked · {ready} to verify
              </small>
            </button>
          );
        })}
      </div>
      <div className="su-tools">
        {['All', 'Blocked', 'Ready to verify', 'Missing'].map((status) => (
          <Button
            size="small"
            key={status}
            variant={filter === status ? 'contained' : 'outlined'}
            onClick={() => choose(status)}
          >
            {status}{' '}
            {status === 'Missing'
              ? missing.length
              : rows.filter((r) => status === 'All' || r.status === status).length}
          </Button>
        ))}
        <input
          type="search"
          aria-label="Search standups"
          placeholder="Search names or tasks"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setFilter('All');
          }}
        />
      </div>
      <section className="panel">
        <h3>{data.boardIds.includes(filter) ? board(filter) : filter + ' · Selected boards'}</h3>
        <div className="su-grid su-labels">
          <span>Member</span>
          <span>Since last standup</span>
          <span>Today’s plan</span>
          <span>Est. done</span>
          <span>Status</span>
        </div>
        {!visible.length && filter !== 'Missing' && <p>No matching board updates.</p>}
        {filter === 'Missing' && !missing.length && <p>Everyone has submitted.</p>}
        {filter === 'Missing' && missing.length > 0 && !visible.length && (
          <p className="muted">Pending participants have no board rows yet.</p>
        )}
        {visible.map(({ id, s, boardId, update, item, done, open, status, blockers }) => (
          <details key={s.id + boardId + id}>
            <summary className="su-grid">
              <strong>
                <span className="avatar">{initials(member(id))}</span>
                {member(id)}
                <small>
                  {boardId ? board(boardId)+' · ' : ''}{s.name}
                </small>
              </strong>
              <span className="su-preview">{item?.progress || done.map(taskName).join(', ') || '—'}</span>
              <span className="su-preview">{item?.plan || '—'}</span>
              <b>{done.length || update ? hours(done) : '—'}</b>
              <span className="su-status" data-status={status}>
                {status} <ChevronDown size={13} />
              </span>
            </summary>
            <div className="su-expanded">
              {update && (
                <small>
                  Submitted {stamp(update.submittedAt)} · Last saved {stamp(update.revisedAt)}
                </small>
              )}
              {item && (
                <>
                  <p>Since last standup · {item.progress || '—'}</p>
                  <p>Today · {item.plan || '—'}</p>
                  {item.blocker && <p>Blocked · {item.blocker}</p>}
                </>
              )}
              {blockers.map((b) => (
                <p key={b.id}>{b.reason}</p>
              ))}
              {done.map((t, i) => (
                <p key={i}>
                  {link(t)} ·{' '}
                  {t.rework ? 'Rework' : t.minutes == null ? 'Unknown estimate' : formatMinutes(t.minutes)}
                </p>
              ))}
              {open.map((t) => (
                <p key={t.id}>
                  {link(t)} · {t.column.category === 'TODO' ? 'To do' : 'In progress'}
                </p>
              ))}
              {update && done.some((t) => Date.parse(t.at) > Date.parse(update.revisedAt)) && (
                <p>
                  Completed after this update ·{' '}
                  {done
                    .filter((t) => Date.parse(t.at) > Date.parse(update.revisedAt))
                    .map(taskName)
                    .join(', ')}
                </p>
              )}
              {!!update?.history.length && (
                <details>
                  <summary>Earlier shared updates</summary>
                  {update.history.map((v) => (
                    <div key={v.revisedAt}>
                      <small>{stamp(v.revisedAt)}</small>
                      {v.items
                        .filter((i) => i.boardId === boardId)
                        .map((i) => (
                          <p key={i.boardId}>{[i.progress, i.plan, i.blocker].filter(Boolean).join(' · ')}</p>
                        ))}
                    </div>
                  ))}
                </details>
              )}
              {update?.privateNote && <p>Private context · {update.privateNote}</p>}
            </div>
          </details>
        ))}
        {unattributed.map((t) => (
          <small key={t.id}>{link(t)} · Unassigned, unknown or outside the roster</small>
        ))}
      </section>
    </>
  );
}

const categories = [
  'Completed', 'Rework', 'Progress', 'Today’s plan', 'Blocked', 'Ready to verify',
  'Completed after standup', 'Progress and next steps', 'Blockers and handoffs',
  "Today's plans", 'Subsequent completions',
];

type RecapLinks = { tasks: Ref[]; openTask: Props['openTask'] };

function RecapView({ text, boardNames, tasks, openTask }: RecapLinks & { text: string; boardNames: string[] }) {
  const byKey = new Map(tasks.map(task => [task.taskKey, task]));
  function linked(value: string) {
    return value.split(/(\b[A-Z][A-Z0-9]{0,9}-\d+\b)/g).map((part, index) => {
      if (index % 2 === 0) return part;
      const task = byKey.get(part);
      return task ? (
        <button type="button" key={index} className="recap-key" title={task.title}
          onClick={() => openTask(task.boardId, task.id)}>{part}</button>
      ) : <strong key={index} className="recap-key">{part}</strong>;
    });
  }
  // Older drafts can have every heading and point on a single line.
  let content = text.trim();
  if (/^Executive summary:/i.test(content)) {
    for (const title of ['Executive summary', ...boardNames, 'Coordination recommendations']) {
      content = content.replace(title + ':', '\n' + title + '\n');
    }
    content = content.replace(/\s+-\s+|\s+\d+\.\s+/g, '\n- ');
  } else if (!content.includes('\n')) {
    // Preserve the wording of older narrative recaps while separating their points.
    content = content.replace(/(?<=[.!?])\s+(?=[A-Z])/g, '\n')
      .replace(/(\([A-Z][A-Z0-9]*-\d+\)) and (?=[^()]*\([A-Z][A-Z0-9]*-\d+\))/g, '$1\n')
      .replace(/^(.*?board):\s+/i, '$1:\n');
  }
  type Section = { title: string; groups: { label: string; items: string[] }[] };
  const sections: Section[] = [];
  let section: Section = { title: '', groups: [] };
  let label = '';
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('Board · ') || boardNames.includes(line) ||
        ['Executive summary', 'Coordination recommendations', 'Coordination priorities', 'Next actions',
          'Blockers & dependencies', 'Ready to verify', 'AI recommendations'].includes(line)) {
      section = { title: line.replace(/^Board · /, ''), groups: [] };
      sections.push(section);
      label = '';
      continue;
    }
    if (categories.includes(line) || line === 'Today’s focus' || /^Completed \([\d.]+ estimated hours\)$/.test(line)) {
      label = line;
      continue;
    }
    let point = line.replace(/^[-•]\s+/, '');
    const heading = categories.find(name => point.startsWith(name + ':'));
    if (heading) {
      label = heading;
      point = point.slice(heading.length + 1).trim();
    }
    if (!point || (label && /^none( reported)?\.?$/i.test(point))) continue;
    if (!sections.length) sections.push(section);
    let group = section.groups.at(-1);
    if (!group || group.label !== label) {
      group = { label, items: [] };
      section.groups.push(group);
    }
    group.items.push(...(heading ? point.split(/;\s+(?![^()]*\))/) : [point]));
  }
  return <div className="recap-view">
    {sections.map(({title,groups},index) => {
      const actions = ['AI recommendations','Next actions','Coordination recommendations','Coordination priorities'].includes(title);
      const tone = actions ? 'actions' : title === 'Blockers & dependencies' ? 'blocked' :
        title === 'Ready to verify' ? 'ready' : title === 'Executive summary' ? 'overview' : 'board';
      const Icon = {actions:Sparkles, blocked:CircleAlert, ready:CircleCheck, overview:ClipboardList, board:Target}[tone];
      return <section key={index} className="recap-section" data-tone={tone}>
        {title && <h3><Icon size={17} aria-hidden/>{title}</h3>}
        {!groups.length && <small>No activity reported.</small>}
        {groups.map(({label,items},i) => {
          const List = actions || ['Today’s focus','Today’s plan',"Today's plans"].includes(label) ? 'ol' : 'ul';
          return <div key={i} className="recap-group">
          {label && <h4 data-label={label}>{label}</h4>}
          {tone === 'overview' && items[0]?.startsWith('The team ') ? (
            <p>{linked(items.join(' '))}</p>
          ) : <List>{items.map((item,j) => <li key={j}>{linked(item)}</li>)}</List>}
        </div>})}
      </section>
    })}
  </div>;
}

function Review({
  tasks,
  openTask,
  boardNames,
  recaps,
  member,
  manage,
  url,
  scope,
  busy,
  save,
}: {
  recaps: Recap[];
  tasks: Ref[];
  openTask: Props['openTask'];
  boardNames: string[];
  member: (id: string) => string;
  manage: boolean;
  url: string;
  scope: object;
  busy: boolean;
  save: Save;
}) {
  const current = recaps[0];
  const [editing, setEditing] = useState(false);
  const [summary, setSummary] = useState(current?.summary ?? '');
  const [notes, setNotes] = useState(current?.notes ?? '');
  const [baseline, setBaseline] = useState<Recap | undefined>(current);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const revision = baseline?.revision ?? 0;
  const newer = current && current.revision > revision;
  const unchanged = baseline && baseline.summary.trim() === summary.trim() && baseline.notes.trim() === notes.trim();
  const saved = unchanged && !newer;
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [provider, setProvider] = useState('');
  async function saveRecap() {
    if (busy || saving || generating || newer || unchanged || !summary.trim()) return;
    setSaving(true);
    setSaveError('');
    try {
      await save('/recaps', 'POST', { ...scope, summary, notes, revision }, (recap: Recap) => {
        setBaseline(recap);
        setEditing(false);
      });
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  async function draft() {
    setSaveError('');
    setGenerating(true);
    setError('');
    setProvider('');
    try {
      const result = await api<{ summary: string; provider: string }>(url + '/draft', 'POST', scope);
      setSummary(result.summary);
      setEditing(false);
      setProvider(result.provider);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGenerating(false);
    }
  }
  return (
    <section className="panel">
      <h2>Standup recap</h2>
      {recaps.map((r) => (
        <details key={r.id}>
          <summary>
            Revision {r.revision} · {member(r.authorId)} · {stamp(r.createdAt)}
          </summary>
          <RecapView text={r.summary} boardNames={boardNames} tasks={tasks} openTask={openTask}/>
          {r.notes && <p>Review notes · {r.notes}</p>}
        </details>
      ))}
      {!manage && !current && <p>Waiting for a reviewed recap.</p>}
      {manage && (
        <>
          <Button startIcon={<Sparkles size={16} />} disabled={generating || busy} onClick={draft}>
            {generating ? 'Generating…' : summary ? 'Refresh AI draft' : 'Generate AI draft'}
          </Button>
          <small>
            AI uses shared submissions and blocker details.{' '}
            {provider === 'stub' ? 'Offline sample draft.' : ''}
          </small>
          <ErrorText error={error} />
          {newer && (
            <Button
              disabled={busy || generating}
              size="small"
              variant="outlined"
              onClick={() => {
                setBaseline(current);
                setEditing(false);
                setSaveError('');
                setProvider('');
                setError('');
                setSummary(current.summary);
                setNotes(current.notes);
              }}
            >
              Load newer saved recap
            </Button>
          )}
          <div className="recap-toolbar">
            <h3>Team summary</h3>
            {summary.trim() && <Button size="small" variant="outlined" disabled={busy || generating}
              onClick={() => setEditing(!editing)}>{editing ? 'Preview summary' : 'Edit summary'}</Button>}
          </div>
          {editing || !summary.trim() ? (
            <textarea
              aria-label="Team summary"
              rows={14}
              className="su-recap-text"
              value={summary}
              disabled={busy || generating}
              maxLength={5000}
              onChange={(e) => {setEditing(true);setSaveError('');setSummary(e.target.value)}}
            />
          ) : <RecapView text={summary} boardNames={boardNames} tasks={tasks} openTask={openTask}/>}
          <label>
            Review notes · visible to the workspace
            <textarea
              value={notes}
              disabled={busy || generating}
              maxLength={1500}
              onChange={(e) => {setSaveError('');setNotes(e.target.value)}}
            />
          </label>
          <div className="recap-save">
            <Button variant="contained" disabled={!summary.trim() || busy || generating || saving || saved || newer}
              onClick={saveRecap}>
              {saving ? 'Saving…' : saved ? 'Saved' : 'Save recap'}
            </Button>
            <span role="status" aria-live="polite">
              {newer ? 'A newer revision is available. Review it above before saving.' :
                saved && !saving ? <span className="recap-saved"><CircleCheck size={17} aria-hidden/>
                  Recap saved · Revision {revision} · {stamp(baseline.createdAt)}
                </span> : null}
            </span>
          </div>
          {!newer && <ErrorText error={saveError}/>}
        </>
      )}
    </section>
  );
}
